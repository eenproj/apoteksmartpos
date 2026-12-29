import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  clearReadSnapshots,
  getReadRetryDelayMs,
  getReadSnapshotStats,
  isRetryableReadNetworkError,
  loadReadSnapshot,
  saveReadSnapshot,
} from '../src/services/readSnapshotCache';
import {
  buildMergedPayload,
  buildQueueItemSummary,
  classifySyncError,
  createOfflineIdempotencyKey,
  DEFAULT_OFFLINE_RETRY_POLICY,
  detectLocalQueueConflicts,
  diffQueuePayloads,
  formatDurationCompactId,
  getAutoRetryDelayMs,
  isItemEligibleForAutoSync,
  isQueueItemForCurrentTenant,
  isSafeNetworkOfflineError,
  loadRetryPolicy,
  normalizeLoadedOfflineMutations,
  normalizeRetryPolicy,
  patchOfflineMutationItem,
  previewRetrySchedule,
  saveRetryPolicy,
  upsertOfflineMutationItem,
} from '../src/services/offlineQueue';
import type {OfflineMutationQueueItem, UserSession} from '../src/types/apotek';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

describe('readSnapshotCache', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage());
    vi.stubGlobal('navigator', {onLine: true});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('saves and loads persistent read snapshots scoped by tenant', () => {
    const saved = saveReadSnapshot('TENANT_A', 'getInventoryPage', [1, 25, {q: 'para'}], {
      rows: [{ID: 'B1', NoBatch: 'A01'}],
    }, 1000);
    expect(saved).toBe(true);

    const hit = loadReadSnapshot<{rows: Array<{ID: string; NoBatch: string}>}>(
      'TENANT_A',
      'getInventoryPage',
      [1, 25, {q: 'para'}],
      60_000,
      2000,
    );
    expect(hit).toEqual({
      data: {rows: [{ID: 'B1', NoBatch: 'A01'}]},
      savedAt: 1000,
    });

    const otherTenant = loadReadSnapshot(
      'TENANT_B',
      'getInventoryPage',
      [1, 25, {q: 'para'}],
      60_000,
      2000,
    );
    expect(otherTenant).toBeNull();
  });

  it('rejects non-snapshot methods, expired entries, and oversized payloads', () => {
    expect(saveReadSnapshot('TENANT_A', 'saveSale', [{total: 1000}], {ok: true})).toBe(false);

    const bigPayload = {text: 'x'.repeat(250_000)};
    expect(saveReadSnapshot('TENANT_A', 'getInventory', [], bigPayload)).toBe(false);

    expect(saveReadSnapshot('TENANT_A', 'getNotifications', [], {total: 2}, 1000)).toBe(true);
    expect(loadReadSnapshot('TENANT_A', 'getNotifications', [], 5000, 10_000)).toBeNull();
  });

  it('evicts oldest entries when exceeding MAX_SNAPSHOT_ENTRIES (36) and supports scoped clear', () => {
    for (let i = 0; i < 40; i += 1) {
      saveReadSnapshot('TENANT_A', 'getStockCardPage', [i], {i}, 1000 + i);
    }
    expect(loadReadSnapshot('TENANT_A', 'getStockCardPage', [0], 60_000, 2000)).toBeNull();
    expect(loadReadSnapshot('TENANT_A', 'getStockCardPage', [39], 60_000, 2000)).not.toBeNull();

    saveReadSnapshot('TENANT_B', 'getNotifications', [], {count: 1}, 2000);
    const statsAll = getReadSnapshotStats();
    expect(statsAll.count).toBeGreaterThan(0);
    expect(statsAll.totalBytes).toBeGreaterThan(0);
    expect(statsAll.entries[0].savedAt).toBeGreaterThanOrEqual(statsAll.entries[statsAll.entries.length - 1].savedAt);
    expect(getReadSnapshotStats('TENANT_B').count).toBe(1);

    clearReadSnapshots('TENANT_A');
    expect(loadReadSnapshot('TENANT_A', 'getStockCardPage', [39], 60_000, 2500)).toBeNull();
    expect(loadReadSnapshot('TENANT_B', 'getNotifications', [], 60_000, 2500)).not.toBeNull();
    expect(getReadSnapshotStats('TENANT_A').count).toBe(0);
  });

  it('classifies retryable read errors and computes staged backoff delays', () => {
    expect(isRetryableReadNetworkError(Object.assign(new Error('timeout'), {code: 'NETWORK_TIMEOUT'}))).toBe(true);
    expect(isRetryableReadNetworkError(Object.assign(new Error('slow'), {code: 'NETWORK_SLOW_NO_RESPONSE'}))).toBe(true);
    expect(isRetryableReadNetworkError(Object.assign(new Error('err'), {code: 'BACKEND_ERROR'}))).toBe(false);

    vi.stubGlobal('navigator', {onLine: false});
    expect(isRetryableReadNetworkError(Object.assign(new Error('timeout'), {code: 'NETWORK_TIMEOUT'}))).toBe(false);

    expect(getReadRetryDelayMs(1, 0)).toBe(850);
    expect(getReadRetryDelayMs(2, 0)).toBe(2000);
    expect(getReadRetryDelayMs(3, 0)).toBe(3800);
  });
});

