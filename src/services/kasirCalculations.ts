import type {StockBatch} from '../types/apotek';

export interface KasirCartCalculationItem {
  Qty: number;
  HargaJual: number;
  biayaRacik?: number;
  JenisObat?: string;
}

export interface KasirCartTotals {
  subtotal: number;
  barangSubtotal: number;
  biayaRacikTotal: number;
  discountPercentApplied: number;
  discount: number;
  afterDiscount: number;
  taxPercentApplied: number;
  tax: number;
  total: number;
}

export interface PrescriptionDiscountOptions {
  jenisTransaksi: 'Tanpa Resep' | 'Resep';
  discountPercent: number;
  includeBiayaRacik?: boolean;
  maxDiscountAmount?: number | null;
}

export interface PrescriptionDiscountResult {
  isPrescription: boolean;
  hasObatKeras: boolean;
  eligibleBase: number;
  discountPercentApplied: number;
  rawDiscount: number;
  discountAmount: number;
  cappedByLimit: boolean;
}

export interface CashChangeResult {
  total: number;
  receivedCash: number;
  change: number;
  shortfall: number;
  isSufficient: boolean;
}

export interface BatchMarginResult {
  hargaBeli: number;
  hargaJual: number;
  qty: number;
  cogs: number;
  revenue: number;
  marginPerUnit: number;
  marginTotal: number;
  marginPercent: number;
  markupPercent: number;
  isLoss: boolean;
}

export interface FefoBatchAllocation {
  noBatch: string;
  expired: string;
  qty: number;
  hargaBeli: number;
  cogs: number;
  revenue: number;
  marginRp: number;
  marginPercent: number;
}

export interface FefoBatchMarginAllocationResult {
  requestedQty: number;
  allocatedQty: number;
  shortfallQty: number;
  sellingPrice: number;
  allocations: FefoBatchAllocation[];
  skippedExpiredQty: number;
  totalCogs: number;
  totalRevenue: number;
  weightedAvgCost: number;
  totalMarginRp: number;
  totalMarginPercent: number;
  isLoss: boolean;
}

