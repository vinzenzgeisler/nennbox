/*
 * NENNBOX service worker: caches the app shell only (hashed build assets, icons and the
 * offline page). It never stores API answers, documents, exports or any personal data,
 * and it never answers navigations from a cache: pages always come from the network and
 * only a failed connection falls back to /offline.html.
 *
 * __NENNBOX_BUILD__ is replaced with the build version when the app is built
 * (packages/app/vite.config.ts); the cache name carries it, old caches are deleted on activation.
 */
'use strict';

const VERSION = '__NENNBOX_BUILD__';
const CACHE_PREFIX = 'nennbox-shell-';
const CACHE_NAME = CACHE_PREFIX + VERSION;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon.svg',
];
// Only fingerprinted build output and brand icons are shell assets.
const SHELL_ASSET_PREFIXES = ['/assets/', '/icons/'];
// Never cacheable, even if a path ever moved under a shell prefix (defence in depth).
const NEVER_CACHE_PREFIXES = [
  '/admin',
  '/public',
  '/runtime',
  '/health',
  '/webhooks',
  '/auth',
  '/api',
  '/documents',
  '/exports',
  '/uploads',
];

function pathMatches(pathname, prefix) {
  return (
    pathname === prefix ||
    pathname.startsWith(prefix.endsWith('/') ? prefix : prefix + '/')
  );
}

/** True only for same-origin GET requests of the app shell without credentials or query. */
function shouldCacheRequest(request, origin) {
  if (request.method !== 'GET') return false;
  if (
    request.headers &&
    (request.headers.get('authorization') || request.headers.get('range'))
  )
    return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  if (url.origin !== origin || url.search !== '') return false;
  if (NEVER_CACHE_PREFIXES.some((prefix) => pathMatches(url.pathname, prefix)))
    return false;
  return SHELL_ASSET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

/** Only complete, same-origin, shared-cacheable answers may be stored. */
function shouldStoreResponse(response) {
  if (!response || response.status !== 200 || response.type !== 'basic')
    return false;
  const control = (response.headers.get('cache-control') || '').toLowerCase();
  if (/(no-store|private)/.test(control)) return false;
  const vary = (response.headers.get('vary') || '').toLowerCase();
  if (/(cookie|authorization|\*)/.test(vary)) return false;
  // The web server answers unknown paths with index.html; that is never a shell asset.
  if (
    (response.headers.get('content-type') || '')
      .toLowerCase()
      .startsWith('text/html')
  )
    return false;
  return !response.headers.get('set-cookie');
}

self.nennboxCachePolicy = {
  shouldCacheRequest,
  shouldStoreResponse,
  CACHE_NAME,
  CACHE_PREFIX,
};

self.addEventListener('install', (event) => {
  // No skipWaiting here: a new version waits until the person chooses "Neu laden".
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(
          PRECACHE.map((url) => new Request(url, { cache: 'reload' })),
        ),
      ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') {
    // Network first, nothing stored; the offline page only replaces a failed connection.
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .open(CACHE_NAME)
          .then((cache) => cache.match(OFFLINE_URL))
          .then(
            (offline) =>
              offline ||
              new Response('Keine Verbindung', {
                status: 503,
                headers: { 'content-type': 'text/plain; charset=utf-8' },
              }),
          ),
      ),
    );
    return;
  }
  if (!shouldCacheRequest(request, self.location.origin)) return;
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (shouldStoreResponse(response))
              void cache.put(request, response.clone());
            return response;
          }),
      ),
    ),
  );
});
