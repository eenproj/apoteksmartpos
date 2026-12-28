import React, {Suspense, lazy, useCallback, useEffect, useMemo, useState} from 'react';
import {
  Ban,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Eye,
  Filter,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';

const KasirEtiketPrintModal = lazy(() =>
  import('../components/kasir/KasirEtiketPrintModal').then((m) => ({
    default: m.KasirEtiketPrintModal,
  })),
);
const ReceiptPreviewModal = lazy(() =>
  import('../components/ReceiptPreviewModal').then((m) => ({
    default: m.ReceiptPreviewModal,
  })),
);
import {AnimatedDataSheet} from '../components/AnimatedSheet';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  createOfflineIdempotencyKey,
  getOfflineTenantScope,
  isSafeNetworkOfflineError,
} from '../services/offlineQueue';
import {formatDateID, formatNumberID, formatRupiah, todayInputDate} from '../services/security';
import type {PaginatedResult, SaleReceipt} from '../types/apotek';

interface GroupedSale {
  key: string;
  noStruk: string;
  tanggal: string;
  customer: string;
  metodePembayaran: string;
  jenisTransaksi: string;
  noResep: string;
  status: string;
  gross: number;
  discount: number;
  tax: number;
  total: number;
  items: Array<Record<string, unknown>>;
}

interface GroupedReturn {
  key: string;
  noRetur: string;
  noStruk: string;
  tanggal: string;
  status: string;
  total: number;
  items: Array<Record<string, unknown>>;
}

interface ReturnSaleCartItem {
  ProdukID: string;
  NamaProduk: string;
  NoBatch: string;
  Qty: number;
  MaxQty: number;
  Alasan: string;
}

