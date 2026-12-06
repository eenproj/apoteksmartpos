/* APOTEK · SMART POS Service Worker
 * Strategi Caching: CACHE FIRST untuk aset statis agar shell aplikasi terbuka instan & tetap
 * tersedia saat offline, dengan pembaruan cache otomatis di latar belakang saat online serta
 * fallback ke offline.html untuk permintaan navigasi yang gagal di jaringan.
 *
 * Keamanan Data: Permintaan API backend Google Apps Script (/exec, /api, ?token=) dan metode
 * non-GET (POST mutasi/login/transaksi) SELALU dilewatkan langsung ke jaringan (Network-Only)
 * dan tidak pernah disimpan di Cache Storage.
 */
const CACHE_VERSION = 'apotek-static-v1.5.0';
const STATIC_CACHE = CACHE_VERSION;

const STATIC_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './pwa-config.js',
  './api-bridge.js',
  './pwa-runtime.js',
  './icon.svg',
  './apple-touch-icon.png',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    await Promise.all(
      STATIC_ASSETS.map(async (asset) => {
        try {
          const req = new Request(asset, { cache: 'reload' });
          const res = await fetch(req);
          if (res && res.ok) {
            await cache.put(asset, res.clone());
          }
        } catch (_) {
          // Abaikan kegagalan sementara per aset agar instalasi SW tidak macet
        }
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('apotek-') && key !== STATIC_CACHE)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

function isBypassRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (
    url.pathname.endsWith('/api') ||
    url.pathname.endsWith('/exec') ||
    url.searchParams.has('token')
  ) {
    return true;
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Bypass API / cross-origin / mutasi non-GET
  if (isBypassRequest(request, url)) return;

  // Navigasi dokumen: Cache First dengan fallback offline.html & update background
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      const cached =
        (await cache.match(request, { ignoreSearch: true })) ||
        (await cache.match('./index.html'));

      if (cached) {
        event.waitUntil(
          fetch(request)
            .then((fresh) => {
              if (fresh && fresh.ok) {
                return cache.put('./index.html', fresh.clone());
              }
            })
            .catch(() => {})
        );
        return cached;
      }

      try {
        const networkRes = await fetch(request);
        if (networkRes && networkRes.ok) {
          await cache.put('./index.html', networkRes.clone());
        }
        return networkRes;
      } catch (_) {
        return (await cache.match('./offline.html')) || Response.error();
      }
    })());
    return;
  }

  // Aset statis (CSS, JS, Ikon, Manifest, Font lokal): Strategi CACHE FIRST
  event.respondWith((async () => {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }

    try {
      const networkRes = await fetch(request);
      if (networkRes && networkRes.ok && networkRes.type === 'basic') {
        await cache.put(request, networkRes.clone());
      }
      return networkRes;
    } catch (error) {
      if (request.destination === 'document') {
        const offlinePage = await cache.match('./offline.html');
        if (offlinePage) return offlinePage;
      }
      throw error;
    }
  })());
});
