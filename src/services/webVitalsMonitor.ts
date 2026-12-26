import {onCLS, onFCP, onINP, onLCP, onTTFB, type Metric} from 'web-vitals';

export type WebVitalName = 'FCP' | 'LCP' | 'CLS' | 'INP' | 'TTFB';
export type WebVitalRating = 'good' | 'needs-improvement' | 'poor';

export interface WebVitalMetricEntry {
  name: WebVitalName;
  value: number;
  delta: number;
  rating: WebVitalRating;
  id: string;
  navigationType: string;
  timestamp: string;
  path: string;
}

export interface WebVitalThreshold {
  name: WebVitalName;
  label: string;
  unit: 'ms' | '';
  good: number;
  needsImprovement: number;
  description: string;
}

export const WEB_VITAL_THRESHOLDS: Record<WebVitalName, WebVitalThreshold> = {
  FCP: {
    name: 'FCP',
    label: 'First Contentful Paint',
    unit: 'ms',
    good: 1800,
    needsImprovement: 3000,
    description: 'Waktu hingga teks atau gambar pertama tampil di layar.',
  },
  LCP: {
    name: 'LCP',
    label: 'Largest Contentful Paint',
    unit: 'ms',
    good: 2500,
    needsImprovement: 4000,
    description: 'Waktu hingga elemen konten utama terbesar selesai dirender.',
  },
  CLS: {
    name: 'CLS',
    label: 'Cumulative Layout Shift',
    unit: '',
    good: 0.1,
    needsImprovement: 0.25,
    description: 'Stabilitas visual agar elemen halaman tidak bergeser tiba-tiba.',
  },
  INP: {
    name: 'INP',
    label: 'Interaction to Next Paint',
    unit: 'ms',
    good: 200,
    needsImprovement: 500,
    description: 'Responsivitas antarmuka saat pengguna mengetuk atau mengetik.',
  },
  TTFB: {
    name: 'TTFB',
    label: 'Time to First Byte',
    unit: 'ms',
    good: 800,
    needsImprovement: 1800,
    description: 'Kecepatan respons awal server atau cache Service Worker.',
  },
};

export interface WebVitalsSnapshot {
  latest: Partial<Record<WebVitalName, WebVitalMetricEntry>>;
  history: WebVitalMetricEntry[];
  started: boolean;
  lastUpdatedAt: string | null;
}

const STORAGE_KEY = 'apotek_web_vitals_v1';
const MAX_HISTORY = 40;

type Listener = (snapshot: WebVitalsSnapshot) => void;

let started = false;
let latest: Partial<Record<WebVitalName, WebVitalMetricEntry>> = {};
let history: WebVitalMetricEntry[] = [];
let lastUpdatedAt: string | null = null;
const listeners = new Set<Listener>();

function loadFromSession(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<WebVitalsSnapshot>;
    if (parsed.latest && typeof parsed.latest === 'object') {
      latest = {...parsed.latest};
    }
    if (Array.isArray(parsed.history)) {
      history = parsed.history.slice(0, MAX_HISTORY);
    }
    if (typeof parsed.lastUpdatedAt === 'string') {
      lastUpdatedAt = parsed.lastUpdatedAt;
    }
  } catch {
    // Ignore storage errors
  }
}

function saveToSession(): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: WebVitalsSnapshot = {latest, history, started, lastUpdatedAt};
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function emit(): void {
  const snap = getWebVitalsSnapshot();
  listeners.forEach((cb) => {
    try {
      cb(snap);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function recordMetric(metric: Metric): void {
  const name = metric.name as WebVitalName;
  if (!(name in WEB_VITAL_THRESHOLDS)) return;
  const now = new Date().toISOString();
  const entry: WebVitalMetricEntry = {
    name,
    value: metric.value,
    delta: metric.delta,
    rating: metric.rating,
    id: metric.id,
    navigationType: metric.navigationType,
    timestamp: now,
    path: typeof window !== 'undefined' ? window.location.pathname : '/',
  };
  latest = {...latest, [name]: entry};
  history = [entry, ...history.filter((item) => !(item.id === entry.id && item.name === entry.name))].slice(
    0,
    MAX_HISTORY,
  );
  lastUpdatedAt = now;
  saveToSession();
  emit();
}

export function startWebVitalsMonitoring(): void {
  if (typeof window === 'undefined') return;
  if (started) return;
  loadFromSession();
  started = true;
  try {
    onFCP(recordMetric, {reportAllChanges: true});
    onLCP(recordMetric, {reportAllChanges: true});
    onCLS(recordMetric, {reportAllChanges: true});
    onINP(recordMetric, {reportAllChanges: true});
    onTTFB(recordMetric, {reportAllChanges: true});
  } catch {
    // Ignore unsupported browser observers
  }
  emit();
}

export function getWebVitalsSnapshot(): WebVitalsSnapshot {
  return {
    latest: {...latest},
    history: [...history],
    started,
    lastUpdatedAt,
  };
}

export function subscribeWebVitals(listener: Listener): () => void {
  listeners.add(listener);
  listener(getWebVitalsSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function clearWebVitalsHistory(): void {
  history = [];
  latest = {};
  lastUpdatedAt = null;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  emit();
}

export function formatWebVitalValue(name: WebVitalName, value: number): string {
  if (name === 'CLS') return value.toFixed(3);
  return `${Math.round(value)} ms`;
}
