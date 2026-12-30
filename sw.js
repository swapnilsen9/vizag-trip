// Set by lock.mjs from the version of the trip data. Raise it whenever any file changes.
const VERSION = '1.3.0';
const PREFIX = 'vizag-trip-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './',
  'styles.css',
  'trip.js',
  'app.js',
  'manifest.webmanifest',
  'icons/guide-192.png',
  'icons/guide-512.png',
  'icons/guide-touch.png'
];

// The recordings are large, so an update downloads them only when they changed.
const VOICE = 'voice.bin?v=f5c660717c';

self.addEventListener('install', event => {
  // cache: 'reload' skips the browser's own cache, so a new version is really new.
  event.waitUntil(
    caches.open(CACHE).then(async c => {
      const kept = await caches.match(VOICE);
      if (kept) await c.put(VOICE, kept);
      await c.addAll(FILES.concat(kept ? [] : VOICE).map(f => new Request(f, { cache: 'reload' })));
    })
  );
});

self.addEventListener('activate', event => {
  // Only this app's caches: other sites can share the same web address.
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data === 'update-now') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  const wanted = req.mode === 'navigate' ? './' : req;
  event.respondWith(
    caches.open(CACHE)
      .then(c => c.match(wanted, { ignoreSearch: true }))
      .then(hit => hit || fetch(req))
  );
});
