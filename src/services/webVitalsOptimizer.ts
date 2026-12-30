import {
  formatWebVitalValue,
  type WebVitalMetricEntry,
  type WebVitalName,
  type WebVitalRating,
} from './webVitalsMonitor';

export type WebVitalOptimizationActionId =
  | 'refresh_cache'
  | 'optimize_media'
  | 'stabilize_layout'
  | 'enable_lite_mode'
  | 'prewarm_gas';

export interface WebVitalOptimizationPrefs {
  autoOptimizeEnabled: boolean;
  liteMotion: boolean;
  stabilizeLayout: boolean;
  lazyMedia: boolean;
  prewarmGas: boolean;
}

export interface WebVitalOptimizationLogEntry {
  id: string;
  metric: WebVitalName | 'ALL';
  actionId: WebVitalOptimizationActionId;
  label: string;
  summary: string;
  status: 'applied' | 'already_active' | 'skipped';
  trigger: 'auto' | 'manual';
  timestamp: string;
}

export interface WebVitalDiagnostic {
  metric: WebVitalName;
  rating: Exclude<WebVitalRating, 'good'>;
  title: string;
  cause: string;
  steps: string[];
  autoStrategy: string;
  primaryAction: {
    id: WebVitalOptimizationActionId;
    label: string;
  };
}

export interface WebVitalsOptimizerSnapshot {
  prefs: WebVitalOptimizationPrefs;
  logs: WebVitalOptimizationLogEntry[];
  lastRunAt: string | null;
  runningActionId: WebVitalOptimizationActionId | null;
}

export interface OptimizationActionMeta {
  id: WebVitalOptimizationActionId;
  label: string;
  activeBadge: string;
  description: string;
}

export interface RunOptimizationResult {
  actionId: WebVitalOptimizationActionId;
  status: 'applied' | 'already_active' | 'skipped';
  summary: string;
  entry: WebVitalOptimizationLogEntry;
}

export const WEB_VITAL_ACTION_META: Record<WebVitalOptimizationActionId, OptimizationActionMeta> = {
  refresh_cache: {
    id: 'refresh_cache',
    label: 'Segarkan Cache & SW',
    activeBadge: 'Cache Disegarkan',
    description: 'Membersihkan cache SWR inventori lama, mengecek pembaruan Service Worker, dan menghangatkan koneksi API.',
  },
  optimize_media: {
    id: 'optimize_media',
    label: 'Optimalkan Prioritas Gambar',
    activeBadge: 'Prioritas Gambar LCP',
    description: 'Memberi prioritas tinggi ke gambar terbesar di layar awal dan menunda gambar di bawah lipatan layar.',
  },
  stabilize_layout: {
    id: 'stabilize_layout',
    label: 'Stabilkan Tata Letak',
    activeBadge: 'Stabilisasi CLS',
    description: 'Mengaktifkan overflow anchoring dan menetapkan rasio aspek pada gambar yang belum memiliki dimensi eksplisit.',
  },
  enable_lite_mode: {
    id: 'enable_lite_mode',
    label: 'Aktifkan Mode Ringan',
    activeBadge: 'Mode Ringan INP',
    description: 'Mengurangi animasi transisi, efek shimmer, dan backdrop blur berat agar respons ketuk/ketik lebih cepat.',
  },
  prewarm_gas: {
    id: 'prewarm_gas',
    label: 'Pre-warm Koneksi GAS',
    activeBadge: 'Pre-warm GAS',
    description: 'Menambahkan preconnect/dns-prefetch ke origin endpoint Google Apps Script dan memanaskan koneksi jaringan.',
  },
};

const METRIC_PRIMARY_ACTION: Record<WebVitalName, WebVitalOptimizationActionId> = {
  FCP: 'refresh_cache',
  LCP: 'optimize_media',
  CLS: 'stabilize_layout',
  INP: 'enable_lite_mode',
  TTFB: 'prewarm_gas',
};

const PREFS_STORAGE_KEY = 'apotek_wv_auto_opt_v1';
const LOGS_STORAGE_KEY = 'apotek_wv_opt_log_v1';
const AUTO_HANDLED_STORAGE_KEY = 'apotek_wv_auto_done_v1';
const MAX_LOGS = 25;

