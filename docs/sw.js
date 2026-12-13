// Lets the page open without signal: show the saved copy, refresh it in the background.
const CACHE = 'shell-v1';
const SHELL = ['./', 'style.css', 'app.js', 'text.js', 'core.js', 'store.js', 'login.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png'];
const URLS = new Set(SHELL.map(p => new URL(p, self.registration.scope).href));

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(p => new Request(p, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// All files or none, so a new page never meets old rules halfway through an update.
// Waits a moment so the page being opened gets all its files from the same set.
async function refresh() {
  await new Promise(done => setTimeout(done, 3000));
  const all = await Promise.all(SHELL.map(async p => [p, await fetch(p, { cache: 'no-cache' })]));
  if (!all.every(([, res]) => res.ok)) return;
  const cache = await caches.open(CACHE);
  await Promise.all(all.map(([p, res]) => cache.put(p, res)));
}

self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== 'GET' || !URLS.has(url)) return;
  if (e.request.mode === 'navigate') e.waitUntil(refresh().catch(() => {}));
  e.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(url);
    return saved ?? fetch(e.request);
  }));
});