describe('offlineQueue extended mutations', () => {
  it('generates clean sanitized idempotency keys', () => {
    const key = createOfflineIdempotencyKey('opn', 'Batch/A 01!');
    expect(key).toMatch(/^OPN_BatchA01_[A-Z0-9]+_[A-Z0-9]+$/);
  });

  it('normalizes loaded mutations and resets interrupted SYNCING items to PENDING', () => {
    const normalized = normalizeLoadedOfflineMutations([
      {
        id: 'OPN_1',
        kind: 'stockOpname',
        method: 'saveStockOpname',
        status: 'SYNCING',
        payload: {NoBatch: 'B1', QtyFisik: 10},
      },
      {
        id: 'OPN_1',
        kind: 'stockOpname',
        method: 'saveStockOpname',
        status: 'FAILED',
        payload: {NoBatch: 'B1', QtyFisik: 99},
      },
      {
        id: 'BAD_1',
        kind: 'stockOpname',
        method: 'deleteEverything',
        payload: {},
      },
      {
        id: 'PB_1',
        method: 'savePurchase',
        status: 'FAILED',
        error: 'Koneksi putus',
        payload: {noFaktur: 'INV-1', idempotencyKey: 'PB_INV1'},
      },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized[0].status).toBe('PENDING');
    expect(normalized[0].label).toBe('Stok Opname');
    expect(normalized[1].kind).toBe('purchase');
    expect(normalized[1].status).toBe('FAILED');
    expect(normalized[1].error).toBe('Koneksi putus');
  });

  it('deduplicates upserted mutations by id or method+idempotencyKey and patches safely', () => {
    const item1: OfflineMutationQueueItem = {
      id: 'PB_A',
      kind: 'purchase',
      method: 'savePurchase',
      label: 'Faktur Pembelian',
      summary: 'INV-1 · 1 item',
      status: 'PENDING',
      createdAt: '2026-12-28T00:00:00.000Z',
      payload: {noFaktur: 'INV-1', idempotencyKey: 'IDEM-1'},
    };
    const item1Dup: OfflineMutationQueueItem = {
      ...item1,
      id: 'PB_B',
      summary: 'INV-1 · 2 item',
    };
    const q1 = upsertOfflineMutationItem([], item1);
    const q2 = upsertOfflineMutationItem(q1, item1Dup);
    expect(q2).toHaveLength(1);
    expect(q2[0].summary).toBe('INV-1 · 2 item');

    const q3 = patchOfflineMutationItem(q2, 'PB_B', {status: 'SYNCED'});
    expect(q3[0].status).toBe('SYNCED');
  });

  it('checks tenant scope and safe offline error classification', () => {
    const userA = {tenantId: 't-alpha'} as UserSession;
    const userB = {tenantId: 't-beta'} as UserSession;
    expect(isQueueItemForCurrentTenant({tenantScope: 'T-ALPHA'}, userA)).toBe(true);
    expect(isQueueItemForCurrentTenant({tenantScope: 'T-ALPHA'}, userB)).toBe(false);
    expect(isQueueItemForCurrentTenant({}, userB)).toBe(true);

    vi.stubGlobal('navigator', {onLine: true});
    expect(isSafeNetworkOfflineError(Object.assign(new Error('timeout'), {code: 'NETWORK_TIMEOUT'}))).toBe(true);
    expect(
      isSafeNetworkOfflineError(
        Object.assign(new Error('conflict'), {code: 'GATEWAY_IDEMPOTENCY_CONFLICT'}),
      ),
    ).toBe(false);
    expect(isSafeNetworkOfflineError(Object.assign(new Error('bad'), {code: 'BACKEND_ERROR'}))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('classifies retryable, conflict, duplicate, and offline sync errors accurately', () => {
    vi.stubGlobal('navigator', {onLine: true});
    expect(classifySyncError(Object.assign(new Error('timeout'), {code: 'NETWORK_TIMEOUT'})).outcome).toBe('retry_offline');
    expect(classifySyncError(Object.assign(new Error('busy'), {code: 'GATEWAY_REQUEST_IN_PROGRESS'})).outcome).toBe('retry_backoff');
    expect(classifySyncError(new Error('Server sibuk, coba lagi nanti')).outcome).toBe('retry_backoff');

    const dup = classifySyncError(new Error('No Faktur sudah diposting sebelumnya'));
    expect(dup.outcome).toBe('conflict');
    expect(dup.conflictType).toBe('duplicate');

    const stock = classifySyncError(new Error('Stok tidak cukup pada batch A01'));
    expect(stock.outcome).toBe('conflict');
    expect(stock.conflictType).toBe('stock_batch');

    expect(classifySyncError(new Error('Payload tidak dikenali')).outcome).toBe('failed');
    vi.unstubAllGlobals();
  });

  it('computes exponential auto-retry delays and eligibility timestamps', () => {
    expect(getAutoRetryDelayMs(1, 0)).toBe(5_000);
    expect(getAutoRetryDelayMs(2, 0)).toBe(15_000);
    expect(getAutoRetryDelayMs(3, 0)).toBe(45_000);
    expect(getAutoRetryDelayMs(4, 0)).toBe(120_000);

    const now = Date.parse('2026-12-28T12:00:00.000Z');
    expect(isItemEligibleForAutoSync({status: 'PENDING'}, now)).toBe(true);
    expect(isItemEligibleForAutoSync({status: 'PENDING', nextRetryAt: '2026-12-28T11:59:59.000Z'}, now)).toBe(true);
    expect(isItemEligibleForAutoSync({status: 'PENDING', nextRetryAt: '2026-12-28T12:00:30.000Z'}, now)).toBe(false);
    expect(isItemEligibleForAutoSync({status: 'CONFLICT'}, now)).toBe(false);
  });

  it('detects intra-queue local duplicate conflicts across purchases and stock opname', () => {
    const conflicts = detectLocalQueueConflicts(
      [],
      [
        {
          id: 'PB1',
          kind: 'purchase',
          method: 'savePurchase',
          label: 'Faktur Pembelian',
          summary: 'INV-100',
          status: 'PENDING',
          createdAt: '2026-12-28T00:00:00.000Z',
          payload: {noFaktur: 'INV-100'},
        },
        {
          id: 'PB2',
          kind: 'purchase',
          method: 'savePurchase',
          label: 'Faktur Pembelian',
          summary: 'INV-100',
          status: 'CONFLICT',
          createdAt: '2026-12-28T00:01:00.000Z',
          payload: {noFaktur: 'inv-100'},
        },
        {
          id: 'OP1',
          kind: 'stockOpname',
          method: 'saveStockOpname',
          label: 'Stok Opname',
          summary: 'B01',
          status: 'PENDING',
          createdAt: '2026-12-28T00:02:00.000Z',
          payload: {ProdukID: 'P1', NoBatch: 'B01'},
        },
        {
          id: 'OP2',
          kind: 'stockOpname',
          method: 'saveStockOpname',
          label: 'Stok Opname',
          summary: 'B01',
          status: 'SYNCED',
          createdAt: '2026-12-28T00:03:00.000Z',
          payload: {ProdukID: 'P1', NoBatch: 'B01'},
        },
      ],
    );

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].keys).toEqual(['mut:PB1', 'mut:PB2']);
  });

  it('normalizes, persists, and computes custom exponential backoff retry policies', () => {
    vi.stubGlobal('localStorage', new MemoryStorage());

    expect(loadRetryPolicy()).toEqual(DEFAULT_OFFLINE_RETRY_POLICY);

    const clamped = normalizeRetryPolicy({
      baseDelayMs: 100,
      backoffMultiplier: 99,
      maxDelayMs: 200,
      jitterRatio: 0.9,
      maxAutoRetries: 50,
      autoRetryEnabled: false,
    });
    expect(clamped).toEqual({
      baseDelayMs: 1_000,
      backoffMultiplier: 6,
      maxDelayMs: 1_000,
      jitterRatio: 0.5,
      maxAutoRetries: 12,
      autoRetryEnabled: false,
    });

    const saved = saveRetryPolicy({
      baseDelayMs: 4_000,
      backoffMultiplier: 2,
      maxDelayMs: 25_000,
      jitterRatio: 0,
      maxAutoRetries: 5,
      autoRetryEnabled: true,
    });
    expect(loadRetryPolicy()).toEqual(saved);
    expect(previewRetrySchedule(saved)).toEqual([4_000, 8_000, 16_000, 25_000, 25_000]);
    expect(getAutoRetryDelayMs(3, saved)).toBe(16_000);
    expect(formatDurationCompactId(65_000)).toBe('1m 5d');
    expect(formatDurationCompactId(120_000)).toBe('2 mnt');

    vi.unstubAllGlobals();
  });

  it('diffs, merges, and summarizes conflicting queue payloads accurately', () => {
    const left = {
      idempotencyKey: 'PB_A',
      noFaktur: 'INV-100',
      supplier: 'PT Sehat',
      total: 100000,
      items: [{ProdukID: 'P1', NoBatch: 'B01', qty: 10}],
      noteOnlyLeft: 'urgent',
    };
    const right = {
      idempotencyKey: 'PB_B',
      noFaktur: 'INV-100',
      supplier: 'PT Sehat',
      total: 125000,
      items: [{ProdukID: 'P1', NoBatch: 'B01', qty: 12}],
      noteOnlyRight: 'revisi',
    };

    const diff = diffQueuePayloads(left, right);
    expect(diff.counts.same).toBe(2);
    expect(diff.counts.changed).toBe(3);
    expect(diff.counts.onlyLeft).toBe(1);
    expect(diff.counts.onlyRight).toBe(1);
    expect(diff.counts.totalDiffs).toBe(5);

    const merged = buildMergedPayload(left, right, {
      total: 'right',
      items: 'right',
      noteOnlyLeft: 'left',
      noteOnlyRight: 'right',
    });
    expect(merged.idempotencyKey).toBe('PB_A');
    expect(merged.total).toBe(125000);
    expect(merged.noteOnlyLeft).toBe('urgent');
    expect(merged.noteOnlyRight).toBe('revisi');
    expect(buildQueueItemSummary('purchase', merged)).toBe('INV-100 · 1 item');
  });
});

