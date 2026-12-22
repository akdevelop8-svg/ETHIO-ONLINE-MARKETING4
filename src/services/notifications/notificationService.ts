/**
 * EOM Notification Service
 * Persists private user/admin inbox notifications and queues browser push events.
 */

import { AppNotification, NotificationEventType, User } from '../../types/index.js';
import { OFFICIAL_BOT_USERNAME } from '../../constants/index.js';
import { notificationRepository, NotificationRepository } from '../persistence/index.js';
import { pushNotificationService } from './pushNotificationService.js';

export class NotificationService {
  private repo: NotificationRepository;

  constructor(repo: NotificationRepository = notificationRepository) {
    this.repo = repo;
  }

  private all(): AppNotification[] {
    return this.repo.findAll().sort((a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  }

  public dispatch(event: {
    targetUserId: string;
    type: NotificationEventType;
    title: string;
    message: string;
    referenceId?: string;
    referenceType?: 'listing' | 'order' | 'transaction' | 'dispute' | 'user' | 'system';
  }): AppNotification {
    const notif: AppNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      userId: event.targetUserId,
      type: event.type,
      title: event.title.trim().slice(0, 255),
      message: event.message.trim().slice(0, 4000),
      isRead: false,
      referenceId: event.referenceId,
      referenceType: event.referenceType,
      createdAt: new Date().toISOString()
    };

    this.repo.save(notif);
    pushNotificationService.queueNotification(notif);
    this.triggerBotWebhook(notif);
    return notif;
  }

  private triggerBotWebhook(notif: AppNotification): void {
    if (typeof window !== 'undefined' && (window as unknown as { __EOM_DEBUG_NOTIF?: boolean }).__EOM_DEBUG_NOTIF) {
      console.log(`[${OFFICIAL_BOT_USERNAME} Hook] Event ${notif.type}:`, notif.message);
    }
  }

  public getNotificationsForUser(user: User | null): AppNotification[] {
    if (!user) return [];
    const isAdmin = user.authRole === 'admin' || user.role === 'ADMIN';
    return this.all()
      .filter((item) => item.userId === user.id || (isAdmin && item.userId === 'ADMIN'))
      .slice(0, 100);
  }

  public queueRecentUnreadPushes(user: User): number {
    const recentCutoff = Date.now() - 24 * 60 * 60 * 1000;
    const unread = this.getNotificationsForUser(user)
      .filter((item) => !item.isRead && Date.parse(item.createdAt) >= recentCutoff)
      .slice(0, 5)
      .reverse();

    for (const item of unread) {
      pushNotificationService.queueNotification(item);
    }
    return unread.length;
  }

  public markAsRead(notificationId: string): void {
    const item = this.repo.findById(notificationId);
    if (!item || item.isRead) return;
    item.isRead = true;
    this.repo.save(item);
  }

  public markAllAsRead(userId: string, isAdmin = false): void {
    const updated = this.all().filter((item) =>
      !item.isRead && (item.userId === userId || (isAdmin && item.userId === 'ADMIN'))
    );
    for (const item of updated) {
      item.isRead = true;
      this.repo.save(item);
    }
  }

  /**
   * Called hourly by a protected scheduler. Each user receives at most one
   * reminder per unread notification per hour, and a single summary push.
   */
  public sendHourlyReminders(): { usersReminded: number; unreadItems: number } {
    const now = Date.now();
    const timestamp = new Date(now).toISOString();
    const hourKey = timestamp.slice(0, 13);
    const grouped = new Map<string, AppNotification[]>();

    for (const item of this.all()) {
      if (item.isRead) continue;
      const bucket = grouped.get(item.userId) || [];
      bucket.push(item);
      grouped.set(item.userId, bucket);
    }

    let usersReminded = 0;
    let unreadItems = 0;
    for (const [userId, unread] of grouped.entries()) {
      const due = unread.filter((item) => {
        const lastReminder = item.lastReminderAt || item.createdAt;
        const lastTime = Date.parse(lastReminder);
        return Number.isFinite(lastTime) && now - lastTime >= 60 * 60 * 1000;
      });
      if (!due.length) continue;

      for (const item of due) {
        item.lastReminderAt = timestamp;
        this.repo.save(item);
      }
      unreadItems += unread.length;
      usersReminded += 1;

      pushNotificationService.queueCustom(
        userId,
        {
          title: 'You have unread EOM messages',
          body: `You have ${unread.length} unread notification(s). Tap to open Ethio Online Market and review them.`,
          url: '/?eom-open-notifications=1',
          tag: 'eom-hourly-reminder-' + hourKey
        },
        'hourly-reminder:' + userId + ':' + hourKey
      );
    }

    return { usersReminded, unreadItems };
  }
}

export const notificationService = new NotificationService();
