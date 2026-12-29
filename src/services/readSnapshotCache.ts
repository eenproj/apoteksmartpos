const SNAPSHOT_INDEX_KEY = 'apotek_read_snapshots_idx_v1';
const SNAPSHOT_ITEM_PREFIX = 'apotek_read_snap_v1:';
const MAX_SNAPSHOT_ENTRIES = 36;
const MAX_SINGLE_SNAPSHOT_BYTES = 220_000;
const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface ReadSnapshotEntry<T = unknown> {
  key: string;
  method: string;
  scope: string;
  savedAt: number;
  sizeBytes: number;
  data: T;
}

interface SnapshotIndexItem {
  key: string;
  method: string;
  scope: string;
  savedAt: number;
  sizeBytes: number;
}

export interface CachedFallbackEvent {
  method: string;
  savedAt: number;
  reason: 'offline' | 'network';
}

export const PERSISTENT_SNAPSHOT_METHODS = new Set<string>([
  'bootstrapStartupBundle',
  'getDashboardFastBundle',
  'getMasterHydrationBundle',
  'getDashboard',
  'getDashboardChart',
  'getNotifications',
  'getBootstrapMaster',
  'getBootstrapProducts',
  'getInventory',
  'getInventoryPage',
  'getInventoryControlAnalysis',
  'getStockCard',
  'getStockCardPage',
  'getStockMutationSummary',
  'getStockHistory',
  'getTransactions',
  'getTransactionsPage',
  'getPurchaseOrderOptions',
  'getPurchasePlanOptions',
  'getPurchaseInvoiceOptions',
  'getPurchaseInvoicePlanOptions',
  'getPurchasePriceSummary',
  'getSoldProductIds',
  'getKasirRecentTransactions',
  'getApotekBranding',
  'getApotekProfile',
  'getApotekProfileStatus',
  'getConfig',
  'getAuditLogs',
]);

export function hashSnapshotKey(input: string): string {
  // Fast deterministic FNV-1a 64-bit style hex hash (2x32-bit lanes) for compact localStorage keys
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildSnapshotCacheKey(
  scope: string,
  method: string,
  args: unknown[],
): string {
  const safeScope = String(scope || 'GLOBAL').trim().toUpperCase() || 'GLOBAL';
  let serializedArgs = '[]';
  try {
    serializedArgs = JSON.stringify(args);
  } catch {
    serializedArgs = '[]';
  }
  return `${safeScope}:${method}:${hashSnapshotKey(`${safeScope}|${method}|${serializedArgs}`)}`;
}

export function isRetryableReadNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const code = String((err as {code?: string} | null)?.code || '').toUpperCase();
  return (
    code === 'NETWORK_TIMEOUT' ||
    code === 'NETWORK_SLOW_NO_RESPONSE' ||
    code === 'NETWORK_UNREACHABLE'
  );
}

export function getReadRetryDelayMs(attemptNumber: number, jitterRatio = 0.2): number {
  const base = attemptNumber <= 1 ? 850 : attemptNumber === 2 ? 2000 : 3800;
  const jitter = Math.round(base * jitterRatio * Math.random());
  return base + jitter;
}

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function readIndex(storage: Storage): SnapshotIndexItem[] {
  try {
    const raw = storage.getItem(SNAPSHOT_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (x): x is SnapshotIndexItem =>
            Boolean(x && typeof x === 'object' && typeof x.key === 'string'),
        )
      : [];
  } catch {
    return [];
  }
}