export const PenjualanPage: React.FC<{mode: 'sales' | 'returns'}> = ({mode}) => {
  const {
    data,
    profile,
    hasFeature,
    saleReturnPresetStruk,
    clearSaleReturnPreset,
    openSaleReturnFromStruk,
    showToast,
    askConfirm,
    refreshBootstrap,
    user,
    enqueueOfflineMutation,
  } = useApotek();

  const canDetail = hasFeature('salesDetailAction');
  const canKebab = hasFeature('salesKebabAction');
  const canEtiket = hasFeature('kasirEtiket');

  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [showSummary, setShowSummary] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [jenisFilter, setJenisFilter] = useState('');

  const [previewReceipt, setPreviewReceipt] = useState<SaleReceipt | null>(null);
  const [etiketReceipt, setEtiketReceipt] = useState<SaleReceipt | null>(null);
  const [detailSale, setDetailSale] = useState<GroupedSale | null>(null);
  const [detailReturn, setDetailReturn] = useState<GroupedReturn | null>(null);

  // Multi-item Sales Return form states
  const [retDate, setRetDate] = useState(todayInputDate());
  const [retStruk, setRetStruk] = useState('');
  const [retProductId, setRetProductId] = useState('');
  const [retBatch, setRetBatch] = useState('');
  const [retQty, setRetQty] = useState('1');
  const [retReason, setRetReason] = useState('');
  const [retBatches, setRetBatches] = useState<Array<{NoBatch: string; QtyDapatDiretur: number}>>([]);
  const [retCart, setRetCart] = useState<ReturnSaleCartItem[]>([]);
  const [soldProductIds, setSoldProductIds] = useState<string[] | null>(null);
  const [retBusy, setRetBusy] = useState(false);

  const productById = useMemo(
    () => new Map((data?.master?.produk || []).map((p) => [String(p.ID), p])),
    [data],
  );

  // Consume preset NoStruk when jumping from Penjualan row
  useEffect(() => {
    if (mode === 'returns' && saleReturnPresetStruk) {
      setRetStruk(saleReturnPresetStruk);
      clearSaleReturnPreset();
    }
  }, [mode, saleReturnPresetStruk, clearSaleReturnPreset]);

  // Load sold product IDs for return dropdown
  useEffect(() => {
    if (mode !== 'returns') return;
    let cancelled = false;
    void apotekApi
      .call<{productIds?: string[]}>('getSoldProductIds')
      .then((res) => {
        if (!cancelled && Array.isArray(res?.productIds)) {
          setSoldProductIds(res.productIds.map(String));
        }
      })
      .catch(() => {
        // Fallback to all products
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const loadData = useCallback(
    async (targetPage = 1) => {
      setLoading(true);
      try {
        const type = mode === 'sales' ? 'sales' : 'salesReturn';
        const res = await apotekApi.call<PaginatedResult<Record<string, unknown>>>(
          'getTransactionsPage',
          type,
          targetPage,
          20,
          {
            q: search,
            from: fromDate,
            to: toDate,
            jenisTransaksi: mode === 'sales' ? jenisFilter : '',
          },
        );
        setRows(Array.isArray(res?.rows) ? res.rows : []);
        setSummary(res?.summary || {});
        setPage(Number(res?.page || targetPage));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
        setTotalRecords(Number(res?.totalRecords || 0));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, search, fromDate, toDate, jenisFilter, showToast],
  );

  useEffect(() => {
    void loadData(1);
  }, [loadData]);

  const groupedSales = useMemo<GroupedSale[]>(() => {
    if (mode !== 'sales') return [];
    const map = new Map<string, GroupedSale>();
    rows.forEach((r) => {
      const noStruk = String(r.NoStruk || r.ID || '-');
      const key = noStruk;
      if (!map.has(key)) {
        map.set(key, {
          key,
          noStruk,
          tanggal: String(r.Tanggal || ''),
          customer: String(r.Customer || 'Umum'),
          metodePembayaran: String(r.MetodePembayaran || 'Cash'),
          jenisTransaksi: String(r.JenisTransaksi || 'Tanpa Resep'),
          noResep: String(r.NoResep || ''),
          status: String(r.Status || 'POSTED').toUpperCase(),
          gross: 0,
          discount: 0,
          tax: 0,
          total: 0,
          items: [],
        });
      }
      const g = map.get(key)!;
      const prod = productById.get(String(r.ProdukID || ''));
      const sub = Number(r.Subtotal ?? Number(r.Qty || 0) * Number(r.HargaJual || 0));
      const disc = Number(r.Discount || 0);
      const tax = Number(r.Tax || 0);
      const grand = Number(r.GrandTotal ?? r.Total ?? sub - disc + tax);
      g.gross += sub;
      g.discount += disc;
      g.tax += tax;
      g.total += grand;
      g.items.push({
        ...r,
        NamaProduk: prod?.NamaProduk || r.ProdukNama || r.NamaProduk || r.ProdukID || 'Produk',
      });
    });
    return Array.from(map.values());
  }, [mode, rows, productById]);

  const groupedReturns = useMemo<GroupedReturn[]>(() => {
    if (mode !== 'returns') return [];
    const map = new Map<string, GroupedReturn>();
    rows.forEach((r) => {
      const noRetur = String(r.NoRetur || r.ID || '-');
      if (!map.has(noRetur)) {
        map.set(noRetur, {
          key: noRetur,
          noRetur,
          noStruk: String(r.NoStruk || '-'),
          tanggal: String(r.Tanggal || ''),
          status: String(r.Status || 'POSTED').toUpperCase(),
          total: 0,
          items: [],
        });
      }
      const g = map.get(noRetur)!;
      const prod = productById.get(String(r.ProdukID || ''));
      const val = Number(r.Total ?? r.Subtotal ?? Number(r.Qty || 0) * Number(r.HargaJual || 0));
      g.total += val;
      g.items.push({
        ...r,
        NamaProduk: prod?.NamaProduk || r.NamaProduk || r.ProdukID || 'Produk',
      });
    });
    return Array.from(map.values());
  }, [mode, rows, productById]);

  const handleCancelSale = async (noStruk: string) => {
    const ok = await askConfirm({
      title: 'Batalkan Transaksi Penjualan',
      message: `Batalkan transaksi ${noStruk}? Stok produk akan dikembalikan otomatis ke persediaan.`,
      confirmText: 'Ya, Batalkan',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('cancelSaleTransaction', noStruk);
      showToast(`Transaksi ${noStruk} berhasil dibatalkan.`);
      await refreshBootstrap();
      void loadData(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membatalkan transaksi.', 'error');
    }
  };

  const toSaleReceipt = (g: GroupedSale): SaleReceipt => ({
    noStruk: g.noStruk,
    tanggal: formatDateID(g.tanggal),
    customer: g.customer,
    metodePembayaran: g.metodePembayaran,
    jenisTransaksi: g.jenisTransaksi,
    noResep: g.noResep,
    gross: g.gross,
    discount: g.discount,
    tax: g.tax,
    total: g.total,
    items: g.items.map((x) => ({
      ProdukID: x.ProdukID as string | number | undefined,
      nama: String(x.NamaProduk || 'Produk'),
      qty: Number(x.Qty || 1),
      harga: Number(x.HargaJual || 0),
      subtotal: Number(x.Subtotal ?? Number(x.Qty || 1) * Number(x.HargaJual || 0)),
      batch: String(x.NoBatch || ''),
      expired: String(x.Expired || ''),
      lokasi: String(x.LokasiDetail || ''),
      racikanNama: String(x.RacikanNama || ''),
      biayaRacik: Number(x.BiayaRacik || 0),
      signa: String(x.Signa || ''),
      labelType:
        String(x.TipeEtiket || 'DALAM').toUpperCase() === 'LUAR' ? 'LUAR' : 'DALAM',
    })),
  });

  const lookupEligibility = async (strukVal: string, prodId: string) => {
    if (!strukVal.trim() || !prodId) {
      setRetBatches([]);
      setRetBatch('');
      return;
    }
    try {
      const res = await apotekApi.call<{
        batches?: Array<{NoBatch: string; QtyDapatDiretur: number}>;
      }>('getSaleReturnEligibility', strukVal.trim(), prodId);
      const list = Array.isArray(res?.batches) ? res.batches : [];
      setRetBatches(list);
      setRetBatch(list.length ? list[0].NoBatch : '');
      if (!list.length) {
        showToast('Tidak ada sisa qty batch yang dapat diretur untuk produk pada struk ini.', 'warning');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memeriksa batch retur.', 'error');
    }
  };

  const addReturnItemToCart = () => {
    if (!retStruk.trim() || !retProductId || !retBatch) {
      showToast('Lengkapi No. Struk, Produk, dan Batch terlebih dahulu.', 'warning');
      return;
    }
    const qty = Number(retQty || 0);
    const batchObj = retBatches.find((b) => b.NoBatch === retBatch);
    const maxQty = Number(batchObj?.QtyDapatDiretur || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      showToast('Kuantitas retur harus lebih dari nol.', 'warning');
      return;
    }
    const alreadyInCart = retCart
      .filter((x) => x.ProdukID === retProductId && x.NoBatch === retBatch)
      .reduce((n, x) => n + x.Qty, 0);
    if (qty + alreadyInCart > maxQty) {
      showToast(`Total qty retur batch ${retBatch} melebihi batas maksimal (${maxQty}).`, 'warning');
      return;
    }
    const prod = productById.get(retProductId);
    setRetCart((prev) => {
      const idx = prev.findIndex((x) => x.ProdukID === retProductId && x.NoBatch === retBatch);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {...next[idx], Qty: next[idx].Qty + qty, Alasan: retReason || next[idx].Alasan};
        return next;
      }
      return [
        ...prev,
        {
          ProdukID: retProductId,
          NamaProduk: prod?.NamaProduk || retProductId,
          NoBatch: retBatch,
          Qty: qty,
          MaxQty: maxQty,
          Alasan: retReason.trim(),
        },
      ];
    });
    setRetQty('1');
    setRetReason('');
  };

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retStruk.trim()) {
      showToast('No. Struk Penjualan wajib diisi.', 'warning');
      return;
    }
    const itemsToPost =
      retCart.length > 0
        ? retCart.map((x) => ({
            ProdukID: x.ProdukID,
            NoBatch: x.NoBatch,
            Qty: x.Qty,
            Alasan: x.Alasan,
          }))
        : retProductId && retBatch
          ? [{ProdukID: retProductId, NoBatch: retBatch, Qty: Number(retQty || 1), Alasan: retReason.trim()}]
          : [];

    if (!itemsToPost.length) {
      showToast('Tambahkan minimal satu item produk ke daftar retur.', 'warning');
      return;
    }

    setRetBusy(true);
    const cleanStruk = retStruk.trim();
    const idempotencyKey = createOfflineIdempotencyKey('RJ', cleanStruk);
    const payload: Record<string, unknown> = {
      tanggal: retDate,
      noStruk: cleanStruk,
      idempotencyKey,
      items: itemsToPost,
    };
    const clearForm = () => {
      setRetStruk('');
      setRetProductId('');
      setRetBatch('');
      setRetBatches([]);
      setRetCart([]);
      setRetReason('');
    };
    const queueReturn = () => {
      const saved = enqueueOfflineMutation({
        id: idempotencyKey,
        kind: 'saleReturn',
        method: 'saveSaleReturn',
        label: 'Retur Penjualan',
        summary: `${cleanStruk} · ${itemsToPost.length} item`,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        tenantScope: getOfflineTenantScope(user) || undefined,
        payload,
      });
      if (saved) {
        showToast(
          `Retur penjualan ${cleanStruk} disimpan ke antrean offline dan akan dikirim saat sinyal stabil.`,
          'warning',
        );
        clearForm();
      } else {
        showToast('Gagal menyimpan retur penjualan ke antrean offline.', 'error');
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueReturn();
      setRetBusy(false);
      return;
    }
    try {
      await apotekApi.call('saveSaleReturn', payload);
      showToast('Retur penjualan berhasil diposting dan stok batch diperbarui.');
      clearForm();
      await refreshBootstrap();
      void loadData(1);
    } catch (err) {
      if (isSafeNetworkOfflineError(err)) {
        queueReturn();
      } else {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan retur.', 'error');
      }
    } finally {
      setRetBusy(false);
    }
  };

  const selectableReturnProducts = useMemo(() => {
    const all = data?.master?.produk || [];
    if (!soldProductIds || !soldProductIds.length) return all;
    const set = new Set(soldProductIds);
    const filtered = all.filter((p) => set.has(String(p.ID)));
    return filtered.length ? filtered : all;
  }, [data, soldProductIds]);

  return (
    <div className="min-w-0 max-w-full space-y-3 sm:space-y-6">
      {mode === 'returns' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 shrink-0 text-cyan-700" />
            <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Input Retur Penjualan Multi-Item
            </h2>
          </div>

          <form onSubmit={submitReturn} className="mt-3 space-y-3 sm:mt-4 sm:space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-6">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-400">
                  Tanggal Retur
                </label>
                <input
                  type="date"
                  value={retDate}
                  onChange={(e) => setRetDate(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-400">
                  No. Struk
                </label>
                <input
                  type="text"
                  value={retStruk}
                  onChange={(e) => setRetStruk(e.target.value)}
                  onBlur={() => void lookupEligibility(retStruk, retProductId)}
                  placeholder="SL-2026..."
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="col-span-2 lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-400">
                  Produk Terjual
                </label>
                <select
                  value={retProductId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRetProductId(val);
                    void lookupEligibility(retStruk, val);
                  }}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:min-h-0 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Pilih produk...</option>
                  {selectableReturnProducts.map((p) => (
                    <option key={String(p.ID)} value={String(p.ID)}>
                      {p.NamaProduk} ({p.KodeProduk})
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 grid grid-cols-[1fr_84px] gap-2.5 sm:contents">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-400">
                    Batch Layak Retur
                  </label>
                  <select
                    value={retBatch}
                    onChange={(e) => setRetBatch(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih batch...</option>
                    {retBatches.map((b) => (
                      <option key={b.NoBatch} value={b.NoBatch}>
                        {b.NoBatch} (maks {b.QtyDapatDiretur})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-400">
                    Qty
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end sm:gap-3">
              <div className="min-w-0 flex-1 sm:min-w-[220px]">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Alasan Retur
                </label>
                <input
                  type="text"
                  value={retReason}
                  onChange={(e) => setRetReason(e.target.value)}
                  placeholder="Contoh: salah obat, kemasan rusak, dll."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex gap-2 sm:shrink-0">
                <button
                  type="button"
                  onClick={addReturnItemToCart}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-cyan-700 px-3 py-2 text-xs font-bold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 sm:min-h-0 sm:flex-none sm:px-4 dark:border-cyan-500 dark:text-cyan-400 dark:hover:bg-cyan-950/30"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">Tambah Item</span>
                  <span className="hidden sm:inline">Tambah ke Daftar Retur</span>
                </button>
                <button
                  type="submit"
                  disabled={retBusy}
                  className="min-h-[40px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:flex-none sm:px-5"
                >
                  {retBusy ? 'Menyimpan...' : `Simpan${retCart.length ? ` (${retCart.length})` : ''}`}
                </button>
              </div>
            </div>

            {retCart.length > 0 && (
              <>
                <div className="space-y-2 md:hidden">
                  {retCart.map((it, idx) => (
                    <div
                      key={`${it.ProdukID}_${it.NoBatch}`}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {it.NamaProduk}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          Batch {it.NoBatch} · Qty {it.Qty}/{it.MaxQty}
                        </div>
                        {it.Alasan && (
                          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                            {it.Alasan}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus ${it.NamaProduk}`}
                        onClick={() => setRetCart((prev) => prev.filter((_, i) => i !== idx))}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/70">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Produk</th>
                        <th className="px-3 py-2 font-semibold">No. Batch</th>
                        <th className="px-3 py-2 text-right font-semibold">Qty</th>
                        <th className="px-3 py-2 font-semibold">Alasan</th>
                        <th className="px-3 py-2 text-right font-semibold">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {retCart.map((it, idx) => (
                        <tr key={`${it.ProdukID}_${it.NoBatch}`}>
                          <td className="px-3 py-2 font-semibold">{it.NamaProduk}</td>
                          <td className="px-3 py-2 font-mono">{it.NoBatch}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {it.Qty} / {it.MaxQty}
                          </td>
                          <td className="px-3 py-2 text-slate-500">{it.Alasan || '-'}</td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setRetCart((prev) => prev.filter((_, i) => i !== idx))}
                              className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </form>
        </section>
      )}

      {mode === 'sales' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <BarChart3 className="h-4 w-4 text-cyan-700" />
              <span>Ringkasan Penjualan</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSummary((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <span>{showSummary ? 'Tutup' : 'Buka'}</span>
              {showSummary ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
          {showSummary && (
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:mt-3 sm:grid-cols-4 sm:gap-3">
              <div className="rounded-xl bg-slate-50 p-2.5 sm:p-3 dark:bg-slate-800/60">
                <div className="text-[10px] text-slate-500 sm:text-[11px]">Periode Filter</div>
                <div className="mt-0.5 text-[11px] font-bold text-slate-900 sm:mt-1 sm:text-xs dark:text-white">
                  {fromDate || toDate
                    ? `${fromDate ? formatDateID(fromDate) : 'Awal'} — ${toDate ? formatDateID(toDate) : 'Kini'}`
                    : 'Semua Periode'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 sm:p-3 dark:bg-slate-800/60">
                <div className="text-[10px] text-slate-500 sm:text-[11px]">Total Penjualan</div>
                <div className="mt-0.5 truncate font-mono text-xs font-extrabold text-emerald-600 tabular-nums sm:mt-1 sm:text-sm">
                  {formatRupiah(
                    summary.total ?? groupedSales.reduce((n, g) => n + g.total, 0),
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 sm:p-3 dark:bg-slate-800/60">
                <div className="text-[10px] text-slate-500 sm:text-[11px]">Jumlah Transaksi</div>
                <div className="mt-0.5 font-mono text-xs font-extrabold text-slate-900 tabular-nums sm:mt-1 sm:text-sm dark:text-white">
                  {formatNumberID(summary.transactions ?? totalRecords)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 sm:p-3 dark:bg-slate-800/60">
                <div className="text-[10px] text-slate-500 sm:text-[11px]">Produk Terjual</div>
                <div className="mt-0.5 font-mono text-xs font-extrabold text-slate-900 tabular-nums sm:mt-1 sm:text-sm dark:text-white">
                  {formatNumberID(summary.products ?? 0)} jenis
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3">
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  mode === 'sales'
                    ? 'Cari No. Struk, pelanggan, produk, no. batch...'
                    : 'Cari No. Retur, No. Struk, produk, no. batch...'
                }
                aria-label={
                  mode === 'sales'
                    ? 'Cari nomor struk, pelanggan, produk, atau nomor batch'
                    : 'Cari nomor retur, nomor struk, produk, atau nomor batch'
                }
                className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:contents">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="Tanggal Mulai"
                className="w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="Tanggal Akhir"
                className="w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="flex items-stretch gap-2 sm:contents">
              {mode === 'sales' ? (
                <select
                  value={jenisFilter}
                  onChange={(e) => setJenisFilter(e.target.value)}
                  aria-label="Jenis Transaksi"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 sm:w-full"
                >
                  <option value="">Semua Jenis Transaksi</option>
                  <option value="Resep">Resep</option>
                  <option value="Tanpa Resep">Tanpa Resep</option>
                </select>
              ) : (
                <div className="flex-1 sm:hidden" />
              )}

              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFromDate('');
                  setToDate('');
                  setJenisFilter('');
                }}
                title="Reset"
                aria-label="Reset"
                className="inline-flex min-h-[34px] min-w-[36px] shrink-0 items-center justify-center rounded-xl border border-slate-300 px-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 sm:hidden"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void loadData(1)}
                title="Terapkan Filter"
                aria-label="Terapkan Filter"
                className="inline-flex min-h-[34px] min-w-[36px] shrink-0 items-center justify-center rounded-xl bg-slate-900 px-2.5 text-white hover:bg-slate-800 dark:bg-cyan-700 dark:hover:bg-cyan-600 sm:hidden"
              >
                <Filter className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="hidden gap-2 sm:flex">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFromDate('');
                setToDate('');
                setJenisFilter('');
              }}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => void loadData(1)}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-cyan-700 dark:hover:bg-cyan-600"
            >
              Terapkan Filter
            </button>
          </div>
        </div>

        {/* Mobile Card View (< md) */}
        <div className="mt-3 space-y-2.5 md:hidden">
          {mode === 'sales' ? (
            loading ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Memuat data transaksi...
              </div>
            ) : groupedSales.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Tidak ada transaksi ditemukan.
              </div>
            ) : (
              groupedSales.map((g) => {
                const totalQty = g.items.reduce((n, x) => n + Number(x.Qty || 0), 0);
                const isCancelled = g.status === 'DIBATALKAN';
                return (
                  <article
                    key={g.key}
                    className={`overflow-hidden rounded-xl border text-xs transition ${
                      isCancelled
                        ? 'border-rose-200/80 bg-rose-50/40 dark:border-rose-900/50 dark:bg-rose-950/15'
                        : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!canDetail}
                      onClick={() => canDetail && setDetailSale(g)}
                      className="w-full p-3 text-left disabled:cursor-default"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className="truncate font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                              {g.noStruk}
                            </span>
                            <span
                              className={`text-[10px] font-bold tracking-wide ${
                                isCancelled
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              · {isCancelled ? 'BATAL' : g.status}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">
                            {g.customer}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div
                            className={`font-mono text-[13px] font-extrabold tabular-nums ${
                              isCancelled
                                ? 'text-rose-600 line-through dark:text-rose-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {formatRupiah(g.total)}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                            {formatDateID(g.tanggal)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{g.jenisTransaksi}</span>
                        <span>· {g.metodePembayaran}</span>
                        <span className="tabular-nums">
                          · {g.items.length} item ({totalQty} qty)
                        </span>
                        {g.noResep && (
                          <span className="font-mono text-[10px]">· Rx {g.noResep}</span>
                        )}
                      </div>
                    </button>
                    {(canDetail || canKebab || canEtiket) && (
                      <div className="flex items-center gap-1.5 border-t border-slate-200/80 bg-white/70 px-2.5 py-2 dark:border-slate-700/70 dark:bg-slate-900/50">
                        {canDetail && (
                          <button
                            type="button"
                            onClick={() => setDetailSale(g)}
                            className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            <span>Detail</span>
                          </button>
                        )}
                        {canEtiket && !isCancelled && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewReceipt(null);
                              setEtiketReceipt(toSaleReceipt(g));
                            }}
                            aria-label="Cetak Etiket"
                            title="Cetak Etiket Obat"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-200 bg-white text-cyan-700 active:bg-cyan-50 dark:border-cyan-900 dark:bg-slate-900 dark:text-cyan-400"
                          >
                            <Tag className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canKebab && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEtiketReceipt(null);
                                setPreviewReceipt(toSaleReceipt(g));
                              }}
                              aria-label="Cetak Struk"
                              title="Lihat / Cetak Struk"
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            {!isCancelled && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openSaleReturnFromStruk(g.noStruk)}
                                  aria-label="Retur"
                                  title="Retur Penjualan"
                                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-white text-amber-700 active:bg-amber-50 dark:border-amber-900 dark:bg-slate-900 dark:text-amber-400"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCancelSale(g.noStruk)}
                                  aria-label="Batalkan"
                                  title="Batalkan Penjualan"
                                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 active:bg-rose-50 dark:border-rose-900 dark:bg-slate-900"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )
          ) : loading ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
              Memuat riwayat retur...
            </div>
          ) : groupedReturns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
              Belum ada riwayat retur penjualan.
            </div>
          ) : (
            groupedReturns.map((g) => {
              const firstItem = g.items[0];
              const totalQty = g.items.reduce((n, x) => n + Number(x.Qty || 0), 0);
              return (
                <article
                  key={g.key}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => setDetailReturn(g)}
                    className="w-full p-3 text-left"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="truncate font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                            {g.noRetur}
                          </span>
                          <span className="text-[10px] font-bold tracking-wide text-emerald-600 dark:text-emerald-400">
                            · {g.status}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                          Struk <span className="font-mono font-semibold">{g.noStruk}</span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono text-[13px] font-extrabold text-slate-900 tabular-nums dark:text-white">
                          {formatRupiah(g.total)}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                          {formatDateID(g.tanggal)}
                        </div>
                      </div>
                    </div>
                    {firstItem && (
                      <div className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {String(firstItem.NamaProduk || 'Produk')}
                        {g.items.length > 1 ? ` +${g.items.length - 1} lainnya` : ''}
                        <span className="tabular-nums"> · {totalQty} qty</span>
                      </div>
                    )}
                  </button>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 bg-white/70 px-3 py-2 dark:border-slate-700/70 dark:bg-slate-900/50">
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {g.items.length} baris item
                    </span>
                    <button
                      type="button"
                      onClick={() => setDetailReturn(g)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Detail</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="mt-4 hidden overflow-x-auto md:block">
          {mode === 'sales' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 pr-3 font-semibold">No. Struk</th>
                  <th className="py-2.5 pr-3 font-semibold">Pelanggan</th>
                  <th className="py-2.5 pr-3 font-semibold">Jenis / Metode</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Item</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Total</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  {(canDetail || canKebab || canEtiket) && (
                    <th className="py-2.5 text-right font-semibold">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Memuat data transaksi...
                    </td>
                  </tr>
                ) : groupedSales.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Tidak ada transaksi ditemukan.
                    </td>
                  </tr>
                ) : (
                  groupedSales.map((g) => {
                    const totalQty = g.items.reduce((n, x) => n + Number(x.Qty || 0), 0);
                    return (
                      <tr key={g.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-mono">{formatDateID(g.tanggal)}</td>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                          {g.noStruk}
                        </td>
                        <td className="py-2.5 pr-3">{g.customer}</td>
                        <td className="py-2.5 pr-3">
                          <div>{g.jenisTransaksi}</div>
                          <div className="text-[11px] text-slate-500">
                            {g.metodePembayaran}
                            {g.noResep ? ` · Resep ${g.noResep}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {g.items.length} baris ({totalQty})
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(g.total)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`font-semibold ${
                              g.status === 'DIBATALKAN' ? 'text-rose-600' : 'text-emerald-600'
                            }`}
                          >
                            {g.status}
                          </span>
                        </td>
                        {(canDetail || canKebab || canEtiket) && (
                          <td className="py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {canDetail && (
                                <button
                                  type="button"
                                  onClick={() => setDetailSale(g)}
                                  title="Detail Transaksi"
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {canEtiket && g.status !== 'DIBATALKAN' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewReceipt(null);
                                    setEtiketReceipt(toSaleReceipt(g));
                                  }}
                                  title="Cetak Etiket Obat"
                                  className="rounded-lg border border-cyan-200 p-1.5 text-cyan-700 hover:bg-cyan-50 dark:border-cyan-900 dark:text-cyan-400"
                                >
                                  <Tag className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {canKebab && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEtiketReceipt(null);
                                      setPreviewReceipt(toSaleReceipt(g));
                                    }}
                                    title="Lihat / Cetak Struk"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                  </button>
                                  {g.status !== 'DIBATALKAN' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openSaleReturnFromStruk(g.noStruk)}
                                        title="Retur Penjualan"
                                        className="rounded-lg border border-amber-200 p-1.5 text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-400"
                                      >
                                        <RotateCcw className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleCancelSale(g.noStruk)}
                                        title="Batalkan Penjualan"
                                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                                      >
                                        <Ban className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 pr-3 font-semibold">No. Retur</th>
                  <th className="py-2.5 pr-3 font-semibold">No. Struk Asal</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Item</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Total Retur</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Memuat riwayat retur...
                    </td>
                  </tr>
                ) : groupedReturns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Belum ada riwayat retur penjualan.
                    </td>
                  </tr>
                ) : (
                  groupedReturns.map((g) => (
                    <tr key={g.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono">{formatDateID(g.tanggal)}</td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                        {g.noRetur}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{g.noStruk}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {g.items.length} baris
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(g.total)}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-emerald-600">{g.status}</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailReturn(g)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-3 flex flex-col gap-2 text-xs text-slate-500 sm:mt-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="tabular-nums">
            Total {totalRecords} transaksi · Hal {page}/{totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void loadData(page - 1)}
              className="min-h-[38px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40 sm:min-h-0 sm:flex-none sm:py-1 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void loadData(page + 1)}
              className="min-h-[38px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40 sm:min-h-0 sm:flex-none sm:py-1 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      <AnimatedDataSheet data={detailSale}>
        {(detailSale, anim) => (
        <div
          onClick={() => setDetailSale(null)}
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 sm:px-5 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {detailSale.noStruk}
                  </h3>
                  <span
                    className={`shrink-0 text-[10px] font-bold tracking-wide ${
                      detailSale.status === 'DIBATALKAN'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {detailSale.status === 'DIBATALKAN' ? 'BATAL' : detailSale.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 sm:hidden">
                  Detail Transaksi Penjualan
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup detail"
                onClick={() => setDetailSale(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-slate-50 p-3 text-xs sm:flex sm:flex-wrap sm:gap-x-4 sm:gap-y-1 sm:bg-transparent sm:p-0 dark:bg-slate-800/50 sm:dark:bg-transparent">
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500 sm:inline">Tanggal</span>
                  <span className="hidden text-slate-500 sm:inline">: </span>
                  <strong className="block truncate text-slate-800 sm:inline dark:text-slate-200">
                    {formatDateID(detailSale.tanggal)}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500 sm:inline">Pelanggan</span>
                  <span className="hidden text-slate-500 sm:inline">: </span>
                  <strong className="block truncate text-slate-800 sm:inline dark:text-slate-200">
                    {detailSale.customer}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500 sm:inline">Metode</span>
                  <span className="hidden text-slate-500 sm:inline">: </span>
                  <strong className="block truncate text-slate-800 sm:inline dark:text-slate-200">
                    {detailSale.metodePembayaran}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500 sm:inline">Jenis</span>
                  <span className="hidden text-slate-500 sm:inline">: </span>
                  <strong className="block truncate text-slate-800 sm:inline dark:text-slate-200">
                    {detailSale.jenisTransaksi}
                    {detailSale.noResep ? ` · ${detailSale.noResep}` : ''}
                  </strong>
                </div>
              </div>
              <div className="mt-3 space-y-2 sm:hidden">
                {detailSale.items.map((x, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 font-bold break-words text-slate-900 dark:text-slate-100">
                        {String(x.NamaProduk)}
                      </span>
                      <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                        {formatRupiah(
                          x.Subtotal ?? Number(x.Qty || 0) * Number(x.HargaJual || 0),
                        )}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                      <span className="font-mono">Batch {String(x.NoBatch || '-')}</span>
                      <span className="font-mono tabular-nums">
                        · {Number(x.Qty || 0)} x {formatRupiah(x.HargaJual || 0)}
                      </span>
                    </div>
                  </div>
                ))}
                {(detailSale.discount > 0 || detailSale.tax > 0) && (
                  <div className="space-y-1 rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatRupiah(detailSale.gross)}</span>
                    </div>
                    {detailSale.discount > 0 && (
                      <div className="flex justify-between">
                        <span>Diskon</span>
                        <span className="font-mono text-rose-600 tabular-nums">
                          -{formatRupiah(detailSale.discount)}
                        </span>
                      </div>
                    )}
                    {detailSale.tax > 0 && (
                      <div className="flex justify-between">
                        <span>Pajak</span>
                        <span className="font-mono tabular-nums">{formatRupiah(detailSale.tax)}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="mt-3 hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Produk</th>
                      <th className="py-2 pr-2 font-semibold">Batch</th>
                      <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                      <th className="py-2 pr-2 text-right font-semibold">Harga</th>
                      <th className="py-2 text-right font-semibold">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detailSale.items.map((x, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2 font-medium">{String(x.NamaProduk)}</td>
                        <td className="py-2 pr-2 font-mono">{String(x.NoBatch || '-')}</td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">
                          {Number(x.Qty || 0)}
                        </td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">
                          {formatRupiah(x.HargaJual || 0)}
                        </td>
                        <td className="py-2 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(
                            x.Subtotal ?? Number(x.Qty || 0) * Number(x.HargaJual || 0),
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5 sm:py-3.5 sm:pb-3.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-baseline justify-between sm:block">
                <span className="text-[11px] font-medium text-slate-500 sm:hidden">
                  Total ({detailSale.items.length} item)
                </span>
                <div className="font-mono text-sm font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
                  <span className="hidden sm:inline">Total: </span>
                  {formatRupiah(detailSale.total)}
                </div>
              </div>
              <div className="flex gap-2">
                {detailSale.status !== 'DIBATALKAN' && (
                  <button
                    type="button"
                    onClick={() => {
                      const struk = detailSale.noStruk;
                      setDetailSale(null);
                      openSaleReturnFromStruk(struk);
                    }}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-amber-300 px-3 py-2 text-xs font-semibold whitespace-nowrap text-amber-700 sm:min-h-0 sm:flex-none sm:px-3.5 dark:border-amber-800 dark:text-amber-400"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0 sm:hidden" />
                    <span className="sm:hidden">Retur</span>
                    <span className="hidden sm:inline">Retur Penjualan</span>
                  </button>
                )}
                {canEtiket && detailSale.status !== 'DIBATALKAN' && (
                  <button
                    type="button"
                    onClick={() => {
                      const rec = toSaleReceipt(detailSale);
                      setDetailSale(null);
                      setPreviewReceipt(null);
                      setEtiketReceipt(rec);
                    }}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-cyan-600/40 bg-cyan-50 px-3 py-2 text-xs font-bold whitespace-nowrap text-cyan-800 sm:min-h-0 sm:flex-none sm:px-3.5 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
                  >
                    <Tag className="h-3.5 w-3.5 shrink-0 sm:hidden" />
                    <span className="sm:hidden">Etiket</span>
                    <span className="hidden sm:inline">Cetak Etiket Obat</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rec = toSaleReceipt(detailSale);
                    setDetailSale(null);
                    setEtiketReceipt(null);
                    setPreviewReceipt(rec);
                  }}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white sm:min-h-0 sm:flex-none"
                >
                  <Printer className="h-3.5 w-3.5 shrink-0 sm:hidden" />
                  <span className="sm:hidden">Struk</span>
                  <span className="hidden sm:inline">Cetak Ulang Struk</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={detailReturn}>
        {(detailReturn, anim) => (
        <div
          onClick={() => setDetailReturn(null)}
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 sm:px-5 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {detailReturn.noRetur}
                  </h3>
                  <span className="shrink-0 text-[10px] font-bold tracking-wide text-emerald-600 dark:text-emerald-400">
                    {detailReturn.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 sm:hidden">
                  Detail Retur Penjualan
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup detail retur"
                onClick={() => setDetailReturn(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:pb-5">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-slate-50 p-3 text-xs sm:flex sm:flex-wrap sm:gap-x-4 sm:gap-y-1 sm:bg-transparent sm:p-0 dark:bg-slate-800/50 sm:dark:bg-transparent">
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500 sm:inline">Tanggal</span>
                  <span className="hidden text-slate-500 sm:inline">: </span>
                  <strong className="block truncate text-slate-800 sm:inline dark:text-slate-200">
                    {formatDateID(detailReturn.tanggal)}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500 sm:inline">Struk Asal</span>
                  <span className="hidden text-slate-500 sm:inline">: </span>
                  <strong className="block truncate font-mono text-slate-800 sm:inline dark:text-slate-200">
                    {detailReturn.noStruk}
                  </strong>
                </div>
                <div className="min-w-0 sm:hidden">
                  <span className="block text-[10px] text-slate-500">Jumlah Item</span>
                  <strong className="block font-mono text-slate-800 tabular-nums dark:text-slate-200">
                    {detailReturn.items.length} baris
                  </strong>
                </div>
                <div className="min-w-0 sm:hidden">
                  <span className="block text-[10px] text-slate-500">Total Retur</span>
                  <strong className="block font-mono text-cyan-700 tabular-nums dark:text-cyan-400">
                    {formatRupiah(detailReturn.total)}
                  </strong>
                </div>
              </div>
              <div className="mt-3 space-y-2 sm:hidden">
                {detailReturn.items.map((x, idx) => {
                  const itemVal = Number(x.Total ?? x.Subtotal ?? 0);
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 flex-1 font-bold break-words text-slate-900 dark:text-slate-100">
                          {String(x.NamaProduk)}
                        </span>
                        <span className="shrink-0 font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
                          Qty {Number(x.Qty || 0)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-slate-500">
                        <span className="font-mono">Batch {String(x.NoBatch || '-')}</span>
                        {itemVal > 0 && (
                          <span className="font-mono font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                            {formatRupiah(itemVal)}
                          </span>
                        )}
                      </div>
                      {Boolean(x.Alasan) && (
                        <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                          Alasan: {String(x.Alasan)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Produk</th>
                      <th className="py-2 pr-2 font-semibold">No. Batch</th>
                      <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                      <th className="py-2 font-semibold">Alasan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detailReturn.items.map((x, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2 font-medium">{String(x.NamaProduk)}</td>
                        <td className="py-2 pr-2 font-mono">{String(x.NoBatch || '-')}</td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">
                          {Number(x.Qty || 0)}
                        </td>
                        <td className="py-2 text-slate-500">{String(x.Alasan || '-')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3 sm:pb-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="font-mono text-sm font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
                <span className="hidden sm:inline">Total Retur: </span>
                {formatRupiah(detailReturn.total)}
              </div>
              <button
                type="button"
                onClick={() => setDetailReturn(null)}
                className="min-h-[40px] rounded-xl border border-slate-300 px-5 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 sm:px-4 dark:border-slate-700 dark:text-slate-200"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
        )}
      </AnimatedDataSheet>

      {previewReceipt && (
        <Suspense fallback={null}>
          <ReceiptPreviewModal
            receipt={previewReceipt}
            onClose={() => setPreviewReceipt(null)}
            onOpenEtiket={
              canEtiket && previewReceipt
                ? () => {
                    const target = previewReceipt;
                    setPreviewReceipt(null);
                    setEtiketReceipt(target);
                  }
                : undefined
            }
          />
        </Suspense>
      )}

      {etiketReceipt && (
        <Suspense fallback={null}>
          <KasirEtiketPrintModal
            open={Boolean(etiketReceipt)}
            receipt={etiketReceipt}
            profile={profile}
            onClose={() => setEtiketReceipt(null)}
            onOpenReceipt={
              etiketReceipt
                ? () => {
                    const target = etiketReceipt;
                    setEtiketReceipt(null);
                    setPreviewReceipt(target);
                  }
                : undefined
            }
            showToast={showToast}
          />
        </Suspense>
      )}
    </div>
  );
};
