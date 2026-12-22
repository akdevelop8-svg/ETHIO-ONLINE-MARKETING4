import { createHash } from 'node:crypto';
import * as webPushModule from 'web-push';

// Static import lets Vercel's Node file tracer include the CommonJS package.
// Handle both native CommonJS interop and ESM namespace export shapes.
const webPush = (((webPushModule as any).default || webPushModule) as typeof import('web-push'));
import { User, AppNotification } from '../../types/index.js';
import { defaultStorageAdapter } from '../persistence/index.js';

const SUBSCRIPTION_COLLECTION = 'eom_push_subscriptions_v1';
const OUTBOX_COLLECTION = 'eom_push_outbox_v1';

interface PushSubscriptionRecord {
  id: string;
  userId: string;
  userRole: 'admin' | 'customer';
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: { p256dh: string; auth: string };
  };
  createdAt: string;
  updatedAt: string;
}

interface PushOutboxRecord {
  id: string;
  recipientId: string;
  payload: { title: string; body: string; url: string; tag: string; notificationId?: string };
  createdAt: string;
  attempts: number;
  deliveredSubscriptionIds: string[];
  nextAttemptAt?: string;
  lastError?: string;
}

const asText = (value: unknown, limit: number): string =>
  typeof value === 'string' ? value.trim().slice(0, limit) : '';

class PushNotificationService {
  public getPublicConfig() {
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || '';
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
    const subject = process.env.VAPID_SUBJECT?.trim() || '';
    return {
      configured: Boolean(publicKey && privateKey && subject),
      publicKey: publicKey || null
    };
  }

  private isConfigured(): boolean {
    return this.getPublicConfig().configured;
  }

  private roleFor(user: User): 'admin' | 'customer' {
    return user.authRole === 'admin' || user.role === 'ADMIN' ? 'admin' : 'customer';
  }

  private getSubscriptions(): PushSubscriptionRecord[] {
    return defaultStorageAdapter.getAll<PushSubscriptionRecord>(SUBSCRIPTION_COLLECTION);
  }

  public saveSubscription(user: User, input: unknown): { success: boolean; configured: boolean } {
    if (!this.isConfigured()) {
      return { success: false, configured: false };
    }
    const candidate = input as any;
    const endpoint = asText(candidate?.endpoint, 2048);
    const p256dh = asText(candidate?.keys?.p256dh, 256);
    const auth = asText(candidate?.keys?.auth, 256);
    let parsedEndpoint: URL;
    try {
      parsedEndpoint = new URL(endpoint);
    } catch {
      throw new Error('Invalid browser push endpoint.');
    }
    if (parsedEndpoint.protocol !== 'https:' || !p256dh || !auth) {
      throw new Error('The browser push subscription is incomplete or invalid.');
    }

    const id = createHash('sha256').update(endpoint).digest('hex');
    const existing = this.getSubscriptions().find((item) => item.id === id);
    const now = new Date().toISOString();
    const record: PushSubscriptionRecord = {
      id,
      userId: user.id,
      userRole: this.roleFor(user),
      subscription: {
        endpoint,
        expirationTime: typeof candidate.expirationTime === 'number' ? candidate.expirationTime : null,
        keys: { p256dh, auth }
      },
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };
    defaultStorageAdapter.save(SUBSCRIPTION_COLLECTION, record);
    return { success: true, configured: true };
  }

  public removeSubscription(userId: string, endpointInput: unknown): number {
    const endpoint = asText(endpointInput, 2048);
    if (!endpoint) throw new Error('The device push endpoint is required.');
    const id = createHash('sha256').update(endpoint).digest('hex');
    const record = this.getSubscriptions().find((item) => item.id === id && item.userId === userId);
    if (!record) return 0;
    defaultStorageAdapter.delete(SUBSCRIPTION_COLLECTION, id);
    return 1;
  }

  private matchingSubscriptions(recipientId: string): PushSubscriptionRecord[] {
    const all = this.getSubscriptions();
    if (recipientId === 'ADMIN') {
      return all.filter((item) => item.userRole === 'admin');
    }
    return all.filter((item) => item.userId === recipientId);
  }

  public queueNotification(notification: AppNotification): void {
    if (!this.isConfigured() || !this.matchingSubscriptions(notification.userId).length) return;
    this.queueCustom(notification.userId, {
      title: notification.title,
      body: notification.message,
      url: '/?eom-open-notifications=1&notificationId=' + encodeURIComponent(notification.id),
      tag: notification.id,
      notificationId: notification.id
    }, 'notification:' + notification.id + ':' + notification.userId);
  }

