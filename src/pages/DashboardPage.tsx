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
import {
  DashboardChartBodySkeleton,
  DashboardKpiGridSkeleton,
  DashboardTableCardSkeleton,
  DashboardTopListCardSkeleton,
} from '../components/DashboardSkeletons';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  buildChartCacheKey,
  buildChartRevisionToken,
  buildDashboardScope,
  getCachedDashboardChart,
  getOrLoadDashboardChart,
} from '../services/dashboardCache';
import {
  exportRowsToCsv,
  formatNumberID,
  formatRupiah,
} from '../services/security';
import type {
  ChartResponse,
  ChartSeriesPoint,
  DashboardCards,
  NotificationItem,
} from '../types/apotek';

type ChartMode = 'weekly' | 'monthly' | 'yearly';

interface TrendInfo {
  direction: 'up' | 'down' | 'flat';
  label: string;
}

const CHART_MODES: readonly ChartMode[] = ['weekly', 'monthly', 'yearly'];
const CHART_WIDTH = 620;
const CHART_HEIGHT = 250;
const CHART_LEFT = 54;
const CHART_RIGHT = 12;
const CHART_TOP = 16;
const CHART_BOTTOM = 38;
const CHART_PLOT_W = CHART_WIDTH - CHART_LEFT - CHART_RIGHT;
const CHART_PLOT_H = CHART_HEIGHT - CHART_TOP - CHART_BOTTOM;
const ALERT_PAGE_SIZE = 5;

