import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  buildChartRevisionToken,
  buildDashboardScope,
  getCachedDashboardChart,
  setCachedDashboardChart,
} from '../services/dashboardCache';
import {
  exportRowsToCsv,
  formatNumberID,
  formatRupiah,
} from '../services/security';
import type {ChartResponse, ChartSeriesPoint} from '../types/apotek';

type ChartMode = 'weekly' | 'monthly' | 'yearly';

function computeTrend(current = 0, previous = 0) {
  if (previous <= 0) {
    return {
      direction: current > 0 ? 'up' : 'flat',
      label: current > 0 ? 'Baru' : '0%',
    } as const;
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  return {
    direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
    label: `${pct > 0 ? '+' : ''}${pct.toLocaleString('id-ID', {maximumFractionDigits: 1})}%`,
  } as const;
}

const DualBarChart: React.FC<{
  title: string;
  chartId: 'money' | 'activity';
  mode: ChartMode;
  onModeChange: (mode: ChartMode) => void;
  offset: number;
  onMoveOffset: (delta: number) => void;
  response: ChartResponse | null;
  loading: boolean;
  isMoney: boolean;
}> = ({
  title,
  mode,
  onModeChange,
  onMoveOffset,
  response,
  loading,
  isMoney,
}) => {
  const [hovered, setHovered] = useState<{
    label: string;
    series: string;
    value: number;
  } | null>(null);

  const points: ChartSeriesPoint[] = response?.data || [];
  const width = 620;
  const height = 250;
  const left = 54;
  const right = 12;
  const top = 16;
  const bottom = 38;
  const plotW = width - left - right;
  const plotH = height - top - bottom;

  const getValues = (d: ChartSeriesPoint) => ({
    a: Number(isMoney ? d.pembelian : d.transaksiPembelian) || 0,
    b: Number(isMoney ? d.penjualan : d.transaksiPenjualan) || 0,
  });

  const maxVal = Math.max(
    1,
    ...points.flatMap((d) => {
      const v = getValues(d);
      return [v.a, v.b];
    }),
  );

  const groupW = plotW / Math.max(1, points.length);
  const barW = Math.min(20, Math.max(6, groupW / 3.2));

  const formatAxis = (v: number) => {
    if (!isMoney) return Math.round(v).toLocaleString('id-ID');
    if (v >= 1_000_000) return `Rp${(v / 1_000_000).toFixed(1)}jt`;
    if (v >= 1_000) return `Rp${Math.round(v / 1_000)}rb`;
    return `Rp${Math.round(v)}`;
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {loading ? 'Memuat periode...' : response?.title || 'Periode aktif'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(['weekly', 'monthly', 'yearly'] as ChartMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onModeChange(m)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition ${
                mode === m
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {m === 'weekly' ? 'Mingguan' : m === 'monthly' ? 'Bulanan' : 'Tahunan'}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-teal-500" />
            Pembelian
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-cyan-700" />
            Penjualan
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onMoveOffset(-1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            onClick={() => onMoveOffset(1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative mt-4">
        {loading ? (
          <div className="h-[220px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
        ) : points.length === 0 ? (
          <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800">
            Belum ada data grafik untuk periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-[230px] w-full min-w-[460px]"
              role="img"
              aria-label={title}
            >
              {[0, 1, 2, 3, 4].map((step) => {
                const y = top + plotH - (plotH * step) / 4;
                const val = (maxVal * step) / 4;
                return (
                  <g key={step}>
                    <line
                      x1={left}
                      x2={width - right}
                      y1={y}
                      y2={y}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={left - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {formatAxis(val)}
                    </text>
                  </g>
                );
              })}

              {points.map((pt, i) => {
                const {a, b} = getValues(pt);
                const cx = left + i * groupW + groupW / 2;
                const hA = (a / maxVal) * plotH;
                const hB = (b / maxVal) * plotH;
                return (
                  <g key={`${pt.label}-${i}`}>
                    <rect
                      x={cx - barW - 1}
                      y={top + plotH - hA}
                      width={barW}
                      height={Math.max(1, hA)}
                      rx={3}
                      className="cursor-pointer fill-teal-500 transition-opacity hover:opacity-80"
                      onMouseEnter={() =>
                        setHovered({label: pt.title || pt.label, series: 'Pembelian', value: a})
                      }
                      onMouseLeave={() => setHovered(null)}
                    />
                    <rect
                      x={cx + 1}
                      y={top + plotH - hB}
                      width={barW}
                      height={Math.max(1, hB)}
                      rx={3}
                      className="cursor-pointer fill-cyan-700 transition-opacity hover:opacity-80"
                      onMouseEnter={() =>
                        setHovered({label: pt.title || pt.label, series: 'Penjualan', value: b})
                      }
                      onMouseLeave={() => setHovered(null)}
                    />
                    <text
                      x={cx}
                      y={height - 12}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px]"
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {hovered && (
          <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              {hovered.label} · {hovered.series}
            </span>
            <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
              {isMoney ? formatRupiah(hovered.value) : formatNumberID(hovered.value)}
            </span>
          </div>
        )}
      </div>
    </section>
  );
};

export const DashboardPage: React.FC = () => {
  const {data, user, isDashboardSyncing, notifications, openStockWithPreset, setActivePage} =
    useApotek();

  const chartScope = useMemo(() => buildDashboardScope(user || data?.user), [user, data?.user]);
  const chartRevToken = useMemo(
    () => buildChartRevisionToken(data?.dataRevision),
    [data?.dataRevision],
  );
  const embeddedDefaultChart = data?.dashboard?.defaultChart || null;

  const resolveInstantChart = useCallback(
    (mode: ChartMode, offset: number): ChartResponse | null => {
      if (mode === 'monthly' && offset === 0 && embeddedDefaultChart) {
        return embeddedDefaultChart;
      }
      return getCachedDashboardChart(chartScope, chartRevToken, mode, offset);
    },
    [chartScope, chartRevToken, embeddedDefaultChart],
  );

  const [moneyMode, setMoneyMode] = useState<ChartMode>('monthly');
  const [moneyOffset, setMoneyOffset] = useState(0);
  const [moneyData, setMoneyData] = useState<ChartResponse | null>(() =>
    resolveInstantChart('monthly', 0),
  );
  const [moneyLoading, setMoneyLoading] = useState(false);

  const [activityMode, setActivityMode] = useState<ChartMode>('monthly');
  const [activityOffset, setActivityOffset] = useState(0);
  const [activityData, setActivityData] = useState<ChartResponse | null>(() =>
    resolveInstantChart('monthly', 0),
  );
  const [activityLoading, setActivityLoading] = useState(false);

  const [stockPage, setStockPage] = useState(1);
  const [expiryPage, setExpiryPage] = useState(1);

  const loadChart = useCallback(
    async (kind: 'money' | 'activity', mode: ChartMode, offset: number) => {
      const instant = resolveInstantChart(mode, offset);
      if (instant) {
        if (kind === 'money') {
          setMoneyData(instant);
          setMoneyLoading(false);
        } else {
          setActivityData(instant);
          setActivityLoading(false);
        }
        return;
      }

      if (kind === 'money') setMoneyLoading(true);
      else setActivityLoading(true);
      try {
        const res = await apotekApi.call<ChartResponse>('getDashboardChart', mode, offset);
        if (res) {
          setCachedDashboardChart(chartScope, chartRevToken, mode, offset, res);
        }
        if (kind === 'money') setMoneyData(res);
        else setActivityData(res);
      } catch {
        // Ignore transient chart errors
      } finally {
        if (kind === 'money') setMoneyLoading(false);
        else setActivityLoading(false);
      }
    },
    [chartRevToken, chartScope, resolveInstantChart],
  );

  useEffect(() => {
    void loadChart('money', moneyMode, moneyOffset);
  }, [loadChart, moneyMode, moneyOffset]);

  useEffect(() => {
    void loadChart('activity', activityMode, activityOffset);
  }, [loadChart, activityMode, activityOffset]);

  const cards = data?.dashboard?.cards;
  const salesTrend = computeTrend(cards?.totalSalesCurrentWeek, cards?.totalSalesPreviousWeek);
  const profitTrend = computeTrend(cards?.profitCurrentWeek, cards?.profitPreviousWeek);

  const pageSize = 5;
  const stockAlerts = notifications.lowStock;
  const expiryAlerts = [...notifications.expired, ...notifications.expiring];
  const stockVisible = stockAlerts.slice((stockPage - 1) * pageSize, stockPage * pageSize);
  const expiryVisible = expiryAlerts.slice((expiryPage - 1) * pageSize, expiryPage * pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Ringkasan Operasional Apotek
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Pantau penjualan, profit, dan status batch persediaan secara langsung.</span>
            {isDashboardSyncing && (
              <span className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-400">
                <RefreshCw className="h-3 w-3 animate-spin" />
                <span>Menyinkronkan data terbaru...</span>
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('kasir')}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800"
        >
          <span>Buka Menu Kasir</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Penjualan</span>
            <span
              className={`inline-flex items-center gap-0.5 font-mono font-semibold ${
                salesTrend.direction === 'up'
                  ? 'text-emerald-600'
                  : salesTrend.direction === 'down'
                    ? 'text-rose-600'
                    : 'text-slate-500'
              }`}
            >
              {salesTrend.direction === 'up' ? (
                <TrendingUp className="h-3 w-3" />
              ) : salesTrend.direction === 'down' ? (
                <TrendingDown className="h-3 w-3" />
              ) : null}
              {salesTrend.label}
            </span>
          </div>
          <div className="mt-2 font-mono text-lg font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
            {formatRupiah(cards?.totalSales)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Pembelian</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {formatRupiah(cards?.totalPurch)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Keuntungan</span>
            <span className="font-mono font-semibold text-emerald-600">{profitTrend.label}</span>
          </div>
          <div className="mt-2 font-mono text-lg font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
            {formatRupiah(cards?.profit)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Retur Penjualan</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
            {formatRupiah(cards?.totalReturSales)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Retur Pembelian</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
            {formatRupiah(cards?.totalReturPurch)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Jenis Produk</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {formatNumberID(cards?.totalJenis)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Unit Stok</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {formatNumberID(cards?.totalProduk)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => openStockWithPreset({status: 'NEGATIF', expiry: 'all'})}
          className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Stok Negatif</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
            {formatNumberID(cards?.negative)}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
            Lihat detail →
          </div>
        </button>

        <button
          type="button"
          onClick={() => openStockWithPreset({expiry: '90d', status: 'all'})}
          className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Dekat Kadaluarsa &lt;90h</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
            {formatNumberID(cards?.near)}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            Lihat detail →
          </div>
        </button>

        <button
          type="button"
          onClick={() => openStockWithPreset({expiry: 'expired', status: 'all'})}
          className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Sudah Kadaluarsa</div>
          <div className="mt-2 font-mono text-lg font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
            {formatNumberID(cards?.expired)}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
            Lihat detail →
          </div>
        </button>
      </div>

      {/* Interactive Dual Charts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <DualBarChart
          title="Nilai Penjualan & Pembelian"
          chartId="money"
          mode={moneyMode}
          onModeChange={(m) => {
            setMoneyMode(m);
            setMoneyOffset(0);
          }}
          offset={moneyOffset}
          onMoveOffset={(d) => setMoneyOffset((prev) => prev + d)}
          response={moneyData}
          loading={moneyLoading}
          isMoney
        />
        <DualBarChart
          title="Aktivitas Frekuensi Transaksi"
          chartId="activity"
          mode={activityMode}
          onModeChange={(m) => {
            setActivityMode(m);
            setActivityOffset(0);
          }}
          offset={activityOffset}
          onMoveOffset={(d) => setActivityOffset((prev) => prev + d)}
          response={activityData}
          loading={activityLoading}
          isMoney={false}
        />
      </div>

      {/* Warning Tables */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Peringatan Stok Produk ({stockAlerts.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  'peringatan-stok-apotek.csv',
                  ['Produk', 'Kode', 'Lokasi', 'Stok', 'Stok Min', 'Status'],
                  stockAlerts.map((x) => [
                    x.NamaProduk,
                    x.KodeProduk || '-',
                    x.Lokasi || '-',
                    `${x.Stok ?? 0} ${x.Satuan || ''}`,
                    x.StokMinimal ?? 0,
                    x.StatusStok || '-',
                  ]),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Produk</th>
                  <th className="py-2 pr-3 font-semibold">Lokasi</th>
                  <th className="py-2 pr-3 text-right font-semibold">Stok</th>
                  <th className="py-2 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stockVisible.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      Tidak ada peringatan stok minimal.
                    </td>
                  </tr>
                ) : (
                  stockVisible.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {row.NamaProduk}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">{row.Lokasi || '-'}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {row.Stok ?? 0} {row.Satuan || ''}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                        {row.StatusStok || 'MENIPIS'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {stockAlerts.length > pageSize && (
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span>Halaman {stockPage}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={stockPage <= 1}
                  onClick={() => setStockPage((p) => p - 1)}
                  className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={stockPage * pageSize >= stockAlerts.length}
                  onClick={() => setStockPage((p) => p + 1)}
                  className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Peringatan Batch Kedaluwarsa ({expiryAlerts.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  'peringatan-kedaluwarsa-apotek.csv',
                  ['Produk', 'Batch', 'Lokasi', 'Sisa Qty', 'Expired'],
                  expiryAlerts.map((x) => [
                    x.NamaProduk,
                    x.NoBatch || '-',
                    x.Lokasi || '-',
                    x.Qty ?? 0,
                    x.Expired || '-',
                  ]),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Produk</th>
                  <th className="py-2 pr-3 font-semibold">Batch</th>
                  <th className="py-2 pr-3 text-right font-semibold">Qty</th>
                  <th className="py-2 text-right font-semibold">Kedaluwarsa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {expiryVisible.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      Tidak ada batch mendekati kedaluwarsa.
                    </td>
                  </tr>
                ) : (
                  expiryVisible.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {row.NamaProduk}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-500">{row.NoBatch || '-'}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {row.Qty ?? 0}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-rose-600 tabular-nums dark:text-rose-400">
                        {row.Expired || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {expiryAlerts.length > pageSize && (
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span>Halaman {expiryPage}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={expiryPage <= 1}
                  onClick={() => setExpiryPage((p) => p - 1)}
                  className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={expiryPage * pageSize >= expiryAlerts.length}
                  onClick={() => setExpiryPage((p) => p + 1)}
                  className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Top 10 Lists */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">10 Produk Terlaris</h3>
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {(data?.dashboard?.topProducts || []).length === 0 ? (
              <li className="py-4 text-slate-500">Belum ada data penjualan.</li>
            ) : (
              data?.dashboard?.topProducts.map((item, idx) => (
                <li key={idx} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {idx + 1}. {item.nama}
                  </span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                    {formatNumberID(item.qty)} unit
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            10 Pelanggan Terloyal
          </h3>
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {(data?.dashboard?.topCustomers || []).length === 0 ? (
              <li className="py-4 text-slate-500">Belum ada data pelanggan.</li>
            ) : (
              data?.dashboard?.topCustomers.map((item, idx) => (
                <li key={idx} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {idx + 1}. {item.nama}
                  </span>
                  <span className="font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
                    {formatRupiah(item.total)}
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </div>
  );
};
