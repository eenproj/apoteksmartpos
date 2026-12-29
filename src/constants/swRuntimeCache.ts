export const INVENTORY_CATALOG_SWR_CACHE = 'apotek-inventory-catalog-swr';
export const INVENTORY_GAS_CATALOG_SWR_CACHE = 'apotek-inventory-gas-catalog-swr';
export const CATALOG_JSON_SWR_CACHE = 'apotek-catalog-json-swr';
export const STANDALONE_SW_INVENTORY_CACHE = 'apotek-inventory-catalog-swr-v1';

export const INVENTORY_CATALOG_SWR_MAX_ENTRIES = 80;
export const INVENTORY_CATALOG_SWR_MAX_AGE_SECONDS = 60 * 15; // 15 minutes

export const INVENTORY_GAS_CATALOG_SWR_MAX_ENTRIES = 60;
export const INVENTORY_GAS_CATALOG_SWR_MAX_AGE_SECONDS = 60 * 10; // 10 minutes

export const CATALOG_JSON_SWR_MAX_ENTRIES = 20;
export const CATALOG_JSON_SWR_MAX_AGE_SECONDS = 60 * 30; // 30 minutes

export const INVENTORY_REST_PATH_PATTERN =
  /\/api\/(inventory|products|catalog|batches|stock|master|kategori|satuan|rak|supplier)(\/|\?|$)/i;

export const INVENTORY_GAS_CATALOG_ACTIONS = [
  'getInventory',
  'getInventoryPage',
  'getInventoryControlAnalysis',
  'getBootstrapProducts',
  'getBootstrapProductsPage',
  'getBootstrapMaster',
  'getMasterHydrationBundle',
  'getProductSearch',
  'getProductDetail',
  'getProductBatches',
  'getBarcodeProductFast',
  'getStockCard',
  'getStockCardPage',
  'getStockMutationSummary',
  'getStockHistory',
  'getSoldProductIds',
] as const;

export const INVENTORY_GAS_CATALOG_ACTION_PATTERN = new RegExp(
  `^(${INVENTORY_GAS_CATALOG_ACTIONS.join('|')})$`,
  'i',
);

export const CATALOG_JSON_PATH_PATTERN = /\/(catalog|inventory|products|master)[^/]*\.json(\?.*)?$/i;

export const INVENTORY_SWR_CACHE_NAMES = [
  INVENTORY_CATALOG_SWR_CACHE,
  INVENTORY_GAS_CATALOG_SWR_CACHE,
  CATALOG_JSON_SWR_CACHE,
  STANDALONE_SW_INVENTORY_CACHE,
] as const;

export interface SwRuntimeCacheRuleSummary {
  id: string;
  cacheName: string;
  label: string;
  strategy: 'StaleWhileRevalidate' | 'CacheFirst';
  maxEntries: number;
  maxAgeMinutes: number;
  matchHint: string;
}

export const SW_RUNTIME_CACHE_RULES_SUMMARY: SwRuntimeCacheRuleSummary[] = [
  {
    id: 'inventory-rest',
    cacheName: INVENTORY_CATALOG_SWR_CACHE,
    label: 'Katalog Inventori REST API',
    strategy: 'StaleWhileRevalidate',
    maxEntries: INVENTORY_CATALOG_SWR_MAX_ENTRIES,
    maxAgeMinutes: Math.round(INVENTORY_CATALOG_SWR_MAX_AGE_SECONDS / 60),
    matchHint: 'GET /api/inventory, products, catalog, batches, stock, master',
  },
  {
    id: 'inventory-gas',
    cacheName: INVENTORY_GAS_CATALOG_SWR_CACHE,
    label: 'Query Katalog Inventori GAS',
    strategy: 'StaleWhileRevalidate',
    maxEntries: INVENTORY_GAS_CATALOG_SWR_MAX_ENTRIES,
    maxAgeMinutes: Math.round(INVENTORY_GAS_CATALOG_SWR_MAX_AGE_SECONDS / 60),
    matchHint: 'GET ?action=getInventory*, getProduct*, getStockCard*',
  },
  {
    id: 'catalog-json',
    cacheName: CATALOG_JSON_SWR_CACHE,
    label: 'Berkas Katalog Statis JSON',
    strategy: 'StaleWhileRevalidate',
    maxEntries: CATALOG_JSON_SWR_MAX_ENTRIES,
    maxAgeMinutes: Math.round(CATALOG_JSON_SWR_MAX_AGE_SECONDS / 60),
    matchHint: 'GET /*(catalog|inventory|products|master)*.json',
  },
];

function hasSensitiveAuthInput(
  url: URL,
  headers?: {get(name: string): string | null},
): boolean {
  if (
    url.searchParams.has('token') ||
    url.searchParams.has('accessToken') ||
    url.searchParams.has('refreshToken')
  ) {
    return true;
  }
  if (headers?.get('authorization')) {
    return true;
  }
  return false;
}

export function matchesInventoryCatalogRestRequest(input: {
  url: URL;
  method: string;
  headers?: {get(name: string): string | null};
}): boolean {
  if (String(input.method || '').toUpperCase() !== 'GET') return false;
  if (hasSensitiveAuthInput(input.url, input.headers)) return false;
  return INVENTORY_REST_PATH_PATTERN.test(input.url.pathname);
}

export function matchesInventoryGasCatalogRequest(input: {
  url: URL;
  method: string;
  headers?: {get(name: string): string | null};
}): boolean {
  if (String(input.method || '').toUpperCase() !== 'GET') return false;
  if (hasSensitiveAuthInput(input.url, input.headers)) return false;
  const action = (
    input.url.searchParams.get('action') ||
    input.url.searchParams.get('method') ||
    ''
  ).trim();
  if (!action) return false;
  return INVENTORY_GAS_CATALOG_ACTION_PATTERN.test(action);
}

export function matchesCatalogJsonRequest(input: {
  url: URL;
  method: string;
  headers?: {get(name: string): string | null};
}): boolean {
  if (String(input.method || '').toUpperCase() !== 'GET') return false;
  if (hasSensitiveAuthInput(input.url, input.headers)) return false;
  return CATALOG_JSON_PATH_PATTERN.test(`${input.url.pathname}${input.url.search}`);
}

export function isInventorySwrCacheName(name: string): boolean {
  const clean = String(name || '');
  return (
    (INVENTORY_SWR_CACHE_NAMES as readonly string[]).includes(clean) ||
    (clean.startsWith('apotek-') && clean.includes('-swr'))
  );
}

export async function clearInventorySwrCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  let removed = 0;
  try {
    const names = await window.caches.keys();
    for (const name of names) {
      if (isInventorySwrCacheName(name)) {
        const deleted = await window.caches.delete(name);
        if (deleted) removed += 1;
      }
    }
  } catch {
    // Ignore CacheStorage restrictions
  }
  return removed;
}
