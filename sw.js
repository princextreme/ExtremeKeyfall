// Offline support: cache the app so it works without internet after the first visit.
const CACHE = 'keyfall-v5';
const V = '?v=4';
const FILES = ['./', 'index.html', 'css/style.css?v=4', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  ...['app', 'music', 'songs', 'audio', 'pitch', 'input', 'store', 'player', 'views', 'keyboard', 'hands'].map((f) => `js/${f}.js${V}`)];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // network first (revalidated, so updates arrive at once); cache when offline
  const sameOrigin = new URL(e.request.url).origin === location.origin;
  const req = sameOrigin ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request);
  e.respondWith(req.then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
