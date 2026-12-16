import {apotekApi} from './apotekApi';
import type {Product, StockBatch, UserSession} from '../types/apotek';

export interface KasirBatchMeta {
  totalQty: number;
  usableQty: number;
  expiredQty: number;
  nextBatch: StockBatch | null;
  batches: StockBatch[];
  expiredBatches: StockBatch[];
  nearestExpired: string;
  locationHint: string;
  batchSearchText: string;
}

export interface KasirCatalogSnapshot {
  products: Product[];
  batches: StockBatch[];
  dataRevision?: Record<string, string | number>;
  savedAt: number;
}

interface IndexedProductRecord {
  product: Product;
  pid: string;
  nameLower: string;
  codeLower: string;
  barcodeLower: string;
  extraLower: string;
  nameTokens: string[];
  allTokens: string[];
}

export interface KasirLocalIndex {
  size: number;
  findByBarcodeOrCode: (rawCode: string) => {product: Product; scannedBatch?: string} | null;
  findById: (id: string | number) => Product | undefined;
  search: (query: string, limit?: number) => Product[];
}

const KASIR_SNAPSHOT_PREFIX = 'apotek_kasir_idx_v1_';
const KASIR_SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const MAX_SNAPSHOT_PRODUCTS = 3000;
const MAX_SNAPSHOT_BATCHES = 4000;
const INVENTORY_MEMORY_TTL_MS = 60_000;

let cachedInventoryEntry: {
  scope: string;
  revToken: string;
  fetchedAt: number;
  batches: StockBatch[];
} | null = null;
let inflightInventoryRequest: {
  key: string;
  promise: Promise<StockBatch[]>;
} | null = null;

const productBatchCache = new Map<string, {fetchedAt: number; batches: StockBatch[]}>();
const inflightProductBatches = new Map<string, Promise<StockBatch[]>>();

export function buildKasirScope(user: UserSession | null | undefined): string {
  if (!user) return '';
  const tenant = String(user.tenantId || user.tenantCode || 'DEFAULT').trim();
  const uid = String(user.id || user.userId || user.email || user.username || '').trim();
  if (!uid) return '';
  return `${tenant}::${uid}`;
}

export function buildKasirRevisionToken(
  dataRevision: Record<string, string | number> | undefined,
): string {
  if (!dataRevision) return '0';
  return [
    String(dataRevision.product ?? ''),
    String(dataRevision.masterProduct ?? ''),
    String(dataRevision.stock ?? ''),
    String(dataRevision.sales ?? ''),
    String(dataRevision.purchase ?? ''),
  ].join('|');
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeExpiry(raw: unknown): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  const iso = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : str;
}

