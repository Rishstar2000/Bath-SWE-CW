// Scran service worker: push notifications, plus a network-first cache of the app shell (D5).
const SHELL = 'scran-shell-v1';
// The barcode and receipt readers live under /vendor/<package>-<version>/, so a file there never
// changes: once fetched it is served from this cache, offline too. Old versions are dropped on activate.
const VENDOR = 'scran-vendor-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      // Keep only the reader files the current app asks for (any older version folders go).
      const c = await caches.open(VENDOR);
      const keys = await c.keys();
      const versions = new Map();
      for (const k of keys) {
        const m = new URL(k.url).pathname.match(/^\/vendor\/([a-z]+)-([^/]+)\//);
        if (m) versions.set(m[1], [...(versions.get(m[1]) || []), { k, v: m[2] }]);
      }
      for (const list of versions.values()) {
        const newest = list.map((x) => x.v).sort().at(-1);
        await Promise.all(list.filter((x) => x.v !== newest).map((x) => c.delete(x.k)));
      }
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/vendor/')) {
    event.respondWith(
      caches.open(VENDOR).then((c) =>
        c.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) c.put(req, res.clone());
              return res;
            }),
        ),
      ),
    );
    return;
  }
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req.mode === 'navigate' ? '/' : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req.mode === 'navigate' ? '/' : req).then((r) => r || caches.match('/'))),
  );
});

self.addEventListener('push', (event) => {
  let data = { title: 'Scran', body: '', url: '/' };
  try {
    data = { ...data, ...event.data.json() };
  } catch {}
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, data: { url: data.url }, icon: '/icon-192.png', badge: '/icon-192.png' }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => {
      for (const c of list) if ('focus' in c) { c.navigate(url); return c.focus(); }
      return self.clients.openWindow(url);
    }),
  );
});
