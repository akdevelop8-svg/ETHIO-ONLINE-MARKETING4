import { Router, Response } from 'express';
import { notificationService } from '../services/notifications/notificationService.js';
import { pushNotificationService } from '../services/notifications/pushNotificationService.js';
import { User } from '../types/index.js';
import { requireAuth, requireAdmin, AuthRequest } from '../middleware/authMiddleware.js';
import { defaultStorageAdapter } from '../services/persistence/index.js';
import { pool } from '../db/pg.js';

export const notificationsRouter = Router();

notificationsRouter.get('/config', (_req, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(pushNotificationService.getPublicConfig());
});

notificationsRouter.get('/', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const notifications = notificationService.getNotificationsForUser(user);
    res.setHeader('Cache-Control', 'no-store');
    res.json(notifications);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

notificationsRouter.post('/subscribe', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const result = pushNotificationService.saveSubscription(user, req.body?.subscription);
    if (!result.configured) {
      return res.status(503).json({ error: 'Browser notifications are not configured on this deployment yet.' });
    }
    notificationService.queueRecentUnreadPushes(user);
    res.json({ success: true, message: 'Push notifications enabled for this account.' });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Could not enable browser notifications.' });
  }
});

notificationsRouter.post('/unsubscribe', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string' || !endpoint.trim()) {
      return res.status(400).json({ error: 'The device push endpoint is required.' });
    }
    const removed = pushNotificationService.removeSubscription(user.id, endpoint);
    res.json({ success: true, removed });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Could not disable browser notifications.' });
  }
});

notificationsRouter.post('/broadcast', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
    if (title.length < 3 || message.length < 3) {
      return res.status(400).json({ error: 'Enter a clear title and message before sending the broadcast.' });
    }

    let recipientIds: string[] = [];
    if (pool) {
      const result = await pool.query(
        'SELECT id, role, auth_role FROM users WHERE is_active = TRUE'
      );
      recipientIds = result.rows
        .filter((row: any) => row.auth_role !== 'admin' && row.role !== 'ADMIN')
        .map((row: any) => String(row.id));
    } else {
      recipientIds = defaultStorageAdapter.getAll<User>('users')
        .filter((item) => item.isActive !== false && item.authRole !== 'admin' && item.role !== 'ADMIN')
        .map((item) => item.id);
    }

    recipientIds = Array.from(new Set(recipientIds)).slice(0, 10000);
    if (!recipientIds.length) {
      return res.status(409).json({ error: 'There are no active customer accounts to receive this broadcast.' });
    }

    for (const userId of recipientIds) {
      notificationService.dispatch({
        targetUserId: userId,
        type: 'SYSTEM_ALERT',
        title,
        message,
        referenceType: 'system'
      });
    }

    const admin = req.user as User;
    notificationService.dispatch({
      targetUserId: 'ADMIN',
      type: 'SYSTEM_ALERT',
      title: 'Customer broadcast sent',
      message: `Broadcast "${title}" was sent to ${recipientIds.length.toLocaleString()} active customer accounts by ${admin.username || admin.fullName || 'an administrator'}.`,
      referenceType: 'system'
    });

    // Notifications are persisted in each private inbox immediately.
    // The Vercel request finalizer drains the push outbox after the response.
    res.json({ success: true, recipients: recipientIds.length, pushQueued: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'The customer broadcast could not be sent.' });
  }
});

notificationsRouter.post('/read-all', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const isAdmin = user.authRole === 'admin' || user.role === 'ADMIN';
    notificationService.markAllAsRead(user.id, isAdmin);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

notificationsRouter.post('/:id/read', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const isAdmin = user.authRole === 'admin' || user.role === 'ADMIN';
    const notifications = notificationService.getNotificationsForUser(user);
    const target = notifications.find((n) => n.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Notification not found.' });
    if (target.userId !== user.id && !(isAdmin && target.userId === 'ADMIN')) {
      return res.status(403).json({ error: 'Unauthorized: You cannot modify this notification.' });
    }
    notificationService.markAsRead(target.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
