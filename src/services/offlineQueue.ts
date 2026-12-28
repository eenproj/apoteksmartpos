import type {
  OfflineMutationKind,
  OfflineMutationQueueItem,
  OfflineSaleQueueItem,
  UserSession,
} from '../types/apotek';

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
    const rawStatus = item.status;
    // Reset interrupted SYNCING items back to PENDING so idempotent retry can finish cleanly
    const status: OfflineSaleQueueItem['status'] =
      rawStatus === 'SYNCED' || rawStatus === 'FAILED' ? rawStatus : 'PENDING';
    out.push({
      ...item,
      id,
      status,
      createdAt: String(item.createdAt || new Date().toISOString()),
      payload: item.payload,
      receipt: item.receipt,
      error: status === 'FAILED' ? String(item.error || 'Gagal sinkronisasi.') : '',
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
    const rawStatus = item.status;
    const status: OfflineMutationQueueItem['status'] =
      rawStatus === 'SYNCED' || rawStatus === 'FAILED' ? rawStatus : 'PENDING';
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
      error: status === 'FAILED' ? String(item.error || 'Gagal sinkronisasi.') : '',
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
