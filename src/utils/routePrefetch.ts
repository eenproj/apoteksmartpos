import type {AppPageId} from '../types/apotek';

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
  cancelIdleCallback?: (id: number) => void;
};

type NetworkInfo = {
  saveData?: boolean;
  effectiveType?: string;
};

const prefetchedKeys = new Set<string>();

export const pageImporters = {
  appShell: () => import('../components/AppShell'),
  loginView: () => import('../pages/LoginView'),
  confirmModal: () => import('../components/ConfirmModal'),
  dashboard: () => import('../pages/DashboardPage'),
  kasir: () => import('../pages/KasirPage'),
  penjualan: () => import('../pages/PenjualanPage'),
  persediaan: () => import('../pages/PersediaanPage'),
  pembelian: () => import('../pages/PembelianPage'),
  masterData: () => import('../pages/MasterDataPage'),
  laporanConfig: () => import('../pages/LaporanConfigPage'),
  printerSettings: () => import('../pages/PrinterSettingsPage'),
  backupRestore: () => import('../pages/BackupRestorePage'),
  licensingTenants: () => import('../pages/LicensingTenantsPage'),
  systemHealthCenter: () => import('../pages/SystemHealthCenterPage'),
  hostingModular: () => import('../pages/HostingModularPage'),
  userGuide: () => import('../pages/UserGuidePage'),
} as const;

export type PageBundleKey = keyof typeof pageImporters;

const PAGE_ID_TO_BUNDLE: Record<AppPageId, PageBundleKey> = {
  dashboard: 'dashboard',
  kasir: 'kasir',
  penjualan: 'penjualan',
  returJual: 'penjualan',
  stok: 'persediaan',
  opname: 'persediaan',
  kartuStok: 'persediaan',
  rencana: 'pembelian',
  pesanan: 'pembelian',
  pembelian: 'pembelian',
  returBeli: 'pembelian',
  produk: 'masterData',
  kategori: 'masterData',
  satuan: 'masterData',
  rak: 'masterData',
  supplier: 'masterData',
  users: 'masterData',
  laporan: 'laporanConfig',
  profilApotek: 'laporanConfig',
  pengaturan: 'laporanConfig',
  printerStruk: 'printerSettings',
  auditLog: 'laporanConfig',
  backupRestore: 'backupRestore',
  licenses: 'licensingTenants',
  tenants: 'licensingTenants',
  systemHealthDashboard: 'systemHealthCenter',
  systemHealth: 'systemHealthCenter',
  dataIntegrity: 'systemHealthCenter',
  pwaOfflineSync: 'systemHealthCenter',
  realtimeLogs: 'systemHealthCenter',
  dataArchiving: 'systemHealthCenter',
  hostingModular: 'hostingModular',
  panduan: 'userGuide',
};

function canSpeculativePrefetch(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const conn = (navigator as Navigator & {connection?: NetworkInfo})?.connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return false;
  return true;
}

export function prefetchBundle(key: PageBundleKey): void {
  if (prefetchedKeys.has(key)) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  prefetchedKeys.add(key);
  void pageImporters[key]().catch(() => {
    prefetchedKeys.delete(key);
  });
}

export function prefetchRoute(pageId: AppPageId): void {
  const key = PAGE_ID_TO_BUNDLE[pageId];
  if (key) {
    prefetchBundle(key);
  }
}

export function scheduleIdleRoutePrefetch(pages: AppPageId[], maxCount = 3): () => void {
  if (!canSpeculativePrefetch()) return () => {};

  const uniqueKeys: PageBundleKey[] = [];
  for (const pageId of pages) {
    const key = PAGE_ID_TO_BUNDLE[pageId];
    if (key && !prefetchedKeys.has(key) && !uniqueKeys.includes(key)) {
      uniqueKeys.push(key);
      if (uniqueKeys.length >= maxCount) break;
    }
  }
  if (uniqueKeys.length === 0) return () => {};

  let cancelled = false;
  const timers: number[] = [];
  const idleIds: number[] = [];
  const idleWin = window as IdleWindow;

  const scheduleNext = (index: number) => {
    if (cancelled || index >= uniqueKeys.length || !canSpeculativePrefetch()) return;
    const run = () => {
      if (cancelled) return;
      prefetchBundle(uniqueKeys[index]);
      const t = window.setTimeout(() => scheduleNext(index + 1), 650);
      timers.push(t);
    };
    if (typeof idleWin.requestIdleCallback === 'function') {
      const id = idleWin.requestIdleCallback(run, {timeout: 3000});
      idleIds.push(id);
    } else {
      const t = window.setTimeout(run, index === 0 ? 1800 : 700);
      timers.push(t);
    }
  };

  const initialTimer = window.setTimeout(() => scheduleNext(0), 1200);
  timers.push(initialTimer);

  return () => {
    cancelled = true;
    timers.forEach((id) => window.clearTimeout(id));
    if (typeof idleWin.cancelIdleCallback === 'function') {
      idleIds.forEach((id) => idleWin.cancelIdleCallback?.(id));
    }
  };
}