const DEFAULT_PREFS: WebVitalOptimizationPrefs = {
  autoOptimizeEnabled: true,
  liteMotion: false,
  stabilizeLayout: false,
  lazyMedia: false,
  prewarmGas: false,
};

type OptimizerListener = (snapshot: WebVitalsOptimizerSnapshot) => void;

let prefs: WebVitalOptimizationPrefs = {...DEFAULT_PREFS};
let logs: WebVitalOptimizationLogEntry[] = [];
let lastRunAt: string | null = null;
let runningActionId: WebVitalOptimizationActionId | null = null;
let autoHandledKeys = new Set<string>();
let bootstrapped = false;
const listeners = new Set<OptimizerListener>();

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function hasDocument(): boolean {
  return typeof document !== 'undefined';
}

function loadPersistedState(): void {
  if (!isBrowser()) return;
  try {
    const rawPrefs = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs) as Partial<WebVitalOptimizationPrefs>;
      prefs = {
        autoOptimizeEnabled:
          typeof parsed.autoOptimizeEnabled === 'boolean'
            ? parsed.autoOptimizeEnabled
            : DEFAULT_PREFS.autoOptimizeEnabled,
        liteMotion: Boolean(parsed.liteMotion),
        stabilizeLayout: Boolean(parsed.stabilizeLayout),
        lazyMedia: Boolean(parsed.lazyMedia),
        prewarmGas: Boolean(parsed.prewarmGas),
      };
    }
  } catch {
    // Ignore storage read errors
  }

  try {
    const rawLogs = window.sessionStorage.getItem(LOGS_STORAGE_KEY);
    if (rawLogs) {
      const parsed = JSON.parse(rawLogs) as {
        logs?: WebVitalOptimizationLogEntry[];
        lastRunAt?: string | null;
      };
      if (Array.isArray(parsed.logs)) {
        logs = parsed.logs.slice(0, MAX_LOGS);
      }
      if (typeof parsed.lastRunAt === 'string') {
        lastRunAt = parsed.lastRunAt;
      }
    }
  } catch {
    // Ignore session storage errors
  }

  try {
    const rawHandled = window.sessionStorage.getItem(AUTO_HANDLED_STORAGE_KEY);
    if (rawHandled) {
      const parsed = JSON.parse(rawHandled) as unknown;
      if (Array.isArray(parsed)) {
        autoHandledKeys = new Set(parsed.filter((item): item is string => typeof item === 'string'));
      }
    }
  } catch {
    // Ignore session storage errors
  }
}

function savePrefs(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}

function saveLogs(): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.setItem(
      LOGS_STORAGE_KEY,
      JSON.stringify({logs: logs.slice(0, MAX_LOGS), lastRunAt}),
    );
  } catch {
    // Ignore quota errors
  }
}

function saveAutoHandled(): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.setItem(AUTO_HANDLED_STORAGE_KEY, JSON.stringify([...autoHandledKeys]));
  } catch {
    // Ignore quota errors
  }
}

