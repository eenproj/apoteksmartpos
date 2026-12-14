import React, {useMemo, useState} from 'react';
import {BarChart3, PieChart} from 'lucide-react';
import {formatNumberID, formatRupiah} from '../services/security';
import type {InventoryControlItem, InventoryControlSummary} from '../types/apotek';

type AbcClass = 'A' | 'B' | 'C';
type ChartViewMode = 'bar' | 'pie';
type PieMetricMode = 'share' | 'count';

interface ClassStats {
  kelas: AbcClass;
  title: string;
  subtitle: string;
  count: number;
  countPct: number;
  revenue: number;
  soldQty: number;
  sharePct: number;
  reorderCount: number;
  criticalCount: number;
  estimatedOrderValue: number;
  dotClass: string;
  fillClass: string;
  textClass: string;
}

interface ParetoAbcChartProps {
  items: InventoryControlItem[];
  summary?: InventoryControlSummary | null;
  abcBasis: 'REVENUE' | 'QTY';
  activeFilter: 'ALL' | AbcClass;
  onSelectClass: (kelas: 'ALL' | AbcClass) => void;
  loading?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const safeSpan = Math.min(359.99, Math.max(0.5, endAngle - startAngle));
  const finalEnd = startAngle + safeSpan;
  const largeArc = safeSpan > 180 ? 1 : 0;

  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, finalEnd);
  const p3 = polarToCartesian(cx, cy, innerR, finalEnd);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const ParetoAbcChart: React.FC<ParetoAbcChartProps> = ({
  items,
  summary,
  abcBasis,
  activeFilter,
  onSelectClass,
  loading = false,
}) => {
  const [chartMode, setChartMode] = useState<ChartViewMode>('bar');
  const [pieMetric, setPieMetric] = useState<PieMetricMode>('share');
  const [hoveredClass, setHoveredClass] = useState<AbcClass | null>(null);

  const stats = useMemo<ClassStats[]>(() => {
    const groups: Record<
      AbcClass,
      {
        count: number;
        revenue: number;
        soldQty: number;
        reorderCount: number;
        criticalCount: number;
        estimatedOrderValue: number;
      }
    > = {
      A: {count: 0, revenue: 0, soldQty: 0, reorderCount: 0, criticalCount: 0, estimatedOrderValue: 0},
      B: {count: 0, revenue: 0, soldQty: 0, reorderCount: 0, criticalCount: 0, estimatedOrderValue: 0},
      C: {count: 0, revenue: 0, soldQty: 0, reorderCount: 0, criticalCount: 0, estimatedOrderValue: 0},
    };

    items.forEach((it) => {
      const k: AbcClass = it.kelasABC === 'A' || it.kelasABC === 'B' ? it.kelasABC : 'C';
      const g = groups[k];
      g.count += 1;
      g.revenue += Number(it.salesRevenue || 0);
      g.soldQty += Number(it.soldQty || 0);
      if (it.stockStatus === 'KRITIS') g.criticalCount += 1;
      if (it.stockStatus === 'KRITIS' || it.stockStatus === 'PERLU_ORDER') {
        g.reorderCount += 1;
        g.estimatedOrderValue += Number(it.estimatedOrderCost || 0);
      }
    });

    const totalCount = Math.max(1, items.length || Number(summary?.totalActiveProducts || 0) || 1);
    const totalRevenue = items.reduce((acc, it) => acc + Number(it.salesRevenue || 0), 0);
    const totalQty = items.reduce((acc, it) => acc + Number(it.soldQty || 0), 0);
    const basisTotal = abcBasis === 'QTY' ? totalQty : totalRevenue;

    const meta: Array<{
      kelas: AbcClass;
      title: string;
      subtitle: string;
      dotClass: string;
      fillClass: string;
      textClass: string;
      fallbackCount: number;
      fallbackRevPct: number;
    }> = [
      {
        kelas: 'A',
        title: 'Kelas A',
        subtitle: 'Prioritas utama · fast moving',
        dotClass: 'bg-cyan-700 dark:bg-cyan-500',
        fillClass: 'fill-cyan-700 dark:fill-cyan-500',
        textClass: 'text-cyan-700 dark:text-cyan-400',
        fallbackCount: Number(summary?.classACount || 0),
        fallbackRevPct: Number(summary?.classARevenuePct || 0),
      },
      {
        kelas: 'B',
        title: 'Kelas B',
        subtitle: 'Kontribusi menengah',
        dotClass: 'bg-amber-600 dark:bg-amber-400',
        fillClass: 'fill-amber-600 dark:fill-amber-400',
        textClass: 'text-amber-600 dark:text-amber-400',
        fallbackCount: Number(summary?.classBCount || 0),
        fallbackRevPct: Number(summary?.classBRevenuePct || 0),
      },
      {
        kelas: 'C',
        title: 'Kelas C',
        subtitle: 'Slow moving / ekor panjang',
        dotClass: 'bg-slate-500 dark:bg-slate-400',
        fillClass: 'fill-slate-500 dark:fill-slate-400',
        textClass: 'text-slate-600 dark:text-slate-300',
        fallbackCount: Number(summary?.classCCount || 0),
        fallbackRevPct: Number(summary?.classCRevenuePct || 0),
      },
    ];

    return meta.map((m) => {
      const g = groups[m.kelas];
      const count = items.length > 0 ? g.count : m.fallbackCount;
      const countPct = Math.round((count / totalCount) * 1000) / 10;
      const metricVal = abcBasis === 'QTY' ? g.soldQty : g.revenue;
      const sharePct =
        items.length > 0 && basisTotal > 0
          ? Math.round((metricVal / basisTotal) * 1000) / 10
          : m.fallbackRevPct;

      return {
        kelas: m.kelas,
        title: m.title,
        subtitle: m.subtitle,
        count,
        countPct,
        revenue: g.revenue,
        soldQty: g.soldQty,
        sharePct,
        reorderCount: g.reorderCount,
        criticalCount: g.criticalCount,
        estimatedOrderValue: g.estimatedOrderValue,
        dotClass: m.dotClass,
        fillClass: m.fillClass,
        textClass: m.textClass,
      };
    });
  }, [items, summary, abcBasis]);

  const totalProducts = useMemo(() => stats.reduce((a, b) => a + b.count, 0), [stats]);
  const totalBasisValue = useMemo(
    () => stats.reduce((a, b) => a + (abcBasis === 'QTY' ? b.soldQty : b.revenue), 0),
    [stats, abcBasis],
  );

  const focusedStat = useMemo(() => {
    if (hoveredClass) return stats.find((s) => s.kelas === hoveredClass) || null;
    if (activeFilter !== 'ALL') return stats.find((s) => s.kelas === activeFilter) || null;
    return null;
  }, [hoveredClass, activeFilter, stats]);

  const pieSlices = useMemo(() => {
    const rawValues = stats.map((s) => (pieMetric === 'share' ? s.sharePct : s.countPct));
    const sum = rawValues.reduce((a, b) => a + b, 0);
    if (sum <= 0) return [];
    let angle = 0;
    return stats.map((s, idx) => {
      const val = rawValues[idx];
      const sweep = (val / sum) * 360;
      const startAngle = angle;
      const endAngle = angle + sweep;
      angle = endAngle;
      return {
        ...s,
        val,
        startAngle,
        endAngle,
        path: sweep > 0.2 ? describeDonutArc(100, 100, 84, 52, startAngle, endAngle) : '',
      };
    });
  }, [stats, pieMetric]);

  const barChartDims = {
    width: 520,
    height: 224,
    top: 22,
    bottom: 34,
    left: 44,
    right: 20,
  };
  const plotW = barChartDims.width - barChartDims.left - barChartDims.right;
  const plotH = barChartDims.height - barChartDims.top - barChartDims.bottom;
  const maxBarPct = useMemo(() => {
    const peak = Math.max(
      100,
      ...stats.map((s) => Math.max(s.countPct, s.sharePct)),
    );
    return Math.ceil(peak / 20) * 20;
  }, [stats]);

  const toggleClassFilter = (kelas: AbcClass) => {
    onSelectClass(activeFilter === kelas ? 'ALL' : kelas);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Distribusi Klasifikasi Pareto ABC ({abcBasis === 'QTY' ? 'Basis Volume Keluar' : 'Basis Omzet Penjualan'})
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Klik batang, irisan diagram, atau baris kelas untuk langsung menyaring tabel produk di bawah.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chartMode === 'pie' && (
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPieMetric('share')}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  pieMetric === 'share'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {abcBasis === 'QTY' ? '% Volume' : '% Omzet'}
              </button>
              <button
                type="button"
                onClick={() => setPieMetric('count')}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  pieMetric === 'count'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                % Jumlah Produk
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                chartMode === 'bar'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Diagram Batang</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('pie')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                chartMode === 'pie'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <PieChart className="h-3.5 w-3.5" />
              <span>Pie Chart</span>
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 h-[230px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
      ) : totalProducts === 0 ? (
        <div className="mt-4 flex h-[200px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Belum ada produk aktif untuk dipetakan ke distribusi Pareto ABC.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 items-center gap-6 border-t border-slate-100 pt-4 lg:grid-cols-12 dark:border-slate-800">
          {/* Left: Interactive SVG Chart */}
          <div className="lg:col-span-7">
            {chartMode === 'bar' ? (
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
                      <span>Porsi Jumlah Produk (%)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-cyan-700 dark:bg-cyan-500" />
                      <span>
                        {abcBasis === 'QTY' ? 'Kontribusi Volume (%)' : 'Kontribusi Omzet (%)'}
                      </span>
                    </span>
                  </div>
                  <span className="font-mono tabular-nums">Garis putus-putus: target 80% Pareto</span>
                </div>

                <svg
                  viewBox={`0 0 ${barChartDims.width} ${barChartDims.height}`}
                  className="h-[224px] w-full"
                  role="img"
                  aria-label="Diagram batang distribusi Pareto ABC"
                >
                  {[0, 20, 40, 60, 80, 100].map((tick) => {
                    const y = barChartDims.top + plotH - (tick / maxBarPct) * plotH;
                    const isPareto80 = tick === 80;
                    return (
                      <g key={tick}>
                        <line
                          x1={barChartDims.left}
                          x2={barChartDims.width - barChartDims.right}
                          y1={y}
                          y2={y}
                          className={
                            isPareto80
                              ? 'stroke-cyan-600/60 dark:stroke-cyan-400/50'
                              : 'stroke-slate-200 dark:stroke-slate-800'
                          }
                          strokeDasharray={isPareto80 ? '5 4' : '3 3'}
                        />
                        <text
                          x={barChartDims.left - 8}
                          y={y + 3.5}
                          textAnchor="end"
                          className={`font-mono text-[10px] ${
                            isPareto80
                              ? 'fill-cyan-700 font-bold dark:fill-cyan-400'
                              : 'fill-slate-400 dark:fill-slate-500'
                          }`}
                        >
                          {tick}%
                        </text>
                      </g>
                    );
                  })}

                  {stats.map((s, idx) => {
                    const groupW = plotW / stats.length;
                    const cx = barChartDims.left + idx * groupW + groupW / 2;
                    const barW = 30;
                    const gap = 8;
                    const hCount = Math.max(2, (s.countPct / maxBarPct) * plotH);
                    const hShare = Math.max(2, (s.sharePct / maxBarPct) * plotH);
                    const yCount = barChartDims.top + plotH - hCount;
                    const yShare = barChartDims.top + plotH - hShare;
                    const isDimmed =
                      (activeFilter !== 'ALL' && activeFilter !== s.kelas) ||
                      (hoveredClass !== null && hoveredClass !== s.kelas);

                    return (
                      <g
                        key={s.kelas}
                        className={`cursor-pointer transition-opacity duration-150 ${
                          isDimmed ? 'opacity-35' : 'opacity-100'
                        }`}
                        onMouseEnter={() => setHoveredClass(s.kelas)}
                        onMouseLeave={() => setHoveredClass(null)}
                        onClick={() => toggleClassFilter(s.kelas)}
                      >
                        <rect
                          x={cx - groupW / 2 + 8}
                          y={barChartDims.top}
                          width={groupW - 16}
                          height={plotH + 24}
                          fill="transparent"
                        />

                        {/* Bar 1: % Produk */}
                        <rect
                          x={cx - barW - gap / 2}
                          y={yCount}
                          width={barW}
                          height={hCount}
                          rx={5}
                          className="fill-slate-300 dark:fill-slate-600"
                        />
                        <text
                          x={cx - barW / 2 - gap / 2}
                          y={Math.max(12, yCount - 5)}
                          textAnchor="middle"
                          className="fill-slate-600 font-mono text-[10px] font-semibold dark:fill-slate-300"
                        >
                          {s.countPct.toFixed(0)}%
                        </text>

                        {/* Bar 2: % Kontribusi Omzet / Qty */}
                        <rect
                          x={cx + gap / 2}
                          y={yShare}
                          width={barW}
                          height={hShare}
                          rx={5}
                          className={s.fillClass}
                        />
                        <text
                          x={cx + barW / 2 + gap / 2}
                          y={Math.max(12, yShare - 5)}
                          textAnchor="middle"
                          className="fill-slate-900 font-mono text-[10px] font-bold dark:fill-white"
                        >
                          {s.sharePct.toFixed(1)}%
                        </text>

                        <text
                          x={cx}
                          y={barChartDims.height - 10}
                          textAnchor="middle"
                          className={`text-[11px] font-bold ${
                            activeFilter === s.kelas
                              ? 'fill-cyan-700 dark:fill-cyan-400'
                              : 'fill-slate-700 dark:fill-slate-200'
                          }`}
                        >
                          {s.title} ({s.count})
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center sm:flex-row sm:gap-6">
                <div className="relative h-52 w-52 shrink-0">
                  <svg
                    viewBox="0 0 200 200"
                    className="h-full w-full"
                    role="img"
                    aria-label="Diagram lingkaran distribusi Pareto ABC"
                  >
                    <circle
                      cx={100}
                      cy={100}
                      r={68}
                      fill="none"
                      className="stroke-slate-100 dark:stroke-slate-800"
                      strokeWidth={32}
                    />
                    {pieSlices.map((slice) => {
                      if (!slice.path) return null;
                      const isSelected = activeFilter === slice.kelas;
                      const isDimmed =
                        (activeFilter !== 'ALL' && !isSelected) ||
                        (hoveredClass !== null && hoveredClass !== slice.kelas);
                      return (
                        <path
                          key={slice.kelas}
                          d={slice.path}
                          className={`${slice.fillClass} origin-[100px_100px] cursor-pointer stroke-white transition-all duration-150 dark:stroke-slate-900 ${
                            isDimmed ? 'opacity-35' : 'opacity-100'
                          } ${isSelected || hoveredClass === slice.kelas ? 'scale-[1.03]' : 'scale-100'}`}
                          strokeWidth={2}
                          onMouseEnter={() => setHoveredClass(slice.kelas)}
                          onMouseLeave={() => setHoveredClass(null)}
                          onClick={() => toggleClassFilter(slice.kelas)}
                        />
                      );
                    })}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                    {focusedStat ? (
                      <>
                        <span className={`text-xs font-bold ${focusedStat.textClass}`}>
                          {focusedStat.title}
                        </span>
                        <span className="mt-0.5 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
                          {(pieMetric === 'share' ? focusedStat.sharePct : focusedStat.countPct).toFixed(1)}%
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                          {formatNumberID(focusedStat.count)} produk
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {pieMetric === 'share'
                            ? abcBasis === 'QTY'
                              ? 'Total Volume'
                              : 'Total Omzet'
                            : 'Produk Aktif'}
                        </span>
                        <span className="mt-0.5 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                          {pieMetric === 'share'
                            ? abcBasis === 'QTY'
                              ? formatNumberID(totalBasisValue)
                              : formatRupiah(totalBasisValue)
                            : formatNumberID(totalProducts)}
                        </span>
                        <span className="mt-0.5 text-[10px] text-slate-400">
                          {formatNumberID(totalProducts)} produk
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-2 text-xs sm:mt-0">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">
                    {pieMetric === 'share'
                      ? abcBasis === 'QTY'
                        ? 'Proporsi Volume Keluar'
                        : 'Proporsi Omzet Periode'
                      : 'Proporsi Jumlah Item'}
                  </div>
                  <p className="max-w-[210px] text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Bandingkan antara porsi omzet dan porsi jumlah item untuk melihat efektivitas aturan Pareto 80/20.
                  </p>
                  {activeFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => onSelectClass('ALL')}
                      className="text-[11px] font-semibold text-cyan-700 underline underline-offset-2 dark:text-cyan-400"
                    >
                      Tampilkan Semua Kelas
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right: Interactive Class Breakdown Rows (Zero-pill, single-elevation hairline list) */}
          <div className="divide-y divide-slate-100 border-t border-slate-100 lg:col-span-5 lg:border-t-0 lg:border-l lg:pl-6 dark:divide-slate-800 dark:border-slate-800">
            {stats.map((s) => {
              const isSelected = activeFilter === s.kelas;
              const isHovered = hoveredClass === s.kelas;
              return (
                <button
                  key={s.kelas}
                  type="button"
                  onMouseEnter={() => setHoveredClass(s.kelas)}
                  onMouseLeave={() => setHoveredClass(null)}
                  onClick={() => toggleClassFilter(s.kelas)}
                  className={`flex w-full items-start justify-between gap-3 py-3 text-left transition-colors ${
                    isSelected || isHovered
                      ? 'bg-slate-50/90 px-2.5 dark:bg-slate-800/50'
                      : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-xs ${s.dotClass}`} />
                      <span className={`text-xs font-bold ${s.textClass}`}>{s.title}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        · {s.subtitle}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      <span>
                        {formatNumberID(s.count)} produk ({s.countPct.toFixed(1)}%)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{s.reorderCount} perlu order</span>
                      {s.criticalCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            {s.criticalCount} kritis
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {s.sharePct.toFixed(1)}%
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {abcBasis === 'QTY'
                        ? `${formatNumberID(s.soldQty)} unit`
                        : formatRupiah(s.revenue)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
