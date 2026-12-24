/* Service worker: офлайн-режим.
   - data.json: network-first (новые данные из книги попадают в приложение), кэш — офлайн-фолбэк
   - остальные ассеты: cache-first */
const CACHE = 'kontakty-v2';
const ASSETS = [
  'index.html', 'app.js', 'style.css', 'manifest.json',
  'icon-192.png', 'icon-512.png', 'favicon.png', 'data.json'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks =>
      Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const isData = url.pathname.endsWith('data.json');

  if (isData) {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put('data.json', clone));
        }
        return res;
      }).catch(() => caches.match('data.json'))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(e.request).then(res => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return res;
      });
    }).catch(() => caches.match('index.html'))
  );
});