function buildMetaFromBatchList(list: StockBatch[], todayStr: string): KasirBatchMeta {
  const usable: StockBatch[] = [];
  const expired: StockBatch[] = [];
  let totalQty = 0;
  let usableQty = 0;
  let expiredQty = 0;
  const searchTokens = new Set<string>();

  for (let i = 0; i < list.length; i += 1) {
    const b = list[i];
    const qty = Number(b.Qty ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    totalQty += qty;

    const exp = normalizeExpiry(b.Expired);
    const batchNo = String(b.NoBatch || '').trim();
    const locRaw = (b as StockBatch & {Lokasi?: string}).Lokasi;
    const loc = String(b.LokasiDetail || locRaw || b.LokasiRak || '').trim();
    if (batchNo) searchTokens.add(batchNo.toLowerCase());
    if (loc) searchTokens.add(loc.toLowerCase());

    if (exp && exp < todayStr) {
      expiredQty += qty;
      expired.push(b);
    } else {
      usableQty += qty;
      usable.push(b);
    }
  }

  usable.sort((a, b) => {
    const expA = normalizeExpiry(a.Expired) || '9999-12-31';
    const expB = normalizeExpiry(b.Expired) || '9999-12-31';
    if (expA !== expB) return expA.localeCompare(expB);
    return String(a.NoBatch || '').localeCompare(String(b.NoBatch || ''));
  });

  const nextBatch = usable[0] || null;
  const nextBatchLoc = (nextBatch as (StockBatch & {Lokasi?: string}) | null)?.Lokasi;
  const locationHint = nextBatch
    ? String(nextBatch.LokasiDetail || nextBatchLoc || nextBatch.LokasiRak || '').trim()
    : '';

  return {
    totalQty,
    usableQty,
    expiredQty,
    nextBatch,
    batches: usable,
    expiredBatches: expired,
    nearestExpired: nextBatch ? normalizeExpiry(nextBatch.Expired) : '',
    locationHint,
    batchSearchText: Array.from(searchTokens).join(' '),
  };
}

export function buildFefoBatchMap(
  batches: StockBatch[],
  todayStr: string = getTodayIso(),
): Map<string, KasirBatchMeta> {
  const grouped = new Map<string, StockBatch[]>();
  for (let i = 0; i < batches.length; i += 1) {
    const b = batches[i];
    if (!b || b.ProdukID == null) continue;
    const pid = String(b.ProdukID);
    let bucket = grouped.get(pid);
    if (!bucket) {
      bucket = [];
      grouped.set(pid, bucket);
    }
    bucket.push(b);
  }

  const out = new Map<string, KasirBatchMeta>();
  grouped.forEach((list, pid) => {
    out.set(pid, buildMetaFromBatchList(list, todayStr));
  });
  return out;
}

export function mergeProductBatchesIntoMap(
  prevMap: Map<string, KasirBatchMeta>,
  updates: Array<{productId: string; batches: StockBatch[]}>,
  todayStr: string = getTodayIso(),
): Map<string, KasirBatchMeta> {
  if (!updates.length) return prevMap;
  const next = new Map(prevMap);
  for (const item of updates) {
    next.set(item.productId, buildMetaFromBatchList(item.batches, todayStr));
  }
  return next;
}

export function deductFefoBatchesLocally(
  prevMap: Map<string, KasirBatchMeta>,
  stockChanges: Array<{ProdukID: string | number; delta: number}> | undefined,
  todayStr: string = getTodayIso(),
): Map<string, KasirBatchMeta> {
  if (!Array.isArray(stockChanges) || !stockChanges.length || prevMap.size === 0) {
    return prevMap;
  }

  const deltaByPid = new Map<string, number>();
  for (const ch of stockChanges) {
    const pid = String(ch.ProdukID || '');
    const d = Number(ch.delta || 0);
    if (!pid || !Number.isFinite(d) || d === 0) continue;
    deltaByPid.set(pid, (deltaByPid.get(pid) || 0) + d);
  }
  if (deltaByPid.size === 0) return prevMap;

  const next = new Map(prevMap);
  deltaByPid.forEach((delta, pid) => {
    const current = next.get(pid);
    if (!current || delta >= 0) return;

    let remainingToDeduct = Math.abs(delta);
    const updatedUsable: StockBatch[] = [];
    for (const batch of current.batches) {
      const qty = Number(batch.Qty ?? 0);
      if (qty <= 0) continue;
      if (remainingToDeduct <= 0) {
        updatedUsable.push(batch);
        continue;
      }
      const take = Math.min(qty, remainingToDeduct);
      remainingToDeduct -= take;
      const left = qty - take;
      if (left > 0) {
        updatedUsable.push({...batch, Qty: left});
      }
    }
    next.set(pid, buildMetaFromBatchList([...updatedUsable, ...current.expiredBatches], todayStr));
  });

  return next;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s/|,\-_.()]+/)
    .filter(Boolean);
}

