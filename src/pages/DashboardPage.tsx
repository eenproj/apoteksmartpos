import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileDown,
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
import {TableRowActionButton, TableRowActionSheet} from '../components/TableRowActionSheet';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  buildChartCacheKey,
  buildChartRevisionToken,
  buildDashboardScope,
  buildRangeRevisionToken,
  getCachedDashboardChart,
  getCachedDashboardRangeMetrics,
  getOrLoadDashboardChart,
  getOrLoadDashboardRangeMetrics,
  type DashboardRangeMetrics,
} from '../services/dashboardCache';
import {
  exportRowsToCsv,
  formatNumberID,
  formatRupiah,
} from '../services/security';
import {prefetchRoute} from '../utils/routePrefetch';
import type {
  ChartResponse,
  ChartSeriesPoint,
  DashboardCards,
  NotificationItem,
  PaginatedResult,
  ReportPreviewResponse,
} from '../types/apotek';

type ChartMode = 'weekly' | 'monthly' | 'yearly';
type DashboardQuickRange = 'all' | 'today' | 'last7' | 'thisMonth';

interface QuickRangeOption {
  id: DashboardQuickRange;
  label: string;
}

const QUICK_RANGE_OPTIONS: readonly QuickRangeOption[] = [
  {id: 'all', label: 'Semua'},
  {id: 'today', label: 'Hari Ini'},
  {id: 'last7', label: '7 Hari Terakhir'},
  {id: 'thisMonth', label: 'Bulan Ini'},
];

interface TrendInfo {
  direction: 'up' | 'down' | 'flat';
  label: string;
}

const CHART_MODES: readonly ChartMode[] = ['weekly', 'monthly', 'yearly'];

function formatLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addLocalDays(base: Date, deltaDays: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  copy.setDate(copy.getDate() + deltaDays);
  return copy;
}

function formatShortDateID(ymd: string): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return ymd;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('id-ID', {day: 'numeric', month: 'short', year: 'numeric'});
}

