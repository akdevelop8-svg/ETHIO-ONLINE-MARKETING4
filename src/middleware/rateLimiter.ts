import { Request, Response, NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { pool } from '../db/pg.js';

interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
  name?: string;
  distributed?: boolean;
}

interface RequestLog {
  timestamps: number[];
}

export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    maxRequests,
    message = 'Too many requests from this IP, please try again later.',
    keyGenerator = (req: Request) => req.ip || req.socket.remoteAddress || '127.0.0.1',
    name = 'api',
    distributed = false
  } = options;

  const hits = new Map<string, RequestLog>();
  let cleanupCounter = 0;

  // Cleanup expired entries periodically (every 5 minutes)
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, log] of hits.entries()) {
      const validTimestamps = log.timestamps.filter((ts) => now - ts < windowMs);
      if (validTimestamps.length === 0) {
        hits.delete(key);
      } else {
        log.timestamps = validTimestamps;
      }
    }
  }, 5 * 60 * 1000);

  // Unref timer so Node process doesn't hang on exit
  if (cleanupTimer.unref) {
    cleanupTimer.unref();
  }

  return async (req: Request, res: Response, next: NextFunction) => {
    const sourceKey = keyGenerator(req);
    const now = Date.now();

    if (distributed && pool) {
      // Hash the limiter name and client address so raw IP addresses are not stored.
      const bucketKey = createHash('sha256').update(`${name}:${sourceKey}`, 'utf8').digest('hex');
      try {
        const result = await pool.query(
          `INSERT INTO api_rate_limits (bucket_key, window_started_at, hits, expires_at)
           VALUES ($1, NOW(), 1, NOW() + ($2::bigint * INTERVAL '2 milliseconds'))
           ON CONFLICT (bucket_key) DO UPDATE SET
             hits = CASE
               WHEN api_rate_limits.window_started_at <= NOW() - ($2::bigint * INTERVAL '1 millisecond') THEN 1
               ELSE api_rate_limits.hits + 1
             END,
             window_started_at = CASE
               WHEN api_rate_limits.window_started_at <= NOW() - ($2::bigint * INTERVAL '1 millisecond') THEN NOW()
               ELSE api_rate_limits.window_started_at
             END,
             expires_at = NOW() + ($2::bigint * INTERVAL '2 milliseconds')
           RETURNING hits`,
          [bucketKey, windowMs]
        );

        cleanupCounter += 1;
        if (cleanupCounter % 1000 === 0) {
          void pool.query('DELETE FROM api_rate_limits WHERE expires_at < NOW()').catch(() => undefined);
        }

        const count = Number(result.rows[0]?.hits ?? 0);
        if (count > maxRequests) {
          res.setHeader('Retry-After', Math.ceil(windowMs / 1000));
          return res.status(429).json({
            error: message,
            retryAfterSeconds: Math.ceil(windowMs / 1000)
          });
        }
        return next();
      } catch (error: any) {
        console.error('[EOM] Shared rate limiter unavailable:', error?.message || error);
        return res.status(503).json({ error: 'The security service is temporarily unavailable. Please try again.' });
      }
    }

    // In-memory fallback is used only for local development or non-distributed limits.
    let log = hits.get(sourceKey);
    if (!log) {
      log = { timestamps: [] };
      hits.set(sourceKey, log);
    }
    log.timestamps = log.timestamps.filter((ts) => now - ts < windowMs);
    if (log.timestamps.length >= maxRequests) {
      res.setHeader('Retry-After', Math.ceil(windowMs / 1000));
      return res.status(429).json({
        error: message,
        retryAfterSeconds: Math.ceil(windowMs / 1000)
      });
    }

    log.timestamps.push(now);
    next();
  };
}

// Pre-configured rate limiters
export const authRateLimiter = createRateLimiter({
  name: 'auth',
  distributed: true,
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 15,
  message: 'Too many authentication attempts. Please wait 1 minute before trying again.'
});

export const transactionRateLimiter = createRateLimiter({
  name: 'transactions',
  distributed: true,
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 30,
  message: 'Too many transaction requests submitted. Please wait a moment.'
});

export const generalApiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 120,
  message: 'API rate limit exceeded. Please slow down your requests.'
});
