// Service Worker for /practice/ only (its scope is the folder it's served from).
// - Simulator binaries (/practice/sim/bin/*-vN.*): cache first. They never
//   change under the same name, so repeat visits load them with no network.
// - Everything else under /practice/ (pages, sim.js, worker.js, ...): network
//   first, falling back to the cache when offline.
//
// To ship a new simulator build: bump SIM_VERSION here and in sim/sim.js.
// The changed file installs a new worker, which caches the new binaries;
// on activate it deletes every older practice-* cache.
const SIM_VERSION = 'v1';
const BIN_CACHE = `practice-sim-${SIM_VERSION}`;
const PAGE_CACHE = 'practice-pages';
const SCOPE = new URL(self.registration.scope).pathname; // "/practice/"
const BIN = new URL('sim/bin/', self.registration.scope).pathname;
const BIN_FILES = ['ivlpp', 'ivl', 'vvp']
  .flatMap(n => [`${n}-${SIM_VERSION}.wasm`, `${n}-${SIM_VERSION}.mjs`])
  .concat(`manifest-${SIM_VERSION}.json`)
  .map(f => BIN + f);

self.addEventListener('install', event => {
  // On a first visit the page is already downloading these; with the
  // long-lived Cache-Control headers this is served from the HTTP cache.
  event.waitUntil(caches.open(BIN_CACHE).then(c => c.addAll(BIN_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('practice-') && key !== BIN_CACHE && key !== PAGE_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Only /practice/ files. Pages here also load site-wide files (favicon,
  // fonts, /_astro/ CSS): leave those to the browser and Netlify's caching.
  if (url.origin !== location.origin || !url.pathname.startsWith(SCOPE)) return;

  if (url.pathname.startsWith(BIN)) {
    event.respondWith((async () => {
      const cache = await caches.open(BIN_CACHE);
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) cache.put(request, res.clone());
      return res;
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      const res = await fetch(request);
      if (res.ok) (await caches.open(PAGE_CACHE)).put(request, res.clone());
      return res;
    } catch (err) {
      const hit = await caches.match(request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
