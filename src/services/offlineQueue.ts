import type {
  OfflineConflictType,
  OfflineMutationKind,
  OfflineMutationQueueItem,
  OfflineQueueStatus,
  OfflineSaleQueueItem,
  UserSession,
} from '../types/apotek';

export const DEFAULT_MAX_AUTO_RETRIES = 4;

export const OFFLINE_MUTATION_LABELS: Record<OfflineMutationKind, string> = {
  stockOpname: 'Stok Opname',
  saleReturn: 'Retur Penjualan',
  purchase: 'Faktur Pembelian',
  purchaseReturn: 'Retur Pembelian',
};

const VALID_MUTATION_METHODS = new Set<OfflineMutationQueueItem['method']>([
  'saveStockOpname',
  'saveSaleReturn',
  'savePurchase',
  'savePurchaseReturn',
]);

export function createOfflineIdempotencyKey(prefix: string, ref = ''): string {
  const cleanPrefix = String(prefix || 'OFF').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const cleanRef = String(ref || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return [cleanPrefix, cleanRef, Date.now().toString(36).toUpperCase(), rand]
    .filter(Boolean)
    .join('_');
}

export function getOfflineTenantScope(user: UserSession | null | undefined): string {
  const raw = user?.tenantId || user?.tenantCode || '';
  const trimmed = String(raw).trim().toUpperCase();
  return trimmed || '';
}

function normalizeQueueStatus(rawStatus: unknown): OfflineQueueStatus {
  if (rawStatus === 'SYNCED' || rawStatus === 'FAILED' || rawStatus === 'CONFLICT') {
    return rawStatus;
  }
  // Reset interrupted SYNCING items back to PENDING so idempotent retry can finish cleanly
  return 'PENDING';
}

export function normalizeLoadedOfflineQueue(raw: unknown): OfflineSaleQueueItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: OfflineSaleQueueItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<OfflineSaleQueueItem>;
    const id = String(item.id || '').trim();
    if (!id || seen.has(id)) continue;
    if (!item.payload || typeof item.payload !== 'object') continue;
    if (!item.receipt || typeof item.receipt !== 'object') continue;
    seen.add(id);
    const status = normalizeQueueStatus(item.status);
    out.push({
      ...item,
      id,
      status,
      createdAt: String(item.createdAt || new Date().toISOString()),
      payload: item.payload,
      receipt: item.receipt,
      error:
        status === 'FAILED' || status === 'CONFLICT'
          ? String(item.error || 'Gagal sinkronisasi.')
          : status === 'PENDING' && item.error
            ? String(item.error)
            : '',
      conflictType: status === 'CONFLICT' ? item.conflictType : undefined,
      conflictReason: status === 'CONFLICT' ? item.conflictReason : undefined,
      nextRetryAt: status === 'PENDING' && item.nextRetryAt ? String(item.nextRetryAt) : undefined,
      maxAutoRetries: Number.isFinite(Number(item.maxAutoRetries))
        ? Math.max(1, Number(item.maxAutoRetries))
        : DEFAULT_MAX_AUTO_RETRIES,
      attempts: Number.isFinite(Number(item.attempts)) ? Number(item.attempts) : 0,
    });
  }
  return out;
}

export function normalizeLoadedOfflineMutations(raw: unknown): OfflineMutationQueueItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: OfflineMutationQueueItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<OfflineMutationQueueItem>;
    const id = String(item.id || '').trim();
    if (!id || seen.has(id)) continue;
    if (!item.payload || typeof item.payload !== 'object') continue;
    if (!item.method || !VALID_MUTATION_METHODS.has(item.method)) continue;
    const kind: OfflineMutationKind =
      item.kind && item.kind in OFFLINE_MUTATION_LABELS
        ? item.kind
        : item.method === 'saveStockOpname'
          ? 'stockOpname'
          : item.method === 'saveSaleReturn'
            ? 'saleReturn'
            : item.method === 'savePurchase'
              ? 'purchase'
              : 'purchaseReturn';
    seen.add(id);
    const status = normalizeQueueStatus(item.status);
    out.push({
      ...item,
      id,
      kind,
      method: item.method,
      label: String(item.label || OFFLINE_MUTATION_LABELS[kind]),
      summary: String(item.summary || OFFLINE_MUTATION_LABELS[kind]),
      status,
      createdAt: String(item.createdAt || new Date().toISOString()),
      payload: item.payload,
      error:
        status === 'FAILED' || status === 'CONFLICT'
          ? String(item.error || 'Gagal sinkronisasi.')
          : status === 'PENDING' && item.error
            ? String(item.error)
            : '',
      conflictType: status === 'CONFLICT' ? item.conflictType : undefined,
      conflictReason: status === 'CONFLICT' ? item.conflictReason : undefined,
      nextRetryAt: status === 'PENDING' && item.nextRetryAt ? String(item.nextRetryAt) : undefined,
      maxAutoRetries: Number.isFinite(Number(item.maxAutoRetries))
        ? Math.max(1, Number(item.maxAutoRetries))
        : DEFAULT_MAX_AUTO_RETRIES,
      attempts: Number.isFinite(Number(item.attempts)) ? Number(item.attempts) : 0,
    });
  }
  return out;
}

