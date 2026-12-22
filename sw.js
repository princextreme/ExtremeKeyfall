// Offline support: cache the app so it works without internet after the first visit.
const CACHE = 'keyfall-v3';
const FILES = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/app.js', 'js/music.js', 'js/songs.js', 'js/audio.js', 'js/pitch.js', 'js/input.js', 'js/store.js', 'js/player.js', 'js/views.js', 'js/keyboard.js', 'js/hands.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // network first (revalidated, so updates arrive at once); cache when offline
  const sameOrigin = new URL(e.request.url).origin === location.origin;
  const req = sameOrigin ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request);
  e.respondWith(req.then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
