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
// Tells the open pages when there is something new.
async function refresh() {
  const cache = await caches.open(CACHE);
  const get = async tail => {
    const all = await Promise.all(SHELL.map(async p => {
      const res = await fetch(p + tail, { cache: 'no-cache' });
      return res.ok && { p, type: res.headers.get('content-type') ?? '', body: await res.arrayBuffer() };
    }));
    return all.every(Boolean) ? all : [];
  };
  const isNew = async f => {
    const old = new Uint8Array(await (await cache.match(f.p))?.arrayBuffer() ?? 0), now = new Uint8Array(f.body);
    return old.length !== now.length || old.some((byte, i) => byte !== now[i]);
  };
  const changed = async files => (await Promise.all(files.map(isNew))).some(Boolean);
  if (!(await changed(await get('')))) return;
  // The web host can serve old copies of single files for a while. A fresh address gets past that,
  // so all files come from the same version.
  const files = await get('?' + Date.now());
  if (!(await changed(files))) return;
  await Promise.all(files.map(f => cache.put(f.p, new Response(f.body, { headers: { 'content-type': f.type } }))));
  for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) page.postMessage('new-version');
}

// The page asks now and then, also when it has been open for days.
self.addEventListener('message', e => { if (e.data === 'check') e.waitUntil(refresh().catch(() => {})); });

self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== 'GET' || !URLS.has(url)) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(url);
    return saved ?? fetch(e.request);
  }));
});
