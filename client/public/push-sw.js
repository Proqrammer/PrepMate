/*
 * Notifications that arrive while PrepMate is closed. A worker of its own (scope /push/), so that it also runs
 * where there is no offline worker (sw.js) and never touches the offline data.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data.json() ?? {};
  } catch {
    // An unreadable message still has to show something.
  }
  const { title = 'PrepMate', body = '', url = '/dashboard', tag = 'prepmate-reminder' } = message;
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: '/icons/icon-192.png', badge: '/icons/badge-72.png', data: { url } }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/dashboard', self.location.origin);
  if (target.origin === self.location.origin) event.waitUntil(self.clients.openWindow(target.href));
});