function computeQuickRangeBounds(range: Exclude<DashboardQuickRange, 'all'>): {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  periodText: string;
} {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = formatLocalYmd(today);

  if (range === 'today') {
    const yesterday = formatLocalYmd(addLocalDays(today, -1));
    return {
      from: to,
      to,
      prevFrom: yesterday,
      prevTo: yesterday,
      periodText: formatShortDateID(to),
    };
  }

  if (range === 'last7') {
    const fromDate = addLocalDays(today, -6);
    const prevToDate = addLocalDays(today, -7);
    const prevFromDate = addLocalDays(today, -13);
    const from = formatLocalYmd(fromDate);
    return {
      from,
      to,
      prevFrom: formatLocalYmd(prevFromDate),
      prevTo: formatLocalYmd(prevToDate),
      periodText: `${formatShortDateID(from)} – ${formatShortDateID(to)}`,
    };
  }

  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const from = formatLocalYmd(monthStart);
  const prevMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const prevMonthLastDay = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
  const prevMonthSameDay = new Date(
    prevMonthStart.getFullYear(),
    prevMonthStart.getMonth(),
    Math.min(today.getDate(), prevMonthLastDay),
  );
  return {
    from,
    to,
    prevFrom: formatLocalYmd(prevMonthStart),
    prevTo: formatLocalYmd(prevMonthSameDay),
    periodText: `${formatShortDateID(from)} – ${formatShortDateID(to)}`,
  };
}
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
      <section className="min-h-[346px] rounded-2xl border border-slate-200 bg-white p-3.5 sm:min-h-[364px] sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">{title}</h2>
            <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              {loading ? 'Memuat periode...' : response?.title || 'Periode aktif'}
            </p>
          </div>

          <div className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 sm:w-auto dark:bg-slate-800">
            {CHART_MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onModeChange(m)}
                className={`flex-1 shrink-0 rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:flex-none sm:py-1 ${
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

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] sm:mt-3 sm:text-xs">
          <div className="flex items-center gap-2.5 text-slate-600 sm:gap-4 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-xs bg-teal-500" />
              Pembelian
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-xs bg-cyan-700" />
              Penjualan
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => onMoveOffset(-1)}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 px-2 py-1 font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:gap-1 sm:px-2.5 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => onMoveOffset(1)}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 px-2 py-1 font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:gap-1 sm:px-2.5 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="relative mt-3 sm:mt-4">
          {loading ? (
            <DashboardChartBodySkeleton />
          ) : !geometry ? (
            <div className="flex h-[230px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Belum ada data grafik untuk periode ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <svg
                width={CHART_WIDTH}
                height={CHART_HEIGHT}
                viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                className="aspect-[620/250] h-[230px] w-full min-w-[460px]"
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
                      onClick={() =>
                        setHovered({label: bar.tooltipLabel, series: 'Pembelian', value: bar.a})
                      }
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
                      onClick={() =>
                        setHovered({label: bar.tooltipLabel, series: 'Penjualan', value: bar.b})
                      }
                      onMouseEnter={() =>
                        setHovered({label: bar.tooltipLabel, series: 'Penjualan', value: bar.b})
                      }
                      onMouseLeave={handleClearHover}
                    />
                    <text
                      x={bar.cx}
                      y={CHART_HEIGHT - 12}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] dark:fill-slate-400"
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
  showFinance: boolean;
  onOpenNegatif: () => void;
  onOpenNear90d: () => void;
  onOpenExpired: () => void;
}

const DashboardKpiGrid: React.FC<DashboardKpiGridProps> = React.memo(
  ({cards, salesTrend, profitTrend, showFinance, onOpenNegatif, onOpenNear90d, onOpenExpired}) => (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 md:grid-cols-3 xl:grid-cols-5">
      {showFinance && (
        <>
          <div className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              <span className="min-w-0 truncate">Total Penjualan</span>
              <span
                className={`inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-semibold sm:text-xs ${
                  salesTrend.direction === 'up'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : salesTrend.direction === 'down'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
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
            <div className="mt-1 truncate font-mono text-sm font-extrabold text-cyan-700 tabular-nums sm:mt-2 sm:text-lg dark:text-cyan-400">
              {formatRupiah(cards.totalSales)}
            </div>
          </div>

          <div className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              Total Pembelian
            </div>
            <div className="mt-1 truncate font-mono text-sm font-extrabold text-slate-900 tabular-nums sm:mt-2 sm:text-lg dark:text-white">
              {formatRupiah(cards.totalPurch)}
            </div>
          </div>

          <div className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              <span className="min-w-0 truncate">Total Keuntungan</span>
              <span
                className={`inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-semibold sm:text-xs ${
                  profitTrend.direction === 'up'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : profitTrend.direction === 'down'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {profitTrend.direction === 'up' ? (
                  <TrendingUp className="h-3 w-3" />
                ) : profitTrend.direction === 'down' ? (
                  <TrendingDown className="h-3 w-3" />
                ) : null}
                {profitTrend.label}
              </span>
            </div>
            <div className="mt-1 truncate font-mono text-sm font-extrabold text-emerald-600 tabular-nums sm:mt-2 sm:text-lg dark:text-emerald-400">
              {formatRupiah(cards.profit)}
            </div>
          </div>

          <div className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              Retur Penjualan
            </div>
            <div className="mt-1 truncate font-mono text-sm font-extrabold text-amber-600 tabular-nums sm:mt-2 sm:text-lg dark:text-amber-400">
              {formatRupiah(cards.totalReturSales)}
            </div>
          </div>

          <div className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              Retur Pembelian
            </div>
            <div className="mt-1 truncate font-mono text-sm font-extrabold text-amber-600 tabular-nums sm:mt-2 sm:text-lg dark:text-amber-400">
              {formatRupiah(cards.totalReturPurch)}
            </div>
          </div>
        </>
      )}

      <div className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
          Jenis Produk
        </div>
        <div className="mt-1 truncate font-mono text-sm font-extrabold text-slate-900 tabular-nums sm:mt-2 sm:text-lg dark:text-white">
          {formatNumberID(cards.totalJenis)}
        </div>
      </div>

      <div className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
          Total Unit Stok
        </div>
        <div className="mt-1 truncate font-mono text-sm font-extrabold text-slate-900 tabular-nums sm:mt-2 sm:text-lg dark:text-white">
          {formatNumberID(cards.totalProduk)}
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenNegatif}
        onMouseEnter={() => prefetchRoute('stok')}
        onFocus={() => prefetchRoute('stok')}
        onTouchStart={() => prefetchRoute('stok')}
        className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 text-left transition hover:border-rose-300 active:scale-[0.99] sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
          Stok Negatif
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-1 sm:mt-2 sm:block">
          <span className="font-mono text-sm font-extrabold text-rose-600 tabular-nums sm:text-lg dark:text-rose-400">
            {formatNumberID(cards.negative)}
          </span>
          <span className="shrink-0 text-[10px] font-semibold text-rose-700 sm:mt-1 sm:block sm:text-[11px] dark:text-rose-400">
            Detail →
          </span>
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenNear90d}
        onMouseEnter={() => prefetchRoute('stok')}
        onFocus={() => prefetchRoute('stok')}
        onTouchStart={() => prefetchRoute('stok')}
        className="min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 text-left transition hover:border-amber-300 active:scale-[0.99] sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
          Dekat ED &lt;90h
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-1 sm:mt-2 sm:block">
          <span className="font-mono text-sm font-extrabold text-amber-600 tabular-nums sm:text-lg dark:text-amber-400">
            {formatNumberID(cards.near)}
          </span>
          <span className="shrink-0 text-[10px] font-semibold text-amber-700 sm:mt-1 sm:block sm:text-[11px] dark:text-amber-400">
            Detail →
          </span>
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenExpired}
        onMouseEnter={() => prefetchRoute('stok')}
        onFocus={() => prefetchRoute('stok')}
        onTouchStart={() => prefetchRoute('stok')}
        className={`${showFinance ? '' : 'col-span-2 sm:col-span-1'} min-h-[84px] min-w-0 rounded-2xl border border-slate-200 bg-white p-3 text-left transition hover:border-rose-300 active:scale-[0.99] sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
          Sudah Kadaluarsa
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-1 sm:mt-2 sm:block">
          <span className="font-mono text-sm font-extrabold text-rose-600 tabular-nums sm:text-lg dark:text-rose-400">
            {formatNumberID(cards.expired)}
          </span>
          <span className="shrink-0 text-[10px] font-semibold text-rose-700 sm:mt-1 sm:block sm:text-[11px] dark:text-rose-400">
            Lihat detail →
          </span>
        </div>
      </button>
    </div>
  ),
);

DashboardKpiGrid.displayName = 'DashboardKpiGrid';

const StockAlertsCard: React.FC<{alerts: NotificationItem[]}> = React.memo(({alerts}) => {
  const [page, setPage] = useState(1);
  const [selectedRow, setSelectedRow] = useState<NotificationItem | null>(null);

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
    <section className="min-h-[280px] rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
            Peringatan Stok ({alerts.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:gap-1.5 sm:py-1 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <FileDown className="h-3.5 w-3.5" />
          <span>CSV</span>
        </button>
      </div>
      {/* Mobile rows with row action bottom sheet */}
      <div className="mt-2.5 space-y-2 sm:hidden">
        {visibleRows.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Tidak ada peringatan stok minimal.
          </div>
        ) : (
          visibleRows.map((row, idx) => {
            const statusUpper = String(row.StatusStok || 'MENIPIS').toUpperCase();
            const isCritical =
              Number(row.Stok ?? 0) <= 0 ||
              statusUpper.includes('HABIS') ||
              statusUpper.includes('KRITIS') ||
              statusUpper.includes('NEGATIF');
            return (
              <div
                key={`m-sa-${row.KodeProduk || row.NamaProduk}-${idx}`}
                onClick={() => setSelectedRow(row)}
                className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-slate-200 border-l-4 px-3 py-3 text-xs transition active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 ${
                  isCritical
                    ? 'border-l-rose-600 bg-rose-50/40 dark:border-l-rose-500 dark:bg-rose-950/20'
                    : 'border-l-amber-500 bg-amber-50/35 dark:border-l-amber-400 dark:bg-amber-950/15'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 text-[13px] font-bold leading-snug text-slate-900 dark:text-slate-100">
                      {row.NamaProduk}
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-extrabold uppercase tracking-wide ${
                        isCritical
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {row.StatusStok || 'MENIPIS'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                    <span>
                      Stok <strong className="text-slate-900 dark:text-white">{row.Stok ?? 0}</strong> / min {row.StokMinimal ?? 0} {row.Satuan || ''}
                    </span>
                    {row.Lokasi && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans text-slate-500 dark:text-slate-400">
                          {row.Lokasi}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <TableRowActionButton
                  label={`Detail stok ${row.NamaProduk}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRow(row);
                  }}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Desktop table */}
      <div className="mt-2.5 hidden overflow-x-auto sm:mt-3 sm:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
                <td colSpan={4} className="py-6 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada peringatan stok minimal.
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => (
                <tr key={`${row.KodeProduk || row.NamaProduk}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                    {row.NamaProduk}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">{row.Lokasi || '-'}</td>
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
      <TableRowActionSheet
        data={selectedRow}
        onClose={() => setSelectedRow(null)}
        eyebrow="Peringatan Stok Minimal"
        title={(row) => row.NamaProduk}
        subtitle={(row) => `Kode: ${row.KodeProduk || '-'}`}
        metrics={(row) => [
          {label: 'Lokasi / Rak', value: row.Lokasi || '-'},
          {
            label: 'Status',
            value: row.StatusStok || 'MENIPIS',
            align: 'right',
            toneClass: 'text-rose-600 dark:text-rose-400',
          },
          {label: 'Stok Saat Ini', value: `${row.Stok ?? 0} ${row.Satuan || ''}`, mono: true},
          {
            label: 'Stok Minimal',
            value: `${row.StokMinimal ?? 0} ${row.Satuan || ''}`,
            align: 'right',
            mono: true,
          },
        ]}
        actions={() => [
          {
            key: 'export-csv',
            label: 'Export Daftar Peringatan (CSV)',
            icon: <FileDown className="h-4 w-4" />,
            variant: 'secondary',
            onClick: () => {
              setSelectedRow(null);
              handleExport();
            },
          },
        ]}
      />
      {alerts.length > ALERT_PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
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
  const [selectedRow, setSelectedRow] = useState<NotificationItem | null>(null);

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
    <section className="min-h-[280px] rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
            Batch Kedaluwarsa ({alerts.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:gap-1.5 sm:py-1 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <FileDown className="h-3.5 w-3.5" />
          <span>CSV</span>
        </button>
      </div>
      {/* Mobile rows with row action bottom sheet */}
      <div className="mt-2.5 space-y-2 sm:hidden">
        {visibleRows.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Tidak ada batch mendekati kedaluwarsa.
          </div>
        ) : (
          visibleRows.map((row, idx) => {
            const daysLeft =
              typeof row.HariTersisa === 'number' ? row.HariTersisa : null;
            const isUrgent = daysLeft !== null ? daysLeft <= 30 : true;
            return (
              <div
                key={`m-ea-${row.NoBatch || row.NamaProduk}-${idx}`}
                onClick={() => setSelectedRow(row)}
                className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-slate-200 border-l-4 px-3 py-3 text-xs transition active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 ${
                  isUrgent
                    ? 'border-l-rose-600 bg-rose-50/40 dark:border-l-rose-500 dark:bg-rose-950/20'
                    : 'border-l-amber-500 bg-amber-50/35 dark:border-l-amber-400 dark:bg-amber-950/15'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 text-[13px] font-bold leading-snug text-slate-900 dark:text-slate-100">
                      {row.NamaProduk}
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[10px] font-extrabold tabular-nums ${
                        isUrgent
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {daysLeft !== null
                        ? daysLeft <= 0
                          ? 'ED'
                          : `${daysLeft}h lagi`
                        : row.Expired || '-'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                    <span>Batch {row.NoBatch || '-'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Qty {row.Qty ?? 0}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        isUrgent
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      Exp {row.Expired || '-'}
                    </span>
                  </div>
                </div>
                <TableRowActionButton
                  label={`Detail batch ${row.NoBatch || row.NamaProduk}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRow(row);
                  }}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Desktop table */}
      <div className="mt-2.5 hidden overflow-x-auto sm:mt-3 sm:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
                <td colSpan={4} className="py-6 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada batch mendekati kedaluwarsa.
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => (
                <tr key={`${row.NoBatch || row.NamaProduk}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                    {row.NamaProduk}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-500 dark:text-slate-400">{row.NoBatch || '-'}</td>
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
      <TableRowActionSheet
        data={selectedRow}
        onClose={() => setSelectedRow(null)}
        eyebrow="Batch Mendekati Kedaluwarsa"
        title={(row) => row.NamaProduk}
        subtitle={(row) => `Batch: ${row.NoBatch || '-'}`}
        metrics={(row) => [
          {label: 'Lokasi / Rak', value: row.Lokasi || '-'},
          {
            label: 'Kedaluwarsa',
            value: row.Expired || '-',
            align: 'right',
            mono: true,
            toneClass: 'text-rose-600 dark:text-rose-400',
          },
          {label: 'Sisa Qty', value: `${row.Qty ?? 0}`, mono: true},
        ]}
        actions={() => [
          {
            key: 'export-csv',
            label: 'Export Daftar Kedaluwarsa (CSV)',
            icon: <FileDown className="h-4 w-4" />,
            variant: 'secondary',
            onClick: () => {
              setSelectedRow(null);
              handleExport();
            },
          },
        ]}
      />
      {alerts.length > ALERT_PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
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

const TopProductsCard: React.FC<{
  items: Array<{nama: string; qty: number}>;
  periodLabel?: string;
}> = React.memo(({items, periodLabel}) => (
  <section className="min-h-[228px] rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
    <div className="flex items-center justify-between gap-2">
      <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">10 Produk Terlaris</h2>
      {periodLabel && (
        <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {periodLabel}
        </span>
      )}
    </div>
    <ul className="mt-2.5 divide-y divide-slate-100 text-xs sm:mt-3 dark:divide-slate-800">
      {items.length === 0 ? (
        <li className="py-4 text-slate-500 dark:text-slate-400">Belum ada data penjualan.</li>
      ) : (
        items.map((item, idx) => (
          <li key={`${item.nama}-${idx}`} className="flex items-center justify-between gap-2 py-2 sm:py-2.5">
            <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200">
              {idx + 1}. {item.nama}
            </span>
            <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums dark:text-white">
              {formatNumberID(item.qty)} unit
            </span>
          </li>
        ))
      )}
    </ul>
  </section>
));

TopProductsCard.displayName = 'TopProductsCard';

const TopCustomersCard: React.FC<{
  items: Array<{nama: string; total: number}>;
  periodLabel?: string;
}> = React.memo(({items, periodLabel}) => (
  <section className="min-h-[228px] rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
    <div className="flex items-center justify-between gap-2">
      <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">10 Pelanggan Terloyal</h2>
      {periodLabel && (
        <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {periodLabel}
        </span>
      )}
    </div>
    <ul className="mt-2.5 divide-y divide-slate-100 text-xs sm:mt-3 dark:divide-slate-800">
      {items.length === 0 ? (
        <li className="py-4 text-slate-500 dark:text-slate-400">Belum ada data pelanggan.</li>
      ) : (
        items.map((item, idx) => (
          <li key={`${item.nama}-${idx}`} className="flex items-center justify-between gap-2 py-2 sm:py-2.5">
            <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200">
              {idx + 1}. {item.nama}
            </span>
            <span className="shrink-0 font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
              {formatRupiah(item.total)}
            </span>
          </li>
        ))
      )}
    </ul>
  </section>
));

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
    hasFeature,
    isBootstrapping,
    isDashboardSyncing,
    notifications,
    openStockWithPreset,
    setActivePage,
  } = useApotek();

  const isOwner = Boolean(user?.isLicenseOwner || data?.user?.isLicenseOwner);
  const canFilterRange = isOwner || hasFeature('dashboardFilterRentang');
  const canFinanceSummary = isOwner || hasFeature('dashboardFinanceSummary');

  const chartScope = useMemo(() => buildDashboardScope(user || data?.user), [user, data?.user]);
  const chartRevToken = useMemo(
    () => buildChartRevisionToken(data?.dataRevision),
    [data?.dataRevision],
  );
  const rangeRevToken = useMemo(
    () => buildRangeRevisionToken(data?.dataRevision),
    [data?.dataRevision],
  );
  const embeddedDefaultChart = data?.dashboard?.defaultChart || null;

  const productNameById = useMemo(() => {
    const map = new Map<string, string>();
    const list = data?.master?.produk || [];
    for (const p of list) {
      if (p.ID != null) {
        map.set(String(p.ID), p.NamaProduk || String(p.ID));
      }
    }
    return map;
  }, [data?.master?.produk]);

  const resolveInstantChart = useCallback(
    (mode: ChartMode, offset: number): ChartResponse | null => {
      if (mode === 'monthly' && offset === 0 && embeddedDefaultChart) {
        return embeddedDefaultChart;
      }
      return getCachedDashboardChart(chartScope, chartRevToken, mode, offset);
    },
    [chartScope, chartRevToken, embeddedDefaultChart],
  );

  const [dateRange, setDateRange] = useState<DashboardQuickRange>('all');
  const [rangeMetricsMap, setRangeMetricsMap] = useState<Record<string, DashboardRangeMetrics>>({});
  const [loadingRangeKey, setLoadingRangeKey] = useState<string | null>(null);
  const [rangeError, setRangeError] = useState<string>('');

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
    if (moneyMode === 'monthly' && moneyOffset === 0 && !embeddedDefaultChart && isDashboardSyncing) {
      return;
    }
    void ensureChartLoaded(moneyMode, moneyOffset);
  }, [embeddedDefaultChart, ensureChartLoaded, isDashboardSyncing, moneyMode, moneyOffset]);

  useEffect(() => {
    if (activityMode === 'monthly' && activityOffset === 0 && !embeddedDefaultChart && isDashboardSyncing) {
      return;
    }
    void ensureChartLoaded(activityMode, activityOffset);
  }, [activityMode, activityOffset, embeddedDefaultChart, ensureChartLoaded, isDashboardSyncing]);

  const activeRangeBounds = useMemo(
    () => (dateRange === 'all' ? null : computeQuickRangeBounds(dateRange)),
    [dateRange],
  );

  const activeRangeFullKey = useMemo(
    () => (dateRange === 'all' || !chartScope ? '' : `${chartScope}|${rangeRevToken}|${dateRange}`),
    [chartScope, dateRange, rangeRevToken],
  );

  const cachedRangeMetrics = useMemo(
    () =>
      dateRange === 'all' || !chartScope
        ? null
        : getCachedDashboardRangeMetrics(chartScope, rangeRevToken, dateRange),
    [chartScope, dateRange, rangeRevToken],
  );

  const activeRangeMetrics =
    dateRange === 'all'
      ? null
      : cachedRangeMetrics ?? (activeRangeFullKey ? rangeMetricsMap[activeRangeFullKey] ?? null : null);

  const loadRangeMetrics = useCallback(
    async (targetRange: Exclude<DashboardQuickRange, 'all'>): Promise<DashboardRangeMetrics | null> => {
      if (!chartScope) return null;
      const existing = getCachedDashboardRangeMetrics(chartScope, rangeRevToken, targetRange);
      if (existing) {
        const fullKey = `${chartScope}|${rangeRevToken}|${targetRange}`;
        setRangeMetricsMap((prev) => (prev[fullKey] === existing ? prev : {...prev, [fullKey]: existing}));
        return existing;
      }

      const bounds = computeQuickRangeBounds(targetRange);
      const fullKey = `${chartScope}|${rangeRevToken}|${targetRange}`;
      setLoadingRangeKey(fullKey);
      setRangeError('');

      const canViewSales =
        isOwner ||
        ['penjualan', 'kasir', 'kasirRecent', 'returJual', 'reportPenjualan'].some((f) =>
          hasFeature(f),
        );
      const canViewFinance = (isOwner || hasFeature('reportLabaRugi')) && canFinanceSummary;
      const canViewPurchase =
        isOwner || ['pembelian', 'returBeli', 'reportPembelian'].some((f) => hasFeature(f));
      const canViewSalesReturn =
        isOwner || ['returJual', 'penjualan', 'reportRetur'].some((f) => hasFeature(f));
      const canViewPurchaseReturn =
        isOwner || ['returBeli', 'pembelian', 'reportRetur'].some((f) => hasFeature(f));

      try {
        const result = await getOrLoadDashboardRangeMetrics(
          chartScope,
          rangeRevToken,
          targetRange,
          async () => {
            const [salesRes, financeRes, purchRes, salesRetRes, purchRetRes, prevFinanceRes, prevSalesRes] =
              await Promise.all([
                canViewSales
                  ? apotekApi.call<PaginatedResult<Record<string, unknown>>>(
                      'getTransactionsPage',
                      'sales',
                      1,
                      100,
                      {from: bounds.from, to: bounds.to, status: 'POSTED'},
                    )
                  : Promise.resolve(null),
                canViewFinance
                  ? apotekApi.call<ReportPreviewResponse>(
                      'getReportPreview',
                      'finance',
                      bounds.from,
                      bounds.to,
                      '',
                      1,
                      25,
                    )
                  : Promise.resolve(null),
                canViewPurchase
                  ? apotekApi.call<PaginatedResult<Record<string, unknown>>>(
                      'getTransactionsPage',
                      'purchase',
                      1,
                      25,
                      {from: bounds.from, to: bounds.to, status: 'POSTED'},
                    )
                  : Promise.resolve(null),
                !canViewFinance && canViewSalesReturn
                  ? apotekApi.call<PaginatedResult<Record<string, unknown>>>(
                      'getTransactionsPage',
                      'salesReturn',
                      1,
                      100,
                      {from: bounds.from, to: bounds.to, status: 'POSTED'},
                    )
                  : Promise.resolve(null),
                canViewPurchaseReturn
                  ? apotekApi.call<PaginatedResult<Record<string, unknown>>>(
                      'getTransactionsPage',
                      'purchaseReturn',
                      1,
                      100,
                      {from: bounds.from, to: bounds.to, status: 'POSTED'},
                    )
                  : Promise.resolve(null),
                canViewFinance
                  ? apotekApi.call<ReportPreviewResponse>(
                      'getReportPreview',
                      'finance',
                      bounds.prevFrom,
                      bounds.prevTo,
                      '',
                      1,
                      25,
                    )
                  : Promise.resolve(null),
                !canViewFinance && canViewSales
                  ? apotekApi.call<PaginatedResult<Record<string, unknown>>>(
                      'getTransactionsPage',
                      'sales',
                      1,
                      100,
                      {from: bounds.prevFrom, to: bounds.prevTo, status: 'POSTED'},
                    )
                  : Promise.resolve(null),
              ]);

            const allSalesRows: Array<Record<string, unknown>> = [...(salesRes?.rows || [])];
            const totalSalesPages = Math.min(5, Number(salesRes?.totalPages || 1));
            if (canViewSales && totalSalesPages > 1) {
              const extraPages = await Promise.all(
                Array.from({length: totalSalesPages - 1}, (_, idx) =>
                  apotekApi.call<PaginatedResult<Record<string, unknown>>>(
                    'getTransactionsPage',
                    'sales',
                    idx + 2,
                    100,
                    {from: bounds.from, to: bounds.to, status: 'POSTED'},
                  ),
                ),
              );
              for (const extra of extraPages) {
                if (Array.isArray(extra?.rows)) {
                  allSalesRows.push(...extra.rows);
                }
              }
            }

            const productQtyMap = new Map<string, number>();
            const customerTotalMap = new Map<string, number>();
            let fallbackGrossSales = 0;
            let fallbackGrossProfit = 0;

            for (const row of allSalesRows) {
              const rowStatus = String(row.Status || 'POSTED').trim().toUpperCase();
              if (rowStatus !== 'POSTED') continue;
              const qty = Number(row.Qty || 0);
              const sub = Number(row.Subtotal || 0);
              const disc = Number(row.Discount || 0);
              const tax = Number(row.Tax || 0);
              const lineGrand = sub - disc + tax;
              fallbackGrossSales += lineGrand;
              fallbackGrossProfit += Number(row.Laba || 0) + tax;

              const pid = String(row.ProdukID || '').trim();
              if (pid) {
                const prodLabel =
                  productNameById.get(pid) || String(row.NamaProduk || '').trim() || pid;
                productQtyMap.set(prodLabel, (productQtyMap.get(prodLabel) || 0) + qty);
              }
              const customer = String(row.Customer || 'Umum').trim() || 'Umum';
              customerTotalMap.set(customer, (customerTotalMap.get(customer) || 0) + sub);
            }

            const topProducts = Array.from(productQtyMap.entries())
              .map(([nama, qty]) => ({nama, qty}))
              .sort((a, b) => b.qty - a.qty)
              .slice(0, 10);

            const topCustomers = Array.from(customerTotalMap.entries())
              .map(([nama, total]) => ({nama, total}))
              .sort((a, b) => b.total - a.total)
              .slice(0, 10);

            const financeRows = financeRes?.rows || [];
            const hasFinanceMetrics = financeRows.length >= 5;
            const grossRevenue = hasFinanceMetrics
              ? Number(financeRows[0]?.[1] ?? 0)
              : salesRes?.summary?.total != null
                ? Number(salesRes.summary.total)
                : fallbackGrossSales;
            const grossProfit = hasFinanceMetrics
              ? Number(financeRows[2]?.[1] ?? 0)
              : fallbackGrossProfit;
            const totalReturSales = hasFinanceMetrics
              ? Number(financeRows[3]?.[1] ?? 0)
              : (salesRetRes?.rows || []).reduce((acc, r) => {
                  const st = String(r.Status || 'POSTED').trim().toUpperCase();
                  return st === 'POSTED' ? acc + Number(r.Total || 0) : acc;
                }, 0);

            const totalSales = grossRevenue - totalReturSales;
            const profit = hasFinanceMetrics
              ? Number(financeRows[4]?.[1] ?? grossProfit - totalReturSales)
              : grossProfit - totalReturSales;

            const totalReturPurch = (purchRetRes?.rows || []).reduce((acc, r) => {
              const st = String(r.Status || 'POSTED').trim().toUpperCase();
              return st === 'POSTED' ? acc + Number(r.Total || 0) : acc;
            }, 0);
            const grossPurch = Number(purchRes?.summary?.total ?? 0);
            const totalPurch = grossPurch - totalReturPurch;

            const prevFinanceRows = prevFinanceRes?.rows || [];
            let prevSales = 0;
            let prevProfit = 0;
            if (prevFinanceRows.length >= 5) {
              prevSales =
                Number(prevFinanceRows[0]?.[1] ?? 0) - Number(prevFinanceRows[3]?.[1] ?? 0);
              prevProfit = Number(prevFinanceRows[4]?.[1] ?? 0);
            } else if (prevSalesRes) {
              prevSales = Number(prevSalesRes.summary?.total ?? 0);
              prevProfit = (prevSalesRes.rows || []).reduce((acc, r) => {
                const st = String(r.Status || 'POSTED').trim().toUpperCase();
                return st === 'POSTED' ? acc + Number(r.Laba || 0) + Number(r.Tax || 0) : acc;
              }, 0);
            }

            return {
              rangeKey: targetRange,
              from: bounds.from,
              to: bounds.to,
              totalSales,
              totalPurch,
              totalReturSales,
              totalReturPurch,
              profit,
              prevSales,
              prevProfit,
              transactionCount: Number(
                salesRes?.summary?.transactions ?? salesRes?.totalRecords ?? 0,
              ),
              soldProductCount: Number(salesRes?.summary?.products ?? productQtyMap.size),
              topProducts,
              topCustomers,
              fetchedAt: Date.now(),
            };
          },
        );

        setRangeMetricsMap((prev) => ({...prev, [fullKey]: result}));
        return result;
      } catch (err) {
        setRangeError(
          err instanceof Error ? err.message : 'Gagal memuat metrik rentang tanggal.',
        );
        return null;
      } finally {
        setLoadingRangeKey((prev) => (prev === fullKey ? null : prev));
      }
    },
    [canFinanceSummary, chartScope, hasFeature, isOwner, productNameById, rangeRevToken],
  );

  useEffect(() => {
    if (!canFilterRange && dateRange !== 'all') {
      setDateRange('all');
      setRangeError('');
      return;
    }
    if (dateRange === 'all') {
      setRangeError('');
      return;
    }
    void loadRangeMetrics(dateRange);
  }, [canFilterRange, dateRange, loadRangeMetrics]);

  const cards = data?.dashboard?.cards;
  const isInitialLoading = !cards && (isBootstrapping || isDashboardSyncing);
  const resolvedCards = cards || EMPTY_DASHBOARD_CARDS;
  const isRangeLoading =
    dateRange !== 'all' &&
    !activeRangeMetrics &&
    Boolean(loadingRangeKey && loadingRangeKey === activeRangeFullKey);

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

  const activeCards = useMemo<DashboardCards>(() => {
    if (dateRange === 'all' || !activeRangeMetrics) {
      return resolvedCards;
    }
    return {
      ...resolvedCards,
      totalSales: activeRangeMetrics.totalSales,
      totalPurch: activeRangeMetrics.totalPurch,
      totalReturSales: activeRangeMetrics.totalReturSales,
      totalReturPurch: activeRangeMetrics.totalReturPurch,
      profit: activeRangeMetrics.profit,
    };
  }, [activeRangeMetrics, dateRange, resolvedCards]);

  const salesTrend = useMemo(() => {
    if (dateRange !== 'all' && activeRangeMetrics) {
      return computeTrend(activeRangeMetrics.totalSales, activeRangeMetrics.prevSales);
    }
    return computeTrend(resolvedCards.totalSalesCurrentWeek, resolvedCards.totalSalesPreviousWeek);
  }, [
    activeRangeMetrics,
    dateRange,
    resolvedCards.totalSalesCurrentWeek,
    resolvedCards.totalSalesPreviousWeek,
  ]);

  const profitTrend = useMemo(() => {
    if (dateRange !== 'all' && activeRangeMetrics) {
      return computeTrend(activeRangeMetrics.profit, activeRangeMetrics.prevProfit);
    }
    return computeTrend(resolvedCards.profitCurrentWeek, resolvedCards.profitPreviousWeek);
  }, [
    activeRangeMetrics,
    dateRange,
    resolvedCards.profitCurrentWeek,
    resolvedCards.profitPreviousWeek,
  ]);

  const expiryAlerts = useMemo(
    () => [...notifications.expired, ...notifications.expiring],
    [notifications.expired, notifications.expiring],
  );
  const topProducts = useMemo(() => {
    if (dateRange !== 'all' && activeRangeMetrics) {
      return activeRangeMetrics.topProducts;
    }
    return data?.dashboard?.topProducts || [];
  }, [activeRangeMetrics, data?.dashboard?.topProducts, dateRange]);

  const topCustomers = useMemo(() => {
    if (dateRange !== 'all' && activeRangeMetrics) {
      return activeRangeMetrics.topCustomers;
    }
    return data?.dashboard?.topCustomers || [];
  }, [activeRangeMetrics, data?.dashboard?.topCustomers, dateRange]);

  const activeRangeLabel = useMemo(
    () => QUICK_RANGE_OPTIONS.find((opt) => opt.id === dateRange)?.label || 'Semua',
    [dateRange],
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
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Ringkasan Operasional Apotek
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>Pantau penjualan, profit, dan status batch persediaan secara langsung.</span>
            {activeRangeBounds && (
              <span className="inline-flex items-center gap-1 font-medium text-cyan-700 tabular-nums dark:text-cyan-400">
                <span>·</span>
                <Calendar className="h-3 w-3 shrink-0" />
                <span>Periode: {activeRangeBounds.periodText}</span>
                {activeRangeMetrics && (
                  <span>
                    · {formatNumberID(activeRangeMetrics.transactionCount)} transaksi ·{' '}
                    {formatNumberID(activeRangeMetrics.soldProductCount)} produk
                  </span>
                )}
              </span>
            )}
            {(isDashboardSyncing || isRangeLoading) && (
              <span className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-400">
                <RefreshCw className="h-3 w-3 animate-spin" />
                <span>
                  {isRangeLoading
                    ? `Memuat metrik ${activeRangeLabel}...`
                    : 'Menyinkronkan data terbaru...'}
                </span>
              </span>
            )}
          </div>
          {rangeError && dateRange !== 'all' && (
            <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
              {rangeError}
            </p>
          )}
        </div>

        <div className="flex w-full max-w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
          {canFilterRange && (
            <div
              role="group"
              aria-label="Filter rentang tanggal penjualan"
              className="no-scrollbar flex w-full max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex sm:w-auto dark:border-slate-700 dark:bg-slate-800"
            >
              {QUICK_RANGE_OPTIONS.map((opt) => {
                const active = dateRange === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDateRange(opt.id)}
                    onMouseEnter={() => {
                      if (opt.id !== 'all') void loadRangeMetrics(opt.id);
                    }}
                    aria-pressed={active}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {(isOwner || hasFeature('kasir')) && (
            <button
              type="button"
              onClick={handleOpenKasir}
              onMouseEnter={() => prefetchRoute('kasir')}
              onFocus={() => prefetchRoute('kasir')}
              onTouchStart={() => prefetchRoute('kasir')}
              className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 sm:w-auto sm:py-2"
            >
              <span>Buka Menu Kasir</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* KPI Metrics Grid */}
      {isInitialLoading || isRangeLoading ? (
        <DashboardKpiGridSkeleton />
      ) : (
        <DashboardKpiGrid
          cards={activeCards}
          salesTrend={salesTrend}
          profitTrend={profitTrend}
          showFinance={canFinanceSummary}
          onOpenNegatif={handleOpenNegatif}
          onOpenNear90d={handleOpenNear90d}
          onOpenExpired={handleOpenExpired}
        />
      )}

      {/* Interactive Dual Charts */}
      <div className={`grid grid-cols-1 gap-3.5 sm:gap-5 ${canFinanceSummary ? 'xl:grid-cols-2' : ''}`}>
        {canFinanceSummary && (
          <DualBarChart
            title="Nilai Penjualan & Pembelian"
            mode={moneyMode}
            onModeChange={handleMoneyModeChange}
            onMoveOffset={handleMoneyMoveOffset}
            response={effectiveMoneyChart}
            loading={moneyChartLoading}
            isMoney
          />
        )}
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
        <div className="grid grid-cols-1 gap-3.5 sm:gap-5 xl:grid-cols-2">
          <DashboardTableCardSkeleton />
          <DashboardTableCardSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:gap-5 xl:grid-cols-2">
          <StockAlertsCard alerts={notifications.lowStock} />
          <ExpiryAlertsCard alerts={expiryAlerts} />
        </div>
      )}

      {/* Top 10 Lists */}
      {isInitialLoading || isRangeLoading ? (
        <div className="grid grid-cols-1 gap-3.5 sm:gap-5 md:grid-cols-2">
          <DashboardTopListCardSkeleton />
          <DashboardTopListCardSkeleton />
        </div>
      ) : (
        <div className={`grid grid-cols-1 gap-3.5 sm:gap-5 ${canFinanceSummary ? 'md:grid-cols-2' : ''}`}>
          <TopProductsCard
            items={topProducts}
            periodLabel={dateRange === 'all' ? undefined : activeRangeLabel}
          />
          {canFinanceSummary && (
            <TopCustomersCard
              items={topCustomers}
              periodLabel={dateRange === 'all' ? undefined : activeRangeLabel}
            />
          )}
        </div>
      )}
    </div>
  );
};
