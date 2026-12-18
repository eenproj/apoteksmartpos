import React, {useCallback, useEffect, useMemo, useState} from 'react';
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
import {KasirEtiketPrintModal} from '../components/kasir/KasirEtiketPrintModal';
import {ReceiptPreviewModal} from '../components/ReceiptPreviewModal';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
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
    try {
      await apotekApi.call('saveSaleReturn', {
        tanggal: retDate,
        noStruk: retStruk.trim(),
        items: itemsToPost,
      });
      showToast('Retur penjualan berhasil diposting dan stok batch diperbarui.');
      setRetStruk('');
      setRetProductId('');
      setRetBatch('');
      setRetBatches([]);
      setRetCart([]);
      setRetReason('');
      await refreshBootstrap();
      void loadData(1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan retur.', 'error');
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
    <div className="space-y-6">
      {mode === 'returns' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-cyan-700" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Input Retur Penjualan Multi-Item
            </h2>
          </div>

          <form onSubmit={submitReturn} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Tanggal Retur
                </label>
                <input
                  type="date"
                  value={retDate}
                  onChange={(e) => setRetDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  No. Struk Penjualan
                </label>
                <input
                  type="text"
                  value={retStruk}
                  onChange={(e) => setRetStruk(e.target.value)}
                  onBlur={() => void lookupEligibility(retStruk, retProductId)}
                  placeholder="Contoh: SL-2026..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Produk Terjual
                </label>
                <select
                  value={retProductId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRetProductId(val);
                    void lookupEligibility(retStruk, val);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Pilih produk...</option>
                  {selectableReturnProducts.map((p) => (
                    <option key={String(p.ID)} value={String(p.ID)}>
                      {p.NamaProduk} ({p.KodeProduk})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Batch Layak Retur
                </label>
                <select
                  value={retBatch}
                  onChange={(e) => setRetBatch(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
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
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  value={retQty}
                  onChange={(e) => setRetQty(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[220px] flex-1">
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
              <button
                type="button"
                onClick={addReturnItemToCart}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-700 px-4 py-2 text-xs font-bold text-cyan-700 hover:bg-cyan-50 dark:border-cyan-500 dark:text-cyan-400 dark:hover:bg-cyan-950/30"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah ke Daftar Retur</span>
              </button>
              <button
                type="submit"
                disabled={retBusy}
                className="rounded-xl bg-cyan-700 px-5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                {retBusy ? 'Menyimpan...' : `Simpan Retur${retCart.length ? ` (${retCart.length} item)` : ''}`}
              </button>
            </div>

            {retCart.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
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
            )}
          </form>
        </section>
      )}

      {mode === 'sales' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <BarChart3 className="h-4 w-4 text-cyan-700" />
              <span>Ringkasan Penjualan Periode</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSummary((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <span>{showSummary ? 'Sembunyikan' : 'Tampilkan'}</span>
              {showSummary ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
          {showSummary && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Periode Filter</div>
                <div className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
                  {fromDate || toDate
                    ? `${fromDate ? formatDateID(fromDate) : 'Awal'} — ${toDate ? formatDateID(toDate) : 'Kini'}`
                    : 'Semua Periode'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Total Penjualan</div>
                <div className="mt-1 font-mono text-sm font-extrabold text-emerald-600 tabular-nums">
                  {formatRupiah(
                    summary.total ?? groupedSales.reduce((n, g) => n + g.total, 0),
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Jumlah Transaksi</div>
                <div className="mt-1 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {formatNumberID(summary.transactions ?? totalRecords)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Produk Terjual</div>
                <div className="mt-1 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {formatNumberID(summary.products ?? 0)} jenis
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3">
          <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  mode === 'sales'
                    ? 'Cari No. Struk, pelanggan, produk...'
                    : 'Cari No. Retur, No. Struk, produk...'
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

        <div className="mt-4 overflow-x-auto">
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

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>
            Total {totalRecords} transaksi · Halaman {page} / {totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void loadData(page - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void loadData(page + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {detailSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Detail Penjualan · {detailSale.noStruk}
              </h3>
              <button
                type="button"
                onClick={() => setDetailSale(null)}
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 text-xs text-slate-500">
              Tanggal: <strong>{formatDateID(detailSale.tanggal)}</strong> · Pelanggan:{' '}
              <strong>{detailSale.customer}</strong> · Metode:{' '}
              <strong>{detailSale.metodePembayaran}</strong> · Jenis:{' '}
              <strong>{detailSale.jenisTransaksi}</strong>
            </div>
            <div className="mt-3 max-h-72 overflow-y-auto">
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
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="font-mono text-sm font-extrabold text-cyan-700 dark:text-cyan-400">
                Total: {formatRupiah(detailSale.total)}
              </div>
              <div className="flex flex-wrap gap-2">
                {detailSale.status !== 'DIBATALKAN' && (
                  <button
                    type="button"
                    onClick={() => {
                      const struk = detailSale.noStruk;
                      setDetailSale(null);
                      openSaleReturnFromStruk(struk);
                    }}
                    className="rounded-xl border border-amber-300 px-3.5 py-2 text-xs font-semibold text-amber-700"
                  >
                    Retur Penjualan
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
                    className="rounded-xl border border-cyan-600/40 bg-cyan-50 px-3.5 py-2 text-xs font-bold text-cyan-800 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
                  >
                    Cetak Etiket Obat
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
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                >
                  Cetak Ulang Struk
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {detailReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Detail Retur Penjualan · {detailReturn.noRetur}
              </h3>
              <button
                type="button"
                onClick={() => setDetailReturn(null)}
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 text-xs text-slate-500">
              Tanggal: <strong>{formatDateID(detailReturn.tanggal)}</strong> · Struk Asal:{' '}
              <strong className="font-mono">{detailReturn.noStruk}</strong>
            </div>
            <div className="mt-3 max-h-64 overflow-y-auto">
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
        </div>
      )}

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
    </div>
  );
};
