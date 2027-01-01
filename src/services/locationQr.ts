import type {MasterItem, Product, StockBatch} from '../types/apotek';

export type LocationQrFormat = 'url' | 'code';

export type LocationExpiryStatus = 'expired' | 'near' | 'safe' | 'none';

export interface LocationBatchDetail {
  id: string;
  noBatch: string;
  qty: number;
  expired: string;
  expiryStatus: LocationExpiryStatus;
  daysToExpiry: number | null;
  lokasiDetail: string;
  statusStok: string;
}

export interface LocationSkuSummary {
  produkId: string;
  kodeProduk: string;
  barcode: string;
  namaProduk: string;
  satuan: string;
  hargaJual: number;
  totalQty: number;
  batches: LocationBatchDetail[];
  hasExpired: boolean;
  hasNearExpired: boolean;
  source: 'batch' | 'master';
}

export interface LocationRealtimeSummary {
  rackId: string;
  rackName: string;
  locationCode: string;
  totalSku: number;
  totalStok: number;
  totalBatches: number;
  expiredCount: number;
  nearExpiredCount: number;
  items: LocationSkuSummary[];
}

const NEAR_EXPIRY_DAYS = 90;
const LOC_PREFIX = 'LOC:';

/**
 * Mengubah nama/ID rak menjadi kode lokasi singkat standar, misalnya:
 * "Rak A 02" -> "RAK-A-02", "Etalase Depan #1" -> "ETALASE-DEPAN-1"
 */
