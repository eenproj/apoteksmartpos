/* APOTEK · SMART POS Service Worker
 * Strategi Caching:
 * - Aset statis shell (CSS, JS, Ikon, Manifest, Font lokal): CACHE FIRST agar shell aplikasi
 *   terbuka instan & tersedia saat offline.
 * - Endpoint katalog inventori frekuensi tinggi (GET read-only tanpa token/Authorization):
 *   STALE-WHILE-REVALIDATE (apotek-inventory-catalog-swr-v1) dengan batas jumlah & masa berlaku
 *   agar daftar produk/stok tampil instan sekaligus diperbarui otomatis di latar belakang.
 * - Navigasi dokumen: Cache First + background update dengan fallback ke offline.html.
 *
 * Keamanan Data: Permintaan non-GET (POST mutasi/login/transaksi), permintaan bertoken
 * (?token=, ?accessToken=, ?refreshToken=, header Authorization), dan endpoint API selain
 * katalog read-only yang diizinkan SELALU dilewatkan langsung ke jaringan (Network-Only).
 */
const CACHE_VERSION = 'apotek-static-v1.6.0';
const STATIC_CACHE = CACHE_VERSION;
const INVENTORY_CATALOG_CACHE = 'apotek-inventory-catalog-swr-v1';
const INVENTORY_CATALOG_MAX_ENTRIES = 60;
const INVENTORY_CATALOG_MAX_AGE_MS = 15 * 60 * 1000; // 15 menit
const SW_CACHED_AT_HEADER = 'x-apotek-sw-cached-at';

const INVENTORY_REST_PATH_RE =
  /\/api\/(inventory|products|catalog|batches|stock|master|kategori|satuan|rak|supplier)(\/|\?|$)/i;
const INVENTORY_GAS_ACTION_RE =
  /^(getInventory|getInventoryPage|getInventoryControlAnalysis|getBootstrapProducts|getBootstrapProductsPage|getBootstrapMaster|getMasterHydrationBundle|getProductSearch|getProductDetail|getProductBatches|getBarcodeProductFast|getStockCard|getStockCardPage|getStockMutationSummary|getStockHistory|getSoldProductIds)$/i;
const CATALOG_JSON_PATH_RE = /\/(catalog|inventory|products|master)[^/]*\.json(\?.*)?$/i;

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

const ACTIVE_CACHES = new Set([STATIC_CACHE, INVENTORY_CATALOG_CACHE]);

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
        .filter((key) => key.startsWith('apotek-') && !ACTIVE_CACHES.has(key))
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

function hasSensitiveAuth(request, url) {
  if (
    url.searchParams.has('token') ||
    url.searchParams.has('accessToken') ||
    url.searchParams.has('refreshToken')
  ) {
    return true;
  }
  if (request.headers && request.headers.get('authorization')) {
    return true;
  }
  return false;
}

function isInventoryCatalogRequest(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (hasSensitiveAuth(request, url)) return false;

  if (INVENTORY_REST_PATH_RE.test(url.pathname)) {
    return true;
  }
  if (CATALOG_JSON_PATH_RE.test(url.pathname + url.search)) {
    return true;
  }
  const action = (url.searchParams.get('action') || url.searchParams.get('method') || '').trim();
  if (action && INVENTORY_GAS_ACTION_RE.test(action)) {
    return true;
  }
  return false;
}

function isBypassRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (hasSensitiveAuth(request, url)) return true;
  if (url.pathname.endsWith('/api') || url.pathname.endsWith('/exec')) {
    return true;
  }
  return false;
}

function isCatalogResponseFresh(cachedResponse) {
  if (!cachedResponse) return false;
  const cachedAtRaw = cachedResponse.headers.get(SW_CACHED_AT_HEADER);
  if (!cachedAtRaw) return true;
  const cachedAt = Number(cachedAtRaw);
  if (!Number.isFinite(cachedAt) || cachedAt <= 0) return true;
  return Date.now() - cachedAt <= INVENTORY_CATALOG_MAX_AGE_MS;
}

async function stampResponseForCache(response) {
  try {
    const headers = new Headers(response.headers);
    headers.set(SW_CACHED_AT_HEADER, String(Date.now()));
    const body = await response.clone().arrayBuffer();
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (_) {
    return response.clone();
  }
}

async function trimCatalogCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= INVENTORY_CATALOG_MAX_ENTRIES) return;
    const overflow = keys.length - INVENTORY_CATALOG_MAX_ENTRIES;
    for (let i = 0; i < overflow; i += 1) {
      await cache.delete(keys[i]);
    }
  } catch (_) {
    // Abaikan kegagalan pembersihan cache opsional
  }
}

async function staleWhileRevalidateCatalog(event, request) {
  const cache = await caches.open(INVENTORY_CATALOG_CACHE);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then(async (networkRes) => {
      if (networkRes && networkRes.status === 200 && networkRes.type === 'basic') {
        const stamped = await stampResponseForCache(networkRes);
        await cache.put(request, stamped);
        await trimCatalogCache(cache);
      }
      return networkRes;
    })
    .catch(() => null);

  if (cached && isCatalogResponseFresh(cached)) {
    event.waitUntil(networkPromise);
    return cached;
  }

  const fresh = await networkPromise;
  if (fresh) {
    return fresh;
  }
  if (cached) {
    // Fallback ke salinan cache terakhir saat jaringan mati / lemah
    return cached;
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Katalog inventori frekuensi tinggi: Strategi STALE-WHILE-REVALIDATE (aman, read-only, tanpa token)
  if (isInventoryCatalogRequest(request, url)) {
    event.respondWith(staleWhileRevalidateCatalog(event, request));
    return;
  }

  // Bypass API / cross-origin / bertoken / mutasi non-GET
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