export function isQueueItemForCurrentTenant(
  item: {tenantScope?: string},
  user: UserSession | null | undefined,
): boolean {
  const itemScope = String(item.tenantScope || '').trim().toUpperCase();
  // Legacy untagged entries stay eligible so existing queued sales are never stranded
  if (!itemScope) return true;
  const activeScope = getOfflineTenantScope(user);
  if (!activeScope) return false;
  return itemScope === activeScope;
}

export function upsertOfflineQueueItem(
  queue: OfflineSaleQueueItem[],
  item: OfflineSaleQueueItem,
): OfflineSaleQueueItem[] {
  const incomingIdem = String(item.payload?.idempotencyKey || '').trim();
  const idx = queue.findIndex(
    (x) =>
      x.id === item.id ||
      (incomingIdem && String(x.payload?.idempotencyKey || '').trim() === incomingIdem),
  );
  if (idx === -1) return [...queue, item];
  const next = [...queue];
  next[idx] = item;
  return next;
}

export function upsertOfflineMutationItem(
  queue: OfflineMutationQueueItem[],
  item: OfflineMutationQueueItem,
): OfflineMutationQueueItem[] {
  const incomingIdem = String(item.payload?.idempotencyKey || '').trim();
  const idx = queue.findIndex(
    (x) =>
      x.id === item.id ||
      (incomingIdem &&
        x.method === item.method &&
        String(x.payload?.idempotencyKey || '').trim() === incomingIdem),
  );
  if (idx === -1) return [...queue, item];
  const next = [...queue];
  next[idx] = item;
  return next;
}

export function patchOfflineQueueItem(
  queue: OfflineSaleQueueItem[],
  id: string,
  patch: Partial<OfflineSaleQueueItem>,
): OfflineSaleQueueItem[] {
  let changed = false;
  const next = queue.map((x) => {
    if (x.id !== id) return x;
    changed = true;
    return {...x, ...patch};
  });
  return changed ? next : queue;
}

export function patchOfflineMutationItem(
  queue: OfflineMutationQueueItem[],
  id: string,
  patch: Partial<OfflineMutationQueueItem>,
): OfflineMutationQueueItem[] {
  let changed = false;
  const next = queue.map((x) => {
    if (x.id !== id) return x;
    changed = true;
    return {...x, ...patch};
  });
  return changed ? next : queue;
}

export function isSafeNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const code = String((err as {code?: string} | null)?.code || '').toUpperCase();
  if (
    code === 'NETWORK_OFFLINE' ||
    code === 'NETWORK_UNREACHABLE' ||
    code === 'NETWORK_SLOW_NO_RESPONSE' ||
    code === 'NETWORK_TIMEOUT'
  ) {
    return true;
  }
  if (
    code === 'GATEWAY_REQUEST_IN_PROGRESS' ||
    code === 'GATEWAY_IDEMPOTENCY_CONFLICT' ||
    code === 'GATEWAY_RECOVERY_REQUIRED' ||
    code === 'BACKEND_ERROR'
  ) {
    return false;
  }
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  if (!msg) return false;
  return (
    msg.includes('perangkat sedang offline') ||
    msg.includes('api server tidak dapat diakses') ||
    msg.includes('koneksi internet terputus') ||
    msg.includes('terlalu lemah') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('net::err_internet_disconnected') ||
    msg.includes('offline')
  );
}

export function getAutoRetryDelayMs(attempts: number, jitterRatio = 0.15): number {
  const safeAttempt = Math.max(1, Math.floor(attempts || 1));
  const base =
    safeAttempt === 1 ? 5_000 : safeAttempt === 2 ? 15_000 : safeAttempt === 3 ? 45_000 : 120_000;
  const jitter = Math.round(base * jitterRatio * Math.random());
  return base + jitter;
}

export function isItemEligibleForAutoSync(
  item: {status: OfflineQueueStatus; nextRetryAt?: string},
  nowMs = Date.now(),
): boolean {
  if (item.status !== 'PENDING') return false;
  if (!item.nextRetryAt) return true;
  const scheduled = Date.parse(item.nextRetryAt);
  if (Number.isNaN(scheduled)) return true;
  return scheduled <= nowMs;
}

export interface SyncErrorClassification {
  outcome: 'retry_offline' | 'retry_backoff' | 'conflict' | 'failed';
  conflictType?: OfflineConflictType;
  conflictReason?: string;
  message: string;
}

