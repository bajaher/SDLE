/* SDLE Practice Simulation — service worker (offline support) */
const CORE_CACHE = 'sdle-core-v1';
const IMG_CACHE = 'sdle-img-v1';
const CORE = ['./', './index.html', './style.css', './script.js', './questions.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE_CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => ![CORE_CACHE, IMG_CACHE].includes(k)).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // question images: cache-first, populate on demand
  if (url.pathname.includes('/img/')){
    e.respondWith(caches.open(IMG_CACHE).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  // core: cache-first with network fallback
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
