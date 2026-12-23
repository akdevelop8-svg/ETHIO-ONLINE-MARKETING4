import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import path from 'node:path';
import bodyParser from 'body-parser';
import { pool, requestLockPool } from '../db/pg.js';
import { PostgresPersistenceAdapter } from '../services/persistence/postgresAdapter.js';
import { defaultStorageAdapter, setStorageAdapter } from '../services/persistence/index.js';
import { runMigrations } from '../db/migrations.js';
import {
  securityHeadersMiddleware,
  correlationIdMiddleware,
  errorHandlerMiddleware
} from '../middleware/securityMiddleware.js';
import { generalApiRateLimiter } from '../middleware/rateLimiter.js';
import { waitUntil } from '@vercel/functions';

const isVercelRuntime = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
const REQUEST_LOCK_ID = '8726642118';

let appPromise: Promise<Express> | undefined;
let currentAdapter: PostgresPersistenceAdapter | undefined;

function shouldSkipServerlessStorageLock(originalUrl: string): boolean {
  const pathname = originalUrl.split('?')[0].replace(/\/+$/, '') || '/';
  return /^\/api\/(?:health(?:\/db)?|db-status|site-status|ai(?:\/.*)?|community(?:\/.*)?|notifications\/config)$/i.test(pathname);
}

/**
 * The existing domain services expose synchronous collection repositories.
 * In Vercel, requests that use those collections are serialized with a
 * transaction-scoped PostgreSQL advisory lock, and the collection cache is
 * refreshed before each request. This prevents separate serverless instances
 * from silently operating on stale copies of backend_storage.
 */

/**
 * Drain push deliveries after a persisted API response. Run in a fresh
 * transaction under the same advisory lock as regular API writes so a warm
 * serverless instance cannot flush a stale collection snapshot.
 */
async function flushPushQueueInBackground(adapter: PostgresPersistenceAdapter): Promise<void> {
  if (!requestLockPool) return;

  const client = await requestLockPool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [REQUEST_LOCK_ID]);

    await adapter.flushPendingWrites();
    await adapter.loadAllFromDatabase();

    const { pushNotificationService } = await import('../services/notifications/pushNotificationService.js');
    await pushNotificationService.flushAllQueued(40);
    await adapter.flushPendingWrites();

    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) {
      await client.query('ROLLBACK').catch(() => undefined);
    }
    throw error;
  } finally {
    client.release();
  }
}

function installServerlessPersistenceMiddleware(app: Express, adapter: PostgresPersistenceAdapter): void {
  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    if (shouldSkipServerlessStorageLock(req.originalUrl)) return next();

    if (!pool || !requestLockPool) {
      return res.status(503).json({ error: 'The service is temporarily unavailable. Please try again.' });
    }

    let lockClient: import('pg').PoolClient | undefined;
    try {
      lockClient = await requestLockPool.connect();
      await lockClient.query('BEGIN');
      // Use a transaction-scoped lock so this also works with Supabase's
      // serverless Transaction Pooler (port 6543).
      await lockClient.query('SELECT pg_advisory_xact_lock($1::bigint)', [REQUEST_LOCK_ID]);

      await adapter.flushPendingWrites();
      await adapter.loadAllFromDatabase();

      const originalEnd = res.end.bind(res);
      let endStarted = false;

      (res as any).end = (...args: any[]) => {
        if (endStarted) return originalEnd(...args);
        endStarted = true;

        void (async () => {
          let persistenceFailed = false;
          try {
            await adapter.flushPendingWrites();
          } catch (error: any) {
            persistenceFailed = true;
            console.error('[EOM] Could not confirm persistence before response:', error?.message || error);
          }

          try {
            await lockClient!.query(persistenceFailed ? 'ROLLBACK' : 'COMMIT');
          } catch (error: any) {
            persistenceFailed = true;
            console.error('[EOM] Could not release the database request transaction:', error?.message || error);
            await lockClient!.query('ROLLBACK').catch(() => undefined);
          } finally {
            lockClient!.release();
          }

          // Save the database work before scheduling push delivery. User-facing
          // API responses no longer wait for an external browser push provider.
          if (!persistenceFailed && req.method !== 'GET' && req.method !== 'HEAD') {
            try {
              waitUntil(
                flushPushQueueInBackground(adapter).catch((error: any) => {
                  console.warn('[EOM] Background push delivery will be retried:', error?.message || error);
                })
              );
            } catch (error: any) {
              // A scheduling-context issue must never turn a saved customer
              // action into a failed API response. Cron will retry the outbox.
              console.warn('[EOM] Could not schedule background push delivery:', error?.message || error);
            }
          }

          if (persistenceFailed && !res.headersSent) {
            res.statusCode = 503;
            res.removeHeader('Content-Length');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            originalEnd(JSON.stringify({
              error: 'The server could not confirm that the change was saved. Check the database before retrying.'
            }));
            return;
          }

          originalEnd(...args);
        })().catch((error: any) => {
          console.error('[EOM] Finalizing API response failed:', error?.message || error);
          lockClient?.release();
          if (!res.headersSent) {
            res.statusCode = 503;
            res.removeHeader('Content-Length');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            originalEnd(JSON.stringify({ error: 'Database persistence could not be confirmed.' }));
          } else {
            originalEnd(...args);
          }
        });

        return res;
      };

      next();
    } catch (error) {
      if (lockClient) {
        await lockClient.query('ROLLBACK').catch(() => undefined);
        lockClient.release();
      }
      next(error);
    }
  });
}

