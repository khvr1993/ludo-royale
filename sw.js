// Ludo Royale service worker — full offline play after first visit.
// Strategy: precache the app shell; same-origin GET is cache-first with no
// per-request background revalidation; navigations fall back to the cached
// index.html. Updates arrive via the versioned cache name below.

const CACHE_NAME = 'ludo-royale-v11';
const INDEX_URL = './index.html';

const PRECACHE = [
  './',
  './index.html',
  './css/style.css',
  './js/main.js',
  './js/board-data.js',
  './js/engine.js',
  './js/ai.js',
  './js/render.js',
  './js/dice.js',
  './js/audio.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './images/champions/ember.jpg',
  './images/champions/jade.jpg',
  './images/champions/solar.jpg',
  './images/champions/frost.jpg',
];

const OFFLINE_BODY = '<!doctype html><meta charset="utf-8"><title>Ludo Royale</title><p>Offline — reopen Ludo Royale once you are back online.</p>';

function offlineResponse() {
  return new Response(OFFLINE_BODY, {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

// The page shows an "Update available" button once a new worker is waiting;
// clicking it asks that worker to take over so the page can reload fresh.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Only same-origin GET requests are ever cached or handled.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations and static assets: cache-first, served directly from cache
  // on a hit (no background revalidation, no cache rewrite). On a miss, fetch
  // from the network and cache successful same-origin basic ok responses.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (request.mode === 'navigate') {
      const cached = await cache.match(request, { ignoreSearch: true })
        || await cache.match(INDEX_URL, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          await cache.put(INDEX_URL, response.clone());
        }
        return response || offlineResponse();
      } catch {
        const fallback = await cache.match(INDEX_URL, { ignoreSearch: true });
        return fallback || offlineResponse();
      }
    }
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        await cache.put(request, response.clone());
      }
      return response || offlineResponse();
    } catch {
      return offlineResponse();
    }
  })());
});
