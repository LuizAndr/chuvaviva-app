const CACHE_NAME = 'olhonacheia-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['./manifest.json']))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = req.url;

  // Network-first for HTML navigation & live telemetry/map tiles so updates never break hashed assets
  if (
    req.mode === 'navigate' ||
    url.includes('open-meteo.com') ||
    url.includes('rainviewer.com') ||
    url.includes('openstreetmap.org') ||
    url.includes('arcgisonline.com')
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && req.method === 'GET' && req.mode === 'navigate') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  event.respondWith(caches.match(req).then((res) => res || fetch(req)));
});

// Tocar na notificação de alagamento abre (ou traz para frente) o app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      if (wins.length) return wins[0].focus();
      return self.clients.openWindow(self.registration.scope);
    })
  );
});
