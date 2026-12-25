import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isQueueItemForCurrentTenant,
  isSafeNetworkOfflineError,
  normalizeLoadedOfflineQueue,
  patchOfflineQueueItem,
  upsertOfflineQueueItem,
} from '../src/services/offlineQueue';
import type {OfflineSaleQueueItem, UserSession} from '../src/types/apotek';

const baseItem = (overrides: Partial<OfflineSaleQueueItem> = {}): OfflineSaleQueueItem => ({
  id: 'OFF-TEST-1',
  status: 'PENDING',
  createdAt: '2026-12-25T09:00:00.000Z',
  payload: {idempotencyKey: 'SALE_2026-12-25_1_abc', noStruk: 'OFF-TEST-1', items: []},
  receipt: {
    noStruk: 'OFF-TEST-1',
    tanggal: '2026-12-25',
    customer: 'Umum',
    metodePembayaran: 'Cash',
    jenisTransaksi: 'Tanpa Resep',
    items: [],
    gross: 10000,
    discount: 0,
    tax: 0,
    total: 10000,
  },
  ...overrides,
});

const tenantA: UserSession = {
  nama: 'Kasir A',
  email: 'a@apotek.local',
  role: 'KASIR',
  tenantId: 'TENANT-A',
};

const tenantB: UserSession = {
  nama: 'Kasir B',
  email: 'b@apotek.local',
  role: 'KASIR',
  tenantId: 'TENANT-B',
};

test('normalizeLoadedOfflineQueue resets interrupted SYNCING items back to PENDING and drops corrupt entries', () => {
  const result = normalizeLoadedOfflineQueue([
    null,
    {id: 'BAD-MISSING-PAYLOAD'},
    baseItem({id: 'SYNC-1', status: 'SYNCING'}),
    baseItem({id: 'SYNC-1', status: 'FAILED'}),
    baseItem({id: 'DONE-1', status: 'SYNCED'}),
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].id, 'SYNC-1');
  assert.equal(result[0].status, 'PENDING');
  assert.equal(result[1].id, 'DONE-1');
  assert.equal(result[1].status, 'SYNCED');
});

test('upsertOfflineQueueItem prevents duplicate entries by id or idempotencyKey', () => {
  const first = baseItem({id: 'OFF-1', payload: {idempotencyKey: 'KEY-1', items: []}});
  const dupKey = baseItem({
    id: 'OFF-2',
    status: 'PENDING',
    payload: {idempotencyKey: 'KEY-1', items: []},
  });
  const second = baseItem({id: 'OFF-3', payload: {idempotencyKey: 'KEY-2', items: []}});
  let q = upsertOfflineQueueItem([], first);
  q = upsertOfflineQueueItem(q, dupKey);
  q = upsertOfflineQueueItem(q, second);
  assert.equal(q.length, 2);
  assert.equal(q[0].id, 'OFF-2');
  assert.equal(q[1].id, 'OFF-3');
});

test('patchOfflineQueueItem preserves concurrently added items when marking sync completion', () => {
  const initial = [baseItem({id: 'OFF-1'}), baseItem({id: 'OFF-2'})];
  const patched = patchOfflineQueueItem(initial, 'OFF-1', {status: 'SYNCED', attempts: 1});
  assert.equal(patched.length, 2);
  assert.equal(patched[0].status, 'SYNCED');
  assert.equal(patched[0].attempts, 1);
  assert.equal(patched[1].status, 'PENDING');
});

test('tenant scoping prevents Tenant A offline sales from syncing under Tenant B while keeping legacy entries', () => {
  const taggedA = baseItem({tenantScope: 'TENANT-A'});
  const legacy = baseItem({tenantScope: ''});
  assert.equal(isQueueItemForCurrentTenant(taggedA, tenantA), true);
  assert.equal(isQueueItemForCurrentTenant(taggedA, tenantB), false);
  assert.equal(isQueueItemForCurrentTenant(legacy, tenantB), true);
});

test('isSafeNetworkOfflineError accepts transport/offline failures and rejects backend/business errors', () => {
  assert.equal(
    isSafeNetworkOfflineError(new Error('Perangkat sedang offline. API server tidak dapat diakses.')),
    true,
  );
  assert.equal(isSafeNetworkOfflineError(new Error('Failed to fetch')), true);
  const businessErr = Object.assign(new Error('Stok tidak mencukupi.'), {code: 'BACKEND_ERROR'});
  assert.equal(isSafeNetworkOfflineError(businessErr), false);
  const inProgressErr = Object.assign(new Error('Permintaan masih diproses offline.'), {
    code: 'GATEWAY_REQUEST_IN_PROGRESS',
  });
  assert.equal(isSafeNetworkOfflineError(inProgressErr), false);
});
