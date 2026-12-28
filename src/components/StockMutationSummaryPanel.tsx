import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  FileDown,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {AnimatedDataSheet} from './AnimatedSheet';
import {apotekApi} from '../services/apotekApi';
import {
  exportRowsToCsv,
  formatDateID,
  formatNumberID,
  formatRupiah,
  todayInputDate,
} from '../services/security';
import type {
  Product,
  StockMutationDayBucket,
  StockMutationPeriodMode,
  StockMutationProductBucket,
  StockMutationSummaryResponse,
  StockMutationTypeBreakdown,
} from '../types/apotek';

function normalizeCardDate(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

function computeDateWindow(mode: StockMutationPeriodMode, refDate: string) {
  const today = todayInputDate();
  const normRef =
    mode === 'monthly'
      ? /^\d{4}-\d{2}/.test(refDate)
        ? refDate.slice(0, 7)
        : today.slice(0, 7)
      : /^\d{4}-\d{2}-\d{2}/.test(refDate)
        ? refDate.slice(0, 10)
        : today;

  if (mode === 'monthly') {
    const [yrStr, moStr] = normRef.split('-');
    const yr = Number(yrStr) || Number(today.slice(0, 4));
    const mo = Number(moStr) || Number(today.slice(5, 7));
    const lastDay = new Date(yr, mo, 0).getDate();
    const periodFrom = `${yr}-${String(mo).padStart(2, '0')}-01`;
    const periodTo = `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {normRef, periodFrom, periodTo, seriesFrom: periodFrom, seriesTo: periodTo};
  }

  const [y, m, d] = normRef.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const startDt = new Date(dt.getTime() - 13 * 86400000);
  const sy = startDt.getFullYear();
  const sm = String(startDt.getMonth() + 1).padStart(2, '0');
  const sd = String(startDt.getDate()).padStart(2, '0');
  return {
    normRef,
    periodFrom: normRef,
    periodTo: normRef,
    seriesFrom: `${sy}-${sm}-${sd}`,
    seriesTo: normRef,
  };
}

function aggregateStockCardClient(
  rows: Array<Record<string, unknown>>,
  mode: StockMutationPeriodMode,
  refDate: string,
  productsById: Map<string, Product>,
  satuanById: Map<string, string>,
  rakById: Map<string, string>,
): StockMutationSummaryResponse {
  const {normRef, periodFrom, periodTo, seriesFrom, seriesTo} = computeDateWindow(mode, refDate);
  const typeLabelMap: Record<string, string> = {
    PEMBELIAN: 'Pembelian Masuk',
    PENJUALAN: 'Penjualan Kasir',
    OPNAME: 'Stok Opname',
    'RETUR PENJUALAN': 'Retur Penjualan',
    'RETUR PEMBELIAN': 'Retur Pembelian',
  };

  const totals = {
    txCount: 0,
    inTxCount: 0,
    outTxCount: 0,
    activeProductCount: 0,
    qtyMasuk: 0,
    qtyKeluar: 0,
    netQty: 0,
    nilaiMasuk: 0,
    nilaiKeluar: 0,
    netNilai: 0,
  };

  const byTypeMap = new Map<string, StockMutationTypeBreakdown>();
  const dailyMap = new Map<string, StockMutationDayBucket>();
  const productMap = new Map<string, StockMutationProductBucket>();
  const productBatchSets = new Map<string, Set<string>>();
  const recentEntries: Array<Record<string, unknown>> = [];

  // Process chronologically (getStockCard returns newest first, so reverse copy)
  const ordered = [...rows].reverse();

  for (const r of ordered) {
    const dStr = normalizeCardDate(r.Tanggal);
    if (!dStr) continue;
    const inPeriod = dStr >= periodFrom && dStr <= periodTo;
    const inSeries = dStr >= seriesFrom && dStr <= seriesTo;
    if (!inPeriod && !inSeries) continue;

    const pid = String(r.ProdukID || '').trim();
    const prod = productsById.get(pid);
    const qIn = Math.max(0, Number(r.QtyMasuk ?? r.Masuk ?? 0));
    const qOut = Math.max(0, Number(r.QtyKeluar ?? r.Keluar ?? 0));
    const cost = Number(prod?.HargaBeli || 0);
    const valIn = qIn * cost;
    const valOut = qOut * cost;

    if (inSeries) {
      let db = dailyMap.get(dStr);
      if (!db) {
        db = {
          date: dStr,
          txCount: 0,
          inCount: 0,
          outCount: 0,
          qtyMasuk: 0,
          qtyKeluar: 0,
          netQty: 0,
          nilaiMasuk: 0,
          nilaiKeluar: 0,
        };
        dailyMap.set(dStr, db);
      }
      db.txCount += 1;
      if (qIn > 0) db.inCount += 1;
      if (qOut > 0) db.outCount += 1;
      db.qtyMasuk += qIn;
      db.qtyKeluar += qOut;
      db.netQty += qIn - qOut;
      db.nilaiMasuk += valIn;
      db.nilaiKeluar += valOut;
    }

    if (!inPeriod) continue;

    const rawJenis = String(r.Jenis || 'LAINNYA').trim().toUpperCase() || 'LAINNYA';
    totals.txCount += 1;
    if (qIn > 0) totals.inTxCount += 1;
    if (qOut > 0) totals.outTxCount += 1;
    totals.qtyMasuk += qIn;
    totals.qtyKeluar += qOut;
    totals.netQty += qIn - qOut;
    totals.nilaiMasuk += valIn;
    totals.nilaiKeluar += valOut;
    totals.netNilai += valIn - valOut;

    let tb = byTypeMap.get(rawJenis);
    if (!tb) {
      tb = {
        jenis: rawJenis,
        label: typeLabelMap[rawJenis] || rawJenis,
        txCount: 0,
        qtyMasuk: 0,
        qtyKeluar: 0,
        netQty: 0,
      };
      byTypeMap.set(rawJenis, tb);
    }
    tb.txCount += 1;
    tb.qtyMasuk += qIn;
    tb.qtyKeluar += qOut;
    tb.netQty += qIn - qOut;

    let pb = productMap.get(pid);
    if (!pb) {
      pb = {
        ProdukID: pid,
        KodeProduk: String(prod?.KodeProduk || ''),
        NamaProduk: String(r.NamaProduk || prod?.NamaProduk || pid),
        Satuan: String((prod?.SatuanID ? satuanById.get(String(prod.SatuanID)) : prod?.Satuan) || ''),
        LokasiRak: String((prod?.RakID ? rakById.get(String(prod.RakID)) : prod?.RakNama) || ''),
        HargaBeli: cost,
        qtyMasuk: 0,
        qtyKeluar: 0,
        netQty: 0,
        nilaiMasuk: 0,
        nilaiKeluar: 0,
        saldoAkhir: Number(r.Saldo || 0),
        txCount: 0,
        pembelianQty: 0,
        penjualanQty: 0,
        opnameNetQty: 0,
        returMasukQty: 0,
        returKeluarQty: 0,
        batches: [],
        lastTime: '',
      };
      productMap.set(pid, pb);
      productBatchSets.set(pid, new Set<string>());
    }
    const batchCode = String(r.NoBatch || '').trim();
    if (batchCode) {
      const bSet = productBatchSets.get(pid);
      if (bSet && !bSet.has(batchCode)) {
        bSet.add(batchCode);
        pb.batches = Array.from(bSet);
      }
    }
    pb.qtyMasuk += qIn;
    pb.qtyKeluar += qOut;
    pb.netQty += qIn - qOut;
    pb.nilaiMasuk += valIn;
    pb.nilaiKeluar += valOut;
    pb.saldoAkhir = Number(r.Saldo ?? pb.saldoAkhir);
    pb.txCount += 1;
    pb.lastTime = `${dStr}${r.Waktu ? ` ${String(r.Waktu)}` : ''}`;

    if (rawJenis === 'PEMBELIAN') pb.pembelianQty += qIn;
    else if (rawJenis === 'PENJUALAN') pb.penjualanQty += qOut;
    else if (rawJenis === 'OPNAME') pb.opnameNetQty += qIn - qOut;
    else if (rawJenis === 'RETUR PENJUALAN') pb.returMasukQty += qIn;
    else if (rawJenis === 'RETUR PEMBELIAN') pb.returKeluarQty += qOut;

    recentEntries.push({
      ...r,
      Tanggal: dStr,
      NamaProduk: pb.NamaProduk,
      Jenis: rawJenis,
      QtyMasuk: qIn,
      QtyKeluar: qOut,
    });
  }

  const products = Array.from(productMap.values()).sort(
    (a, b) => b.qtyMasuk + b.qtyKeluar - (a.qtyMasuk + a.qtyKeluar),
  );
  totals.activeProductCount = products.length;
  const byType = Array.from(byTypeMap.values()).sort((a, b) => b.txCount - a.txCount);
  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    mode,
    refDate: normRef,
    periodFrom,
    periodTo,
    generatedAt: new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    totals,
    byType,
    dailySeries,
    products,
    recentEntries: recentEntries.reverse().slice(0, 25),
  };
}

export const StockMutationSummaryPanel: React.FC<{
  selectedProductId?: string;
  onSelectProductForCard?: (productId: string, from: string, to: string) => void;
}> = ({selectedProductId = '', onSelectProductForCard}) => {
  const {data, showToast} = useApotek();

  const [periodMode, setPeriodMode] = useState<StockMutationPeriodMode>('daily');
  const [dayDate, setDayDate] = useState(() => todayInputDate());
  const [monthDate, setMonthDate] = useState(() => todayInputDate().slice(0, 7));
  const [prodFilterId, setProdFilterId] = useState(selectedProductId);
  const [tableSearch, setTableSearch] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [summary, setSummary] = useState<StockMutationSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('');
  const [detailProduct, setDetailProduct] = useState<StockMutationProductBucket | null>(null);
  const [detailEntry, setDetailEntry] = useState<Record<string, unknown> | null>(null);
  const [viewSection, setViewSection] = useState<'products' | 'daily' | 'feed'>('products');
  const inFlightRef = useRef(false);

  useEffect(() => {
    setProdFilterId(selectedProductId);
  }, [selectedProductId]);

  const productsById = useMemo(
    () => new Map((data?.master?.produk || []).map((p) => [String(p.ID), p])),
    [data?.master?.produk],
  );
  const satuanById = useMemo(
    () => new Map((data?.master?.satuan || []).map((s) => [String(s.ID), s.Nama])),
    [data?.master?.satuan],
  );
  const rakById = useMemo(
    () => new Map((data?.master?.rak || []).map((r) => [String(r.ID), r.Nama])),
    [data?.master?.rak],
  );

  const activeRefDate = periodMode === 'monthly' ? monthDate : dayDate;

  const loadSummary = useCallback(
    async (forceFresh = false, silent = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) setLoading(true);

      const invoke = <T,>(method: string, ...args: unknown[]) =>
        forceFresh ? apotekApi.callFresh<T>(method, ...args) : apotekApi.call<T>(method, ...args);

      try {
        let result: StockMutationSummaryResponse | null = null;
        try {
          const res = await invoke<StockMutationSummaryResponse>(
            'getStockMutationSummary',
            periodMode,
            activeRefDate,
            prodFilterId,
          );
          if (res && Array.isArray(res.products) && res.totals) {
            result = res;
          }
        } catch {
          // Fallback seamlessly to getStockCard for older GAS deployments
        }

        if (!result) {
          const win = computeDateWindow(periodMode, activeRefDate);
          const cards = await invoke<Array<Record<string, unknown>>>(
            'getStockCard',
            prodFilterId,
            win.seriesFrom,
            win.seriesTo,
          );
          result = aggregateStockCardClient(
            Array.isArray(cards) ? cards : [],
            periodMode,
            activeRefDate,
            productsById,
            satuanById,
            rakById,
          );
        }

        setSummary(result);
        setLastUpdatedLabel(
          new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        );
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Gagal memuat ringkasan mutasi stok.',
            'error',
          );
        }
      } finally {
        inFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [periodMode, activeRefDate, prodFilterId, productsById, satuanById, rakById, showToast],
  );

  useEffect(() => {
    void loadSummary(false, false);
  }, [loadSummary]);

  // Real-time auto-sync polling every 30s while visible
  useEffect(() => {
    if (!autoSync) return;
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void loadSummary(true, true);
    };
    const timer = window.setInterval(tick, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [autoSync, loadSummary]);

  const recentBatchesByPid = useMemo(() => {
    const map = new Map<string, string[]>();
    (summary?.recentEntries || []).forEach((row) => {
      const pid = String(row.ProdukID || '').trim();
      const batch = String(row.NoBatch || '').trim();
      if (!pid || !batch) return;
      const list = map.get(pid) || [];
      if (!list.includes(batch)) {
        list.push(batch);
        map.set(pid, list);
      }
    });
    return map;
  }, [summary?.recentEntries]);

  const filteredProducts = useMemo(() => {
    const list = summary?.products || [];
    const q = tableSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => {
      const batches = Array.isArray(p.batches) && p.batches.length > 0
        ? p.batches
        : recentBatchesByPid.get(String(p.ProdukID || '').trim()) || [];
      return [p.NamaProduk, p.KodeProduk, p.LokasiRak, ...batches].some((v) =>
        String(v || '').toLowerCase().includes(q),
      );
    });
  }, [summary?.products, recentBatchesByPid, tableSearch]);

  const filteredRecentEntries = useMemo(() => {
    const list = summary?.recentEntries || [];
    const q = tableSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((row) => {
      const prod = productsById.get(String(row.ProdukID || ''));
      return [
        row.NamaProduk,
        prod?.KodeProduk,
        row.NoBatch,
        row.Ref,
        row.Jenis,
        row.Keterangan,
        row.User,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [summary?.recentEntries, productsById, tableSearch]);

  const maxDayVolume = useMemo(() => {
    const series = summary?.dailySeries || [];
    return series.reduce((mx, d) => Math.max(mx, d.qtyMasuk, d.qtyKeluar), 1);
  }, [summary?.dailySeries]);

  const handleExportSummaryCsv = () => {
    if (!summary) return;
    exportRowsToCsv(
      `ringkasan_mutasi_${periodMode}_${activeRefDate}.csv`,
      [
        'Periode',
        'Kode Produk',
        'Nama Obat',
        'Rak',
        'Satuan',
        'Pembelian (+)',
        'Penjualan (-)',
        'Opname (+/-)',
        'Retur Jual (+)',
        'Retur Beli (-)',
        'Total Masuk',
        'Total Keluar',
        'Mutasi Netto',
        'Nilai Masuk (HPP)',
        'Nilai Keluar (HPP)',
        'Saldo Terakhir',
      ],
      filteredProducts.map((p) => [
        `${summary.periodFrom} s/d ${summary.periodTo}`,
        p.KodeProduk || '-',
        p.NamaProduk,
        p.LokasiRak || '-',
        p.Satuan || '-',
        p.pembelianQty,
        p.penjualanQty,
        p.opnameNetQty,
        p.returMasukQty,
        p.returKeluarQty,
        p.qtyMasuk,
        p.qtyKeluar,
        p.netQty,
        p.nilaiMasuk,
        p.nilaiKeluar,
        p.saldoAkhir,
      ]),
    );
  };

  const totals = summary?.totals;

  return (
    <section className="min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Ringkasan Mutasi Stok {periodMode === 'daily' ? 'Harian' : 'Bulanan'} (Real-Time)
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Pantau arus masuk dan keluar obat per transaksi, per hari, dan per produk secara langsung.
            {lastUpdatedLabel && ` · Diperbarui ${lastUpdatedLabel}`}
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs sm:inline-flex sm:w-auto dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setPeriodMode('daily')}
              className={`shrink-0 flex-1 rounded-lg px-2.5 py-1.5 text-center font-semibold whitespace-nowrap transition sm:flex-none sm:px-3 ${
                periodMode === 'daily'
                  ? 'bg-cyan-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Ringkasan Harian
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('monthly')}
              className={`shrink-0 flex-1 rounded-lg px-2.5 py-1.5 text-center font-semibold whitespace-nowrap transition sm:flex-none sm:px-3 ${
                periodMode === 'monthly'
                  ? 'bg-cyan-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Ringkasan Bulanan
            </button>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoSync}
            onClick={() => setAutoSync((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
              autoSync
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <span>Pantau Real-Time: {autoSync ? 'Aktif' : 'Mati'}</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSummary(true, false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Period Picker & Product Filter Row */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
        <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800">
          <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {periodMode === 'daily' ? 'Tanggal:' : 'Bulan:'}
          </label>
          {periodMode === 'daily' ? (
            <input
              type="date"
              aria-label="Tanggal mutasi harian"
              value={dayDate}
              onChange={(e) => setDayDate(e.target.value || todayInputDate())}
              className="min-w-0 flex-1 bg-transparent font-mono text-xs font-semibold text-slate-900 outline-none dark:text-white"
            />
          ) : (
            <input
              type="month"
              aria-label="Bulan mutasi bulanan"
              value={monthDate}
              onChange={(e) => setMonthDate(e.target.value || todayInputDate().slice(0, 7))}
              className="min-w-0 flex-1 bg-transparent font-mono text-xs font-semibold text-slate-900 outline-none dark:text-white"
            />
          )}
        </div>

        <select
          aria-label="Filter produk mutasi"
          value={prodFilterId}
          onChange={(e) => setProdFilterId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Semua Produk ({data?.master?.produk?.length || 0})</option>
          {(data?.master?.produk || []).map((p) => (
            <option key={String(p.ID)} value={String(p.ID)}>
              {p.NamaProduk} ({p.KodeProduk})
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder="Cari obat, kode, rak, no. batch..."
            aria-label="Cari obat, kode, rak, atau nomor batch di ringkasan mutasi"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={!filteredProducts.length}
            onClick={handleExportSummaryCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>Ekspor Ringkasan CSV</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Strip */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Total Obat Masuk</span>
            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
            +{formatNumberID(totals?.qtyMasuk || 0)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {formatNumberID(totals?.inTxCount || 0)} transaksi · {formatRupiah(totals?.nilaiMasuk || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Total Obat Keluar</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" />
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
            -{formatNumberID(totals?.qtyKeluar || 0)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {formatNumberID(totals?.outTxCount || 0)} transaksi · {formatRupiah(totals?.nilaiKeluar || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Mutasi Netto ({periodMode === 'daily' ? 'Harian' : 'Bulanan'})
          </div>
          <div
            className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
              (totals?.netQty || 0) > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : (totals?.netQty || 0) < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-white'
            }`}
          >
            {(totals?.netQty || 0) > 0 ? `+${formatNumberID(totals?.netQty || 0)}` : formatNumberID(totals?.netQty || 0)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Nilai HPP: {(totals?.netNilai || 0) > 0 ? '+' : ''}
            {formatRupiah(totals?.netNilai || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Aktivitas &amp; SKU Bermutasi
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
            {formatNumberID(totals?.activeProductCount || 0)} SKU
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {formatNumberID(totals?.txCount || 0)} baris mutasi pada periode ini
          </div>
        </div>
      </div>

      {/* Breakdown per Jenis Transaksi */}
      {summary && summary.byType.length > 0 && (
        <>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 md:hidden">
            {summary.byType.map((t) => (
              <div
                key={t.jenis}
                className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-800/30"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {t.label}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">
                    {formatNumberID(t.txCount)} baris
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="font-semibold text-emerald-600">
                    {t.qtyMasuk > 0 ? `+${formatNumberID(t.qtyMasuk)}` : '0'}
                  </span>
                  <span className="font-semibold text-rose-600">
                    {t.qtyKeluar > 0 ? `-${formatNumberID(t.qtyKeluar)}` : '0'}
                  </span>
                  <span
                    className={`font-bold ${
                      t.netQty > 0 ? 'text-emerald-600' : t.netQty < 0 ? 'text-rose-600' : 'text-slate-600'
                    }`}
                  >
                    Netto {t.netQty > 0 ? `+${formatNumberID(t.netQty)}` : formatNumberID(t.netQty)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-semibold">Jenis Transaksi</th>
                  <th className="px-3 py-2 text-right font-semibold">Baris Mutasi</th>
                  <th className="px-3 py-2 text-right font-semibold">Masuk (+)</th>
                  <th className="px-3 py-2 text-right font-semibold">Keluar (-)</th>
                  <th className="px-3 py-2 text-right font-semibold">Netto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.byType.map((t) => (
                  <tr key={t.jenis} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                      {t.label}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatNumberID(t.txCount)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-emerald-600">
                      {t.qtyMasuk > 0 ? `+${formatNumberID(t.qtyMasuk)}` : '0'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-rose-600">
                      {t.qtyKeluar > 0 ? `-${formatNumberID(t.qtyKeluar)}` : '0'}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                        t.netQty > 0 ? 'text-emerald-600' : t.netQty < 0 ? 'text-rose-600' : 'text-slate-600'
                      }`}
                    >
                      {t.netQty > 0 ? `+${formatNumberID(t.netQty)}` : formatNumberID(t.netQty)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Detail View Switcher */}
      <div className="mt-4 flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs sm:inline-flex sm:w-auto dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setViewSection('products')}
            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-center font-semibold whitespace-nowrap transition sm:flex-none sm:px-3 ${
              viewSection === 'products'
                ? 'bg-slate-900 text-white dark:bg-cyan-700'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Per Produk ({filteredProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setViewSection('daily')}
            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-center font-semibold whitespace-nowrap transition sm:flex-none sm:px-3 ${
              viewSection === 'daily'
                ? 'bg-slate-900 text-white dark:bg-cyan-700'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {periodMode === 'daily' ? 'Tren 14 Hari' : 'Rekap Harian Bulan Ini'} (
            {summary?.dailySeries.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setViewSection('feed')}
            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-center font-semibold whitespace-nowrap transition sm:flex-none sm:px-3 ${
              viewSection === 'feed'
                ? 'bg-slate-900 text-white dark:bg-cyan-700'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Aktivitas Terbaru ({filteredRecentEntries.length})
          </button>
        </div>

        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          Periode: {summary ? `${formatDateID(summary.periodFrom)} s/d ${formatDateID(summary.periodTo)}` : '-'}
        </span>
      </div>

      {/* View Content */}
      {loading && !summary ? (
        <div className="mt-4 rounded-xl border border-slate-200 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
          Menyusun ringkasan mutasi stok...
        </div>
      ) : viewSection === 'products' ? (
        <>
          <div className="mt-3 space-y-2 md:hidden">
            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Belum ada mutasi stok tercatat pada periode ini.
              </div>
            ) : (
              filteredProducts.map((p) => (
                <div
                  key={p.ProdukID}
                  onClick={() => setDetailProduct(p)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {p.NamaProduk}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                        {p.KodeProduk || '-'}
                        {p.LokasiRak ? ` · Rak ${p.LokasiRak}` : ''}
                        {p.Satuan ? ` · ${p.Satuan}` : ''}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-slate-900 dark:bg-slate-700 dark:text-white">
                      Saldo {formatNumberID(p.saldoAkhir)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[11px] font-mono tabular-nums dark:border-slate-700/70">
                    <span className="font-semibold text-emerald-600">
                      +{formatNumberID(p.qtyMasuk)}
                    </span>
                    <span className="font-semibold text-rose-600">
                      -{formatNumberID(p.qtyKeluar)}
                    </span>
                    <span
                      className={`font-bold ${
                        p.netQty > 0 ? 'text-emerald-600' : p.netQty < 0 ? 'text-rose-600' : 'text-slate-600'
                      }`}
                    >
                      Netto {p.netQty > 0 ? `+${formatNumberID(p.netQty)}` : formatNumberID(p.netQty)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="mt-3 hidden max-h-[26rem] overflow-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Obat / Alkes &amp; Rak</th>
                <th className="px-3 py-2.5 text-right font-semibold">Pembelian</th>
                <th className="px-3 py-2 text-right font-semibold">Penjualan</th>
                <th className="px-3 py-2 text-right font-semibold">Opname</th>
                <th className="px-3 py-2 text-right font-semibold">Total Masuk</th>
                <th className="px-3 py-2 text-right font-semibold">Total Keluar</th>
                <th className="px-3 py-2 text-right font-semibold">Netto</th>
                <th className="px-3 py-2 text-right font-semibold">Saldo Akhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Belum ada mutasi stok tercatat pada periode ini.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr
                    key={p.ProdukID}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      onSelectProductForCard ? 'cursor-pointer' : ''
                    }`}
                    onClick={() => {
                      if (onSelectProductForCard && summary) {
                        onSelectProductForCard(p.ProdukID, summary.periodFrom, summary.periodTo);
                      }
                    }}
                    title={onSelectProductForCard ? 'Klik untuk menyaring Kartu Stok produk ini' : undefined}
                  >
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {p.NamaProduk}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {p.KodeProduk || '-'}
                        {p.LokasiRak ? ` · Rak ${p.LokasiRak}` : ''}
                        {p.Satuan ? ` · ${p.Satuan}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {p.pembelianQty > 0 ? `+${formatNumberID(p.pembelianQty)}` : '0'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-600">
                      {p.penjualanQty > 0 ? `-${formatNumberID(p.penjualanQty)}` : '0'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {p.opnameNetQty > 0 ? `+${formatNumberID(p.opnameNetQty)}` : formatNumberID(p.opnameNetQty)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-emerald-600">
                      +{formatNumberID(p.qtyMasuk)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-rose-600">
                      -{formatNumberID(p.qtyKeluar)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                        p.netQty > 0 ? 'text-emerald-600' : p.netQty < 0 ? 'text-rose-600' : 'text-slate-600'
                      }`}
                    >
                      {p.netQty > 0 ? `+${formatNumberID(p.netQty)}` : formatNumberID(p.netQty)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatNumberID(p.saldoAkhir)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </>
      ) : viewSection === 'daily' ? (
        <>
          <div className="mt-3 space-y-2 md:hidden">
            {!summary || summary.dailySeries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Belum ada mutasi harian pada rentang waktu ini.
              </div>
            ) : (
              [...summary.dailySeries].reverse().map((d) => {
                const inPct = Math.round((d.qtyMasuk / maxDayVolume) * 100);
                const outPct = Math.round((d.qtyKeluar / maxDayVolume) * 100);
                const isCurrentDay = periodMode === 'daily' && d.date === dayDate;
                return (
                  <div
                    key={d.date}
                    onClick={() => {
                      setDayDate(d.date);
                      setPeriodMode('daily');
                    }}
                    className={`cursor-pointer rounded-xl border p-3 active:scale-[0.99] ${
                      isCurrentDay
                        ? 'border-cyan-400 bg-cyan-50/70 dark:border-cyan-700 dark:bg-cyan-950/30'
                        : 'border-slate-200 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {formatDateID(d.date)}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatNumberID(d.txCount)} transaksi
                      </span>
                    </div>
                    <div className="mt-2 space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-700">
                        <div className="h-full bg-emerald-500" style={{width: `${Math.min(100, inPct)}%`}} />
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-700">
                        <div className="h-full bg-rose-500" style={{width: `${Math.min(100, outPct)}%`}} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="font-semibold text-emerald-600">
                        +{formatNumberID(d.qtyMasuk)}
                      </span>
                      <span className="font-semibold text-rose-600">
                        -{formatNumberID(d.qtyKeluar)}
                      </span>
                      <span
                        className={`font-bold ${
                          d.netQty > 0 ? 'text-emerald-600' : d.netQty < 0 ? 'text-rose-600' : 'text-slate-600'
                        }`}
                      >
                        Netto {d.netQty > 0 ? `+${formatNumberID(d.netQty)}` : formatNumberID(d.netQty)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="mt-3 hidden max-h-[26rem] overflow-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Tanggal</th>
                <th className="px-3 py-2.5 text-right font-semibold">Transaksi</th>
                <th className="px-3 py-2.5 text-right font-semibold">Masuk (+)</th>
                <th className="px-3 py-2.5 text-right font-semibold">Keluar (-)</th>
                <th className="px-3 py-2.5 font-semibold">Proporsi Arus</th>
                <th className="px-3 py-2.5 text-right font-semibold">Netto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {!summary || summary.dailySeries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Belum ada mutasi harian pada rentang waktu ini.
                  </td>
                </tr>
              ) : (
                [...summary.dailySeries].reverse().map((d) => {
                  const inPct = Math.round((d.qtyMasuk / maxDayVolume) * 100);
                  const outPct = Math.round((d.qtyKeluar / maxDayVolume) * 100);
                  const isCurrentDay = periodMode === 'daily' && d.date === dayDate;
                  return (
                    <tr
                      key={d.date}
                      onClick={() => {
                        setDayDate(d.date);
                        setPeriodMode('daily');
                      }}
                      title="Klik tanggal untuk melihat detail ringkasan harian"
                      className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        isCurrentDay ? 'bg-cyan-50/70 dark:bg-cyan-950/25' : ''
                      }`}
                    >
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-white">
                        {formatDateID(d.date)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatNumberID(d.txCount)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-emerald-600">
                        +{formatNumberID(d.qtyMasuk)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-rose-600">
                        -{formatNumberID(d.qtyKeluar)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex w-36 flex-col gap-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full bg-emerald-500"
                              style={{width: `${Math.min(100, inPct)}%`}}
                            />
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full bg-rose-500"
                              style={{width: `${Math.min(100, outPct)}%`}}
                            />
                          </div>
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                          d.netQty > 0 ? 'text-emerald-600' : d.netQty < 0 ? 'text-rose-600' : 'text-slate-600'
                        }`}
                      >
                        {d.netQty > 0 ? `+${formatNumberID(d.netQty)}` : formatNumberID(d.netQty)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </>
      ) : (
        <>
          <div className="mt-3 space-y-2 md:hidden">
            {filteredRecentEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                {tableSearch.trim()
                  ? 'Tidak ada aktivitas mutasi yang cocok dengan pencarian.'
                  : 'Belum ada aktivitas mutasi pada periode ini.'}
              </div>
            ) : (
              filteredRecentEntries.map((row, idx) => {
                const masuk = Number(row.QtyMasuk || 0);
                const keluar = Number(row.QtyKeluar || 0);
                return (
                  <div
                    key={String(row.ID || idx)}
                    onClick={() => setDetailEntry(row)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {String(row.NamaProduk || '-')}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                          <span className="font-mono">
                            {formatDateID(row.Tanggal)}
                            {row.Waktu ? ` · ${String(row.Waktu).slice(0, 5)}` : ''}
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {String(row.Jenis || '-')}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-slate-200/70 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-900 dark:bg-slate-700 dark:text-white">
                        Saldo {Number(row.Saldo || 0)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[11px] font-mono tabular-nums dark:border-slate-700/70">
                      <span className="truncate text-slate-500">
                        Batch: {String(row.NoBatch || '-')}
                      </span>
                      <div className="flex shrink-0 items-center gap-2 font-bold">
                        {masuk > 0 && <span className="text-emerald-600">+{masuk}</span>}
                        {keluar > 0 && <span className="text-rose-600">-{keluar}</span>}
                        {masuk === 0 && keluar === 0 && <span className="text-slate-400">0</span>}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="mt-3 hidden max-h-[26rem] overflow-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Waktu</th>
                <th className="px-3 py-2.5 font-semibold">Obat</th>
                <th className="px-3 py-2.5 font-semibold">Jenis &amp; Ref</th>
                <th className="px-3 py-2.5 font-semibold">Batch</th>
                <th className="px-3 py-2.5 text-right font-semibold">Masuk</th>
                <th className="px-3 py-2.5 text-right font-semibold">Keluar</th>
                <th className="px-3 py-2.5 text-right font-semibold">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRecentEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {tableSearch.trim()
                      ? 'Tidak ada aktivitas mutasi yang cocok dengan pencarian.'
                      : 'Belum ada aktivitas mutasi pada periode ini.'}
                  </td>
                </tr>
              ) : (
                filteredRecentEntries.map((row, idx) => (
                  <tr key={String(row.ID || idx)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {formatDateID(row.Tanggal)}
                      {row.Waktu ? ` · ${String(row.Waktu).slice(0, 5)}` : ''}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                      {String(row.NamaProduk || '-')}
                    </td>
                    <td className="px-3 py-2">
                      <span>{String(row.Jenis || '-')}</span>
                      {row.Ref ? (
                        <span className="ml-1 font-mono text-[10px] text-slate-400">
                          ({String(row.Ref)})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-mono">{String(row.NoBatch || '-')}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-emerald-600">
                      {Number(row.QtyMasuk || 0)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-rose-600">
                      {Number(row.QtyKeluar || 0)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                      {Number(row.Saldo || 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </>
      )}

      <AnimatedDataSheet data={detailProduct}>
        {(prod, anim) => (
          <div
            onClick={() => setDetailProduct(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="flex justify-center pt-2 sm:hidden">
                <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
              </div>
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div className="min-w-0 pr-2">
                  <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {prod.NamaProduk}
                  </h3>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                    {prod.KodeProduk || '-'}
                    {prod.LokasiRak ? ` · Rak ${prod.LokasiRak}` : ''}
                    {prod.Satuan ? ` · ${prod.Satuan}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  aria-label="Tutup detail mutasi produk"
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="sheet-scroll-body space-y-3 overflow-y-auto p-5 text-xs">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/30">
                    <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Masuk
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
                      +{formatNumberID(prod.qtyMasuk)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 dark:border-rose-900 dark:bg-rose-950/30">
                    <div className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                      Keluar
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-extrabold text-rose-700 tabular-nums dark:text-rose-300">
                      -{formatNumberID(prod.qtyKeluar)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      Saldo Akhir
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                      {formatNumberID(prod.saldoAkhir)}
                    </div>
                  </div>
                </div>
                <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  <div className="flex justify-between gap-3 px-3 py-2.5">
                    <dt className="text-slate-500">Pembelian</dt>
                    <dd className="font-mono font-semibold text-emerald-600 tabular-nums">
                      {prod.pembelianQty > 0 ? `+${formatNumberID(prod.pembelianQty)}` : '0'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 px-3 py-2.5">
                    <dt className="text-slate-500">Penjualan</dt>
                    <dd className="font-mono font-semibold text-rose-600 tabular-nums">
                      {prod.penjualanQty > 0 ? `-${formatNumberID(prod.penjualanQty)}` : '0'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 px-3 py-2.5">
                    <dt className="text-slate-500">Selisih Opname</dt>
                    <dd className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                      {prod.opnameNetQty > 0
                        ? `+${formatNumberID(prod.opnameNetQty)}`
                        : formatNumberID(prod.opnameNetQty)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 px-3 py-2.5">
                    <dt className="text-slate-500">Perubahan Netto</dt>
                    <dd
                      className={`font-mono font-bold tabular-nums ${
                        prod.netQty > 0
                          ? 'text-emerald-600'
                          : prod.netQty < 0
                            ? 'text-rose-600'
                            : 'text-slate-600'
                      }`}
                    >
                      {prod.netQty > 0 ? `+${formatNumberID(prod.netQty)}` : formatNumberID(prod.netQty)}
                    </dd>
                  </div>
                  {(() => {
                    const batches =
                      Array.isArray(prod.batches) && prod.batches.length > 0
                        ? prod.batches
                        : recentBatchesByPid.get(String(prod.ProdukID || '').trim()) || [];
                    if (batches.length === 0) return null;
                    return (
                      <div className="flex justify-between gap-3 px-3 py-2.5">
                        <dt className="shrink-0 text-slate-500">No. Batch</dt>
                        <dd className="text-right font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {batches.join(', ')}
                        </dd>
                      </div>
                    );
                  })()}
                </dl>
              </div>
              <div className="flex gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Tutup
                </button>
                {onSelectProductForCard && summary && (
                  <button
                    type="button"
                    onClick={() => {
                      const pid = prod.ProdukID;
                      const from = summary.periodFrom;
                      const to = summary.periodTo;
                      setDetailProduct(null);
                      onSelectProductForCard(pid, from, to);
                    }}
                    className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                  >
                    Lihat Kartu Stok
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={detailEntry}>
        {(row, anim) => {
          const masuk = Number(row.QtyMasuk || 0);
          const keluar = Number(row.QtyKeluar || 0);
          return (
            <div
              onClick={() => setDetailEntry(null)}
              className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`${anim.panelClass} flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="flex justify-center pt-2 sm:hidden">
                  <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                  <div className="min-w-0 pr-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Detail Aktivitas Mutasi
                    </h3>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {formatDateID(row.Tanggal)}
                      {row.Waktu ? ` · ${String(row.Waktu).slice(0, 5)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailEntry(null)}
                    aria-label="Tutup detail aktivitas"
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="sheet-scroll-body space-y-3 overflow-y-auto p-5 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="text-[11px] text-slate-500">Obat</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      {String(row.NamaProduk || '-')}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/30">
                      <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Masuk
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
                        +{masuk}
                      </div>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 dark:border-rose-900 dark:bg-rose-950/30">
                      <div className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                        Keluar
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-rose-700 tabular-nums dark:text-rose-300">
                        -{keluar}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                      <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        Saldo
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                        {Number(row.Saldo || 0)}
                      </div>
                    </div>
                  </div>
                  <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    <div className="flex justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">Jenis</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">
                        {String(row.Jenis || '-')}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">No. Batch</dt>
                      <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                        {String(row.NoBatch || '-')}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">Referensi</dt>
                      <dd className="font-mono text-slate-900 dark:text-white">
                        {String(row.Ref || '-')}
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="border-t border-slate-200 px-5 py-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDetailEntry(null)}
                    className="min-h-[42px] w-full rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          );
        }}
      </AnimatedDataSheet>
    </section>
  );
};
