import type {
  ApotekProfile,
  ChartResponse,
  DashboardPayload,
  NotificationSummary,
  ReceiptPrefs,
  UserSession,
} from '../types/apotek';

export interface DashboardSnapshotRecord {
  dashboard: DashboardPayload;
  notifications: NotificationSummary;
  pendingOrdersCount: number;
  branding?: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null;
  dataRevision?: Record<string, string | number>;
  savedAt: number;
}

export interface DashboardRangeMetrics {
  rangeKey: string;
  from: string;
  to: string;
  totalSales: number;
  totalPurch: number;
  totalReturSales: number;
  totalReturPurch: number;
  profit: number;
  prevSales: number;
  prevProfit: number;
  transactionCount: number;
  soldProductCount: number;
  topProducts: Array<{nama: string; qty: number}>;
  topCustomers: Array<{nama: string; total: number}>;
  fetchedAt: number;
}

const SNAPSHOT_PREFIX = 'apotek_dash_snap_v1_';
const CHART_SESSION_PREFIX = 'apotek_chart_lazy_v1_';
const SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CHART_CACHE_MAX_AGE_MS = 30 * 60 * 1000;
const MAX_LOCAL_LOGO_CHARS = 48_000;
const MAX_MEMORY_CHARTS = 24;
const MAX_SESSION_CHARTS = 12;
const RANGE_CACHE_MAX_AGE_MS = 2 * 60 * 1000;
const MAX_MEMORY_RANGES = 16;

interface CachedChartEntry {
  response: ChartResponse;
  cachedAt: number;
}

const memoryChartCache = new Map<string, CachedChartEntry>();
const inflightChartRequests = new Map<string, Promise<ChartResponse | null>>();
const memoryRangeCache = new Map<string, DashboardRangeMetrics>();
const inflightRangeRequests = new Map<string, Promise<DashboardRangeMetrics>>();

export function buildDashboardScope(user: UserSession | null | undefined): string {
  if (!user) return '';
  const tenant = String(user.tenantId || user.tenantCode || 'DEFAULT').trim();
  const uid = String(user.id || user.userId || user.email || user.username || '').trim();
  const role = String(user.role || 'USER').trim().toUpperCase();
  if (!uid) return '';
  return `${tenant}::${uid}::${role}`;
}

