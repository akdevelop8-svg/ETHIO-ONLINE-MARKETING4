self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'Ethio Online Market', body: event.data ? event.data.text() : '' };
  }

  const title = typeof payload.title === 'string' ? payload.title : 'Ethio Online Market';
  const options = {
    body: typeof payload.body === 'string' ? payload.body : 'You have a new EOM message.',
    icon: '/logo.jpg',
    badge: '/logo.jpg',
    tag: typeof payload.tag === 'string' ? payload.tag : 'eom-notification',
    renotify: true,
    data: {
      url: typeof payload.url === 'string' && payload.url.startsWith('/')
        ? payload.url
        : '/?eom-open-notifications=1',
      notificationId: payload.notificationId || null
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = event.notification?.data?.url || '/?eom-open-notifications=1';
  const target = new URL(path, self.location.origin).href;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      const navigated = await client.navigate(target);
      return (navigated || client).focus();
    }
    return self.clients.openWindow(target);
  })());
});