function writeIndex(storage: Storage, items: SnapshotIndexItem[]): void {
  try {
    storage.setItem(SNAPSHOT_INDEX_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors on index write
  }
}

export function saveReadSnapshot(
  scope: string,
  method: string,
  args: unknown[],
  data: unknown,
  now = Date.now(),
): boolean {
  if (!PERSISTENT_SNAPSHOT_METHODS.has(method)) return false;
  if (data === undefined || data === null) return false;
  const storage = getStorage();
  if (!storage) return false;

  const key = buildSnapshotCacheKey(scope, method, args);
  const entryPayload = {
    savedAt: now,
    method,
    scope: String(scope || 'GLOBAL').trim().toUpperCase() || 'GLOBAL',
    data,
  };

  let json = '';
  try {
    json = JSON.stringify(entryPayload);
  } catch {
    return false;
  }

  if (json.length > MAX_SINGLE_SNAPSHOT_BYTES) return false;

  const itemKey = `${SNAPSHOT_ITEM_PREFIX}${key}`;
  const index = readIndex(storage).filter((x) => x.key !== key);

  // Trim oldest entries before writing to keep localStorage responsive
  while (index.length >= MAX_SNAPSHOT_ENTRIES) {
    const oldest = index.shift();
    if (!oldest) break;
    try {
      storage.removeItem(`${SNAPSHOT_ITEM_PREFIX}${oldest.key}`);
    } catch {
      // ignore
    }
  }

  try {
    storage.setItem(itemKey, json);
  } catch {
    // Evict up to half of existing snapshots and retry once on QuotaExceededError
    const evictCount = Math.max(1, Math.ceil(index.length / 2));
    for (let i = 0; i < evictCount; i += 1) {
      const victim = index.shift();
      if (!victim) break;
      try {
        storage.removeItem(`${SNAPSHOT_ITEM_PREFIX}${victim.key}`);
      } catch {
        // ignore
      }
    }
    try {
      storage.setItem(itemKey, json);
    } catch {
      writeIndex(storage, index);
      return false;
    }
  }

  index.push({
    key,
    method,
    scope: entryPayload.scope,
    savedAt: now,
    sizeBytes: json.length,
  });
  writeIndex(storage, index);
  return true;
}

export function loadReadSnapshot<T = unknown>(
  scope: string,
  method: string,
  args: unknown[],
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  now = Date.now(),
): {data: T; savedAt: number} | null {
  if (!PERSISTENT_SNAPSHOT_METHODS.has(method)) return null;
  const storage = getStorage();
  if (!storage) return null;

  const key = buildSnapshotCacheKey(scope, method, args);
  const itemKey = `${SNAPSHOT_ITEM_PREFIX}${key}`;
  try {
    const raw = storage.getItem(itemKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {savedAt?: number; data?: T};
    const savedAt = Number(parsed?.savedAt || 0);
    if (!savedAt || now - savedAt > maxAgeMs) {
      storage.removeItem(itemKey);
      return null;
    }
    if (parsed.data === undefined) return null;
    return {data: parsed.data, savedAt};
  } catch {
    try {
      storage.removeItem(itemKey);
    } catch {
      // ignore
    }
    return null;
  }
}

export interface ReadSnapshotStats {
  count: number;
  totalBytes: number;
  entries: Array<{
    key: string;
    method: string;
    scope: string;
    savedAt: number;
    sizeBytes: number;
  }>;
}

export function getReadSnapshotStats(scope?: string): ReadSnapshotStats {
  const storage = getStorage();
  if (!storage) return {count: 0, totalBytes: 0, entries: []};
  const targetScope = scope ? String(scope).trim().toUpperCase() : '';
  const index = readIndex(storage).filter((item) => !targetScope || item.scope === targetScope);
  const validEntries = index
    .filter((item) => storage.getItem(`${SNAPSHOT_ITEM_PREFIX}${item.key}`) !== null)
    .sort((a, b) => b.savedAt - a.savedAt);
  const totalBytes = validEntries.reduce((sum, item) => sum + Math.max(0, Number(item.sizeBytes || 0)), 0);
  return {
    count: validEntries.length,
    totalBytes,
    entries: validEntries,
  };
}

export function clearReadSnapshots(scope?: string): void {
  const storage = getStorage();
  if (!storage) return;
  const targetScope = scope ? String(scope).trim().toUpperCase() : '';
  const index = readIndex(storage);
  const keep: SnapshotIndexItem[] = [];
  for (const item of index) {
    if (!targetScope || item.scope === targetScope) {
      try {
        storage.removeItem(`${SNAPSHOT_ITEM_PREFIX}${item.key}`);
      } catch {
        // ignore
      }
    } else {
      keep.push(item);
    }
  }
  writeIndex(storage, keep);
}
