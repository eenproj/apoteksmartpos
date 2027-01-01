import React, {useEffect, useMemo, useState} from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gauge,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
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
import {
  bootstrapWebVitalsOptimizer,
  getActiveOptimizationBadges,
  getWebVitalDiagnostic,
  getWebVitalsOptimizerSnapshot,
  hasMetricBeenOptimized,
  resetWebVitalOptimizations,
  runAutoOptimizationForMetrics,
  runOptimizationAction,
  setAutoOptimizeEnabled,
  subscribeWebVitalsOptimizer,
  type WebVitalOptimizationActionId,
  type WebVitalOptimizationLogEntry,
  type WebVitalsOptimizerSnapshot,
} from '../services/webVitalsOptimizer';

const PRIMARY_METRICS: WebVitalName[] = ['FCP', 'LCP', 'CLS'];
const SECONDARY_METRICS: WebVitalName[] = ['INP', 'TTFB'];
const ALL_METRICS: WebVitalName[] = [...PRIMARY_METRICS, ...SECONDARY_METRICS];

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

const LOG_STATUS_META: Record<
  WebVitalOptimizationLogEntry['status'],
  {label: string; badge: string}
> = {
  applied: {
    label: 'Diterapkan',
    badge:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  already_active: {
    label: 'Sudah Aktif',
    badge:
      'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-900 dark:bg-cyan-950/50 dark:text-cyan-300',
  },
  skipped: {
    label: 'Dilewati',
    badge:
      'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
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
  const [optSnapshot, setOptSnapshot] = useState<WebVitalsOptimizerSnapshot>(() =>
    getWebVitalsOptimizerSnapshot(),
  );
  const [expandedDiagnostics, setExpandedDiagnostics] = useState<Partial<Record<WebVitalName, boolean>>>(
    {},
  );
  const [actionFeedback, setActionFeedback] = useState<Partial<Record<WebVitalName, string>>>({});
  const [isOptimizingAll, setIsOptimizingAll] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [showLogs, setShowLogs] = useState(true);

  useEffect(() => {
    bootstrapWebVitalsOptimizer();
    startWebVitalsMonitoring();
    const unsubVitals = subscribeWebVitals(setSnapshot);
    const unsubOpt = subscribeWebVitalsOptimizer(setOptSnapshot);
    return () => {
      unsubVitals();
      unsubOpt();
    };
  }, []);

  useEffect(() => {
    if (!optSnapshot.prefs.autoOptimizeEnabled) return;
    void runAutoOptimizationForMetrics(snapshot.latest, {trigger: 'auto'});
  }, [snapshot.latest, optSnapshot.prefs.autoOptimizeEnabled]);

  const degradedMetrics = useMemo(
    () =>
      ALL_METRICS.map((name) => snapshot.latest[name]).filter(
        (entry): entry is NonNullable<typeof entry> =>
          Boolean(entry && (entry.rating === 'needs-improvement' || entry.rating === 'poor')),
      ),
    [snapshot.latest],
  );

  const activeBadges = useMemo(
    () => getActiveOptimizationBadges(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [optSnapshot.prefs],
  );

  const overallSummary = useMemo(() => {
    const measured = ALL_METRICS.map((name) => snapshot.latest[name]).filter(Boolean);
    if (measured.length === 0) {
      return {label: 'Menunggu sampel', tone: 'neutral' as const, count: 0};
    }
    const poor = measured.filter((m) => m?.rating === 'poor').length;
    const warn = measured.filter((m) => m?.rating === 'needs-improvement').length;
    if (poor > 0) {
      return {label: `${poor} metrik perlu perhatian`, tone: 'poor' as const, count: measured.length};
    }
    if (warn > 0) {
      return {label: `${warn} metrik dapat dioptimalkan`, tone: 'warn' as const, count: measured.length};
    }
    return {label: 'Semua metrik baik', tone: 'good' as const, count: measured.length};
  }, [snapshot.latest]);

  const handleRefresh = () => {
    startWebVitalsMonitoring();
    setSnapshot(getWebVitalsSnapshot());
    setOptSnapshot(getWebVitalsOptimizerSnapshot());
  };

  const handleToggleAuto = () => {
    const next = !optSnapshot.prefs.autoOptimizeEnabled;
    setAutoOptimizeEnabled(next);
    if (next) {
      void runAutoOptimizationForMetrics(snapshot.latest, {trigger: 'auto'});
    }
  };

  const handleRunSingleAction = async (
    metric: WebVitalName,
    actionId: WebVitalOptimizationActionId,
  ) => {
    setBulkNotice(null);
    const result = await runOptimizationAction(actionId, {metric, trigger: 'manual'});
    setActionFeedback((prev) => ({...prev, [metric]: result.summary}));
  };

  const handleOptimizeAll = async () => {
    if (degradedMetrics.length === 0 || isOptimizingAll) return;
    setIsOptimizingAll(true);
    setBulkNotice(null);
    try {
      const results = await runAutoOptimizationForMetrics(snapshot.latest, {
        force: true,
        trigger: 'manual',
      });
      if (results.length > 0) {
        setBulkNotice(`${results.length} tindakan optimasi dijalankan untuk metrik bermasalah.`);
      } else {
        setBulkNotice('Tidak ada metrik yang memerlukan optimasi saat ini.');
      }
    } finally {
      setIsOptimizingAll(false);
    }
  };

  const handleResetOptimizations = () => {
    resetWebVitalOptimizations();
    setActionFeedback({});
    setBulkNotice('Optimasi runtime telah direset ke pengaturan standar.');
  };

  const toggleDiagnosticSteps = (metric: WebVitalName) => {
    setExpandedDiagnostics((prev) => ({...prev, [metric]: !prev[metric]}));
  };

  const renderMetricCard = (name: WebVitalName, featured: boolean) => {
    const th = WEB_VITAL_THRESHOLDS[name];
    const entry = snapshot.latest[name];
    const rating = entry ? RATING_META[entry.rating] : null;
    const goodLabel = name === 'CLS' ? `<= ${th.good}` : `<= ${th.good} ms`;
    const poorLabel = name === 'CLS' ? `> ${th.needsImprovement}` : `> ${th.needsImprovement} ms`;
    const diagnostic = entry ? getWebVitalDiagnostic(name, entry.rating, entry.value) : null;
    const isExpanded = Boolean(expandedDiagnostics[name]);
    const isRunningThis =
      diagnostic !== null && optSnapshot.runningActionId === diagnostic.primaryAction.id;
    const isOptimized = diagnostic !== null && hasMetricBeenOptimized(name);
    const feedback = actionFeedback[name];
    const autoLogForMetric = optSnapshot.logs.find(
      (item) => item.metric === name && item.status !== 'skipped',
    );

    return (
      <div
        key={name}
        className={`flex flex-col rounded-xl border p-4 dark:bg-slate-950/60 ${
          diagnostic?.rating === 'poor'
            ? 'border-rose-200 bg-rose-50/30 dark:border-rose-900/70'
            : diagnostic?.rating === 'needs-improvement'
              ? 'border-amber-200 bg-amber-50/30 dark:border-amber-900/70'
              : 'border-slate-200 bg-slate-50/70 dark:border-slate-800'
        } ${featured ? '' : 'sm:p-3.5'}`}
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

        {diagnostic && (
          <div
            className={`mt-3 rounded-lg border p-2.5 text-[11px] ${
              diagnostic.rating === 'poor'
                ? 'border-rose-200/80 bg-white/90 dark:border-rose-900/60 dark:bg-slate-900/80'
                : 'border-amber-200/80 bg-white/90 dark:border-amber-900/60 dark:bg-slate-900/80'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-1.5">
                <Wrench
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    diagnostic.rating === 'poor'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {diagnostic.title}
                </p>
              </div>
              {isOptimized && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  <span>{autoLogForMetric?.trigger === 'auto' ? 'Auto' : 'Aktif'}</span>
                </span>
              )}
            </div>

            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
              {diagnostic.cause}
            </p>

            {isExpanded && (
              <div className="mt-2 rounded-md border border-slate-200/80 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-slate-950/70">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Rekomendasi Diagnostik
                </p>
                <ul className="mt-1 space-y-1 pl-3.5 text-[11px] text-slate-600 list-disc dark:text-slate-300">
                  {diagnostic.steps.map((step) => (
                    <li key={step} className="leading-snug">
                      {step}
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">Strategi otomatis:</span> {diagnostic.autoStrategy}
                </p>
              </div>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isRunningThis || isOptimizingAll}
                onClick={() => void handleRunSingleAction(name, diagnostic.primaryAction.id)}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-white transition disabled:opacity-60 ${
                  diagnostic.rating === 'poor'
                    ? 'bg-rose-600 hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500'
                    : 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500'
                }`}
              >
                {isRunningThis ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Zap className="h-3 w-3" />
                )}
                <span className="truncate">{diagnostic.primaryAction.label}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleDiagnosticSteps(name)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <span>{isExpanded ? 'Tutup' : 'Langkah'}</span>
                {isExpanded ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            </div>

            {feedback && (
              <p className="mt-1.5 text-[10px] leading-snug text-emerald-700 dark:text-emerald-300">
                {feedback}
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="min-h-[380px] rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 shrink-0 rounded-xl bg-cyan-50 p-2 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
            <Gauge className="h-4 w-4" />
          </div>
          <div className="min-w-0">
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

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center xl:shrink-0">
          <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={optSnapshot.prefs.autoOptimizeEnabled}
              onClick={handleToggleAuto}
              className={`inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold whitespace-nowrap transition sm:h-auto sm:flex-none sm:gap-2 sm:px-3 sm:py-2 ${
                optSnapshot.prefs.autoOptimizeEnabled
                  ? 'border-cyan-300 bg-cyan-50 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Auto-Optimasi</span>
              <span
                className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                  optSnapshot.prefs.autoOptimizeEnabled
                    ? 'bg-cyan-600 dark:bg-cyan-500'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                    optSnapshot.prefs.autoOptimizeEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:h-auto sm:py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
              <span>Segarkan</span>
            </button>
            <button
              type="button"
              disabled={snapshot.history.length === 0}
              onClick={() => clearWebVitalsHistory()}
              aria-label="Bersihkan riwayat Web Vitals"
              title="Bersihkan Riwayat"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3 sm:py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Bersihkan Riwayat</span>
            </button>
          </div>

          {degradedMetrics.length > 0 && (
            <button
              type="button"
              disabled={isOptimizingAll || optSnapshot.runningActionId !== null}
              onClick={() => void handleOptimizeAll()}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-3 text-xs font-semibold whitespace-nowrap text-white hover:bg-cyan-700 disabled:opacity-60 sm:order-first sm:h-auto sm:w-auto sm:py-2 dark:bg-cyan-600 dark:hover:bg-cyan-500"
            >
              {isOptimizingAll ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>Optimalkan Semua ({degradedMetrics.length})</span>
            </button>
          )}
        </div>
      </div>

      {(activeBadges.length > 0 || bulkNotice) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-200/80 bg-cyan-50/50 px-3 py-2 dark:border-cyan-900/60 dark:bg-cyan-950/30">
          <div className="flex flex-wrap items-center gap-1.5">
            {activeBadges.length > 0 ? (
              <>
                <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-200">
                  Optimasi Aktif:
                </span>
                {activeBadges.map((badge) => (
                  <span
                    key={badge.id}
                    className="inline-flex items-center gap-1 rounded-md border border-cyan-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:border-cyan-800 dark:bg-slate-900 dark:text-cyan-300"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span>{badge.label}</span>
                  </span>
                ))}
              </>
            ) : (
              <span className="text-[11px] text-cyan-800 dark:text-cyan-200">{bulkNotice}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {activeBadges.length > 0 && bulkNotice && (
              <span className="hidden text-[10px] text-cyan-700 sm:inline dark:text-cyan-300">
                {bulkNotice}
              </span>
            )}
            {activeBadges.length > 0 && (
              <button
                type="button"
                onClick={handleResetOptimizations}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-white px-2 py-1 text-[10px] font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-800 dark:bg-slate-900 dark:text-cyan-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Optimasi</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {PRIMARY_METRICS.map((name) => renderMetricCard(name, true))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SECONDARY_METRICS.map((name) => renderMetricCard(name, false))}
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
        <p>
          Auto-optimasi menerapkan penyesuaian nyata di sisi browser (mode ringan animasi/blur,
          stabilisasi tata letak gambar, prioritas &amp; lazy-load media, penyegaran cache SWR/SW,
          serta pre-warm koneksi GAS) tanpa memanipulasi angka pengukuran. Perbaikan permanen pada
          ukuran bundle atau kecepatan query server tetap memerlukan perubahan di kode sumber/hosting.
        </p>
      </div>

      {optSnapshot.logs.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowLogs((prev) => !prev)}
            className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-left dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Log Auto-Optimasi ({optSnapshot.logs.length})</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-500">
              <span>Terakhir: {formatTimeID(optSnapshot.lastRunAt)}</span>
              {showLogs ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </div>
          </button>
          {showLogs && (
            <div className="max-h-48 divide-y divide-slate-100 overflow-auto bg-white dark:divide-slate-800/70 dark:bg-slate-900">
              {optSnapshot.logs.slice(0, 12).map((item) => {
                const statusMeta = LOG_STATUS_META[item.status];
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-start justify-between gap-2 px-3.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-slate-900 dark:text-white">
                          {item.metric}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {item.label}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${statusMeta.badge}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                          {item.trigger === 'auto' ? 'Otomatis' : 'Manual'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.summary}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                      {formatTimeID(item.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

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