export function loadDashboardSnapshot(
  user: UserSession | null | undefined,
): DashboardSnapshotRecord | null {
  const scope = buildDashboardScope(user);
  if (!scope || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${scope}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DashboardSnapshotRecord;
    if (!parsed || typeof parsed !== 'object' || !parsed.dashboard?.cards) {
      return null;
    }
    const age = Date.now() - Number(parsed.savedAt || 0);
    if (!Number.isFinite(age) || age < 0 || age > SNAPSHOT_MAX_AGE_MS) {
      localStorage.removeItem(`${SNAPSHOT_PREFIX}${scope}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveDashboardSnapshot(
  user: UserSession | null | undefined,
  record: Omit<DashboardSnapshotRecord, 'savedAt'>,
): void {
  const scope = buildDashboardScope(user);
  if (!scope || typeof localStorage === 'undefined' || !record.dashboard?.cards) return;
  try {
    const safeBranding = record.branding
      ? {
          ...record.branding,
          logoData:
            record.branding.logoData && record.branding.logoData.length <= MAX_LOCAL_LOGO_CHARS
              ? record.branding.logoData
              : '',
        }
      : undefined;

    const compact: DashboardSnapshotRecord = {
      dashboard: record.dashboard,
      notifications: {
        lowStock: (record.notifications?.lowStock || []).slice(0, 50),
        expired: (record.notifications?.expired || []).slice(0, 50),
        expiring: (record.notifications?.expiring || []).slice(0, 50),
      },
      pendingOrdersCount: Number(record.pendingOrdersCount || 0),
      branding: safeBranding,
      dataRevision: record.dataRevision,
      savedAt: Date.now(),
    };
    localStorage.setItem(`${SNAPSHOT_PREFIX}${scope}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildChartRevisionToken(
  dataRevision: Record<string, string | number> | undefined,
): string {
  const today = new Date().toISOString().slice(0, 10);
  if (!dataRevision) return today;
  return [
    today,
    String(dataRevision.sales ?? ''),
    String(dataRevision.purchase ?? ''),
    String(dataRevision.archive ?? ''),
    String(dataRevision.dashboard ?? ''),
  ].join('|');
}

export function buildChartCacheKey(
  scope: string,
  revToken: string,
  mode: string,
  offset: number,
): string {
  return `${scope}|${revToken}|${mode}|${offset}`;
}

function readChartFromSession(key: string): ChartResponse | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`${CHART_SESSION_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedChartEntry;
    if (!parsed || typeof parsed !== 'object' || !parsed.response) return null;
    const age = Date.now() - Number(parsed.cachedAt || 0);
    if (!Number.isFinite(age) || age < 0 || age > CHART_CACHE_MAX_AGE_MS) {
      sessionStorage.removeItem(`${CHART_SESSION_PREFIX}${key}`);
      return null;
    }
    return parsed.response;
  } catch {
    return null;
  }
}

function writeChartToSession(key: string, entry: CachedChartEntry): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const chartKeys: Array<{k: string; ts: number}> = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const storageKey = sessionStorage.key(i);
      if (!storageKey || !storageKey.startsWith(CHART_SESSION_PREFIX)) continue;
      let ts = 0;
      try {
        const parsed = JSON.parse(sessionStorage.getItem(storageKey) || '{}') as {cachedAt?: number};
        ts = Number(parsed.cachedAt || 0);
      } catch {
        ts = 0;
      }
      chartKeys.push({k: storageKey, ts});
    }
    if (chartKeys.length >= MAX_SESSION_CHARTS) {
      chartKeys.sort((a, b) => a.ts - b.ts);
      const evictCount = chartKeys.length - MAX_SESSION_CHARTS + 1;
      for (let i = 0; i < evictCount; i += 1) {
        sessionStorage.removeItem(chartKeys[i].k);
      }
    }
    sessionStorage.setItem(`${CHART_SESSION_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore sessionStorage quota or restricted mode errors
  }
}

export function getCachedDashboardChart(
  scope: string,
  revToken: string,
  mode: string,
  offset: number,
): ChartResponse | null {
  if (!scope) return null;
  const key = buildChartCacheKey(scope, revToken, mode, offset);
  const hit = memoryChartCache.get(key);
  if (hit) {
    memoryChartCache.delete(key);
    memoryChartCache.set(key, hit);
    return hit.response;
  }

  const sessionHit = readChartFromSession(key);
  if (sessionHit) {
    setMemoryChartCache(key, {response: sessionHit, cachedAt: Date.now()});
    return sessionHit;
  }
  return null;
}

function setMemoryChartCache(key: string, entry: CachedChartEntry): void {
  if (memoryChartCache.has(key)) memoryChartCache.delete(key);
  while (memoryChartCache.size >= MAX_MEMORY_CHARTS) {
    const oldest = memoryChartCache.keys().next().value;
    if (!oldest) break;
    memoryChartCache.delete(oldest);
  }
  memoryChartCache.set(key, entry);
}

export function setCachedDashboardChart(
  scope: string,
  revToken: string,
  mode: string,
  offset: number,
  response: ChartResponse,
): void {
  if (!scope || !response) return;
  const key = buildChartCacheKey(scope, revToken, mode, offset);
  const entry: CachedChartEntry = {response, cachedAt: Date.now()};
  setMemoryChartCache(key, entry);
  writeChartToSession(key, entry);
}

export function getOrLoadDashboardChart(
  scope: string,
  revToken: string,
  mode: string,
  offset: number,
  fetcher: () => Promise<ChartResponse | null>,
): Promise<ChartResponse | null> {
  const cached = getCachedDashboardChart(scope, revToken, mode, offset);
  if (cached) return Promise.resolve(cached);

  const key = buildChartCacheKey(scope, revToken, mode, offset);
  const existing = inflightChartRequests.get(key);
  if (existing) return existing;

  const task = fetcher()
    .then((res) => {
      if (res && scope) {
        setCachedDashboardChart(scope, revToken, mode, offset, res);
      }
      return res;
    })
    .finally(() => {
      inflightChartRequests.delete(key);
    });

  inflightChartRequests.set(key, task);
  return task;
}

export function clearDashboardChartMemoryCache(): void {
  memoryChartCache.clear();
  inflightChartRequests.clear();
  memoryRangeCache.clear();
  inflightRangeRequests.clear();
  if (typeof sessionStorage === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(CHART_SESSION_PREFIX)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore sessionStorage access errors
  }
}

export function buildRangeRevisionToken(
  dataRevision: Record<string, string | number> | undefined,
): string {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!dataRevision) return today;
  return [
    today,
    String(dataRevision.sales ?? ''),
    String(dataRevision.purchase ?? ''),
    String(dataRevision.salesReturn ?? ''),
    String(dataRevision.purchaseReturn ?? ''),
    String(dataRevision.archive ?? ''),
    String(dataRevision.dashboard ?? ''),
  ].join('|');
}

export function getCachedDashboardRangeMetrics(
  scope: string,
  revToken: string,
  rangeKey: string,
): DashboardRangeMetrics | null {
  if (!scope) return null;
  const fullKey = `${scope}|${revToken}|${rangeKey}`;
  const hit = memoryRangeCache.get(fullKey);
  if (!hit) return null;
  if (Date.now() - hit.fetchedAt > RANGE_CACHE_MAX_AGE_MS) {
    memoryRangeCache.delete(fullKey);
    return null;
  }
  return hit;
}

export function getOrLoadDashboardRangeMetrics(
  scope: string,
  revToken: string,
  rangeKey: string,
  loader: () => Promise<DashboardRangeMetrics>,
): Promise<DashboardRangeMetrics> {
  const cached = getCachedDashboardRangeMetrics(scope, revToken, rangeKey);
  if (cached) return Promise.resolve(cached);

  const fullKey = `${scope}|${revToken}|${rangeKey}`;
  const existing = inflightRangeRequests.get(fullKey);
  if (existing) return existing;

  const task = loader()
    .then((res) => {
      if (scope && res) {
        if (memoryRangeCache.has(fullKey)) memoryRangeCache.delete(fullKey);
        while (memoryRangeCache.size >= MAX_MEMORY_RANGES) {
          const oldest = memoryRangeCache.keys().next().value;
          if (!oldest) break;
          memoryRangeCache.delete(oldest);
        }
        memoryRangeCache.set(fullKey, res);
      }
      return res;
    })
    .finally(() => {
      inflightRangeRequests.delete(fullKey);
    });

  inflightRangeRequests.set(fullKey, task);
  return task;
}