export function buildKasirLocalIndex(
  products: Product[],
  batchMap?: Map<string, KasirBatchMeta>,
): KasirLocalIndex {
  const byId = new Map<string, Product>();
  const byBarcode = new Map<string, Product>();
  const byCode = new Map<string, Product>();
  const records: IndexedProductRecord[] = [];
  const prefixBucket = new Map<string, number[]>();

  const registerBucket = (prefixKey: string, recIdx: number) => {
    if (!prefixKey) return;
    let list = prefixBucket.get(prefixKey);
    if (!list) {
      list = [];
      prefixBucket.set(prefixKey, list);
    }
    if (list[list.length - 1] !== recIdx) {
      list.push(recIdx);
    }
  };

  for (let i = 0; i < products.length; i += 1) {
    const p = products[i];
    if (!p || p.ID == null) continue;
    if (String(p.Status || 'AKTIF').toUpperCase() !== 'AKTIF') continue;

    const pid = String(p.ID);
    byId.set(pid, p);

    const barcodeNorm = String(p.Barcode || '').trim().toLowerCase();
    const codeNorm = String(p.KodeProduk || '').trim().toLowerCase();
    const nameLower = String(p.NamaProduk || '').trim().toLowerCase();

    if (barcodeNorm && !byBarcode.has(barcodeNorm)) {
      byBarcode.set(barcodeNorm, p);
    }
    if (codeNorm && !byCode.has(codeNorm)) {
      byCode.set(codeNorm, p);
    }

    const batchMeta = batchMap?.get(pid);
    const extraParts = [
      p.KategoriNama || '',
      p.RakNama || '',
      p.JenisObat || '',
      batchMeta?.batchSearchText || '',
    ];
    const extraLower = extraParts.join(' ').toLowerCase();
    const nameTokens = tokenize(nameLower);
    const allTokens = Array.from(
      new Set([
        ...nameTokens,
        ...tokenize(codeNorm),
        ...tokenize(barcodeNorm),
        ...tokenize(extraLower),
      ]),
    );

    const recIdx = records.length;
    records.push({
      product: p,
      pid,
      nameLower,
      codeLower: codeNorm,
      barcodeLower: barcodeNorm,
      extraLower,
      nameTokens,
      allTokens,
    });

    // Index 2-character token prefixes for instant candidate narrowing on large catalogs
    for (const tok of allTokens) {
      if (tok.length >= 2) {
        registerBucket(tok.slice(0, 2), recIdx);
      } else {
        registerBucket(tok, recIdx);
      }
    }
  }

  const findByBarcodeOrCode = (
    rawCode: string,
  ): {product: Product; scannedBatch?: string} | null => {
    const trimmed = String(rawCode || '').trim();
    if (!trimmed) return null;
    const directKey = trimmed.toLowerCase();

    const directHit = byBarcode.get(directKey) || byCode.get(directKey);
    if (directHit) return {product: directHit};

    if (trimmed.includes('|')) {
      const parts = trimmed.split('|').map((s) => s.trim());
      const firstKey = (parts[0] || '').toLowerCase();
      const batchHint = parts[1] || undefined;
      if (firstKey) {
        const partHit =
          byBarcode.get(firstKey) || byCode.get(firstKey) || byId.get(parts[0] || '');
        if (partHit) {
          return {product: partHit, scannedBatch: batchHint};
        }
      }
    }
    return null;
  };

  const search = (query: string, limit = 40): Product[] => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) {
      return records.slice(0, limit).map((r) => r.product);
    }

    // Fast path for exact barcode or code scans typed into search input
    const exactMatch = byBarcode.get(q) || byCode.get(q);

    const qTokens = tokenize(q);
    if (qTokens.length === 0) {
      return records.slice(0, limit).map((r) => r.product);
    }

    // Narrow candidate set using smallest bucket when token length >= 2
    let candidateIndices: number[] | null = null;
    for (const qt of qTokens) {
      if (qt.length < 2) continue;
      const bucket = prefixBucket.get(qt.slice(0, 2));
      if (!bucket) {
        return exactMatch ? [exactMatch] : [];
      }
      if (!candidateIndices || bucket.length < candidateIndices.length) {
        candidateIndices = bucket;
      }
    }

    const scored: Array<{score: number; name: string; product: Product}> = [];
    const seen = new Set<number>();

    const evaluateIndex = (idx: number) => {
      if (seen.has(idx)) return;
      seen.add(idx);
      const rec = records[idx];

      // Every query token must match somewhere in name, code, barcode, or extra/batch metadata
      for (const qt of qTokens) {
        const matchedToken =
          rec.nameLower.includes(qt) ||
          rec.codeLower.includes(qt) ||
          rec.barcodeLower.includes(qt) ||
          rec.extraLower.includes(qt);
        if (!matchedToken) return;
      }

      let score = 0;
      if (rec.barcodeLower === q || rec.codeLower === q) score += 1000;
      else if (rec.nameLower === q) score += 600;
      else if (rec.codeLower.startsWith(q) || rec.barcodeLower.startsWith(q)) score += 320;
      else if (rec.nameLower.startsWith(q)) score += 240;
      else if (rec.nameTokens.some((t) => t.startsWith(qTokens[0]))) score += 160;
      else if (rec.nameLower.includes(q)) score += 110;
      else score += 45;

      // Boost products that still have usable FEFO stock so cashiers pick sellable stock first
      const stok = batchMap?.get(rec.pid)?.usableQty ?? Number(rec.product.Stok ?? 0);
      if (stok > 0) score += 12;

      scored.push({score, name: rec.nameLower, product: rec.product});
    };

    if (candidateIndices) {
      for (let i = 0; i < candidateIndices.length; i += 1) {
        evaluateIndex(candidateIndices[i]);
      }
    } else {
      for (let i = 0; i < records.length; i += 1) {
        evaluateIndex(i);
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    });

    const out = scored.slice(0, limit).map((item) => item.product);
    if (exactMatch && !out.some((p) => String(p.ID) === String(exactMatch.ID))) {
      return [exactMatch, ...out.slice(0, Math.max(0, limit - 1))];
    }
    return out;
  };

  return {
    size: records.length,
    findByBarcodeOrCode,
    findById: (id: string | number) => byId.get(String(id)),
    search,
  };
}