  public queueCustom(
    recipientId: string,
    payload: PushOutboxRecord['payload'],
    uniqueId: string
  ): void {
    if (!this.isConfigured() || !this.matchingSubscriptions(recipientId).length) return;
    const existing = defaultStorageAdapter.getAll<PushOutboxRecord>(OUTBOX_COLLECTION);
    if (existing.some((item) => item.id === uniqueId)) return;
    defaultStorageAdapter.save(OUTBOX_COLLECTION, {
      id: uniqueId,
      recipientId,
      payload: {
        title: asText(payload.title, 120) || 'Ethio Online Market',
        body: asText(payload.body, 1200),
        url: payload.url.startsWith('/') ? payload.url : '/?eom-open-notifications=1',
        tag: asText(payload.tag, 128) || uniqueId,
        notificationId: payload.notificationId
      },
      createdAt: new Date().toISOString(),
      attempts: 0,
      deliveredSubscriptionIds: []
    });
  }

  public async flushQueued(maxItems = 30): Promise<{ attempted: number; delivered: number; expired: number; processed: number }> {
    const config = this.getPublicConfig();
    if (!config.configured) return { attempted: 0, delivered: 0, expired: 0, processed: 0 };

    const subject = process.env.VAPID_SUBJECT!.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY!.trim();
    webPush.setVapidDetails(subject, config.publicKey!, privateKey);

    const now = Date.now();
    const pending = defaultStorageAdapter.getAll<PushOutboxRecord>(OUTBOX_COLLECTION)
      .filter((item) => !item.nextAttemptAt || Date.parse(item.nextAttemptAt) <= now)
      .slice(0, Math.max(1, Math.min(maxItems, 240)));

    let attempted = 0;
    let delivered = 0;
    let expired = 0;
    let processed = 0;
    let cursor = 0;

    // Bound concurrency to keep each serverless flush responsive without
    // overwhelming browser push services during larger customer broadcasts.
    const workerCount = Math.min(20, pending.length);
    const worker = async () => {
      while (true) {
        const index = cursor++;
        const item = pending[index];
        if (!item) return;

        const allSubscriptions = this.matchingSubscriptions(item.recipientId);
        const sent = new Set(item.deliveredSubscriptionIds || []);
        let hadTransientFailure = false;
        const targets = allSubscriptions.filter((subscription) => !sent.has(subscription.id));

        const results = await Promise.all(targets.map(async (subscription) => {
          try {
            await webPush.sendNotification(
              subscription.subscription,
              JSON.stringify(item.payload),
              { TTL: 604800, urgency: 'high' }
            );
            return { id: subscription.id, delivered: true as const };
          } catch (error: any) {
            const statusCode = Number(error?.statusCode || error?.status);
            if (statusCode === 404 || statusCode === 410) {
              defaultStorageAdapter.delete(SUBSCRIPTION_COLLECTION, subscription.id);
              return { id: subscription.id, expired: true as const };
            }
            return {
              id: subscription.id,
              failed: true as const,
              message: String(error?.message || 'Push provider request failed').slice(0, 240)
            };
          }
        }));

        attempted += targets.length;
        for (const result of results) {
          if ('delivered' in result) {
            sent.add(result.id);
            delivered += 1;
          } else if ('expired' in result) {
            expired += 1;
          } else {
            hadTransientFailure = true;
            item.lastError = result.message;
          }
        }
        if (hadTransientFailure) item.attempts += 1;

        processed += 1;
        const currentSubscriptions = this.matchingSubscriptions(item.recipientId);
        const allDelivered = currentSubscriptions.every((subscription) => sent.has(subscription.id));
        const tooOld = now - Date.parse(item.createdAt) > 7 * 24 * 60 * 60 * 1000;
        if (allDelivered || tooOld || item.attempts >= 6) {
          defaultStorageAdapter.delete(OUTBOX_COLLECTION, item.id);
        } else {
          item.deliveredSubscriptionIds = Array.from(sent);
          item.nextAttemptAt = new Date(now + Math.min(60, 2 ** item.attempts) * 60 * 1000).toISOString();
          defaultStorageAdapter.save(OUTBOX_COLLECTION, item);
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return { attempted, delivered, expired, processed };
  }

  /**
   * Drain multiple bounded outbox batches. Intended for Vercel background
   * work and the scheduled retry endpoint, never for a customer-facing wait.
   */
  public async flushAllQueued(maxBatches = 40): Promise<{
    attempted: number;
    delivered: number;
    expired: number;
    processed: number;
    batches: number;
  }> {
    const totals = { attempted: 0, delivered: 0, expired: 0, processed: 0, batches: 0 };
    const batchLimit = Math.max(1, Math.min(40, Math.floor(maxBatches)));

    for (let batchIndex = 0; batchIndex < batchLimit; batchIndex += 1) {
      const result = await this.flushQueued(240);
      totals.attempted += result.attempted;
      totals.delivered += result.delivered;
      totals.expired += result.expired;
      totals.processed += result.processed;
      totals.batches += 1;

      if (result.processed < 240) break;
    }

    return totals;
  }
}

export const pushNotificationService = new PushNotificationService();