function computeTrend(current = 0, previous = 0): TrendInfo {
  if (previous <= 0) {
    return {
      direction: current > 0 ? 'up' : 'flat',
      label: current > 0 ? 'Baru' : '0%',
    };
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  return {
    direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
    label: `${pct > 0 ? '+' : ''}${pct.toLocaleString('id-ID', {maximumFractionDigits: 1})}%`,
  };
}

function formatChartAxis(v: number, isMoney: boolean): string {
  if (!isMoney) return Math.round(v).toLocaleString('id-ID');
  if (v >= 1_000_000) return `Rp${(v / 1_000_000).toFixed(1)}jt`;
  if (v >= 1_000) return `Rp${Math.round(v / 1_000)}rb`;
  return `Rp${Math.round(v)}`;
}

interface DualBarChartProps {
  title: string;
  mode: ChartMode;
  onModeChange: (mode: ChartMode) => void;
  onMoveOffset: (delta: number) => void;
  response: ChartResponse | null;
  loading: boolean;
  isMoney: boolean;
}

const DualBarChart: React.FC<DualBarChartProps> = React.memo(
  ({title, mode, onModeChange, onMoveOffset, response, loading, isMoney}) => {
    const [hovered, setHovered] = useState<{
      label: string;
      series: string;
      value: number;
    } | null>(null);

    const points = useMemo<ChartSeriesPoint[]>(() => response?.data || [], [response?.data]);

    const geometry = useMemo(() => {
      if (points.length === 0) {
        return null;
      }

      const parsed = points.map((pt) => ({
        label: pt.label,
        tooltipLabel: pt.title || pt.label,
        a: Number(isMoney ? pt.pembelian : pt.transaksiPembelian) || 0,
        b: Number(isMoney ? pt.penjualan : pt.transaksiPenjualan) || 0,
      }));

      let maxVal = 1;
      for (const item of parsed) {
        if (item.a > maxVal) maxVal = item.a;
        if (item.b > maxVal) maxVal = item.b;
      }

      const groupW = CHART_PLOT_W / Math.max(1, parsed.length);
      const barW = Math.min(20, Math.max(6, groupW / 3.2));

      const gridLines = [0, 1, 2, 3, 4].map((step) => {
        const y = CHART_TOP + CHART_PLOT_H - (CHART_PLOT_H * step) / 4;
        const val = (maxVal * step) / 4;
        return {
          step,
          y,
          axisText: formatChartAxis(val, isMoney),
        };
      });

      const bars = parsed.map((item, i) => {
        const cx = CHART_LEFT + i * groupW + groupW / 2;
        const hA = (item.a / maxVal) * CHART_PLOT_H;
        const hB = (item.b / maxVal) * CHART_PLOT_H;
        return {
          key: `${item.label}-${i}`,
          label: item.label,
          tooltipLabel: item.tooltipLabel,
          a: item.a,
          b: item.b,
          cx,
          barW,
          xA: cx - barW - 1,
          yA: CHART_TOP + CHART_PLOT_H - hA,
          hA: Math.max(1, hA),
          xB: cx + 1,
          yB: CHART_TOP + CHART_PLOT_H - hB,
          hB: Math.max(1, hB),
        };
      });

      return {gridLines, bars};
    }, [isMoney, points]);

    const handleClearHover = useCallback(() => {
      setHovered(null);
    }, []);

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
            {CHART_MODES.map((m) => (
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
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => onMoveOffset(1)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="relative mt-4">
          {loading ? (
            <DashboardChartBodySkeleton />
          ) : !geometry ? (
            <div className="flex h-[230px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800">
              Belum ada data grafik untuk periode ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                className="h-[230px] w-full min-w-[460px]"
                role="img"
                aria-label={title}
              >
                {geometry.gridLines.map((line) => (
                  <g key={line.step}>
                    <line
                      x1={CHART_LEFT}
                      x2={CHART_WIDTH - CHART_RIGHT}
                      y1={line.y}
                      y2={line.y}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={CHART_LEFT - 8}
                      y={line.y + 4}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {line.axisText}
                    </text>
                  </g>
                ))}

                {geometry.bars.map((bar) => (
                  <g key={bar.key}>
                    <rect
                      x={bar.xA}
                      y={bar.yA}
                      width={bar.barW}
                      height={bar.hA}
                      rx={3}
                      className="cursor-pointer fill-teal-500 transition-opacity hover:opacity-80"
                      onMouseEnter={() =>
                        setHovered({label: bar.tooltipLabel, series: 'Pembelian', value: bar.a})
                      }
                      onMouseLeave={handleClearHover}
                    />
                    <rect
                      x={bar.xB}
                      y={bar.yB}
                      width={bar.barW}
                      height={bar.hB}
                      rx={3}
                      className="cursor-pointer fill-cyan-700 transition-opacity hover:opacity-80"
                      onMouseEnter={() =>
                        setHovered({label: bar.tooltipLabel, series: 'Penjualan', value: bar.b})
                      }
                      onMouseLeave={handleClearHover}
                    />
                    <text
                      x={bar.cx}
                      y={CHART_HEIGHT - 12}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px]"
                    >
                      {bar.label}
                    </text>
                  </g>
                ))}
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
  },
);

DualBarChart.displayName = 'DualBarChart';

interface DashboardKpiGridProps {
  cards: DashboardCards;
  salesTrend: TrendInfo;
  profitTrend: TrendInfo;
  onOpenNegatif: () => void;
  onOpenNear90d: () => void;
  onOpenExpired: () => void;
}

const DashboardKpiGrid: React.FC<DashboardKpiGridProps> = React.memo(
  ({cards, salesTrend, profitTrend, onOpenNegatif, onOpenNear90d, onOpenExpired}) => (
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
          {formatRupiah(cards.totalSales)}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-xs text-slate-500 dark:text-slate-400">Total Pembelian</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
          {formatRupiah(cards.totalPurch)}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Total Keuntungan</span>
          <span className="font-mono font-semibold text-emerald-600">{profitTrend.label}</span>
        </div>
        <div className="mt-2 font-mono text-lg font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
          {formatRupiah(cards.profit)}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-xs text-slate-500 dark:text-slate-400">Retur Penjualan</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
          {formatRupiah(cards.totalReturSales)}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-xs text-slate-500 dark:text-slate-400">Retur Pembelian</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
          {formatRupiah(cards.totalReturPurch)}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-xs text-slate-500 dark:text-slate-400">Jenis Produk</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
          {formatNumberID(cards.totalJenis)}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-xs text-slate-500 dark:text-slate-400">Total Unit Stok</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
          {formatNumberID(cards.totalProduk)}
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenNegatif}
        className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="text-xs text-slate-500 dark:text-slate-400">Stok Negatif</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
          {formatNumberID(cards.negative)}
        </div>
        <div className="mt-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
          Lihat detail →
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenNear90d}
        className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="text-xs text-slate-500 dark:text-slate-400">Dekat Kadaluarsa &lt;90h</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
          {formatNumberID(cards.near)}
        </div>
        <div className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
          Lihat detail →
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenExpired}
        className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="text-xs text-slate-500 dark:text-slate-400">Sudah Kadaluarsa</div>
        <div className="mt-2 font-mono text-lg font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
          {formatNumberID(cards.expired)}
        </div>
        <div className="mt-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
          Lihat detail →
        </div>
      </button>
    </div>
  ),
);

DashboardKpiGrid.displayName = 'DashboardKpiGrid';

const StockAlertsCard: React.FC<{alerts: NotificationItem[]}> = React.memo(({alerts}) => {
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(alerts.length / ALERT_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const visibleRows = useMemo(
    () => alerts.slice((safePage - 1) * ALERT_PAGE_SIZE, safePage * ALERT_PAGE_SIZE),
    [alerts, safePage],
  );

  const handleExport = useCallback(() => {
    exportRowsToCsv(
      'peringatan-stok-apotek.csv',
      ['Produk', 'Kode', 'Lokasi', 'Stok', 'Stok Min', 'Status'],
      alerts.map((x) => [
        x.NamaProduk,
        x.KodeProduk || '-',
        x.Lokasi || '-',
        `${x.Stok ?? 0} ${x.Satuan || ''}`,
        x.StokMinimal ?? 0,
        x.StatusStok || '-',
      ]),
    );
  }, [alerts]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Peringatan Stok Produk ({alerts.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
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
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-500">
                  Tidak ada peringatan stok minimal.
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => (
                <tr key={`${row.KodeProduk || row.NamaProduk}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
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
      {alerts.length > ALERT_PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
          <span>
            Halaman {safePage} / {totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
});

StockAlertsCard.displayName = 'StockAlertsCard';

const ExpiryAlertsCard: React.FC<{alerts: NotificationItem[]}> = React.memo(({alerts}) => {
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(alerts.length / ALERT_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const visibleRows = useMemo(
    () => alerts.slice((safePage - 1) * ALERT_PAGE_SIZE, safePage * ALERT_PAGE_SIZE),
    [alerts, safePage],
  );

  const handleExport = useCallback(() => {
    exportRowsToCsv(
      'peringatan-kedaluwarsa-apotek.csv',
      ['Produk', 'Batch', 'Lokasi', 'Sisa Qty', 'Expired'],
      alerts.map((x) => [
        x.NamaProduk,
        x.NoBatch || '-',
        x.Lokasi || '-',
        x.Qty ?? 0,
        x.Expired || '-',
      ]),
    );
  }, [alerts]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-600" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Peringatan Batch Kedaluwarsa ({alerts.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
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
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-500">
                  Tidak ada batch mendekati kedaluwarsa.
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => (
                <tr key={`${row.NoBatch || row.NamaProduk}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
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
      {alerts.length > ALERT_PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
          <span>
            Halaman {safePage} / {totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-slate-200 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
});

ExpiryAlertsCard.displayName = 'ExpiryAlertsCard';

const TopProductsCard: React.FC<{items: Array<{nama: string; qty: number}>}> = React.memo(
  ({items}) => (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-sm font-bold text-slate-900 dark:text-white">10 Produk Terlaris</h3>
      <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
        {items.length === 0 ? (
          <li className="py-4 text-slate-500">Belum ada data penjualan.</li>
        ) : (
          items.map((item, idx) => (
            <li key={`${item.nama}-${idx}`} className="flex items-center justify-between py-2.5">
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
  ),
);

TopProductsCard.displayName = 'TopProductsCard';

const TopCustomersCard: React.FC<{items: Array<{nama: string; total: number}>}> = React.memo(
  ({items}) => (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-sm font-bold text-slate-900 dark:text-white">10 Pelanggan Terloyal</h3>
      <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
        {items.length === 0 ? (
          <li className="py-4 text-slate-500">Belum ada data pelanggan.</li>
        ) : (
          items.map((item, idx) => (
            <li key={`${item.nama}-${idx}`} className="flex items-center justify-between py-2.5">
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
  ),
);

TopCustomersCard.displayName = 'TopCustomersCard';

const EMPTY_DASHBOARD_CARDS: DashboardCards = {
  totalSales: 0,
  totalSalesCurrentWeek: 0,
  totalSalesPreviousWeek: 0,
  totalPurch: 0,
  totalReturSales: 0,
  totalReturPurch: 0,
  profit: 0,
  profitCurrentWeek: 0,
  profitPreviousWeek: 0,
  totalJenis: 0,
  totalProduk: 0,
  negative: 0,
  near: 0,
  expired: 0,
};

export const DashboardPage: React.FC = () => {
  const {
    data,
    user,
    isBootstrapping,
    isDashboardSyncing,
    notifications,
    openStockWithPreset,
    setActivePage,
  } = useApotek();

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
  const [activityMode, setActivityMode] = useState<ChartMode>('monthly');
  const [activityOffset, setActivityOffset] = useState(0);
  const [fetchedCharts, setFetchedCharts] = useState<Record<string, ChartResponse | null>>({});
  const [loadingChartKeys, setLoadingChartKeys] = useState<Record<string, boolean>>({});

  const moneyCacheKey = useMemo(
    () => buildChartCacheKey(chartScope, chartRevToken, moneyMode, moneyOffset),
    [chartScope, chartRevToken, moneyMode, moneyOffset],
  );
  const activityCacheKey = useMemo(
    () => buildChartCacheKey(chartScope, chartRevToken, activityMode, activityOffset),
    [chartScope, chartRevToken, activityMode, activityOffset],
  );

  const instantMoneyChart = useMemo(
    () => resolveInstantChart(moneyMode, moneyOffset),
    [moneyMode, moneyOffset, resolveInstantChart],
  );
  const instantActivityChart = useMemo(
    () => resolveInstantChart(activityMode, activityOffset),
    [activityMode, activityOffset, resolveInstantChart],
  );

  const effectiveMoneyChart = instantMoneyChart ?? fetchedCharts[moneyCacheKey] ?? null;
  const effectiveActivityChart = instantActivityChart ?? fetchedCharts[activityCacheKey] ?? null;

  const ensureChartLoaded = useCallback(
    async (mode: ChartMode, offset: number) => {
      if (resolveInstantChart(mode, offset)) {
        return;
      }
      const key = buildChartCacheKey(chartScope, chartRevToken, mode, offset);
      setLoadingChartKeys((prev) => (prev[key] ? prev : {...prev, [key]: true}));
      try {
        const res = await getOrLoadDashboardChart(chartScope, chartRevToken, mode, offset, () =>
          apotekApi.call<ChartResponse>('getDashboardChart', mode, offset),
        );
        setFetchedCharts((prev) => (prev[key] === res ? prev : {...prev, [key]: res}));
      } catch {
        // Ignore transient chart errors
      } finally {
        setLoadingChartKeys((prev) => {
          if (!prev[key]) return prev;
          const next = {...prev};
          delete next[key];
          return next;
        });
      }
    },
    [chartRevToken, chartScope, resolveInstantChart],
  );

  useEffect(() => {
    void ensureChartLoaded(moneyMode, moneyOffset);
  }, [ensureChartLoaded, moneyMode, moneyOffset]);

  useEffect(() => {
    void ensureChartLoaded(activityMode, activityOffset);
  }, [ensureChartLoaded, activityMode, activityOffset]);

  const cards = data?.dashboard?.cards;
  const isInitialLoading = !cards && (isBootstrapping || isDashboardSyncing);
  const resolvedCards = cards || EMPTY_DASHBOARD_CARDS;

  // Lazy background warm-up of adjacent chart periods once primary KPI cards are ready
  useEffect(() => {
    if (!cards || !chartScope) return;
    let cancelled = false;

    const warmSecondaryCharts = () => {
      if (cancelled) return;
      const targets: ChartMode[] = ['weekly', 'yearly'];
      targets.forEach((mode) => {
        if (getCachedDashboardChart(chartScope, chartRevToken, mode, 0)) return;
        void getOrLoadDashboardChart(chartScope, chartRevToken, mode, 0, () =>
          apotekApi.call<ChartResponse>('getDashboardChart', mode, 0),
        )
          .then((res) => {
            if (cancelled || !res) return;
            const key = buildChartCacheKey(chartScope, chartRevToken, mode, 0);
            setFetchedCharts((prev) => (prev[key] === res ? prev : {...prev, [key]: res}));
          })
          .catch(() => {
            // Best-effort idle prefetch
          });
      });
    };

    type IdleWindow = Window & {
      requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleWin = typeof window !== 'undefined' ? (window as IdleWindow) : undefined;
    if (idleWin && typeof idleWin.requestIdleCallback === 'function') {
      const idleId = idleWin.requestIdleCallback(warmSecondaryCharts, {timeout: 1500});
      return () => {
        cancelled = true;
        idleWin.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = globalThis.setTimeout(warmSecondaryCharts, 600);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timerId);
    };
  }, [cards, chartRevToken, chartScope]);

  const salesTrend = useMemo(
    () => computeTrend(resolvedCards.totalSalesCurrentWeek, resolvedCards.totalSalesPreviousWeek),
    [resolvedCards.totalSalesCurrentWeek, resolvedCards.totalSalesPreviousWeek],
  );
  const profitTrend = useMemo(
    () => computeTrend(resolvedCards.profitCurrentWeek, resolvedCards.profitPreviousWeek),
    [resolvedCards.profitCurrentWeek, resolvedCards.profitPreviousWeek],
  );

  const expiryAlerts = useMemo(
    () => [...notifications.expired, ...notifications.expiring],
    [notifications.expired, notifications.expiring],
  );
  const topProducts = useMemo(() => data?.dashboard?.topProducts || [], [data?.dashboard?.topProducts]);
  const topCustomers = useMemo(
    () => data?.dashboard?.topCustomers || [],
    [data?.dashboard?.topCustomers],
  );

  const handleOpenKasir = useCallback(() => setActivePage('kasir'), [setActivePage]);
  const handleOpenNegatif = useCallback(
    () => openStockWithPreset({status: 'NEGATIF', expiry: 'all'}),
    [openStockWithPreset],
  );
  const handleOpenNear90d = useCallback(
    () => openStockWithPreset({expiry: '90d', status: 'all'}),
    [openStockWithPreset],
  );
  const handleOpenExpired = useCallback(
    () => openStockWithPreset({expiry: 'expired', status: 'all'}),
    [openStockWithPreset],
  );

  const handleMoneyModeChange = useCallback((m: ChartMode) => {
    setMoneyMode(m);
    setMoneyOffset(0);
  }, []);
  const handleMoneyMoveOffset = useCallback((d: number) => {
    setMoneyOffset((prev) => prev + d);
  }, []);

  const handleActivityModeChange = useCallback((m: ChartMode) => {
    setActivityMode(m);
    setActivityOffset(0);
  }, []);
  const handleActivityMoveOffset = useCallback((d: number) => {
    setActivityOffset((prev) => prev + d);
  }, []);

  const moneyChartLoading =
    !effectiveMoneyChart && (Boolean(loadingChartKeys[moneyCacheKey]) || isInitialLoading);
  const activityChartLoading =
    !effectiveActivityChart && (Boolean(loadingChartKeys[activityCacheKey]) || isInitialLoading);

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
          onClick={handleOpenKasir}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800"
        >
          <span>Buka Menu Kasir</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Metrics Grid */}
      {isInitialLoading ? (
        <DashboardKpiGridSkeleton />
      ) : (
        <DashboardKpiGrid
          cards={resolvedCards}
          salesTrend={salesTrend}
          profitTrend={profitTrend}
          onOpenNegatif={handleOpenNegatif}
          onOpenNear90d={handleOpenNear90d}
          onOpenExpired={handleOpenExpired}
        />
      )}

      {/* Interactive Dual Charts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <DualBarChart
          title="Nilai Penjualan & Pembelian"
          mode={moneyMode}
          onModeChange={handleMoneyModeChange}
          onMoveOffset={handleMoneyMoveOffset}
          response={effectiveMoneyChart}
          loading={moneyChartLoading}
          isMoney
        />
        <DualBarChart
          title="Aktivitas Frekuensi Transaksi"
          mode={activityMode}
          onModeChange={handleActivityModeChange}
          onMoveOffset={handleActivityMoveOffset}
          response={effectiveActivityChart}
          loading={activityChartLoading}
          isMoney={false}
        />
      </div>

      {/* Warning Tables */}
      {isInitialLoading ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <DashboardTableCardSkeleton />
          <DashboardTableCardSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <StockAlertsCard alerts={notifications.lowStock} />
          <ExpiryAlertsCard alerts={expiryAlerts} />
        </div>
      )}

      {/* Top 10 Lists */}
      {isInitialLoading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <DashboardTopListCardSkeleton />
          <DashboardTopListCardSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <TopProductsCard items={topProducts} />
          <TopCustomersCard items={topCustomers} />
        </div>
      )}
    </div>
  );
};