export function formatLocationCode(name: string, fallbackId?: string | number): string {
  const cleaned = String(name || '')
    .trim()
    .toUpperCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  if (cleaned) return cleaned;
  const idPart = String(fallbackId ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-');
  return idPart ? `RAK-${idPart}` : 'RAK-UMUM';
}

/**
 * Membangun isi teks QR Code berdasarkan format pilihan:
 * - `code`: `LOC:RAK-A-02`
 * - `url`: `https://domain-app/?page=rak&loc=RAK-A-02`
 */
export function buildLocationPayload(
  rack: Pick<MasterItem, 'ID' | 'Nama'>,
  format: LocationQrFormat,
  origin?: string,
): string {
  const code = formatLocationCode(rack.Nama, rack.ID);
  if (format === 'code') {
    return `${LOC_PREFIX}${code}`;
  }
  const baseOrigin =
    (origin || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const query = `page=rak&loc=${encodeURIComponent(code)}`;
  return baseOrigin ? `${baseOrigin}/?${query}` : `/?${query}`;
}

/**
 * Mengekstrak kode lokasi dari hasil pindai QR/input manual.
 * Mendukung:
 * - `LOC:RAK-A-02`
 * - URL penuh dengan `?loc=RAK-A-02` atau path `/locations/RAK-A-02`
 * - Path relatif `/locations/RAK-A-02` atau query `?loc=RAK-A-02`
 * - Kode/nama rak langsung (`RAK-A-02` / `Rak A 02`)
 */
export function parseLocationScanPayload(rawInput: string): string | null {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;

  // Format LOC:...
  if (raw.toUpperCase().startsWith(LOC_PREFIX)) {
    const after = raw.slice(LOC_PREFIX.length).trim();
    return after || null;
  }

  // Format URL penuh
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      const qLoc = parsed.searchParams.get('loc') || parsed.searchParams.get('location');
      if (qLoc && qLoc.trim()) return qLoc.trim();
      const pathMatch = parsed.pathname.match(/\/locations?\/([^/?#]+)/i);
      if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1]).trim();
      return null;
    } catch {
      return null;
    }
  }

  // Format query relatif ?loc=...
  if (raw.startsWith('?') || raw.includes('loc=')) {
    try {
      const qStr = raw.includes('?') ? raw.slice(raw.indexOf('?')) : `?${raw}`;
      const params = new URLSearchParams(qStr);
      const qLoc = params.get('loc') || params.get('location');
      if (qLoc && qLoc.trim()) return qLoc.trim();
    } catch {
      // Lanjut ke parser lain
    }
  }

  // Format path relatif /locations/RAK-A-02
  const relMatch = raw.match(/\/?locations?\/([^/?#]+)/i);
  if (relMatch?.[1]) {
    try {
      return decodeURIComponent(relMatch[1]).trim();
    } catch {
      return relMatch[1].trim();
    }
  }

  return raw;
}

/**
 * Mencocokkan kode hasil pindai ke item master Rak berdasarkan ID, nama asli,
 * kode lokasi terformat (`RAK-A-02`), atau `RAK-<ID>`.
 */
export function matchRackFromCode(racks: MasterItem[], rawInput: string): MasterItem | null {
  const parsed = parseLocationScanPayload(rawInput);
  if (!parsed) return null;
  const targetRaw = parsed.trim().toUpperCase();
  const targetCode = formatLocationCode(parsed);

  for (const r of racks) {
    const idStr = String(r.ID ?? '').trim().toUpperCase();
    const nameStr = String(r.Nama ?? '').trim().toUpperCase();
    const formatted = formatLocationCode(r.Nama, r.ID);
    if (
      (idStr && targetRaw === idStr) ||
      (idStr && targetRaw === `RAK-${idStr}`) ||
      (nameStr && targetRaw === nameStr) ||
      formatted === targetCode
    ) {
      return r;
    }
  }
  return null;
}

function normalizeDateIso(value?: string): string {
  const clean = String(value || '').trim();
  if (!clean) return '';
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  const dt = new Date(clean);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function classifyBatchExpiry(
  expiredRaw?: string,
  todayIso?: string,
): {status: LocationExpiryStatus; daysToExpiry: number | null; normalizedDate: string} {
  const normalizedDate = normalizeDateIso(expiredRaw);
  if (!normalizedDate) {
    return {status: 'none', daysToExpiry: null, normalizedDate: ''};
  }
  const baseIso = normalizeDateIso(todayIso) || normalizeDateIso(new Date().toISOString());
  const expMs = Date.parse(`${normalizedDate}T00:00:00Z`);
  const baseMs = Date.parse(`${baseIso}T00:00:00Z`);
  if (!Number.isFinite(expMs) || !Number.isFinite(baseMs)) {
    return {status: 'none', daysToExpiry: null, normalizedDate};
  }
  const diffDays = Math.round((expMs - baseMs) / 86_400_000);
  if (diffDays < 0) {
    return {status: 'expired', daysToExpiry: diffDays, normalizedDate};
  }
  if (diffDays <= NEAR_EXPIRY_DAYS) {
    return {status: 'near', daysToExpiry: diffDays, normalizedDate};
  }
  return {status: 'safe', daysToExpiry: diffDays, normalizedDate};
}

function isSameRackText(candidate: string | undefined, rack: MasterItem, rackCode: string): boolean {
  const clean = String(candidate || '').trim();
  if (!clean) return false;
  if (clean.toUpperCase() === String(rack.Nama || '').trim().toUpperCase()) return true;
  if (clean.toUpperCase() === String(rack.ID ?? '').trim().toUpperCase()) return true;
  return formatLocationCode(clean) === rackCode;
}

/**
 * Menggabungkan master produk dan data batch real-time untuk satu lokasi rak tertentu.
 */
export function buildLocationRealtimeSummary(
  rack: MasterItem,
  products: Product[],
  batches: StockBatch[],
  options?: {todayIso?: string; unitMap?: Record<string, string>},
): LocationRealtimeSummary {
  const rackId = String(rack.ID ?? '');
  const rackName = String(rack.Nama || '');
  const locationCode = formatLocationCode(rackName, rackId);
  const unitMap = options?.unitMap || {};

  const productsById = new Map<string, Product>();
  const rackProductIds = new Set<string>();

  for (const p of products) {
    const pid = String(p.ID ?? '');
    if (pid) productsById.set(pid, p);
    const sameId = rackId !== '' && String(p.RakID ?? '') === rackId;
    const sameName = isSameRackText(p.RakNama, rack, locationCode);
    if (sameId || sameName) {
      rackProductIds.add(pid);
    }
  }

  const skuMap = new Map<string, LocationSkuSummary>();

  // Kelompokkan batch yang cocok dengan rak ini (berdasarkan LokasiRak batch atau produk milik rak)
  for (const b of batches) {
    const pid = String(b.ProdukID ?? '');
    const matchByBatchRack = isSameRackText(b.LokasiRak, rack, locationCode);
    const matchByProductRack = pid !== '' && rackProductIds.has(pid);
    if (!matchByBatchRack && !matchByProductRack) continue;

    const prod = pid ? productsById.get(pid) : undefined;
    const key = pid || `SKU:${String(b.KodeProduk || b.NamaProduk || b.ID)}`;
    const expiry = classifyBatchExpiry(b.Expired, options?.todayIso);
    const batchQty = Number(b.Qty ?? 0);

    const detail: LocationBatchDetail = {
      id: String(b.ID ?? `${key}-${b.NoBatch || 'DEFAULT'}`),
      noBatch: String(b.NoBatch || 'DEFAULT').trim(),
      qty: Number.isFinite(batchQty) ? batchQty : 0,
      expired: expiry.normalizedDate,
      expiryStatus: expiry.status,
      daysToExpiry: expiry.daysToExpiry,
      lokasiDetail: String(b.LokasiDetail || '').trim(),
      statusStok: String(b.StatusStok || ''),
    };

    const existing = skuMap.get(key);
    if (existing) {
      existing.batches.push(detail);
      existing.totalQty += detail.qty;
      if (detail.expiryStatus === 'expired' && detail.qty > 0) existing.hasExpired = true;
      if (detail.expiryStatus === 'near' && detail.qty > 0) existing.hasNearExpired = true;
    } else {
      skuMap.set(key, {
        produkId: pid,
        kodeProduk: String(prod?.KodeProduk || b.KodeProduk || '-'),
        barcode: String(prod?.Barcode || ''),
        namaProduk: String(prod?.NamaProduk || b.NamaProduk || 'Produk'),
        satuan: String(
          b.Satuan || prod?.Satuan || (prod?.SatuanID ? unitMap[String(prod.SatuanID)] : '') || 'Unit',
        ),
        hargaJual: Number(prod?.HargaJual || 0),
        totalQty: detail.qty,
        batches: [detail],
        hasExpired: detail.expiryStatus === 'expired' && detail.qty > 0,
        hasNearExpired: detail.expiryStatus === 'near' && detail.qty > 0,
        source: 'batch',
      });
    }
  }

  // Tambahkan produk yang terdaftar di rak namun belum memiliki baris batch pada hasil fetch
  for (const pid of rackProductIds) {
    if (skuMap.has(pid)) continue;
    const prod = productsById.get(pid);
    if (!prod) continue;
    const isInactive = String(prod.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
    if (isInactive) continue;
    const fallbackStok = Number(prod.Stok ?? 0);
    skuMap.set(pid, {
      produkId: pid,
      kodeProduk: String(prod.KodeProduk || '-'),
      barcode: String(prod.Barcode || ''),
      namaProduk: String(prod.NamaProduk || 'Produk'),
      satuan: String(
        prod.Satuan || (prod.SatuanID ? unitMap[String(prod.SatuanID)] : '') || 'Unit',
      ),
      hargaJual: Number(prod.HargaJual || 0),
      totalQty: Number.isFinite(fallbackStok) ? fallbackStok : 0,
      batches: [],
      hasExpired: false,
      hasNearExpired: false,
      source: 'master',
    });
  }

  const items = Array.from(skuMap.values()).map((item) => {
    const sortedBatches = [...item.batches].sort((a, b) => {
      if (a.expired && b.expired) return a.expired.localeCompare(b.expired);
      if (a.expired) return -1;
      if (b.expired) return 1;
      return a.noBatch.localeCompare(b.noBatch);
    });
    return {...item, batches: sortedBatches};
  });

  items.sort((a, b) => a.namaProduk.localeCompare(b.namaProduk, 'id'));

  let totalStok = 0;
  let totalBatches = 0;
  let expiredCount = 0;
  let nearExpiredCount = 0;

  for (const item of items) {
    totalStok += item.totalQty;
    totalBatches += item.batches.length;
    for (const batch of item.batches) {
      if (batch.qty > 0 && batch.expiryStatus === 'expired') expiredCount += 1;
      else if (batch.qty > 0 && batch.expiryStatus === 'near') nearExpiredCount += 1;
    }
  }

  return {
    rackId,
    rackName,
    locationCode,
    totalSku: items.length,
    totalStok,
    totalBatches,
    expiredCount,
    nearExpiredCount,
    items,
  };
}

/**
 * Membaca parameter lokasi dari URL browser (`?loc=...`, `?location=...`, atau `/locations/...`).
 */
export function readPendingLocationFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const qLoc = params.get('loc') || params.get('location');
    if (qLoc && qLoc.trim()) return qLoc.trim();
    const pathMatch = window.location.pathname.match(/\/locations?\/([^/?#]+)/i);
    if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1]).trim();
  } catch {
    return null;
  }
  return null;
}

/**
 * Menghapus query `?loc=` atau path `/locations/...` dari URL bar tanpa memuat ulang halaman.
 */
export function clearPendingLocationFromUrl(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has('loc')) {
      url.searchParams.delete('loc');
      changed = true;
    }
    if (url.searchParams.has('location')) {
      url.searchParams.delete('location');
      changed = true;
    }
    if (/\/locations?\/[^/?#]+/i.test(url.pathname)) {
      url.pathname = '/';
      changed = true;
    }
    if (changed) {
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', next);
    }
  } catch {
    // Abaikan jika browser membatasi history API
  }
}