function emit(): void {
  const snap = getWebVitalsOptimizerSnapshot();
  listeners.forEach((cb) => {
    try {
      cb(snap);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function appendLog(
  metric: WebVitalName | 'ALL',
  actionId: WebVitalOptimizationActionId,
  status: WebVitalOptimizationLogEntry['status'],
  summary: string,
  trigger: 'auto' | 'manual',
): WebVitalOptimizationLogEntry {
  const now = new Date().toISOString();
  const entry: WebVitalOptimizationLogEntry = {
    id: `${actionId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    metric,
    actionId,
    label: WEB_VITAL_ACTION_META[actionId].label,
    summary,
    status,
    trigger,
    timestamp: now,
  };
  logs = [entry, ...logs].slice(0, MAX_LOGS);
  lastRunAt = now;
  saveLogs();
  return entry;
}

export function getWebVitalDiagnostic(
  name: WebVitalName,
  rating: WebVitalRating,
  value?: number,
): WebVitalDiagnostic | null {
  if (rating === 'good') return null;
  const formatted = typeof value === 'number' ? formatWebVitalValue(name, value) : null;
  const isPoor = rating === 'poor';
  const actionId = METRIC_PRIMARY_ACTION[name];
  const actionMeta = WEB_VITAL_ACTION_META[actionId];

  switch (name) {
    case 'FCP':
      return {
        metric: 'FCP',
        rating,
        title: isPoor ? 'Render awal halaman terlalu lambat' : 'Render awal halaman masih bisa dipercepat',
        cause: formatted
          ? `Tampilan pertama tercatat ${formatted}. Biasanya dipengaruhi cache Service Worker yang usang, koneksi awal ke endpoint lambat, atau beban aset saat boot.`
          : 'Dipengaruhi cache browser yang usang, latensi koneksi awal, atau aset awal yang menghambat render.',
        steps: [
          'Segarkan cache SWR & periksa versi Service Worker terbaru.',
          'Pastikan koneksi internet stabil atau gunakan aplikasi dalam mode terinstal (PWA).',
          'Hindari membuka banyak tab berat bersamaan pada perangkat spesifikasi rendah.',
        ],
        autoStrategy: 'Menyegarkan cache SWR inventori, mengecek pembaruan Service Worker, dan memanaskan koneksi endpoint.',
        primaryAction: {id: actionId, label: actionMeta.label},
      };
    case 'LCP':
      return {
        metric: 'LCP',
        rating,
        title: isPoor ? 'Konten utama terlalu lama tampil' : 'Waktu muat konten utama dapat ditingkatkan',
        cause: formatted
          ? `Elemen terbesar selesai dimuat dalam ${formatted}. Sering disebabkan gambar besar tanpa prioritas muat atau koneksi origin belum siap.`
          : 'Sering disebabkan gambar besar tanpa prioritas muat atau penundaan koneksi sumber daya.',
        steps: [
          'Prioritaskan gambar yang terlihat di layar awal (fetchPriority tinggi).',
          'Tunda pemuatan gambar yang berada di luar layar (lazy-loading).',
          'Tambahkan preconnect ke origin backend agar aset & data lebih cepat diterima.',
        ],
        autoStrategy: 'Mengatur fetchPriority tinggi pada gambar layar awal, lazy-load gambar di bawah layar, dan preconnect origin.',
        primaryAction: {id: actionId, label: actionMeta.label},
      };
    case 'CLS':
      return {
        metric: 'CLS',
        rating,
        title: isPoor ? 'Tata letak sering bergeser' : 'Terjadi sedikit pergeseran tata letak',
        cause: formatted
          ? `Skor pergeseran tercatat ${formatted}. Umumnya terjadi saat gambar, banner, atau baris data dimuat tanpa ruang dimensi tetap.`
          : 'Umumnya terjadi saat gambar atau elemen dinamis dirender tanpa dimensi tetap.',
        steps: [
          'Tetapkan rasio aspek pada gambar yang sudah selesai dimuat agar tata letak tidak meloncat.',
          'Aktifkan overflow anchoring pada dokumen untuk menjaga posisi gulir.',
          'Untuk perbaikan permanen, berikan ukuran eksplisit (width/height) di kode sumber komponen.',
        ],
        autoStrategy: 'Mengaktifkan stabilisasi layout CSS dan menetapkan rasio aspek pada gambar tanpa dimensi eksplisit.',
        primaryAction: {id: actionId, label: actionMeta.label},
      };
    case 'INP':
      return {
        metric: 'INP',
        rating,
        title: isPoor ? 'Respons interaksi terasa lambat' : 'Responsivitas ketuk/ketik dapat ditingkatkan',
        cause: formatted
          ? `Jeda interaksi mencapai ${formatted}. Efek blur backdrop berlapis, animasi transisi, dan shimmer dapat membebani main-thread/GPU perangkat.`
          : 'Animasi berat, shimmer, dan efek blur dapat membebani perangkat saat pengguna berinteraksi.',
        steps: [
          'Aktifkan Mode Ringan untuk mematikan shimmer & meminimalkan animasi/blur berat.',
          'Tutup tab atau aplikasi latar belakang jika perangkat mulai terasa hangat atau lambat.',
          'Untuk tabel besar, manfaatkan pencarian/filter agar jumlah baris yang dirender tetap ringkas.',
        ],
        autoStrategy: 'Mengaktifkan Mode Ringan (mematikan shimmer, memangkas animasi & blur backdrop berat).',
        primaryAction: {id: actionId, label: actionMeta.label},
      };
    case 'TTFB':
      return {
        metric: 'TTFB',
        rating,
        title: isPoor ? 'Respons awal server sangat lambat' : 'Respons awal server agak lambat',
        cause: formatted
          ? `Waktu byte pertama tercatat ${formatted}. Pada backend Google Apps Script, cold start dan koneksi TLS baru sering menambah latensi.`
          : 'Latensi jaringan atau cold start endpoint Google Apps Script memperlambat respons awal.',
        steps: [
          'Pre-warm koneksi DNS/TLS ke endpoint Apps Script untuk mengurangi latensi permintaan berikutnya.',
          'Periksa kualitas koneksi jaringan atau coba muat ulang setelah koneksi stabil.',
          'Optimasi permanen sisi server (query Sheet/caching server) tetap dilakukan di kode backend GAS.',
        ],
        autoStrategy: 'Menambahkan preconnect/dns-prefetch ke origin GAS dan memicu permintaan pre-warm ringan.',
        primaryAction: {id: actionId, label: actionMeta.label},
      };
  }
}

export function ensureOriginPreconnect(endpointUrl?: string): number {
  if (!hasDocument() || !endpointUrl) return 0;
  let origin = '';
  try {
    const parsed = new URL(endpointUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 0;
    origin = parsed.origin;
  } catch {
    return 0;
  }
  if (!origin) return 0;

  let added = 0;
  const head = document.head;
  if (!head) return 0;

  const ensureLink = (rel: 'preconnect' | 'dns-prefetch') => {
    const selector = `link[rel="${rel}"][href="${origin}"]`;
    if (head.querySelector(selector)) return;
    const link = document.createElement('link');
    link.rel = rel;
    link.href = origin;
    if (rel === 'preconnect') {
      link.crossOrigin = 'anonymous';
    }
    link.dataset.wvOpt = '1';
    head.appendChild(link);
    added += 1;
  };

  ensureLink('preconnect');
  ensureLink('dns-prefetch');
  return added;
}

export function applyImageMediaOptimizations(): {prioritized: number; lazyLoaded: number} {
  if (!hasDocument() || !isBrowser()) return {prioritized: 0, lazyLoaded: 0};
  const images = Array.from(document.querySelectorAll('img'));
  if (images.length === 0) return {prioritized: 0, lazyLoaded: 0};

  const vh = window.innerHeight || 800;
  let bestAboveFold: HTMLImageElement | null = null;
  let bestArea = 0;
  let lazyLoaded = 0;

  images.forEach((img) => {
    const rect = img.getBoundingClientRect();
    const area = Math.max(0, rect.width) * Math.max(0, rect.height);
    const isAboveFold = rect.top < vh && rect.bottom > 0;
    if (isAboveFold) {
      if (area >= bestArea) {
        bestArea = area;
        bestAboveFold = img;
      }
    } else {
      if (img.getAttribute('loading') !== 'lazy') {
        img.setAttribute('loading', 'lazy');
        lazyLoaded += 1;
      }
      if (img.getAttribute('decoding') !== 'async') {
        img.setAttribute('decoding', 'async');
      }
    }
  });

  let prioritized = 0;
  if (bestAboveFold) {
    const heroImg = bestAboveFold as HTMLImageElement;
    if (heroImg.getAttribute('fetchpriority') !== 'high') {
      heroImg.setAttribute('fetchpriority', 'high');
      prioritized += 1;
    }
    if (heroImg.getAttribute('decoding') !== 'sync') {
      heroImg.setAttribute('decoding', 'sync');
    }
    if (heroImg.getAttribute('loading') === 'lazy') {
      heroImg.removeAttribute('loading');
    }
  }

  return {prioritized, lazyLoaded};
}

export function applyImageLayoutStability(): {stabilizedImages: number} {
  if (!hasDocument()) return {stabilizedImages: 0};
  const images = Array.from(document.querySelectorAll('img'));
  let stabilizedImages = 0;

  images.forEach((img) => {
    const hasExplicitDims = img.hasAttribute('width') && img.hasAttribute('height');
    if (hasExplicitDims) return;
    if (img.naturalWidth > 0 && img.naturalHeight > 0 && !img.style.aspectRatio) {
      img.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
      img.dataset.wvAspectLocked = '1';
      stabilizedImages += 1;
    }
  });

  return {stabilizedImages};
}

export function applyDomOptimizationPrefs(nextPrefs: WebVitalOptimizationPrefs = prefs): void {
  if (!hasDocument()) return;
  const root = document.documentElement;
  if (!root) return;

  if (nextPrefs.liteMotion) {
    root.setAttribute('data-wv-lite-motion', '1');
  } else {
    root.removeAttribute('data-wv-lite-motion');
  }

  if (nextPrefs.stabilizeLayout) {
    root.setAttribute('data-wv-stabilize-layout', '1');
    applyImageLayoutStability();
  } else {
    root.removeAttribute('data-wv-stabilize-layout');
  }

  if (nextPrefs.lazyMedia) {
    applyImageMediaOptimizations();
  }
}

async function resolveGasEndpointAndPrewarm(shouldPrewarm: boolean): Promise<{endpoint: string; prewarmed: boolean}> {
  if (!isBrowser()) return {endpoint: '', prewarmed: false};
  try {
    const {apotekApi} = await import('./apotekApi');
    const endpoint = apotekApi.getEndpoint();
    let prewarmed = false;
    if (shouldPrewarm && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      apotekApi.prewarm();
      prewarmed = Boolean(endpoint);
    }
    return {endpoint, prewarmed};
  } catch {
    return {endpoint: '', prewarmed: false};
  }
}

async function updateServiceWorkersSafe(): Promise<number> {
  if (!isBrowser() || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 0;
  }
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    if (regs.length === 0) return 0;
    const timeoutPromise = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 2500);
    });
    const updatePromise = Promise.allSettled(regs.map((reg) => reg.update())).then(() => undefined);
    await Promise.race([updatePromise, timeoutPromise]);
    return regs.length;
  } catch {
    return 0;
  }
}

export async function runOptimizationAction(
  actionId: WebVitalOptimizationActionId,
  context: {metric?: WebVitalName | 'ALL'; trigger?: 'auto' | 'manual'} = {},
): Promise<RunOptimizationResult> {
  const metric = context.metric ?? 'ALL';
  const trigger = context.trigger ?? 'manual';

  runningActionId = actionId;
  emit();

  try {
    let status: WebVitalOptimizationLogEntry['status'] = 'applied';
    let summary = '';

    if (actionId === 'enable_lite_mode') {
      const wasActive = prefs.liteMotion;
      prefs = {...prefs, liteMotion: true};
      savePrefs();
      applyDomOptimizationPrefs(prefs);
      status = wasActive && trigger === 'auto' ? 'already_active' : 'applied';
      summary = wasActive
        ? 'Mode ringan sudah aktif untuk menekan animasi, shimmer, dan efek blur berat.'
        : 'Mode ringan diaktifkan: animasi, shimmer, dan blur backdrop dipangkas untuk respons lebih cepat.';
    } else if (actionId === 'stabilize_layout') {
      const wasActive = prefs.stabilizeLayout;
      prefs = {...prefs, stabilizeLayout: true};
      savePrefs();
      applyDomOptimizationPrefs(prefs);
      const {stabilizedImages} = applyImageLayoutStability();
      status = wasActive && stabilizedImages === 0 && trigger === 'auto' ? 'already_active' : 'applied';
      summary =
        stabilizedImages > 0
          ? `Stabilisasi tata letak aktif dan rasio aspek dikunci pada ${stabilizedImages} gambar.`
          : 'Stabilisasi tata letak aktif (overflow anchoring & aturan gambar aman diterapkan).';
    } else if (actionId === 'optimize_media') {
      prefs = {...prefs, lazyMedia: true};
      savePrefs();
      const {prioritized, lazyLoaded} = applyImageMediaOptimizations();
      const {endpoint} = await resolveGasEndpointAndPrewarm(false);
      const preconnectAdded = ensureOriginPreconnect(endpoint);
      const parts: string[] = [];
      if (prioritized > 0) parts.push(`${prioritized} gambar utama diprioritaskan`);
      if (lazyLoaded > 0) parts.push(`${lazyLoaded} gambar disetel lazy-load`);
      if (preconnectAdded > 0) parts.push(`${preconnectAdded} hint koneksi ditambahkan`);
      summary =
        parts.length > 0
          ? `Optimasi media diterapkan: ${parts.join(', ')}.`
          : 'Optimasi prioritas gambar & lazy-loading aktif untuk elemen media berikutnya.';
    } else if (actionId === 'prewarm_gas') {
      const isOffline =
        isBrowser() && typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOffline) {
        status = 'skipped';
        summary = 'Perangkat sedang offline, pre-warm koneksi GAS dilewati sementara.';
      } else {
        prefs = {...prefs, prewarmGas: true};
        savePrefs();
        const {endpoint, prewarmed} = await resolveGasEndpointAndPrewarm(true);
        const preconnectAdded = ensureOriginPreconnect(endpoint);
        if (!endpoint) {
          status = 'skipped';
          summary = 'Endpoint GAS belum terdeteksi di sesi ini; pre-warm tidak dapat dikirim.';
        } else {
          const hintsText = preconnectAdded > 0 ? ` dan ${preconnectAdded} hint koneksi ditambahkan` : '';
          summary = prewarmed
            ? `Koneksi origin GAS dipanaskan${hintsText}.`
            : `Hint koneksi GAS aktif${hintsText}.`;
        }
      }
    } else if (actionId === 'refresh_cache') {
      let clearedCaches = 0;
      try {
        const {clearInventorySwrCaches} = await import('../constants/swRuntimeCache');
        clearedCaches = await clearInventorySwrCaches();
      } catch {
        clearedCaches = 0;
      }
      const swCount = await updateServiceWorkersSafe();
      const {endpoint} = await resolveGasEndpointAndPrewarm(true);
      const preconnectAdded = ensureOriginPreconnect(endpoint);
      const parts: string[] = [];
      if (clearedCaches > 0) parts.push(`${clearedCaches} cache SWR lama dibersihkan`);
      if (swCount > 0) parts.push(`${swCount} Service Worker diperiksa`);
      if (preconnectAdded > 0) parts.push('preconnect origin ditambahkan');
      summary =
        parts.length > 0
          ? `Pembaruan selesai: ${parts.join(', ')}.`
          : 'Cache & koneksi sudah diperiksa (tidak ada cache SWR lama yang tersisa).';
    }

    const entry = appendLog(metric, actionId, status, summary, trigger);
    return {actionId, status, summary, entry};
  } finally {
    runningActionId = null;
    emit();
  }
}

export async function runAutoOptimizationForMetrics(
  latest: Partial<Record<WebVitalName, WebVitalMetricEntry>>,
  options: {force?: boolean; trigger?: 'auto' | 'manual'} = {},
): Promise<RunOptimizationResult[]> {
  const force = Boolean(options.force);
  const trigger = options.trigger ?? (force ? 'manual' : 'auto');
  if (!force && !prefs.autoOptimizeEnabled) {
    return [];
  }

  const orderedMetrics: WebVitalName[] = ['INP', 'CLS', 'LCP', 'FCP', 'TTFB'];
  const results: RunOptimizationResult[] = [];
  const seenActions = new Set<WebVitalOptimizationActionId>();

  for (const name of orderedMetrics) {
    const entry = latest[name];
    if (!entry || entry.rating === 'good') continue;
    const actionId = METRIC_PRIMARY_ACTION[name];
    if (seenActions.has(actionId)) continue;
    const handledKey = `${name}:${actionId}`;
    if (!force && autoHandledKeys.has(handledKey)) continue;

    seenActions.add(actionId);
    autoHandledKeys.add(handledKey);
    saveAutoHandled();

    const result = await runOptimizationAction(actionId, {metric: name, trigger});
    results.push(result);
  }

  return results;
}

export function setAutoOptimizeEnabled(enabled: boolean): void {
  prefs = {...prefs, autoOptimizeEnabled: enabled};
  savePrefs();
  emit();
}

export function resetWebVitalOptimizations(): void {
  const keepAuto = prefs.autoOptimizeEnabled;
  prefs = {...DEFAULT_PREFS, autoOptimizeEnabled: keepAuto};
  logs = [];
  lastRunAt = null;
  autoHandledKeys = new Set<string>();
  savePrefs();
  saveLogs();
  saveAutoHandled();

  if (hasDocument()) {
    const root = document.documentElement;
    root?.removeAttribute('data-wv-lite-motion');
    root?.removeAttribute('data-wv-stabilize-layout');
    document.querySelectorAll('img[data-wv-aspect-locked="1"]').forEach((node) => {
      const img = node as HTMLImageElement;
      img.style.aspectRatio = '';
      delete img.dataset.wvAspectLocked;
    });
    document.querySelectorAll('link[data-wv-opt="1"]').forEach((node) => {
      node.parentNode?.removeChild(node);
    });
  }

  emit();
}

export function hasMetricBeenOptimized(metric: WebVitalName): boolean {
  const actionId = METRIC_PRIMARY_ACTION[metric];
  if (actionId === 'enable_lite_mode' && prefs.liteMotion) return true;
  if (actionId === 'stabilize_layout' && prefs.stabilizeLayout) return true;
  if (actionId === 'optimize_media' && prefs.lazyMedia) return true;
  if (actionId === 'prewarm_gas' && prefs.prewarmGas) return true;
  return logs.some((item) => item.actionId === actionId && item.status !== 'skipped');
}

export function getActiveOptimizationBadges(): Array<{
  id: WebVitalOptimizationActionId;
  label: string;
}> {
  const active: Array<{id: WebVitalOptimizationActionId; label: string}> = [];
  if (prefs.liteMotion) {
    active.push({id: 'enable_lite_mode', label: WEB_VITAL_ACTION_META.enable_lite_mode.activeBadge});
  }
  if (prefs.stabilizeLayout) {
    active.push({id: 'stabilize_layout', label: WEB_VITAL_ACTION_META.stabilize_layout.activeBadge});
  }
  if (prefs.lazyMedia) {
    active.push({id: 'optimize_media', label: WEB_VITAL_ACTION_META.optimize_media.activeBadge});
  }
  if (prefs.prewarmGas) {
    active.push({id: 'prewarm_gas', label: WEB_VITAL_ACTION_META.prewarm_gas.activeBadge});
  }
  return active;
}

export function bootstrapWebVitalsOptimizer(): void {
  if (bootstrapped) return;
  bootstrapped = true;
  loadPersistedState();
  applyDomOptimizationPrefs(prefs);
  if (prefs.prewarmGas) {
    void resolveGasEndpointAndPrewarm(false).then(({endpoint}) => {
      ensureOriginPreconnect(endpoint);
    });
  }
  emit();
}

export function getWebVitalsOptimizerSnapshot(): WebVitalsOptimizerSnapshot {
  return {
    prefs: {...prefs},
    logs: [...logs],
    lastRunAt,
    runningActionId,
  };
}

export function subscribeWebVitalsOptimizer(listener: OptimizerListener): () => void {
  listeners.add(listener);
  listener(getWebVitalsOptimizerSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Helper khusus untuk reset state internal pada unit test.
 */
export function __resetWebVitalsOptimizerForTest(): void {
  prefs = {...DEFAULT_PREFS};
  logs = [];
  lastRunAt = null;
  runningActionId = null;
  autoHandledKeys = new Set<string>();
  bootstrapped = false;
  listeners.clear();
}