export function classifySyncError(err: unknown): SyncErrorClassification {
  const message = err instanceof Error ? err.message : String(err || 'Gagal sinkronisasi.');
  if (isSafeNetworkOfflineError(err)) {
    return {
      outcome: 'retry_offline',
      message: 'Menunggu koneksi kembali stabil.',
    };
  }

  const code = String((err as {code?: string} | null)?.code || '').toUpperCase();
  const msg = message.toLowerCase();

  // Transient server busy / lock contention -> schedule automatic retry with backoff
  if (
    code === 'GATEWAY_REQUEST_IN_PROGRESS' ||
    msg.includes('sedang diproses') ||
    msg.includes('lock') ||
    msg.includes('too many') ||
    msg.includes('terlalu banyak') ||
    msg.includes('server sibuk') ||
    msg.includes('timeout') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('429') ||
    msg.includes('try again') ||
    msg.includes('coba lagi')
  ) {
    return {
      outcome: 'retry_backoff',
      message: message || 'Server sibuk, akan dicoba ulang otomatis.',
    };
  }

  // Duplicate / idempotency conflicts -> likely already recorded on server
  if (
    code === 'GATEWAY_IDEMPOTENCY_CONFLICT' ||
    msg.includes('idempotency') ||
    msg.includes('duplikat') ||
    msg.includes('duplicate') ||
    msg.includes('sudah pernah') ||
    msg.includes('sudah diposting') ||
    msg.includes('sudah tersimpan') ||
    msg.includes('sudah ada') ||
    msg.includes('already exists')
  ) {
    return {
      outcome: 'conflict',
      conflictType: 'duplicate',
      conflictReason: 'Duplikat / Idempotensi',
      message,
    };
  }

  // Stock or batch state shifted on server while offline
  if (
    msg.includes('stok tidak cukup') ||
    msg.includes('stok kurang') ||
    msg.includes('stok habis') ||
    msg.includes('batch tidak ditemukan') ||
    msg.includes('batch sudah') ||
    msg.includes('kadaluarsa') ||
    msg.includes('expired') ||
    msg.includes('melebihi qty') ||
    msg.includes('melebihi sisa') ||
    msg.includes('qty melebihi')
  ) {
    return {
      outcome: 'conflict',
      conflictType: 'stock_batch',
      conflictReason: 'Stok / Batch Berubah',
      message,
    };
  }

  if (code === 'GATEWAY_RECOVERY_REQUIRED') {
    return {
      outcome: 'conflict',
      conflictType: 'server_busy',
      conflictReason: 'Perlu Verifikasi Server',
      message,
    };
  }

  return {
    outcome: 'failed',
    message,
  };
}

export interface LocalConflictGroup {
  groupKey: string;
  label: string;
  reason: string;
  keys: string[]; // formatted as "sale:<id>" | "mut:<id>"
}

export function detectLocalQueueConflicts(
  sales: OfflineSaleQueueItem[],
  mutations: OfflineMutationQueueItem[],
): LocalConflictGroup[] {
  const buckets = new Map<string, {label: string; reason: string; keys: string[]}>();
  const push = (groupKey: string, label: string, reason: string, itemKey: string) => {
    const existing = buckets.get(groupKey);
    if (existing) {
      existing.keys.push(itemKey);
    } else {
      buckets.set(groupKey, {label, reason, keys: [itemKey]});
    }
  };

  for (const s of sales) {
    if (s.status === 'SYNCED') continue;
    const idem = String(s.payload?.idempotencyKey || '').trim().toUpperCase();
    if (idem) {
      push(`sale-idem:${idem}`, `Kasir · ${idem}`, 'Duplikat kunci transaksi kasir di antrean', `sale:${s.id}`);
    }
  }

  for (const m of mutations) {
    if (m.status === 'SYNCED') continue;
    const p = m.payload || {};
    if (m.kind === 'purchase') {
      const noFaktur = String(p.noFaktur || '').trim().toUpperCase();
      if (noFaktur) {
        push(
          `pb:${noFaktur}`,
          `Faktur ${noFaktur}`,
          'Lebih dari satu entri faktur pembelian dengan nomor sama',
          `mut:${m.id}`,
        );
      }
    } else if (m.kind === 'purchaseReturn') {
      const ref = String(p.noRetur || p.noFaktur || '').trim().toUpperCase();
      if (ref) {
        push(
          `rb:${ref}`,
          `Retur Beli ${ref}`,
          'Lebih dari satu retur pembelian dengan referensi sama',
          `mut:${m.id}`,
        );
      }
    } else if (m.kind === 'saleReturn') {
      const noStruk = String(p.noStruk || '').trim().toUpperCase();
      if (noStruk) {
        push(
          `rj:${noStruk}`,
          `Retur Jual ${noStruk}`,
          'Lebih dari satu retur penjualan untuk struk yang sama',
          `mut:${m.id}`,
        );
      }
    } else if (m.kind === 'stockOpname') {
      const prod = String(p.ProdukID || '').trim().toUpperCase();
      const batch = String(p.NoBatch || '').trim().toUpperCase();
      if (prod && batch) {
        push(
          `opn:${prod}:${batch}`,
          `Opname ${batch}`,
          'Lebih dari satu stok opname untuk batch yang sama',
          `mut:${m.id}`,
        );
      }
    }
  }

  return Array.from(buckets.entries())
    .filter(([, g]) => g.keys.length > 1)
    .map(([groupKey, g]) => ({groupKey, ...g}));
}
