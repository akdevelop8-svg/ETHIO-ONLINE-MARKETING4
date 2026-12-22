import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CheckCheck, ExternalLink, MessageSquare, Send, Settings2, X } from 'lucide-react';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { AppNotification, AppTab } from '../../types';

interface NotificationCenterProps {
  onSelectTab: (tab: AppTab) => void;
}

interface PushConfig {
  configured: boolean;
  publicKey: string | null;
}

function decodeVapidPublicKey(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function notificationDestination(item: AppNotification, isAdmin: boolean): AppTab {
  if (isAdmin && (item.userId === 'ADMIN' || item.referenceType === 'order' || item.referenceType === 'transaction' || item.referenceType === 'dispute')) return 'admin';
  if (item.referenceType === 'order' || item.referenceType === 'transaction') return 'order';
  if (item.referenceType === 'listing') return isAdmin ? 'admin' : 'sell';
  if (item.referenceType === 'dispute') return 'order';
  return isAdmin && item.userId === 'ADMIN' ? 'admin' : 'account';
}

function relativeTime(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + ' min ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' hr ago';
  const days = Math.floor(hours / 24);
  return days + ' day' + (days === 1 ? '' : 's') + ' ago';
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({ onSelectTab }) => {
  const { user, isAuthenticated } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pushConfigured, setPushConfigured] = useState(false);
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [isUpdatingPush, setIsUpdatingPush] = useState(false);
  const [notice, setNotice] = useState('');
  const [showPushWelcome, setShowPushWelcome] = useState(false);

  const isAdmin = user?.authRole === 'admin' || user?.role === 'ADMIN';
  const unreadCount = useMemo(() => notifications.filter((item) => !item.isRead).length, [notifications]);

  const loadNotifications = useCallback(async (): Promise<AppNotification[]> => {
    if (!isAuthenticated) {
      setNotifications([]);
      return [];
    }
    try {
      const items = await apiClient.get<AppNotification[]>('/notifications');
      const safeItems = Array.isArray(items) ? items : [];
      setNotifications(safeItems);
      return safeItems;
    } catch (error) {
      console.warn('EOM notifications could not be refreshed:', error);
      return [];
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setPushConfigured(false);
      setPushPublicKey(null);
      setPushEnabled(false);
      setShowPushWelcome(false);
      return;
    }

    // Fetch the public push configuration once per account session, not on every inbox poll.
    let active = true;
    void Promise.all([
      apiClient.get<PushConfig>('/notifications/config'),
      ('serviceWorker' in navigator && 'PushManager' in window)
        ? navigator.serviceWorker.getRegistration('/').then((registration) => registration?.pushManager.getSubscription())
        : Promise.resolve(null)
    ]).then(async ([config, subscription]) => {
      if (!active) return;
      setPushPublicKey(config?.publicKey || null);
      setPushConfigured(Boolean(config?.configured && config.publicKey));
      setPushEnabled(Boolean(subscription));
      if (subscription && config?.configured) {
        // Re-associate an existing device subscription with the currently signed-in account.
        await apiClient.post('/notifications/subscribe', { subscription: subscription.toJSON() });
      }
    }).catch((error) => console.warn('EOM push settings could not be loaded:', error));

    return () => { active = false; };
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    if (!isAuthenticated || !user || !pushConfigured || pushEnabled ||
        !('Notification' in window) || Notification.permission !== 'default') {
      setShowPushWelcome(false);
      return;
    }

    const dismissedKey = 'eom-push-welcome-dismissed:' + user.id;
    if (window.localStorage.getItem(dismissedKey) === '1') return;

    // Show an in-app explanation after startup. The actual browser prompt is
    // opened only from the explicit button tap below, as browser security requires.
    const timer = window.setTimeout(() => setShowPushWelcome(true), 5600);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, user?.id, pushConfigured, pushEnabled]);

  useEffect(() => {
    void loadNotifications();
    if (!isAuthenticated) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadNotifications();
    }, 20000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void loadNotifications();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isAuthenticated, loadNotifications]);

  const markAsRead = async (id: string) => {
    const item = notifications.find((entry) => entry.id === id);
    if (item?.isRead) return;
    setNotifications((current) => current.map((entry) => entry.id === id ? { ...entry, isRead: true } : entry));
    try {
      await apiClient.post('/notifications/' + encodeURIComponent(id) + '/read', {});
    } catch (error) {
      setNotifications((current) => current.map((entry) => entry.id === id ? { ...entry, isRead: false } : entry));
      console.warn('Could not mark notification as read:', error);
    }
  };

  const handleOpenNotification = async (item: AppNotification) => {
    await markAsRead(item.id);
    setIsOpen(false);
    onSelectTab(notificationDestination(item, Boolean(isAdmin)));
  };

  // A push notification tap carries the notification ID. Once the private
  // inbox is loaded, route directly to its relevant section and mark it read.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const notificationId = params.get('notificationId');
    if (params.get('eom-open-notifications') !== '1' || !isAuthenticated) return;

    setIsOpen(true);
    window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    void loadNotifications().then((items) => {
      if (!notificationId) return;
      const target = items.find((entry) => entry.id === notificationId);
      if (target) void handleOpenNotification(target);
    });
  }, [isAuthenticated, loadNotifications, handleOpenNotification]);

  const markAllAsRead = async () => {
    const previous = notifications;
    setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
    try {
      await apiClient.post('/notifications/read-all', {});
    } catch (error) {
      setNotifications(previous);
      console.warn('Could not mark all notifications as read:', error);
    }
  };

  const enablePush = async () => {
    if (!isAuthenticated || !user || isUpdatingPush) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setNotice('This browser does not support background notifications.');
      return;
    }
    if (!pushConfigured || !pushPublicKey) {
      setNotice('Background notifications are not configured on this deployment yet.');
      return;
    }

    setIsUpdatingPush(true);
    setNotice('');
    setIsOpen(false);
    setShowPushWelcome(false);
    window.dispatchEvent(new CustomEvent('eom:push-permission-prompt', { detail: { active: true } }));

    try {
      // IMPORTANT: request permission synchronously in the original click
      // handler, before any fetch/await. Android Chrome may reject requests
      // made after an asynchronous network call loses transient user activation.
      const permissionRequest: Promise<NotificationPermission> =
        Notification.permission === 'granted'
          ? Promise.resolve('granted')
          : Notification.permission === 'denied'
            ? Promise.resolve('denied')
            : Notification.requestPermission();

      const permission = await permissionRequest;
      if (permission !== 'granted') {
        throw new Error(permission === 'denied'
          ? 'Notifications are blocked in browser settings. Open Site settings → Notifications and allow them, then return here.'
          : 'Please allow notifications to enable background alerts.');
      }

      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidPublicKey(pushPublicKey)
        });
      }

      await apiClient.post('/notifications/subscribe', { subscription: subscription.toJSON() });
      setPushEnabled(true);
      setPushConfigured(true);
      setNotice('Background notifications are enabled for this account on this device.');
      window.localStorage.removeItem('eom-push-welcome-dismissed:' + user.id);
    } catch (error: any) {
      setNotice(error?.message || 'Could not enable background notifications.');
    } finally {
      setIsUpdatingPush(false);
      window.dispatchEvent(new CustomEvent('eom:push-permission-prompt', { detail: { active: false } }));
    }
  };

  const disablePush = async () => {
    if (isUpdatingPush) return;
    setIsUpdatingPush(true);
    setNotice('');
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription?.endpoint) {
        await apiClient.post('/notifications/unsubscribe', { endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setPushEnabled(false);
      setNotice('Background notifications are disabled on this device.');
    } catch (error: any) {
      setNotice(error?.message || 'Could not disable notifications.');
    } finally {
      setIsUpdatingPush(false);
    }
  };

  if (!isAuthenticated || !user) return null;

  return (
    <>
    <div className="relative">
      <button
        type="button"
        onClick={() => { setIsOpen((current) => !current); if (!isOpen) void loadNotifications(); }}
        className="w-9 h-9 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 text-slate-300 flex items-center justify-center transition-colors cursor-pointer relative"
        title="Notifications"
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={isOpen}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center border border-[#0E1420]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <button type="button" aria-label="Close notifications" onClick={() => setIsOpen(false)} className="fixed inset-0 z-40 cursor-default" />
          <div className="absolute right-0 top-12 z-50 w-[min(92vw,390px)] overflow-hidden rounded-2xl border border-slate-700 bg-[#0d1420] shadow-2xl shadow-black/50">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-black text-white">Notifications</h3>
                <p className="mt-0.5 text-[10px] text-slate-400">{unreadCount} unread · private to this account</p>
              </div>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button type="button" onClick={() => void markAllAsRead()} className="rounded-lg px-2 py-1.5 text-[10px] font-bold text-indigo-300 hover:bg-indigo-500/10" title="Mark all as read">
                    <CheckCheck className="inline h-3.5 w-3.5 mr-1" />Read all
                  </button>
                )}
                <button type="button" onClick={() => setIsOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[min(60vh,480px)] overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <MessageSquare className="mx-auto h-8 w-8 text-slate-600" />
                  <p className="mt-3 text-xs font-bold text-slate-300">You're all caught up</p>
                  <p className="mt-1 text-[11px] text-slate-500">Important account, listing and order updates will appear here.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {notifications.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => void handleOpenNotification(item)}
                      className={`flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-800/60 ${item.isRead ? 'bg-transparent' : 'bg-indigo-500/[0.07]'}`}
                    >
                      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${item.isRead ? 'bg-slate-700' : 'bg-sky-400'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-slate-100">{item.title}</span>
                        <span className="mt-1 block whitespace-normal text-[11px] leading-relaxed text-slate-400">{item.message}</span>
                        <span className="mt-1.5 block text-[9px] font-semibold text-slate-600">{relativeTime(item.createdAt)}</span>
                      </span>
                      <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-600" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-slate-800 bg-slate-950/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300">
                  <Settings2 className="h-3.5 w-3.5" /> Background alerts
                </span>
                {pushEnabled ? (
                  <button type="button" onClick={() => void disablePush()} disabled={isUpdatingPush} className="rounded-lg border border-emerald-500/30 px-2.5 py-1.5 text-[10px] font-bold text-emerald-300 disabled:opacity-50">
                    {isUpdatingPush ? 'Updating…' : 'Enabled · Turn off'}
                  </button>
                ) : (
                  <button type="button" onClick={() => void enablePush()} disabled={isUpdatingPush || !pushConfigured} className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-indigo-500 disabled:opacity-50">
                    {isUpdatingPush ? 'Enabling…' : 'Enable notifications'}
                  </button>
                )}
              </div>
              {!pushConfigured && <p className="mt-2 text-[10px] text-amber-300">Background alerts are not configured on this deployment yet.</p>}
              {notice && <p className="mt-2 text-[10px] leading-relaxed text-slate-400">{notice}</p>}
            </div>
          </div>
        </>
      )}
    </div>

    {showPushWelcome && !pushEnabled && (
      <div className="fixed inset-x-4 bottom-28 z-[80] mx-auto max-w-sm rounded-2xl border border-indigo-400/30 bg-[#101827]/[.98] p-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
            <Bell className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-black text-white">Stay updated with EOM</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Receive private order, payment and account updates even when this website is not open.
            </p>
          </div>
          <button type="button" aria-label="Dismiss notification setup" onClick={() => {
            setShowPushWelcome(false);
            window.localStorage.setItem('eom-push-welcome-dismissed:' + user.id, '1');
          }} className="rounded-lg p-1 text-slate-500 hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={() => void enablePush()} disabled={isUpdatingPush} className="flex-1 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-black text-white transition-colors hover:bg-indigo-500 disabled:opacity-50">
            {isUpdatingPush ? 'Enabling…' : 'Enable notifications'}
          </button>
          <button type="button" onClick={() => {
            setShowPushWelcome(false);
            window.localStorage.setItem('eom-push-welcome-dismissed:' + user.id, '1');
          }} className="rounded-xl border border-slate-700 px-3 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800">
            Not now
          </button>
        </div>
      </div>
    )}
    </>
  );
};
