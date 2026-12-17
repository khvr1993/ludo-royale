// Ludo Royale service worker — full offline play after first visit.
// Strategy: precache the app shell; same-origin GET is cache-first with a
// background revalidate; navigations fall back to the cached index.html.

const CACHE_NAME = 'ludo-royale-v10';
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
  './images/champions/superman.jpg',
  './images/champions/batman.jpg',
  './images/champions/wonderwoman.jpg',
  './images/champions/flash.jpg',
  './images/champions/aquaman.jpg',
  './images/champions/ironman.jpg',
  './images/champions/spiderman.jpg',
  './images/champions/thor.jpg',
  './images/champions/hulk.jpg',
  './images/champions/captain.jpg',
  './images/champions/wolverine.jpg',
  './images/champions/cyclops.jpg',
  './images/champions/storm.jpg',
  './images/champions/naruto.jpg',
  './images/champions/sasuke.jpg',
  './images/champions/kakashi.jpg',
  './images/champions/goku.jpg',
  './images/champions/vegeta.jpg',
  './images/champions/ben10.jpg',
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

  // Navigations: serve the cached shell instantly and refresh it in the
  // background; fall back to the network, then to the cached index.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(INDEX_URL, { ignoreSearch: true });
      const refresh = async () => {
        try {
          const response = await fetch(request);
          if (response && response.ok && response.type === 'basic') {
            await cache.put(INDEX_URL, response.clone());
          }
          return response;
        } catch {
          return null;
        }
      };
      if (cached) {
        refresh();
        return cached;
      }
      const fresh = await refresh();
      return fresh || offlineResponse();
    })());
    return;
  }

  // Static assets: cache-first with background revalidate.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    const revalidate = async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return null;
      }
    };
    if (cached) {
      revalidate();
      return cached;
    }
    const fresh = await revalidate();
    return fresh || offlineResponse();
  })());
});
