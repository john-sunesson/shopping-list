// Lets the page open without signal: show the saved copy, refresh it in the background.
const CACHE = 'shell-v1';
const SHELL = ['./', 'style.css', 'app.js', 'text.js', 'core.js', 'store.js', 'login.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png'];
const URLS = new Set(SHELL.map(p => new URL(p, self.registration.scope).href));

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(p => new Request(p, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== 'GET' || !URLS.has(url)) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(url);
    const fresh = fetch(url, { cache: 'no-cache' }).then(res => { if (res.ok) return cache.put(url, res.clone()).then(() => res); return res; });
    if (!saved) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return saved;
  }));
});
