// Shows landing alerts, also when the page is closed.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  const m = e.data?.json() ?? { title: 'Flight update' };
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, icon: '/icon.png', tag: m.tag, renotify: Boolean(m.tag), data: { url: m.url ?? '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url ?? '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async open => {
    const page = open[0];
    if (page) { await page.focus(); return page.navigate(url).catch(() => {}); }
    return self.clients.openWindow(url);
  }));
});
