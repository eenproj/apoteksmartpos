import React, {useEffect, useMemo, useState} from 'react';
import {Activity, Gauge, RefreshCw, Trash2} from 'lucide-react';
import {
  WEB_VITAL_THRESHOLDS,
  clearWebVitalsHistory,
  formatWebVitalValue,
  getWebVitalsSnapshot,
  startWebVitalsMonitoring,
  subscribeWebVitals,
  type WebVitalName,
  type WebVitalRating,
  type WebVitalsSnapshot,
} from '../services/webVitalsMonitor';

const PRIMARY_METRICS: WebVitalName[] = ['FCP', 'LCP', 'CLS'];
const SECONDARY_METRICS: WebVitalName[] = ['INP', 'TTFB'];

const RATING_META: Record<
  WebVitalRating,
  {label: string; badge: string; bar: string; valueText: string}
> = {
  good: {
    label: 'Baik',
    badge:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
    bar: 'bg-emerald-500',
    valueText: 'text-emerald-700 dark:text-emerald-400',
  },
  'needs-improvement': {
    label: 'Perlu Optimalisasi',
    badge:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
    bar: 'bg-amber-500',
    valueText: 'text-amber-700 dark:text-amber-400',
  },
  poor: {
    label: 'Buruk',
    badge:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300',
    bar: 'bg-rose-500',
    valueText: 'text-rose-700 dark:text-rose-400',
  },
};

function computeBarPercent(name: WebVitalName, value: number): number {
  const th = WEB_VITAL_THRESHOLDS[name];
  const maxRef = th.needsImprovement * 1.4;
  return Math.max(4, Math.min(100, Math.round((value / maxRef) * 100)));
}

function formatTimeID(iso: string | null): string {
  if (!iso) return 'Belum tercatat';
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const WebVitalsPanel: React.FC = () => {
  const [snapshot, setSnapshot] = useState<WebVitalsSnapshot>(() => getWebVitalsSnapshot());

  useEffect(() => {
    startWebVitalsMonitoring();
    return subscribeWebVitals(setSnapshot);
  }, []);

  const overallSummary = useMemo(() => {
    const measured = [...PRIMARY_METRICS, ...SECONDARY_METRICS]
      .map((name) => snapshot.latest[name])
      .filter(Boolean);
    if (measured.length === 0) {
      return {label: 'Menunggu sampel', tone: 'neutral' as const, count: 0};
    }
    const poor = measured.filter((m) => m?.rating === 'poor').length;
    const warn = measured.filter((m) => m?.rating === 'needs-improvement').length;
    if (poor > 0) return {label: `${poor} metrik perlu perhatian`, tone: 'poor' as const, count: measured.length};
    if (warn > 0) return {label: `${warn} metrik dapat dioptimalkan`, tone: 'warn' as const, count: measured.length};
    return {label: 'Semua metrik baik', tone: 'good' as const, count: measured.length};
  }, [snapshot.latest]);

  const handleRefresh = () => {
    startWebVitalsMonitoring();
    setSnapshot(getWebVitalsSnapshot());
  };

  const renderMetricCard = (name: WebVitalName, featured: boolean) => {
    const th = WEB_VITAL_THRESHOLDS[name];
    const entry = snapshot.latest[name];
    const rating = entry ? RATING_META[entry.rating] : null;
    const goodLabel = name === 'CLS' ? `<= ${th.good}` : `<= ${th.good} ms`;
    const poorLabel = name === 'CLS' ? `> ${th.needsImprovement}` : `> ${th.needsImprovement} ms`;

    return (
      <div
        key={name}
        className={`rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 ${
          featured ? '' : 'sm:p-3.5'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                {name}
              </span>
              <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {th.label}
              </span>
            </div>
          </div>
          {rating ? (
            <span
              className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${rating.badge}`}
            >
              {rating.label}
            </span>
          ) : (
            <span className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
              Menunggu
            </span>
          )}
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <p
            className={`font-mono font-bold tabular-nums ${
              featured ? 'text-2xl' : 'text-xl'
            } ${rating ? rating.valueText : 'text-slate-400 dark:text-slate-600'}`}
          >
            {entry ? formatWebVitalValue(name, entry.value) : '—'}
          </p>
          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
            {entry ? formatTimeID(entry.timestamp) : 'Belum ada'}
          </span>
        </div>

        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              rating ? rating.bar : 'bg-slate-300 dark:bg-slate-700'
            }`}
            style={{width: `${entry ? computeBarPercent(name, entry.value) : 0}%`}}
          />
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
          <span>Target baik: {goodLabel}</span>
          <span>Batas lambat: {poorLabel}</span>
        </div>
        {featured && (
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {th.description}
          </p>
        )}
      </div>
    );
  };

  return (
    <section className="min-h-[380px] rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 rounded-xl bg-cyan-50 p-2 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
            <Gauge className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Web Vitals Real-Time
              </h2>
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                  overallSummary.tone === 'good'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : overallSummary.tone === 'warn'
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300'
                      : overallSummary.tone === 'poor'
                        ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {overallSummary.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Pemantauan langsung FCP, LCP, CLS, INP, dan TTFB pada sesi browser aktif. Pembaruan
              terakhir: <span className="font-mono">{formatTimeID(snapshot.lastUpdatedAt)}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            disabled={snapshot.history.length === 0}
            onClick={() => clearWebVitalsHistory()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Bersihkan Riwayat</span>
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {PRIMARY_METRICS.map((name) => renderMetricCard(name, true))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SECONDARY_METRICS.map((name) => renderMetricCard(name, false))}
      </div>

      {snapshot.history.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Activity className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Riwayat Pengukuran Sesi ({snapshot.history.length})</span>
            </div>
            <span className="text-[10px] text-slate-500">Tersimpan otomatis di sesi browser</span>
          </div>
          <div className="max-h-48 overflow-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <thead className="bg-white text-[11px] font-semibold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="px-3.5 py-2 text-left">Metrik</th>
                  <th className="px-3.5 py-2 text-right">Nilai</th>
                  <th className="px-3.5 py-2 text-left">Status</th>
                  <th className="px-3.5 py-2 text-left">Navigasi</th>
                  <th className="px-3.5 py-2 text-right">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-slate-900">
                {snapshot.history.slice(0, 12).map((row) => {
                  const meta = RATING_META[row.rating];
                  return (
                    <tr key={`${row.name}-${row.id}-${row.timestamp}`}>
                      <td className="px-3.5 py-1.5 font-mono font-semibold text-slate-900 dark:text-white">
                        {row.name}
                      </td>
                      <td className="px-3.5 py-1.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatWebVitalValue(row.name, row.value)}
                      </td>
                      <td className="px-3.5 py-1.5">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badge}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {row.navigationType}
                      </td>
                      <td className="px-3.5 py-1.5 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {formatTimeID(row.timestamp)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