async function createEomApp(): Promise<Express> {
  const productionMode = process.env.NODE_ENV === 'production';
  const requirePostgres = isVercelRuntime ||
    (productionMode && process.env.REQUIRE_POSTGRES === 'true');

  // Vercel must never silently fall back to memory-only data.
  if (requirePostgres && !pool) {
    throw new Error('DATABASE_URL is missing or invalid. Configure the Supabase PostgreSQL Transaction Pooler URI in Vercel.');
  }
  if (requirePostgres && !process.env.JWT_SECRET?.trim()) {
    throw new Error('JWT_SECRET is required for production authentication. Configure it in Vercel Environment Variables.');
  }
  if (requirePostgres && !process.env.ADMIN_PASSWORD?.trim() && !process.env.ADMIN_PASSWORD_HASH?.trim()) {
    throw new Error('ADMIN_PASSWORD or ADMIN_PASSWORD_HASH is required for production admin sign-in. Configure one in Vercel Environment Variables.');
  }
  if (isVercelRuntime && !requestLockPool) {
    throw new Error('The Vercel persistence lock pool could not be initialized. Check DATABASE_URL.');
  }

  if (pool) {
    await runMigrations();
  }

  const adapter = new PostgresPersistenceAdapter();
  currentAdapter = adapter;
  // Load the real database snapshot before importing domain services. Some
  // service singletons initialize during import and seed demo data when their
  // repository is empty; doing that before this first load could overwrite
  // real listings in a cold Vercel function. Requests still refresh under the
  // advisory lock below, so this boot snapshot is not used as request truth.
  await adapter.loadAllFromDatabase();
  setStorageAdapter(adapter);

  // Domain routers are imported after the persistence adapter is registered.
  const [
    { authRouter },
    { adminRouter },
    { transactionsRouter },
    { listingsRouter },
    { ordersRouter },
    { disputesRouter },
    { webhooksRouter },
    { aiRouter },
    { communityRouter },
    { notificationsRouter },
    { sellerRouter },
    { favoritesRouter },
    { profileRouter }
  ] = await Promise.all([
    import('../api/auth.js'),
    import('../api/admin.js'),
    import('../api/transactions.js'),
    import('../api/listings.js'),
    import('../api/orders.js'),
    import('../api/disputes.js'),
    import('../api/webhooks.js'),
    import('../api/ai.js'),
    import('../api/community.js'),
    import('../api/notifications.js'),
    import('../api/seller.js'),
    import('../api/favorites.js'),
    import('../api/profile.js')
  ]);

  const app = express();
  // Vercel is the trusted reverse proxy; this allows req.ip-based throttling
  // to use the originating client address instead of the shared proxy address.
  app.set('trust proxy', 1);

  // Same-origin EOM traffic is allowed by default. Additional cross-origin
  // clients must be explicitly listed in CORS_ORIGIN.
  const configuredOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const defaultOrigins = [
    'https://ethio-online-marketing.vercel.app',
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : ''
  ].filter(Boolean);
  const allowedOrigins = new Set([...defaultOrigins, ...configuredOrigins]);

  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, origin);
      if (!isVercelRuntime) {
        try {
          const parsedOrigin = new URL(origin);
          if (
            (parsedOrigin.protocol === 'http:' || parsedOrigin.protocol === 'https:') &&
            (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')
          ) {
            return callback(null, origin);
          }
        } catch {
          // Reject malformed development origins.
        }
      }
      return callback(new Error('Origin is not allowed by the EOM CORS configuration.'));
    },
    credentials: true
  }));

  app.use(securityHeadersMiddleware);
  app.use(correlationIdMiddleware);
  app.use(express.json({
    limit: '12mb',
    verify: (req: any, _res, buffer) => {
      req.rawBody = buffer.toString('utf8');
    }
  }));
  app.use(express.urlencoded({ extended: true, limit: '12mb' }));
  app.use(bodyParser.json({ limit: '12mb' }));
  app.use('/api', generalApiRateLimiter);

  if (isVercelRuntime) {
    installServerlessPersistenceMiddleware(app, adapter);
  }

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      environment: process.env.NODE_ENV || 'production',
      serverless: isVercelRuntime,
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/health/db', async (_req, res) => {
    try {
      if (!pool) {
        return res.status(503).json({ status: 'unhealthy', error: 'Database connection pool unavailable.' });
      }
      const result = await pool.query('SELECT NOW() AS db_time');
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        status: 'connected',
        dbTime: result.rows[0].db_time,
        poolActive: true
      });
    } catch (error: any) {
      console.error('[EOM] Database health check failed:', error?.message || error);
      return res.status(503).json({ status: 'unhealthy', error: 'Database query failed.' });
    }
  });

  app.get('/api/db-status', async (_req, res) => {
    try {
      if (!pool) return res.status(503).json({ status: 'unhealthy', error: 'Database is required but not configured.' });
      const result = await pool.query('SELECT NOW() AS db_time');
      return res.json({ status: 'connected', time: result.rows[0].db_time });
    } catch (error: any) {
      console.error('[EOM] Database status check failed:', error?.message || error);
      return res.status(503).json({ status: 'error', error: 'Database query failed.' });
    }
  });

  app.get('/api/site-status', (_req, res) => {
    const settings = defaultStorageAdapter.getAll<any>('site_settings').find((item) => item.id === 'site');
    res.setHeader('Cache-Control', 'no-store');
    res.json({ maintenanceMode: Boolean(settings?.maintenanceMode) });
  });

  // Protected Vercel Cron endpoint. Preview environments can invoke it manually
  // with CRON_SECRET; Vercel schedules it hourly on production deployments.
  app.get('/api/cron/notification-reminders', async (req, res) => {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret || req.header('authorization') !== 'Bearer ' + secret) {
      return res.status(401).json({ error: 'Unauthorized.' });
    }
    try {
      const { notificationService } = await import('../services/notifications/notificationService.js');
      const { pushNotificationService } = await import('../services/notifications/pushNotificationService.js');
      const summary = notificationService.sendHourlyReminders();
      const pushDelivery = await pushNotificationService.flushAllQueued(40);
      return res.json({ success: true, ...summary, pushDelivery });
    } catch (error: any) {
      console.error('[EOM] Hourly notification reminder failed:', error?.message || error);
      return res.status(500).json({ error: 'Notification reminders could not be processed.' });
    }
  });

  // Pause customer-facing API activity during maintenance while keeping admin
  // controls, authentication, callbacks, and health checks available.
  app.use('/api', (req, res, next) => {
    const route = req.path.toLowerCase();
    const allowed = route === '/site-status' || route.startsWith('/auth') ||
      route.startsWith('/admin') || route.startsWith('/webhooks') ||
      route.startsWith('/health') || route === '/db-status';
    if (allowed) return next();
    const settings = defaultStorageAdapter.getAll<any>('site_settings').find((item) => item.id === 'site');
    if (settings?.maintenanceMode) {
      return res.status(503).json({
        maintenanceMode: true,
        error: settings.message || 'EOM is temporarily paused for maintenance. Please try again later.'
      });
    }
    next();
  });

  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/transactions', transactionsRouter);
  app.use('/api/listings', listingsRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/disputes', disputesRouter);
  app.use('/api/webhooks', webhooksRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/community', communityRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/seller', sellerRouter);
  app.use('/api/favorites', favoritesRouter);
  app.use('/api/profile', profileRouter);

  // Unknown API paths always return JSON instead of the SPA HTML document.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'EOM API endpoint not found. Check the route path.' });
  });

  app.use(errorHandlerMiddleware);

  // Local-only development / optional self-hosted mode. Vercel serves the
  // compiled Vite frontend as static assets and invokes api/[...path].ts.
  if (!isVercelRuntime) {
    if (!productionMode) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa'
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  return app;
}

export function getEomApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = createEomApp().catch((error) => {
      appPromise = undefined;
      throw error;
    });
  }
  return appPromise;
}

export async function flushEomWrites(): Promise<void> {
  await currentAdapter?.flushPendingWrites();
}