export function loadKasirSnapshot(scope: string): KasirCatalogSnapshot | null {
  if (!scope || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${KASIR_SNAPSHOT_PREFIX}${scope}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KasirCatalogSnapshot;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.products)) {
      return null;
    }
    const age = Date.now() - Number(parsed.savedAt || 0);
    if (!Number.isFinite(age) || age < 0 || age > KASIR_SNAPSHOT_MAX_AGE_MS) {
      localStorage.removeItem(`${KASIR_SNAPSHOT_PREFIX}${scope}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveKasirSnapshot(
  scope: string,
  payload: Omit<KasirCatalogSnapshot, 'savedAt'>,
): void {
  if (!scope || typeof localStorage === 'undefined') return;
  if (!payload.products.length && !payload.batches.length) return;
  try {
    const compact: KasirCatalogSnapshot = {
      products: payload.products.slice(0, MAX_SNAPSHOT_PRODUCTS),
      batches: payload.batches.slice(0, MAX_SNAPSHOT_BATCHES),
      dataRevision: payload.dataRevision,
      savedAt: Date.now(),
    };
    localStorage.setItem(`${KASIR_SNAPSHOT_PREFIX}${scope}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

export async function prefetchInventoryBatches(
  scope: string,
  revToken: string,
): Promise<StockBatch[]> {
  if (
    cachedInventoryEntry &&
    cachedInventoryEntry.scope === scope &&
    cachedInventoryEntry.revToken === revToken &&
    Date.now() - cachedInventoryEntry.fetchedAt < INVENTORY_MEMORY_TTL_MS
  ) {
    return cachedInventoryEntry.batches;
  }

  const reqKey = `${scope}|${revToken}`;
  if (inflightInventoryRequest && inflightInventoryRequest.key === reqKey) {
    return inflightInventoryRequest.promise;
  }

  const promise = apotekApi
    .call<StockBatch[]>('getInventory', 'all', 'all', '')
    .then((rows) => {
      const list = (Array.isArray(rows) ? rows : []).filter(
        (b) => b && b.ProdukID != null && Number(b.Qty ?? 0) > 0,
      );
      cachedInventoryEntry = {
        scope,
        revToken,
        fetchedAt: Date.now(),
        batches: list,
      };
      return list;
    })
    .finally(() => {
      if (inflightInventoryRequest?.key === reqKey) {
        inflightInventoryRequest = null;
      }
    });

  inflightInventoryRequest = {key: reqKey, promise};
  return promise;
}

export async function prefetchTargetedProductBatches(
  productIds: string[],
  revToken: string,
): Promise<Array<{productId: string; batches: StockBatch[]}>> {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  if (!uniqueIds.length) return [];

  const results: Array<{productId: string; batches: StockBatch[]}> = [];
  const toFetch: string[] = [];

  for (const pid of uniqueIds) {
    const key = `${revToken}|${pid}`;
    const cached = productBatchCache.get(key);
    if (cached && Date.now() - cached.fetchedAt < INVENTORY_MEMORY_TTL_MS) {
      results.push({productId: pid, batches: cached.batches});
    } else {
      toFetch.push(pid);
    }
  }

  const CONCURRENCY = 3;
  for (let i = 0; i < toFetch.length; i += CONCURRENCY) {
    const chunk = toFetch.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map(async (pid) => {
        const key = `${revToken}|${pid}`;
        let req = inflightProductBatches.get(key);
        if (!req) {
          req = apotekApi
            .call<StockBatch[]>('getProductBatches', pid, true)
            .then((rows) => {
              const list = (Array.isArray(rows) ? rows : []).filter(
                (b) => Number(b.Qty ?? 0) > 0,
              );
              productBatchCache.set(key, {fetchedAt: Date.now(), batches: list});
              return list;
            })
            .finally(() => {
              inflightProductBatches.delete(key);
            });
          inflightProductBatches.set(key, req);
        }
        const batches = await req;
        return {productId: pid, batches};
      }),
    );

    for (const item of settled) {
      if (item.status === 'fulfilled') {
        results.push(item.value);
      }
    }
  }

  return results;
}

export function clearKasirPrefetchMemoryCache(): void {
  cachedInventoryEntry = null;
  inflightInventoryRequest = null;
  productBatchCache.clear();
  inflightProductBatches.clear();
}