function normalizeIsoDate(raw: unknown): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : str;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function safeNonNegative(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * Menghitung ringkasan total transaksi kasir (barang, biaya racik, diskon, pajak, dan grand total).
 */
export function calculateCartTotals(
  cart: KasirCartCalculationItem[],
  discountPercent: number,
  taxPercent: number,
): KasirCartTotals {
  let barangSubtotal = 0;
  let biayaRacikTotal = 0;

  for (let i = 0; i < cart.length; i += 1) {
    const item = cart[i];
    const qty = safeNonNegative(item.Qty);
    const hargaJual = safeNonNegative(item.HargaJual);
    const biayaRacik = safeNonNegative(item.biayaRacik);
    barangSubtotal += qty * hargaJual;
    biayaRacikTotal += biayaRacik;
  }

  const subtotal = barangSubtotal + biayaRacikTotal;
  const discountPercentApplied = clampPercent(Number(discountPercent || 0));
  const discount = Math.round(subtotal * (discountPercentApplied / 100));
  const afterDiscount = Math.max(0, subtotal - discount);
  const taxPercentApplied = clampPercent(Number(taxPercent || 0));
  const tax = Math.round(afterDiscount * (taxPercentApplied / 100));
  const total = Math.max(0, afterDiscount + tax);

  return {
    subtotal,
    barangSubtotal,
    biayaRacikTotal,
    discountPercentApplied,
    discount,
    afterDiscount,
    taxPercentApplied,
    tax,
    total,
  };
}

/**
 * Menghitung diskon khusus transaksi resep dengan opsi pengecualian biaya racik dan batas nominal maksimum.
 */
export function calculatePrescriptionDiscount(
  cart: KasirCartCalculationItem[],
  options: PrescriptionDiscountOptions,
): PrescriptionDiscountResult {
  const isPrescription = options.jenisTransaksi === 'Resep';
  const hasObatKeras = cart.some(
    (item) => String(item.JenisObat || '').trim().toLowerCase() === 'keras',
  );

  const includeBiayaRacik = options.includeBiayaRacik ?? false;
  const eligibleBase = cart.reduce((sum, item) => {
    const base = safeNonNegative(item.Qty) * safeNonNegative(item.HargaJual);
    const racik = includeBiayaRacik ? safeNonNegative(item.biayaRacik) : 0;
    return sum + base + racik;
  }, 0);

  if (!isPrescription || eligibleBase <= 0) {
    return {
      isPrescription,
      hasObatKeras,
      eligibleBase,
      discountPercentApplied: 0,
      rawDiscount: 0,
      discountAmount: 0,
      cappedByLimit: false,
    };
  }

  const discountPercentApplied = clampPercent(Number(options.discountPercent || 0));
  const rawDiscount = Math.round(eligibleBase * (discountPercentApplied / 100));
  const hasCap =
    options.maxDiscountAmount !== undefined &&
    options.maxDiscountAmount !== null &&
    Number.isFinite(options.maxDiscountAmount) &&
    options.maxDiscountAmount >= 0;

  const cap = hasCap ? Math.round(Number(options.maxDiscountAmount)) : rawDiscount;
  const discountAmount = Math.min(eligibleBase, Math.min(rawDiscount, cap));
  const cappedByLimit = hasCap && rawDiscount > cap;

  return {
    isPrescription,
    hasObatKeras,
    eligibleBase,
    discountPercentApplied,
    rawDiscount,
    discountAmount,
    cappedByLimit,
  };
}

/**
 * Menghitung kembalian atau kekurangan pembayaran tunai kasir.
 */
export function calculateCashChange(total: number, receivedCash: number): CashChangeResult {
  const safeTotal = safeNonNegative(total);
  const safeCash = safeNonNegative(receivedCash);
  const diff = safeCash - safeTotal;
  return {
    total: safeTotal,
    receivedCash: safeCash,
    change: diff >= 0 ? diff : 0,
    shortfall: diff < 0 ? Math.abs(diff) : 0,
    isSufficient: diff >= 0,
  };
}

/**
 * Menghitung margin laba kotor dan markup untuk satu harga beli/jual produk atau batch.
 */
export function calculateBatchMargin(
  hargaBeli: number,
  hargaJual: number,
  qty = 1,
): BatchMarginResult {
  const buy = safeNonNegative(hargaBeli);
  const sell = safeNonNegative(hargaJual);
  const safeQty = safeNonNegative(qty);
  const cogs = buy * safeQty;
  const revenue = sell * safeQty;
  const marginPerUnit = sell - buy;
  const marginTotal = revenue - cogs;
  const marginPercent = revenue > 0 ? Number(((marginTotal / revenue) * 100).toFixed(2)) : 0;
  const markupPercent = cogs > 0 ? Number(((marginTotal / cogs) * 100).toFixed(2)) : 0;

  return {
    hargaBeli: buy,
    hargaJual: sell,
    qty: safeQty,
    cogs,
    revenue,
    marginPerUnit,
    marginTotal,
    marginPercent,
    markupPercent,
    isLoss: safeQty > 0 && sell < buy,
  };
}

/**
 * Mengalokasikan kuantitas jual ke batch aktif berurutan FEFO (mengabaikan batch kedaluwarsa)
 * lalu menghitung HPP rata-rata tertimbang dan margin laba kotor per batch maupun agregat.
 */
export function allocateFefoBatchMargins(
  batches: StockBatch[],
  requestedQty: number,
  sellingPrice: number,
  todayStr: string = new Date().toISOString().slice(0, 10),
): FefoBatchMarginAllocationResult {
  const reqQty = safeNonNegative(requestedQty);
  const sell = safeNonNegative(sellingPrice);
  const usable: StockBatch[] = [];
  let skippedExpiredQty = 0;

  for (let i = 0; i < batches.length; i += 1) {
    const b = batches[i];
    const qty = safeNonNegative(b?.Qty);
    if (qty <= 0) continue;
    const exp = normalizeIsoDate(b.Expired);
    if (exp && exp < todayStr) {
      skippedExpiredQty += qty;
      continue;
    }
    usable.push(b);
  }

  usable.sort((a, b) => {
    const expA = normalizeIsoDate(a.Expired) || '9999-12-31';
    const expB = normalizeIsoDate(b.Expired) || '9999-12-31';
    if (expA !== expB) return expA.localeCompare(expB);
    return String(a.NoBatch || '').localeCompare(String(b.NoBatch || ''));
  });

  let remaining = reqQty;
  let allocatedQty = 0;
  let totalCogs = 0;
  let totalRevenue = 0;
  const allocations: FefoBatchAllocation[] = [];

  for (let i = 0; i < usable.length && remaining > 0; i += 1) {
    const batch = usable[i];
    const available = safeNonNegative(batch.Qty);
    const take = Math.min(available, remaining);
    if (take <= 0) continue;

    const buy = safeNonNegative(batch.HargaBeli);
    const margin = calculateBatchMargin(buy, sell, take);

    allocations.push({
      noBatch: String(batch.NoBatch || '-'),
      expired: normalizeIsoDate(batch.Expired),
      qty: take,
      hargaBeli: buy,
      cogs: margin.cogs,
      revenue: margin.revenue,
      marginRp: margin.marginTotal,
      marginPercent: margin.marginPercent,
    });

    remaining -= take;
    allocatedQty += take;
    totalCogs += margin.cogs;
    totalRevenue += margin.revenue;
  }

  const totalMarginRp = totalRevenue - totalCogs;
  const weightedAvgCost = allocatedQty > 0 ? Number((totalCogs / allocatedQty).toFixed(2)) : 0;
  const totalMarginPercent =
    totalRevenue > 0 ? Number(((totalMarginRp / totalRevenue) * 100).toFixed(2)) : 0;

  return {
    requestedQty: reqQty,
    allocatedQty,
    shortfallQty: Math.max(0, reqQty - allocatedQty),
    sellingPrice: sell,
    allocations,
    skippedExpiredQty,
    totalCogs,
    totalRevenue,
    weightedAvgCost,
    totalMarginRp,
    totalMarginPercent,
    isLoss: allocatedQty > 0 && totalMarginRp < 0,
  };
}
