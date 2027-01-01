import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {apotekApi, type TabSessionSnapshot} from '../services/apotekApi';
import {
  clearDashboardChartMemoryCache,
  loadDashboardSnapshot,
  saveDashboardSnapshot,
} from '../services/dashboardCache';
import {
  buildQueueItemSummary,
  classifySyncError,
  createOfflineIdempotencyKey,
  DEFAULT_OFFLINE_RETRY_POLICY,
  getAutoRetryDelayMs,
  getOfflineTenantScope,
  isItemEligibleForAutoSync,
  isQueueItemForCurrentTenant,
  loadRetryPolicy,
  normalizeLoadedOfflineMutations,
  normalizeLoadedOfflineQueue,
  patchOfflineMutationItem,
  patchOfflineQueueItem,
  saveRetryPolicy,
  upsertOfflineMutationItem,
  upsertOfflineQueueItem,
} from '../services/offlineQueue';
import {
  clearOfflineSessionVault,
  getOfflineVaultMeta,
  isOfflineVaultSupported,
  readOfflineVaultEnabledPref,
  readOfflineVaultTtlPrefDays,
  saveOfflineSessionVault,
  saveOfflineVaultEnabledPref,
  saveOfflineVaultTtlPrefDays,
  unlockOfflineSessionVault,
  type OfflineVaultMeta,
  type OfflineVaultUnlockResult,
} from '../services/offlineSessionVault';
import type {
  ApotekProfile,
  ApotekProfileStatus,
  AppPageId,
  BootstrapData,
  CartItem,
  DashboardPayload,
  MasterItem,
  MyFeatureAccessResponse,
  NotificationSummary,
  OfflineMutationQueueItem,
  OfflineRetryPolicy,
  OfflineSaleQueueItem,
  Product,
  ReceiptPrefs,
  SaleNotificationFeedItem,
  SaleReceipt,
  Supplier,
  ThermalPrinterState,
  UserSession,
} from '../types/apotek';
import {useOnlineStatus} from '../hooks/useOnlineStatus';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  message: string;
  kind: ToastKind;
}

export interface StockFilterPreset {
  status?: string;
  expiry?: string;
  search?: string;
  lowStock?: boolean;
  tab?: 'batches' | 'control' | 'mutations';
  controlStatusFilter?: 'all' | 'reorder' | 'KRITIS' | 'PERLU_ORDER' | 'OVERSTOCK' | 'AMAN' | 'expiryRisk';
}

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

interface ApotekContextValue {
  isOnline: boolean;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  isDashboardSyncing: boolean;
  user: UserSession | null;
  data: BootstrapData | null;
  profile: ApotekProfile;
  profileComplete: boolean;
  profileMissing: string[];
  featureAccess: string[];
  featureAccessReady: boolean;
  hasFeature: (key: string) => boolean;
  refreshFeatureAccess: () => Promise<void>;
  refreshProfileStatus: () => Promise<void>;
  notifications: NotificationSummary;
  pendingOrdersCount: number;
  refreshSidebarCounts: () => Promise<void>;
  activePage: AppPageId;
  setActivePage: (page: AppPageId) => void;
  stockPreset: StockFilterPreset | null;
  openStockWithPreset: (preset: StockFilterPreset) => void;
  clearStockPreset: () => void;
  purchaseReturnPresetInvoice: string | null;
  openPurchaseReturnFromInvoice: (noFaktur: string) => void;
  clearPurchaseReturnPreset: () => void;
  saleReturnPresetStruk: string | null;
  openSaleReturnFromStruk: (noStruk: string) => void;
  clearSaleReturnPreset: () => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  offlineQueue: OfflineSaleQueueItem[];
  enqueueOfflineSale: (item: OfflineSaleQueueItem) => boolean;
  removeOfflineQueueItem: (id: string) => void;
  clearSyncedOfflineQueue: () => void;
  offlineMutationQueue: OfflineMutationQueueItem[];
  enqueueOfflineMutation: (item: OfflineMutationQueueItem) => boolean;
  removeOfflineMutationItem: (id: string) => void;
  clearSyncedOfflineMutations: () => void;
  retryOfflineItems: (
    targets: Array<{source: 'sale' | 'mutation'; id: string}>,
    regenerateIdempotencyKey?: boolean,
  ) => Promise<void>;
  updateOfflineItemPayload: (
    target: {source: 'sale' | 'mutation'; id: string},
    nextPayload: Record<string, unknown>,
    options?: {regenerateIdempotencyKey?: boolean; retryNow?: boolean},
  ) => Promise<void>;
  resolveOfflineConflictPair: (options: {
    keepTarget: {source: 'sale' | 'mutation'; id: string};
    removeTargets: Array<{source: 'sale' | 'mutation'; id: string}>;
    mergedPayload?: Record<string, unknown>;
    regenerateIdempotencyKey?: boolean;
    retryNow?: boolean;
  }) => Promise<void>;
  markOfflineItemsResolved: (targets: Array<{source: 'sale' | 'mutation'; id: string}>) => void;
  removeOfflineItemsBatch: (targets: Array<{source: 'sale' | 'mutation'; id: string}>) => void;
  retryPolicy: OfflineRetryPolicy;
  updateRetryPolicy: (patch: Partial<OfflineRetryPolicy>) => void;
  resetRetryPolicy: () => void;
  syncOfflineQueue: (
    includeFailed?: boolean,
    targetIds?: {saleIds?: string[]; mutationIds?: string[]},
  ) => Promise<void>;
  isSyncingOffline: boolean;
  receiptPrefs: ReceiptPrefs;
  saveReceiptPrefs: (next: ReceiptPrefs) => void;
  resetReceiptPrefs: () => void;
  printerState: ThermalPrinterState;
  connectThermalPrinter: (transport: 'bluetooth' | 'usb' | 'serial') => Promise<boolean>;
  disconnectThermalPrinter: () => Promise<void>;
  printReceiptThermal: (receipt: SaleReceipt, prefsOverride?: ReceiptPrefs) => Promise<boolean>;
  testPrintThermal: (prefsOverride?: ReceiptPrefs) => Promise<boolean>;
  toasts: ToastMessage[];
  showToast: (message: string, kind?: ToastKind) => void;
  dismissToast: (id: string) => void;
  confirmState: ConfirmState | null;
  askConfirm: (options: ConfirmOptions) => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  offlineVaultMeta: OfflineVaultMeta;
  offlineVaultEnabled: boolean;
  offlineVaultTtlDays: number;
  isOfflineSession: boolean;
  setOfflineVaultEnabled: (enabled: boolean) => void;
  setOfflineVaultTtlDays: (days: number) => void;
  saveOfflineVaultWithPassword: (password: string, ttlDays?: number) => Promise<OfflineVaultMeta>;
  disableOfflineVault: () => void;
  lockSessionOffline: () => void;
  unlockWithOfflineCredentials: (email: string, password: string) => Promise<OfflineVaultUnlockResult>;
  changeMyPassword: (oldPassword: string, newPassword: string) => Promise<void>;
  refreshBootstrap: (options?: {silent?: boolean; skipStatic?: boolean}) => Promise<void>;
  applyLocalSaleUpdate: (
    sale: Pick<SaleReceipt, 'stockChanges' | 'total' | 'dataRevision'>,
  ) => void;
  refreshNotifications: () => Promise<void>;
  gasEndpoint: string;
  updateGasEndpoint: (url: string) => void;
  resetGasEndpoint: () => void;
}

export const DEFAULT_RECEIPT_PREFS: ReceiptPrefs = {
  printerName: '',
  preferredTransport: 'bluetooth',
  serialBaudRate: 9600,
  receiptWidth: '80',
  charsPerLine: 48,
  fontSize: '11',
  headerAlign: 'center',
  headerTitle: '',
  headerSubtitle: '',
  headerExtraLines: '',
  showLogo: false,
  showAddress: true,
  showLicenseInfo: false,
  showReceiptNo: true,
  showCashier: true,
  showPayment: true,
  showTransactionType: true,
  showSubtotal: true,
  showDiscount: true,
  showTax: true,
  showCashInfo: true,
  showBatchInfo: false,
  showThankYou: true,
  footerText: 'Terima kasih telah berbelanja.\nSemoga lekas sehat.',
  footerNote: '',
  autoCut: true,
  autoPrintThermal: false,
};

const OFFLINE_QUEUE_KEY = 'apotek_react_offline_queue_v1';
const OFFLINE_MUTATIONS_KEY = 'apotek_react_offline_mutations_v1';
const RECEIPT_PREFS_KEY = 'apotek_printer_struk_v2';
const THEME_STORAGE_KEY = 'apotek_theme_mode_v1';
const ACTIVE_PAGE_SESSION_KEY = 'apotek_active_page_v1';
const IDLE_LOGOUT_MS = 15 * 60 * 1000;

const VALID_APP_PAGES = new Set<AppPageId>([
  'dashboard',
  'kasir',
  'penjualan',
  'returJual',
  'stok',
  'opname',
  'kartuStok',
  'produk',
  'kategori',
  'satuan',
  'rak',
  'supplier',
  'users',
  'rencana',
  'pesanan',
  'pembelian',
  'returBeli',
  'laporan',
  'profilApotek',
  'pengaturan',
  'backupRestore',
  'printerStruk',
  'auditLog',
  'hostingModular',
  'panduan',
  'licenses',
  'tenants',
  'systemHealthDashboard',
  'systemHealth',
  'dataIntegrity',
  'pwaOfflineSync',
  'realtimeLogs',
  'dataArchiving',
]);

const ApotekContext = createContext<ApotekContextValue | null>(null);

function playSaleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 1174].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, now + i * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.13 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.13 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.13);
      osc.stop(now + i * 0.13 + 0.2);
    });
  } catch {
    // Ignore Web Audio restriction
  }
}

type ThermalPrinterModule = typeof import('../services/thermalPrinter');
let thermalPrinterModulePromise: Promise<ThermalPrinterModule> | null = null;
function loadThermalPrinterModule(): Promise<ThermalPrinterModule> {
  if (!thermalPrinterModulePromise) {
    thermalPrinterModulePromise = import('../services/thermalPrinter');
  }
  return thermalPrinterModulePromise;
}

function getInitialThermalPrinterState(): ThermalPrinterState {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: {bluetooth: false, usb: false, serial: false, secureContext: false},
      connected: false,
      transport: null,
      deviceName: '',
      connecting: false,
      printing: false,
      lastError: '',
    };
  }
  const nav = navigator as Navigator & {bluetooth?: unknown; usb?: unknown; serial?: unknown};
  return {
    supported: {
      bluetooth: Boolean(nav.bluetooth),
      usb: Boolean(nav.usb),
      serial: Boolean(nav.serial),
      secureContext: Boolean(window.isSecureContext),
    },
    connected: false,
    transport: null,
    deviceName: '',
    connecting: false,
    printing: false,
    lastError: '',
  };
}

function isAuthSessionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /sesi|token|autentikasi|unauthorized|expired|kedaluwarsa|login/i.test(msg);
}

export function ApotekProvider({children}: {children: React.ReactNode}) {
  const isOnline = useOnlineStatus();
  const restoredTabRef = useRef<TabSessionSnapshot | null | undefined>(undefined);
  if (restoredTabRef.current === undefined) {
    restoredTabRef.current = apotekApi.tryRestoreTabSession();
  }
  const initialTab = restoredTabRef.current;
  const initialSnapshot = initialTab?.user ? loadDashboardSnapshot(initialTab.user) : null;

  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(initialTab?.user));
  const [offlineVaultMeta, setOfflineVaultMeta] = useState<OfflineVaultMeta>(() =>
    getOfflineVaultMeta(apotekApi.getEndpoint()),
  );
  const [offlineVaultEnabled, setOfflineVaultEnabledState] = useState<boolean>(() =>
    readOfflineVaultEnabledPref(),
  );
  const [offlineVaultTtlDays, setOfflineVaultTtlDaysState] = useState<number>(() =>
    readOfflineVaultTtlPrefDays(),
  );
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const offlineReverifyRef = useRef(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [isDashboardSyncing, setIsDashboardSyncing] = useState(false);
  const [user, setUser] = useState<UserSession | null>(() => initialTab?.user || null);
  const [data, setData] = useState<BootstrapData | null>(() => {
    if (!initialTab?.user) return null;
    return {
      user: initialTab.user,
      master: {kategori: [], satuan: [], rak: [], supplier: [], produk: []},
      dashboard: initialSnapshot?.dashboard || undefined,
      dataRevision: initialSnapshot?.dataRevision,
    };
  });
  const [profile, setProfile] = useState<ApotekProfile>(() => initialSnapshot?.branding || {});
  const [profileComplete, setProfileComplete] = useState(
    () => initialTab?.profileComplete !== false,
  );
  const [profileMissing, setProfileMissing] = useState<string[]>(
    () => (Array.isArray(initialTab?.profileMissing) ? initialTab.profileMissing : []),
  );
  const [featureAccess, setFeatureAccess] = useState<string[]>(() =>
    Array.isArray(initialTab?.features) ? initialTab.features : [],
  );
  const [featureAccessReady, setFeatureAccessReady] = useState(() =>
    Boolean(initialTab && Array.isArray(initialTab.features)),
  );
  const [pendingOrdersCount, setPendingOrdersCount] = useState(
    () => Number(initialSnapshot?.pendingOrdersCount || 0),
  );
  const [notifications, setNotifications] = useState<NotificationSummary>(() => ({
    lowStock: initialSnapshot?.notifications?.lowStock || [],
    expired: initialSnapshot?.notifications?.expired || [],
    expiring: initialSnapshot?.notifications?.expiring || [],
  }));
  const [activePage, setActivePage] = useState<AppPageId>(() => {
    if (!initialTab?.user) return 'dashboard';
    if (initialTab.profileComplete === false) return 'profilApotek';
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const hasLocationParam =
        Boolean(urlParams.get('loc')?.trim() || urlParams.get('location')?.trim()) ||
        /\/locations?\/[^/?#]+/i.test(window.location.pathname);
      if (hasLocationParam) return 'rak';
      const queryPage = urlParams.get('page') as AppPageId | null;
      if (queryPage && VALID_APP_PAGES.has(queryPage)) return queryPage;
      const savedPage = sessionStorage.getItem(ACTIVE_PAGE_SESSION_KEY) as AppPageId | null;
      if (savedPage && VALID_APP_PAGES.has(savedPage)) return savedPage;
    } catch {
      // Ignore storage restrictions
    }
    return 'dashboard';
  });
  const [stockPreset, setStockPreset] = useState<StockFilterPreset | null>(null);
  const [purchaseReturnPresetInvoice, setPurchaseReturnPresetInvoice] = useState<string | null>(
    null,
  );
  const [saleReturnPresetStruk, setSaleReturnPresetStruk] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [gasEndpoint, setGasEndpoint] = useState<string>(() => apotekApi.getEndpoint());

  const lastRevisionRef = useRef<string>(
    initialSnapshot?.dataRevision ? JSON.stringify(initialSnapshot.dataRevision) : '',
  );
  const saleNotifyCursorRef = useRef<string>('');
  const lastActivityRef = useRef<number>(initialTab?.lastActivityAt || Date.now());
  const bootstrapGenRef = useRef<number>(0);
  const featureAccessReadyRef = useRef<boolean>(
    Boolean(initialTab && Array.isArray(initialTab.features)),
  );
  const featureAccessRef = useRef<string[]>(featureAccess);
  featureAccessRef.current = featureAccess;
  const profileStatusLoadedRef = useRef<boolean>(
    Boolean(initialTab && initialTab.profileComplete !== undefined),
  );
  const lastRevisionCheckRef = useRef<number>(0);
  const dataRef = useRef<BootstrapData | null>(null);
  dataRef.current = data;

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [offlineQueue, setOfflineQueue] = useState<OfflineSaleQueueItem[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
      return normalizeLoadedOfflineQueue(raw);
    } catch {
      return [];
    }
  });
  const offlineQueueRef = useRef<OfflineSaleQueueItem[]>(offlineQueue);
  offlineQueueRef.current = offlineQueue;

  const [offlineMutationQueue, setOfflineMutationQueue] = useState<OfflineMutationQueueItem[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(OFFLINE_MUTATIONS_KEY) || '[]');
      return normalizeLoadedOfflineMutations(raw);
    } catch {
      return [];
    }
  });
  const offlineMutationQueueRef = useRef<OfflineMutationQueueItem[]>(offlineMutationQueue);
  offlineMutationQueueRef.current = offlineMutationQueue;
  const syncingOfflineRef = useRef<boolean>(false);

  const [retryPolicy, setRetryPolicy] = useState<OfflineRetryPolicy>(() => loadRetryPolicy());
  const retryPolicyRef = useRef<OfflineRetryPolicy>(retryPolicy);
  retryPolicyRef.current = retryPolicy;

  const [receiptPrefs, setReceiptPrefs] = useState<ReceiptPrefs>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RECEIPT_PREFS_KEY) || '{}');
      return {...DEFAULT_RECEIPT_PREFS, ...saved};
    } catch {
      return DEFAULT_RECEIPT_PREFS;
    }
  });
  const receiptPrefsRef = useRef<ReceiptPrefs>(receiptPrefs);
  receiptPrefsRef.current = receiptPrefs;
  const [printerState, setPrinterState] = useState<ThermalPrinterState>(() =>
    getInitialThermalPrinterState(),
  );
  const thermalUnsubRef = useRef<(() => void) | null>(null);
  const ensureThermalSubscribed = useCallback((mod: ThermalPrinterModule) => {
    if (!thermalUnsubRef.current) {
      thermalUnsubRef.current = mod.thermalPrinter.subscribe(setPrinterState);
    }
  }, []);
  useEffect(() => {
    return () => {
      thermalUnsubRef.current?.();
      thermalUnsubRef.current = null;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => setDarkMode((prev) => !prev), []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, kind: ToastKind = 'success') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), {id, message, kind}]);
      window.setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast],
  );

  const askConfirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({
        ...options,
        resolve: (accepted) => {
          setConfirmState(null);
          resolve(accepted);
        },
      });
    });
  }, []);

  const hasFeature = useCallback(
    (key: string): boolean => {
      const role = String(user?.role || '').toUpperCase();
      const isOwner = role === 'ADMIN' && Boolean(user?.isLicenseOwner);
      if (isOwner) return true;
      if (!featureAccessReady) {
        return key === 'dashboard';
      }
      return featureAccess.includes(key);
    },
    [user, featureAccess, featureAccessReady],
  );

  const refreshFeatureAccess = useCallback(async () => {
    if (!apotekApi.isAuthenticated()) return;
    try {
      const mine = await apotekApi.call<MyFeatureAccessResponse>('getMyFeatureAccess');
      const nextFeatures = Array.isArray(mine?.features) ? mine.features : [];
      setFeatureAccess(nextFeatures);
      setFeatureAccessReady(true);
      featureAccessReadyRef.current = true;
      apotekApi.persistTabSession({features: nextFeatures});
    } catch {
      // Non-blocking fallback
    }
  }, []);

  const refreshProfileStatus = useCallback(async () => {
    if (!apotekApi.isAuthenticated()) return;
    try {
      const status = await apotekApi.call<ApotekProfileStatus>('getApotekProfileStatus');
      if (status) {
        setProfileComplete(status.complete !== false);
        setProfileMissing(Array.isArray(status.missing) ? status.missing : []);
        profileStatusLoadedRef.current = true;
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const refreshSidebarCounts = useCallback(async () => {
    if (!apotekApi.isAuthenticated()) return;
    try {
      const rows = await apotekApi.call<Array<{NoPesanan?: string; Status?: string}>>(
        'getPurchaseOrderOptions',
      );
      const uniqueDipesan = new Set(
        (Array.isArray(rows) ? rows : [])
          .filter((x) => String(x.Status || '').toUpperCase() === 'DIPESAN' && x.NoPesanan)
          .map((x) => String(x.NoPesanan)),
      );
      setPendingOrdersCount(uniqueDipesan.size);
    } catch {
      // Ignore role restriction if purchase options not needed
    }
  }, []);

  const saveReceiptPrefs = useCallback(
    (next: ReceiptPrefs) => {
      const stamped: ReceiptPrefs = {...DEFAULT_RECEIPT_PREFS, ...next, updatedAt: Date.now()};
      setReceiptPrefs(stamped);
      try {
        localStorage.setItem(RECEIPT_PREFS_KEY, JSON.stringify(stamped));
      } catch {
        // Ignore storage failures
      }
      const role = String(user?.role || '').toUpperCase();
      if (role === 'ADMIN' && isOnline && apotekApi.isAuthenticated()) {
        void apotekApi
          .call('saveConfig', {receiptPrefs: stamped})
          .catch(() => {});
      }
      showToast('Pengaturan tampilan & header/footer struk berhasil disimpan.');
    },
    [isOnline, showToast, user?.role],
  );

  const resetReceiptPrefs = useCallback(() => {
    const current = receiptPrefsRef.current;
    const resetValue: ReceiptPrefs = {
      ...DEFAULT_RECEIPT_PREFS,
      printerName: current.printerName,
      preferredTransport: current.preferredTransport,
      serialBaudRate: current.serialBaudRate,
      autoPrintThermal: current.autoPrintThermal,
      updatedAt: Date.now(),
    };
    saveReceiptPrefs(resetValue);
  }, [saveReceiptPrefs]);

  const connectThermalPrinter = useCallback(
    async (transport: 'bluetooth' | 'usb' | 'serial'): Promise<boolean> => {
      try {
        const mod = await loadThermalPrinterModule();
        ensureThermalSubscribed(mod);
        const res =
          transport === 'bluetooth'
            ? await mod.thermalPrinter.connectBluetooth()
            : transport === 'usb'
              ? await mod.thermalPrinter.connectUsb()
              : await mod.thermalPrinter.connectSerial(receiptPrefsRef.current.serialBaudRate || 9600);
        const updated: ReceiptPrefs = {
          ...receiptPrefsRef.current,
          preferredTransport: transport,
          printerName: res.deviceName,
        };
        setReceiptPrefs(updated);
        try {
          localStorage.setItem(RECEIPT_PREFS_KEY, JSON.stringify(updated));
        } catch {
          // Ignore storage failures
        }
        showToast(`Printer thermal terhubung: ${res.deviceName}`);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menghubungkan printer thermal.';
        showToast(msg, msg.includes('dibatalkan') ? 'info' : 'error');
        return false;
      }
    },
    [ensureThermalSubscribed, showToast],
  );

  const disconnectThermalPrinter = useCallback(async () => {
    if (!thermalPrinterModulePromise) return;
    const mod = await loadThermalPrinterModule();
    ensureThermalSubscribed(mod);
    await mod.thermalPrinter.disconnect();
    showToast('Koneksi printer thermal diputuskan.', 'info');
  }, [ensureThermalSubscribed, showToast]);

  const printReceiptThermal = useCallback(
    async (receipt: SaleReceipt, prefsOverride?: ReceiptPrefs): Promise<boolean> => {
      const effectivePrefs = prefsOverride || receiptPrefsRef.current;
      try {
        const mod = await loadThermalPrinterModule();
        ensureThermalSubscribed(mod);
        await mod.thermalPrinter.printReceipt(
          receipt,
          profile,
          effectivePrefs,
          user?.nama || user?.username || '',
        );
        showToast(`Struk ${receipt.noStruk || ''} dikirim ke printer thermal.`);
        return true;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal mencetak struk ke printer thermal.',
          'error',
        );
        return false;
      }
    },
    [ensureThermalSubscribed, profile, showToast, user?.nama, user?.username],
  );

  const testPrintThermal = useCallback(
    async (prefsOverride?: ReceiptPrefs): Promise<boolean> => {
      const mod = await loadThermalPrinterModule();
      ensureThermalSubscribed(mod);
      const sample = mod.buildSampleReceipt(user?.nama || user?.username || 'Kasir Apotek');
      return printReceiptThermal(sample, prefsOverride);
    },
    [ensureThermalSubscribed, printReceiptThermal, user?.nama, user?.username],
  );

  const persistOfflineQueue = useCallback(
    (next: OfflineSaleQueueItem[]): boolean => {
      try {
        localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
      } catch {
        // Do not silently drop transactions if storage quota is full
        showToast(
          'Penyimpanan lokal perangkat penuh! Transaksi offline gagal disimpan. Hapus riwayat antrean tersinkron terlebih dahulu.',
          'error',
        );
        return false;
      }
      offlineQueueRef.current = next;
      setOfflineQueue(next);
      return true;
    },
    [showToast],
  );

  const enqueueOfflineSale = useCallback(
    (item: OfflineSaleQueueItem): boolean => {
      const enriched: OfflineSaleQueueItem = {
        ...item,
        tenantScope: item.tenantScope || getOfflineTenantScope(user),
        userId: item.userId || String(user?.userId || user?.id || user?.username || ''),
        attempts: Number.isFinite(Number(item.attempts)) ? Number(item.attempts) : 0,
        maxAutoRetries: retryPolicyRef.current.maxAutoRetries,
      };
      const next = upsertOfflineQueueItem(offlineQueueRef.current, enriched);
      const saved = persistOfflineQueue(next);
      if (saved) {
        showToast('Transaksi disimpan aman lokal dalam antrean offline.', 'warning');
      }
      return saved;
    },
    [persistOfflineQueue, showToast, user],
  );

  const removeOfflineQueueItem = useCallback(
    (id: string) => {
      const next = offlineQueueRef.current.filter((x) => x.id !== id);
      if (persistOfflineQueue(next)) {
        showToast('Item antrean offline dihapus dari cache lokal.');
      }
    },
    [persistOfflineQueue, showToast],
  );

  const clearSyncedOfflineQueue = useCallback(() => {
    const remaining = offlineQueueRef.current.filter((x) => x.status !== 'SYNCED');
    if (persistOfflineQueue(remaining)) {
      showToast('Riwayat antrean offline yang sudah tersinkron dibersihkan.');
    }
  }, [persistOfflineQueue, showToast]);

  const persistOfflineMutations = useCallback(
    (next: OfflineMutationQueueItem[]): boolean => {
      try {
        localStorage.setItem(OFFLINE_MUTATIONS_KEY, JSON.stringify(next));
      } catch {
        showToast(
          'Penyimpanan lokal perangkat penuh! Antrean offline gagal disimpan. Bersihkan riwayat tersinkron terlebih dahulu.',
          'error',
        );
        return false;
      }
      offlineMutationQueueRef.current = next;
      setOfflineMutationQueue(next);
      return true;
    },
    [showToast],
  );

  const enqueueOfflineMutation = useCallback(
    (item: OfflineMutationQueueItem): boolean => {
      const enriched: OfflineMutationQueueItem = {
        ...item,
        tenantScope: item.tenantScope || getOfflineTenantScope(user),
        userId: item.userId || String(user?.userId || user?.id || user?.username || ''),
        attempts: Number.isFinite(Number(item.attempts)) ? Number(item.attempts) : 0,
        maxAutoRetries: retryPolicyRef.current.maxAutoRetries,
      };
      const next = upsertOfflineMutationItem(offlineMutationQueueRef.current, enriched);
      const saved = persistOfflineMutations(next);
      if (saved) {
        showToast(`${enriched.label} disimpan aman di antrean offline.`, 'warning');
      }
      return saved;
    },
    [persistOfflineMutations, showToast, user],
  );

  const removeOfflineMutationItem = useCallback(
    (id: string) => {
      const next = offlineMutationQueueRef.current.filter((x) => x.id !== id);
      if (persistOfflineMutations(next)) {
        showToast('Item antrean offline dihapus dari cache lokal.');
      }
    },
    [persistOfflineMutations, showToast],
  );

  const clearSyncedOfflineMutations = useCallback(() => {
    const remaining = offlineMutationQueueRef.current.filter((x) => x.status !== 'SYNCED');
    if (persistOfflineMutations(remaining)) {
      showToast('Riwayat antrean mutasi tersinkron dibersihkan.');
    }
  }, [persistOfflineMutations, showToast]);

  const refreshNotifications = useCallback(async () => {
    if (!apotekApi.isAuthenticated()) return;
    try {
      const res = await apotekApi.call<NotificationSummary>('getNotifications');
      if (res) {
        setNotifications({
          lowStock: Array.isArray(res.lowStock) ? res.lowStock : [],
          expired: Array.isArray(res.expired) ? res.expired : [],
          expiring: Array.isArray(res.expiring) ? res.expiring : [],
        });
      }
    } catch {
      // Non-blocking notification refresh
    }
  }, []);

  const applyBrandingData = useCallback(
    (branding: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null | undefined) => {
      if (!branding || typeof branding !== 'object') return;
      const {receiptPrefs: serverReceiptPrefs, ...apotekFields} = branding;
      setProfile((prev) => ({...prev, ...apotekFields}));
      if (serverReceiptPrefs && typeof serverReceiptPrefs === 'object') {
        const serverTs = Number(serverReceiptPrefs.updatedAt || 0);
        const localTs = Number(receiptPrefsRef.current.updatedAt || 0);
        if (serverTs > localTs) {
          setReceiptPrefs((prev) => {
            const merged: ReceiptPrefs = {
              ...DEFAULT_RECEIPT_PREFS,
              ...prev,
              ...serverReceiptPrefs,
              // Keep device-local printer hardware preferences intact
              printerName: prev.printerName,
              preferredTransport: prev.preferredTransport,
              serialBaudRate: prev.serialBaudRate,
              autoPrintThermal: prev.autoPrintThermal,
            };
            try {
              localStorage.setItem(RECEIPT_PREFS_KEY, JSON.stringify(merged));
            } catch {
              // Ignore storage failures
            }
            return merged;
          });
        }
      }
    },
    [],
  );

  const refreshBranding = useCallback(async () => {
    if (!apotekApi.isAuthenticated()) return;
    try {
      const branding = await apotekApi.call<
        ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}
      >('getApotekBranding');
      applyBrandingData(branding);
    } catch {
      // Non-blocking branding sync
    }
  }, [applyBrandingData]);

  const applyBootstrapPayload = useCallback((boot: BootstrapData) => {
    setData(boot);
    if (boot.dataRevision) {
      lastRevisionRef.current = JSON.stringify(boot.dataRevision);
      apotekApi.syncRevision(boot.dataRevision);
    }
    if (boot.user) setUser(boot.user);
    if (boot.apotek) setProfile((prev) => ({...prev, ...boot.apotek}));
  }, []);

  const applyLocalSaleUpdate = useCallback(
    (sale: Pick<SaleReceipt, 'stockChanges' | 'total' | 'dataRevision'>) => {
      const changes = Array.isArray(sale?.stockChanges) ? sale.stockChanges : [];
      if (changes.length > 0) {
        const deltaByProduct = new Map<string, number>();
        let totalDelta = 0;
        for (const ch of changes) {
          const pid = String(ch.ProdukID || '');
          const d = Number(ch.delta || 0);
          if (!pid || !Number.isFinite(d)) continue;
          deltaByProduct.set(pid, (deltaByProduct.get(pid) || 0) + d);
          totalDelta += d;
        }
        setData((prev) => {
          if (!prev) return prev;
          const nextProduk = (prev.master?.produk || []).map((p) => {
            const delta = deltaByProduct.get(String(p.ID));
            if (!delta) return p;
            return {...p, Stok: Math.max(0, Number(p.Stok ?? 0) + delta)};
          });
          const nextDashboard = prev.dashboard
            ? {
                ...prev.dashboard,
                defaultChart: null,
                cards: {
                  ...prev.dashboard.cards,
                  totalSales:
                    Number(prev.dashboard.cards.totalSales || 0) + Number(sale.total || 0),
                  totalProduk: Math.max(
                    0,
                    Number(prev.dashboard.cards.totalProduk || 0) + totalDelta,
                  ),
                },
              }
            : prev.dashboard;
          return {
            ...prev,
            master: {...prev.master, produk: nextProduk},
            dashboard: nextDashboard,
            dataRevision: sale.dataRevision || prev.dataRevision,
          };
        });
      }
      if (sale?.dataRevision) {
        lastRevisionRef.current = JSON.stringify(sale.dataRevision);
        apotekApi.syncRevision(sale.dataRevision);
      }
    },
    [],
  );

  const applyFastBundleToState = useCallback(
    (
      bundle: {
        user?: UserSession | null;
        features?: string[];
        profileComplete?: boolean;
        profileMissing?: string[];
        pendingOrdersCount?: number;
        notifications?: NotificationSummary;
        branding?: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null;
        dashboard?: DashboardPayload | null;
        settings?: BootstrapData['settings'];
        dataRevision?: Record<string, string | number>;
        master?: BootstrapData['master'];
      },
      fallbackUser?: UserSession | null,
    ) => {
      setData((prev) => {
        const nextUser = bundle.user || prev?.user || fallbackUser || undefined;
        const nextMaster = bundle.master ||
          prev?.master || {kategori: [], satuan: [], rak: [], supplier: [], produk: []};
        return {
          user: nextUser,
          apotek: prev?.apotek,
          master: nextMaster,
          dashboard: bundle.dashboard ?? prev?.dashboard ?? undefined,
          settings: bundle.settings || prev?.settings,
          dataRevision: bundle.dataRevision || prev?.dataRevision,
        };
      });
      if (bundle.dataRevision) {
        lastRevisionRef.current = JSON.stringify(bundle.dataRevision);
        apotekApi.syncRevision(bundle.dataRevision);
      }
      if (bundle.user) setUser(bundle.user);
      if (Array.isArray(bundle.features)) {
        setFeatureAccess(bundle.features);
        setFeatureAccessReady(true);
        featureAccessReadyRef.current = true;
        apotekApi.persistTabSession({features: bundle.features});
      }
      if (bundle.profileComplete !== undefined) {
        setProfileComplete(bundle.profileComplete !== false);
        setProfileMissing(Array.isArray(bundle.profileMissing) ? bundle.profileMissing : []);
        profileStatusLoadedRef.current = true;
      }
      if (typeof bundle.pendingOrdersCount === 'number') {
        setPendingOrdersCount(bundle.pendingOrdersCount);
      }
      const nextNotif: NotificationSummary = bundle.notifications
        ? {
            lowStock: Array.isArray(bundle.notifications.lowStock)
              ? bundle.notifications.lowStock
              : [],
            expired: Array.isArray(bundle.notifications.expired)
              ? bundle.notifications.expired
              : [],
            expiring: Array.isArray(bundle.notifications.expiring)
              ? bundle.notifications.expiring
              : [],
          }
        : notifications;
      if (bundle.notifications) {
        setNotifications(nextNotif);
      }
      if (bundle.branding) {
        applyBrandingData(bundle.branding);
      }
      const targetUser = bundle.user || fallbackUser || user;
      if (targetUser && bundle.dashboard?.cards) {
        saveDashboardSnapshot(targetUser, {
          dashboard: bundle.dashboard,
          notifications: nextNotif,
          pendingOrdersCount:
            typeof bundle.pendingOrdersCount === 'number'
              ? bundle.pendingOrdersCount
              : pendingOrdersCount,
          branding: bundle.branding || null,
          dataRevision: bundle.dataRevision,
        });
      }
    },
    [applyBrandingData, notifications, pendingOrdersCount, user],
  );

  const refreshBootstrap = useCallback(
    async (options?: {silent?: boolean; skipStatic?: boolean}) => {
      if (!apotekApi.isAuthenticated()) return;
      const gen = (bootstrapGenRef.current += 1);
      const showSpinner = !options?.silent || !dataRef.current;
      if (showSpinner) setIsBootstrapping(true);
      try {
        try {
          const fast = await apotekApi.call<
            BootstrapData & {
              features?: string[];
              profileComplete?: boolean;
              profileMissing?: string[];
              pendingOrdersCount?: number;
              notifications?: NotificationSummary;
              branding?: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null;
            }
          >('getDashboardFastBundle');
          if (gen !== bootstrapGenRef.current) return;
          if (fast && fast.dashboard) {
            applyFastBundleToState(fast);
            if (showSpinner) setIsBootstrapping(false);
            void apotekApi
              .call<{master?: BootstrapData['master']; dataRevision?: Record<string, string | number>}>(
                'getMasterHydrationBundle',
              )
              .then((m) => {
                if (gen !== bootstrapGenRef.current || !m?.master) return;
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        master: m.master!,
                        dataRevision: m.dataRevision || prev.dataRevision,
                      }
                    : prev,
                );
              })
              .catch(() => {});
            return;
          }
        } catch {
          // Fallback ke endpoint bootstrap lama
        }

        const boot = await apotekApi.call<BootstrapData>('bootstrap');
        if (gen !== bootstrapGenRef.current) return;
        applyBootstrapPayload(boot);
        if (boot.user && boot.dashboard?.cards) {
          saveDashboardSnapshot(boot.user, {
            dashboard: boot.dashboard,
            notifications,
            pendingOrdersCount,
            dataRevision: boot.dataRevision,
          });
        }
        void refreshNotifications();
        void refreshSidebarCounts();
        if (!options?.skipStatic) {
          void refreshBranding();
          void refreshFeatureAccess();
          if (!profileStatusLoadedRef.current) {
            void refreshProfileStatus();
          }
        }
      } finally {
        if (showSpinner) setIsBootstrapping(false);
      }
    },
    [
      applyBootstrapPayload,
      applyFastBundleToState,
      notifications,
      pendingOrdersCount,
      refreshNotifications,
      refreshBranding,
      refreshSidebarCounts,
      refreshFeatureAccess,
      refreshProfileStatus,
    ],
  );

  const runProgressiveBootstrap = useCallback(
    async (options?: {
      hasInitialDashboard?: boolean;
      revisionFresh?: boolean;
      needsBrandingRefresh?: boolean;
      loginUser?: UserSession | null;
    }) => {
      if (!apotekApi.isAuthenticated()) return;
      const gen = (bootstrapGenRef.current += 1);
      const hasSnap = Boolean(options?.hasInitialDashboard);
      if (hasSnap) {
        setIsBootstrapping(false);
        setIsDashboardSyncing(true);
      } else {
        setIsBootstrapping(true);
        setIsDashboardSyncing(true);
      }

      const hydrateMasterInBackground = async () => {
        try {
          const m = await apotekApi.call<{
            master?: BootstrapData['master'];
            dataRevision?: Record<string, string | number>;
          }>('getMasterHydrationBundle');
          if (gen !== bootstrapGenRef.current) return true;
          if (m && m.master) {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    master: m.master!,
                    dataRevision: m.dataRevision || prev.dataRevision,
                  }
                : prev,
            );
            const activeUser = options?.loginUser || user;
            const roleUpper = String(activeUser?.role || '').toUpperCase();
            const isOwnerUser = roleUpper === 'ADMIN' && Boolean(activeUser?.isLicenseOwner);
            const canUseKasir = isOwnerUser || featureAccessRef.current.includes('kasir');
            if (canUseKasir && activeUser) {
              const masterProducts = m.master.produk || [];
              window.setTimeout(() => {
                if (gen !== bootstrapGenRef.current) return;
                void import('../services/kasirSearchIndex')
                  .then((kasirIdx) => {
                    if (gen !== bootstrapGenRef.current) return;
                    const kScope = kasirIdx.buildKasirScope(activeUser);
                    const kRev = kasirIdx.buildKasirRevisionToken(m.dataRevision);
                    if (!kScope) return;
                    return kasirIdx
                      .prefetchInventoryBatches(kScope, kRev)
                      .then((batches) => {
                        if (gen !== bootstrapGenRef.current) return;
                        kasirIdx.saveKasirSnapshot(kScope, {
                          products: masterProducts,
                          batches,
                          dataRevision: m.dataRevision,
                        });
                      })
                      .catch(() => {
                        kasirIdx.saveKasirSnapshot(kScope, {
                          products: masterProducts,
                          batches: [],
                          dataRevision: m.dataRevision,
                        });
                      });
                  })
                  .catch(() => {});
              }, 300);
            }
            return true;
          }
        } catch {
          // Fallback handled below if needed
        }
        return false;
      };

      try {
        // Jalur 0ms: bila snapshot lokal memiliki revisi sama persis dengan login,
        // cukup hidrasi data master di latar belakang tanpa menunggu Dashboard ulang.
        if (options?.hasInitialDashboard && options?.revisionFresh) {
          const masterOk = await hydrateMasterInBackground();
          if (gen !== bootstrapGenRef.current) return;
          if (options.needsBrandingRefresh) {
            void refreshBranding();
          }
          if (masterOk) return;
        }

        // Jalur Prioritas Dashboard: muat payload ringan khusus Dashboard + defaultChart terlebih dahulu (~5-15 KB)
        try {
          const fast = await apotekApi.call<
            BootstrapData & {
              features?: string[];
              profileComplete?: boolean;
              profileMissing?: string[];
              pendingOrdersCount?: number;
              notifications?: NotificationSummary;
              branding?: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null;
            }
          >('getDashboardFastBundle');
          if (gen !== bootstrapGenRef.current) return;
          if (fast && fast.user && fast.dashboard) {
            applyFastBundleToState(fast, options?.loginUser);
            setIsBootstrapping(false);
            setIsDashboardSyncing(false);
            void hydrateMasterInBackground().then((ok) => {
              if (!ok && gen === bootstrapGenRef.current) {
                // Fallback jika getMasterHydrationBundle belum tersedia
                void apotekApi
                  .call<BootstrapData>('bootstrapStartupBundle')
                  .then((bundle) => {
                    if (gen === bootstrapGenRef.current && bundle?.master) {
                      setData((prev) => (prev ? {...prev, master: bundle.master} : prev));
                    }
                  })
                  .catch(() => {});
              }
            });
            return;
          }
        } catch (err) {
          if (isAuthSessionError(err)) {
            throw err;
          }
          // Fallback ke bootstrapStartupBundle bila deployment Apps Script belum diperbarui
        }

        if (gen !== bootstrapGenRef.current) return;

        // Jalur fallback 1: 1 permintaan terpadu untuk master, dashboard, notifikasi, branding, dan RBAC
        try {
          const bundle = await apotekApi.call<
            BootstrapData & {
              features?: string[];
              profileComplete?: boolean;
              profileMissing?: string[];
              pendingOrdersCount?: number;
              notifications?: NotificationSummary;
              branding?: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null;
            }
          >('bootstrapStartupBundle');
          if (gen !== bootstrapGenRef.current) return;
          if (bundle && bundle.user) {
            applyFastBundleToState(bundle, options?.loginUser);
            return;
          }
        } catch (err) {
          if (isAuthSessionError(err)) {
            throw err;
          }
          // Fallback ke alur bertahap lama bila deployment Apps Script belum diperbarui
        }

        if (gen !== bootstrapGenRef.current) return;

        let shell: BootstrapData | null = null;
        try {
          shell = await apotekApi.call<BootstrapData>('bootstrapShell');
        } catch {
          shell = null;
        }

        if (gen !== bootstrapGenRef.current) return;

        if (!shell || !shell.user) {
          const fullBoot = await apotekApi.call<BootstrapData>('bootstrap');
          if (gen !== bootstrapGenRef.current) return;
          applyBootstrapPayload(fullBoot);
          if (fullBoot.user && fullBoot.dashboard?.cards) {
            saveDashboardSnapshot(fullBoot.user, {
              dashboard: fullBoot.dashboard,
              notifications,
              pendingOrdersCount,
              dataRevision: fullBoot.dataRevision,
            });
          }
          void refreshNotifications();
          void refreshFeatureAccess();
          void refreshProfileStatus();
          void refreshSidebarCounts();
          return;
        }

        applyBootstrapPayload(shell);
        // Unblock initial workspace render immediately after lightweight shell resolves
        setIsBootstrapping(false);

        const activeOnly = <T extends {Status?: string}>(rows: T[] | undefined): T[] =>
          (Array.isArray(rows) ? rows : []).filter(
            (r) => String(r?.Status || 'AKTIF').toUpperCase() === 'AKTIF',
          );

        const hydrateChunk = async <T,>(
          promise: Promise<T>,
          onData: (value: T) => void,
        ): Promise<boolean> => {
          try {
            const val = await promise;
            if (gen !== bootstrapGenRef.current) return true;
            onData(val);
            return true;
          } catch {
            return false;
          }
        };

        void (async () => {
          let latestDash: DashboardPayload | null = null;
          const coreResults = await Promise.all([
            hydrateChunk(apotekApi.call<DashboardPayload>('getDashboard'), (dashboard) => {
              latestDash = dashboard;
              setData((prev) => (prev ? {...prev, dashboard} : prev));
            }),
            hydrateChunk(
              apotekApi.call<MasterItem[]>('getBootstrapMaster', 'kategori'),
              (rows) => {
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        master: {...prev.master, kategori: activeOnly(rows)},
                      }
                    : prev,
                );
              },
            ),
            hydrateChunk(
              apotekApi.call<MasterItem[]>('getBootstrapMaster', 'satuan'),
              (rows) => {
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        master: {...prev.master, satuan: activeOnly(rows)},
                      }
                    : prev,
                );
              },
            ),
            hydrateChunk(apotekApi.call<MasterItem[]>('getBootstrapMaster', 'rak'), (rows) => {
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      master: {...prev.master, rak: activeOnly(rows)},
                    }
                  : prev,
              );
            }),
            hydrateChunk(
              apotekApi.call<Supplier[]>('getBootstrapMaster', 'supplier'),
              (rows) => {
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        master: {...prev.master, supplier: activeOnly(rows)},
                      }
                    : prev,
                );
              },
            ),
            hydrateChunk(apotekApi.call<Product[]>('getBootstrapProducts'), (produk) => {
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      master: {...prev.master, produk: Array.isArray(produk) ? produk : []},
                    }
                  : prev,
              );
            }),
            refreshNotifications().then(() => true),
            refreshBranding().then(() => true),
            refreshFeatureAccess().then(() => true),
            refreshProfileStatus().then(() => true),
            refreshSidebarCounts().then(() => true),
          ]);

          if (gen === bootstrapGenRef.current && latestDash && options?.loginUser) {
            saveDashboardSnapshot(options.loginUser, {
              dashboard: latestDash,
              notifications,
              pendingOrdersCount,
              dataRevision: shell?.dataRevision,
            });
          }

          // Fallback to full bootstrap only if all core progressive data endpoints failed
          if (gen === bootstrapGenRef.current && coreResults.slice(0, 6).every((ok) => !ok)) {
            try {
              const fullBoot = await apotekApi.call<BootstrapData>('bootstrap');
              if (gen === bootstrapGenRef.current) {
                applyBootstrapPayload(fullBoot);
              }
            } catch {
              // Non-blocking fallback
            }
          }
        })();
      } finally {
        if (gen === bootstrapGenRef.current) {
          setIsBootstrapping(false);
          setIsDashboardSyncing(false);
        }
      }
    },
    [
      applyBootstrapPayload,
      applyFastBundleToState,
      notifications,
      pendingOrdersCount,
      refreshNotifications,
      refreshBranding,
      refreshFeatureAccess,
      refreshProfileStatus,
      refreshSidebarCounts,
    ],
  );

  const syncOfflineQueue = useCallback(
    async (
      includeFailed = false,
      targetIds?: {saleIds?: string[]; mutationIds?: string[]},
    ) => {
      if (syncingOfflineRef.current || !isOnline || !apotekApi.isAuthenticated()) return;
      const activeUser = user || apotekApi.getUser();
      const nowMs = Date.now();
      const saleFilterSet = targetIds?.saleIds ? new Set(targetIds.saleIds) : null;
      const mutFilterSet = targetIds?.mutationIds ? new Set(targetIds.mutationIds) : null;

      const saleTargetIds = offlineQueueRef.current
        .filter((x) => {
          if (saleFilterSet && !saleFilterSet.has(x.id)) return false;
          if (!isQueueItemForCurrentTenant(x, activeUser)) return false;
          if (includeFailed) {
            return x.status === 'PENDING' || x.status === 'FAILED' || x.status === 'CONFLICT';
          }
          return isItemEligibleForAutoSync(x, nowMs);
        })
        .map((x) => x.id);

      const mutTargetIds = offlineMutationQueueRef.current
        .filter((x) => {
          if (mutFilterSet && !mutFilterSet.has(x.id)) return false;
          if (!isQueueItemForCurrentTenant(x, activeUser)) return false;
          if (includeFailed) {
            return x.status === 'PENDING' || x.status === 'FAILED' || x.status === 'CONFLICT';
          }
          return isItemEligibleForAutoSync(x, nowMs);
        })
        .map((x) => x.id);

      if (!saleTargetIds.length && !mutTargetIds.length) return;

      syncingOfflineRef.current = true;
      setIsSyncingOffline(true);
      let successCount = 0;
      let failCount = 0;
      let conflictCount = 0;
      let retryScheduledCount = 0;
      let connectivityLost = false;

      try {
        for (const id of saleTargetIds) {
          const item = offlineQueueRef.current.find((x) => x.id === id);
          if (!item) continue;
          if (
            item.status !== 'PENDING' &&
            !(includeFailed && (item.status === 'FAILED' || item.status === 'CONFLICT'))
          ) {
            continue;
          }
          if (!isQueueItemForCurrentTenant(item, activeUser)) continue;

          const nowIso = new Date().toISOString();
          const activePolicy = retryPolicyRef.current;
          const nextAttempts = Number(item.attempts || 0) + 1;
          const maxAuto = activePolicy.maxAutoRetries;
          const syncingState = patchOfflineQueueItem(offlineQueueRef.current, id, {
            status: 'SYNCING',
            error: '',
            conflictType: undefined,
            conflictReason: undefined,
            nextRetryAt: undefined,
            lastAttemptAt: nowIso,
            attempts: nextAttempts,
            maxAutoRetries: maxAuto,
          });
          offlineQueueRef.current = syncingState;
          setOfflineQueue(syncingState);

          try {
            await apotekApi.call('saveSale', item.payload);
            const afterSuccess = patchOfflineQueueItem(offlineQueueRef.current, id, {
              status: 'SYNCED',
              error: '',
              conflictType: undefined,
              conflictReason: undefined,
              nextRetryAt: undefined,
              lastAttemptAt: new Date().toISOString(),
              attempts: nextAttempts,
            });
            persistOfflineQueue(afterSuccess);
            successCount += 1;
          } catch (err) {
            const classified = classifySyncError(err);
            if (classified.outcome === 'retry_offline') {
              const afterErr = patchOfflineQueueItem(offlineQueueRef.current, id, {
                status: 'PENDING',
                error: classified.message,
                nextRetryAt: undefined,
                lastAttemptAt: new Date().toISOString(),
                attempts: nextAttempts,
              });
              persistOfflineQueue(afterErr);
              connectivityLost = true;
              break;
            }
            if (
              classified.outcome === 'retry_backoff' &&
              activePolicy.autoRetryEnabled &&
              nextAttempts < maxAuto
            ) {
              const delayMs = getAutoRetryDelayMs(nextAttempts, activePolicy);
              const afterErr = patchOfflineQueueItem(offlineQueueRef.current, id, {
                status: 'PENDING',
                error: `${classified.message} (Coba ulang otomatis ${nextAttempts}/${maxAuto})`,
                nextRetryAt: new Date(Date.now() + delayMs).toISOString(),
                lastAttemptAt: new Date().toISOString(),
                attempts: nextAttempts,
              });
              persistOfflineQueue(afterErr);
              retryScheduledCount += 1;
            } else if (classified.outcome === 'conflict') {
              const afterErr = patchOfflineQueueItem(offlineQueueRef.current, id, {
                status: 'CONFLICT',
                conflictType: classified.conflictType,
                conflictReason: classified.conflictReason,
                error: classified.message,
                nextRetryAt: undefined,
                lastAttemptAt: new Date().toISOString(),
                attempts: nextAttempts,
              });
              persistOfflineQueue(afterErr);
              conflictCount += 1;
            } else {
              const afterErr = patchOfflineQueueItem(offlineQueueRef.current, id, {
                status: 'FAILED',
                error: classified.message,
                nextRetryAt: undefined,
                lastAttemptAt: new Date().toISOString(),
                attempts: nextAttempts,
              });
              persistOfflineQueue(afterErr);
              failCount += 1;
            }
          }
        }

        if (!connectivityLost) {
          for (const id of mutTargetIds) {
            const item = offlineMutationQueueRef.current.find((x) => x.id === id);
            if (!item) continue;
            if (
              item.status !== 'PENDING' &&
              !(includeFailed && (item.status === 'FAILED' || item.status === 'CONFLICT'))
            ) {
              continue;
            }
            if (!isQueueItemForCurrentTenant(item, activeUser)) continue;

            const nowIso = new Date().toISOString();
            const activePolicy = retryPolicyRef.current;
            const nextAttempts = Number(item.attempts || 0) + 1;
            const maxAuto = activePolicy.maxAutoRetries;
            const syncingState = patchOfflineMutationItem(offlineMutationQueueRef.current, id, {
              status: 'SYNCING',
              error: '',
              conflictType: undefined,
              conflictReason: undefined,
              nextRetryAt: undefined,
              lastAttemptAt: nowIso,
              attempts: nextAttempts,
              maxAutoRetries: maxAuto,
            });
            offlineMutationQueueRef.current = syncingState;
            setOfflineMutationQueue(syncingState);

            try {
              await apotekApi.call(item.method, item.payload);
              const afterSuccess = patchOfflineMutationItem(offlineMutationQueueRef.current, id, {
                status: 'SYNCED',
                error: '',
                conflictType: undefined,
                conflictReason: undefined,
                nextRetryAt: undefined,
                lastAttemptAt: new Date().toISOString(),
                attempts: nextAttempts,
              });
              persistOfflineMutations(afterSuccess);
              successCount += 1;
            } catch (err) {
              const classified = classifySyncError(err);
              if (classified.outcome === 'retry_offline') {
                const afterErr = patchOfflineMutationItem(offlineMutationQueueRef.current, id, {
                  status: 'PENDING',
                  error: classified.message,
                  nextRetryAt: undefined,
                  lastAttemptAt: new Date().toISOString(),
                  attempts: nextAttempts,
                });
                persistOfflineMutations(afterErr);
                break;
              }
              if (
                classified.outcome === 'retry_backoff' &&
                activePolicy.autoRetryEnabled &&
                nextAttempts < maxAuto
              ) {
                const delayMs = getAutoRetryDelayMs(nextAttempts, activePolicy);
                const afterErr = patchOfflineMutationItem(offlineMutationQueueRef.current, id, {
                  status: 'PENDING',
                  error: `${classified.message} (Coba ulang otomatis ${nextAttempts}/${maxAuto})`,
                  nextRetryAt: new Date(Date.now() + delayMs).toISOString(),
                  lastAttemptAt: new Date().toISOString(),
                  attempts: nextAttempts,
                });
                persistOfflineMutations(afterErr);
                retryScheduledCount += 1;
              } else if (classified.outcome === 'conflict') {
                const afterErr = patchOfflineMutationItem(offlineMutationQueueRef.current, id, {
                  status: 'CONFLICT',
                  conflictType: classified.conflictType,
                  conflictReason: classified.conflictReason,
                  error: classified.message,
                  nextRetryAt: undefined,
                  lastAttemptAt: new Date().toISOString(),
                  attempts: nextAttempts,
                });
                persistOfflineMutations(afterErr);
                conflictCount += 1;
              } else {
                const afterErr = patchOfflineMutationItem(offlineMutationQueueRef.current, id, {
                  status: 'FAILED',
                  error: classified.message,
                  nextRetryAt: undefined,
                  lastAttemptAt: new Date().toISOString(),
                  attempts: nextAttempts,
                });
                persistOfflineMutations(afterErr);
                failCount += 1;
              }
            }
          }
        }

        if (successCount > 0) {
          await refreshBootstrap({silent: true, skipStatic: true});
          void refreshSidebarCounts();
        }
        if (successCount > 0 || failCount > 0 || conflictCount > 0) {
          const parts = [`${successCount} berhasil`];
          if (conflictCount) parts.push(`${conflictCount} konflik`);
          if (failCount) parts.push(`${failCount} gagal`);
          if (retryScheduledCount) parts.push(`${retryScheduledCount} dijadwalkan ulang`);
          showToast(
            `Sinkronisasi offline selesai: ${parts.join(', ')}.`,
            conflictCount > 0 || failCount > 0 ? 'warning' : 'success',
          );
        }
      } finally {
        syncingOfflineRef.current = false;
        setIsSyncingOffline(false);
      }
    },
    [
      isOnline,
      persistOfflineQueue,
      persistOfflineMutations,
      refreshBootstrap,
      refreshSidebarCounts,
      showToast,
      user,
    ],
  );

  const retryOfflineItems = useCallback(
    async (
      targets: Array<{source: 'sale' | 'mutation'; id: string}>,
      regenerateIdempotencyKey = false,
    ) => {
      if (!targets.length) return;
      const saleIds = new Set(targets.filter((t) => t.source === 'sale').map((t) => t.id));
      const mutIds = new Set(targets.filter((t) => t.source === 'mutation').map((t) => t.id));

      if (saleIds.size > 0) {
        const nextSales = offlineQueueRef.current.map((item) => {
          if (!saleIds.has(item.id)) return item;
          const nextPayload = regenerateIdempotencyKey
            ? {...item.payload, idempotencyKey: createOfflineIdempotencyKey('KSR', item.id.slice(0, 8))}
            : item.payload;
          return {
            ...item,
            status: 'PENDING' as const,
            error: '',
            conflictType: undefined,
            conflictReason: undefined,
            nextRetryAt: undefined,
            attempts: regenerateIdempotencyKey ? 0 : item.attempts,
            payload: nextPayload,
          };
        });
        persistOfflineQueue(nextSales);
      }

      if (mutIds.size > 0) {
        const nextMuts = offlineMutationQueueRef.current.map((item) => {
          if (!mutIds.has(item.id)) return item;
          const prefix =
            item.kind === 'stockOpname'
              ? 'OPN'
              : item.kind === 'saleReturn'
                ? 'RJ'
                : item.kind === 'purchase'
                  ? 'PB'
                  : 'RB';
          const nextPayload = regenerateIdempotencyKey
            ? {...item.payload, idempotencyKey: createOfflineIdempotencyKey(prefix, item.id.slice(0, 8))}
            : item.payload;
          return {
            ...item,
            status: 'PENDING' as const,
            error: '',
            conflictType: undefined,
            conflictReason: undefined,
            nextRetryAt: undefined,
            attempts: regenerateIdempotencyKey ? 0 : item.attempts,
            payload: nextPayload,
          };
        });
        persistOfflineMutations(nextMuts);
      }

      if (isOnline && apotekApi.isAuthenticated()) {
        await syncOfflineQueue(true, {
          saleIds: Array.from(saleIds),
          mutationIds: Array.from(mutIds),
        });
      } else {
        showToast(
          `${targets.length} item dijadwalkan untuk dikirim saat perangkat kembali online.`,
          'info',
        );
      }
    },
    [isOnline, persistOfflineMutations, persistOfflineQueue, showToast, syncOfflineQueue],
  );

  const markOfflineItemsResolved = useCallback(
    (targets: Array<{source: 'sale' | 'mutation'; id: string}>) => {
      if (!targets.length) return;
      const saleIds = new Set(targets.filter((t) => t.source === 'sale').map((t) => t.id));
      const mutIds = new Set(targets.filter((t) => t.source === 'mutation').map((t) => t.id));
      const nowIso = new Date().toISOString();

      if (saleIds.size > 0) {
        persistOfflineQueue(
          offlineQueueRef.current.map((item) =>
            saleIds.has(item.id)
              ? {
                  ...item,
                  status: 'SYNCED',
                  error: 'Ditandai selesai (sudah tercatat di server).',
                  conflictType: undefined,
                  conflictReason: undefined,
                  nextRetryAt: undefined,
                  lastAttemptAt: nowIso,
                }
              : item,
          ),
        );
      }
      if (mutIds.size > 0) {
        persistOfflineMutations(
          offlineMutationQueueRef.current.map((item) =>
            mutIds.has(item.id)
              ? {
                  ...item,
                  status: 'SYNCED',
                  error: 'Ditandai selesai (sudah tercatat di server).',
                  conflictType: undefined,
                  conflictReason: undefined,
                  nextRetryAt: undefined,
                  lastAttemptAt: nowIso,
                }
              : item,
          ),
        );
      }
      showToast(`${targets.length} item ditandai selesai.`, 'success');
    },
    [persistOfflineMutations, persistOfflineQueue, showToast],
  );

  const removeOfflineItemsBatch = useCallback(
    (targets: Array<{source: 'sale' | 'mutation'; id: string}>) => {
      if (!targets.length) return;
      const saleIds = new Set(targets.filter((t) => t.source === 'sale').map((t) => t.id));
      const mutIds = new Set(targets.filter((t) => t.source === 'mutation').map((t) => t.id));
      if (saleIds.size > 0) {
        persistOfflineQueue(offlineQueueRef.current.filter((item) => !saleIds.has(item.id)));
      }
      if (mutIds.size > 0) {
        persistOfflineMutations(offlineMutationQueueRef.current.filter((item) => !mutIds.has(item.id)));
      }
      showToast(`${targets.length} item dihapus dari antrean offline.`, 'info');
    },
    [persistOfflineMutations, persistOfflineQueue, showToast],
  );

  const updateRetryPolicy = useCallback(
    (patch: Partial<OfflineRetryPolicy>) => {
      const saved = saveRetryPolicy({...retryPolicyRef.current, ...patch});
      retryPolicyRef.current = saved;
      setRetryPolicy(saved);
      // Sync maxAutoRetries display on pending items so queue reflects updated policy immediately
      const nextSales = offlineQueueRef.current.map((item) =>
        item.status === 'PENDING' || item.status === 'FAILED' || item.status === 'CONFLICT'
          ? {...item, maxAutoRetries: saved.maxAutoRetries}
          : item,
      );
      if (nextSales.length > 0) persistOfflineQueue(nextSales);
      const nextMuts = offlineMutationQueueRef.current.map((item) =>
        item.status === 'PENDING' || item.status === 'FAILED' || item.status === 'CONFLICT'
          ? {...item, maxAutoRetries: saved.maxAutoRetries}
          : item,
      );
      if (nextMuts.length > 0) persistOfflineMutations(nextMuts);
      showToast('Kebijakan retry & backoff berhasil diperbarui.', 'success');
    },
    [persistOfflineMutations, persistOfflineQueue, showToast],
  );

  const resetRetryPolicy = useCallback(() => {
    const saved = saveRetryPolicy(DEFAULT_OFFLINE_RETRY_POLICY);
    retryPolicyRef.current = saved;
    setRetryPolicy(saved);
    showToast('Kebijakan retry dikembalikan ke pengaturan default.', 'info');
  }, [showToast]);

  const updateOfflineItemPayload = useCallback(
    async (
      target: {source: 'sale' | 'mutation'; id: string},
      nextPayload: Record<string, unknown>,
      options?: {regenerateIdempotencyKey?: boolean; retryNow?: boolean},
    ) => {
      const regen = Boolean(options?.regenerateIdempotencyKey);
      const maxAuto = retryPolicyRef.current.maxAutoRetries;
      if (target.source === 'sale') {
        const nextSales = offlineQueueRef.current.map((item) => {
          if (item.id !== target.id) return item;
          const patchedPayload = regen
            ? {...nextPayload, idempotencyKey: createOfflineIdempotencyKey('KSR', item.id.slice(0, 8))}
            : nextPayload;
          return {
            ...item,
            payload: patchedPayload,
            status: 'PENDING' as const,
            error: '',
            conflictType: undefined,
            conflictReason: undefined,
            nextRetryAt: undefined,
            attempts: regen ? 0 : item.attempts,
            maxAutoRetries: maxAuto,
          };
        });
        persistOfflineQueue(nextSales);
      } else {
        const nextMuts = offlineMutationQueueRef.current.map((item) => {
          if (item.id !== target.id) return item;
          const prefix =
            item.kind === 'stockOpname'
              ? 'OPN'
              : item.kind === 'saleReturn'
                ? 'RJ'
                : item.kind === 'purchase'
                  ? 'PB'
                  : 'RB';
          const patchedPayload = regen
            ? {...nextPayload, idempotencyKey: createOfflineIdempotencyKey(prefix, item.id.slice(0, 8))}
            : nextPayload;
          return {
            ...item,
            payload: patchedPayload,
            summary: buildQueueItemSummary(item.kind, patchedPayload),
            status: 'PENDING' as const,
            error: '',
            conflictType: undefined,
            conflictReason: undefined,
            nextRetryAt: undefined,
            attempts: regen ? 0 : item.attempts,
            maxAutoRetries: maxAuto,
          };
        });
        persistOfflineMutations(nextMuts);
      }

      if (options?.retryNow && isOnline && apotekApi.isAuthenticated()) {
        await syncOfflineQueue(true, {
          saleIds: target.source === 'sale' ? [target.id] : [],
          mutationIds: target.source === 'mutation' ? [target.id] : [],
        });
      } else {
        showToast('Perubahan payload disimpan ke antrean offline.', 'success');
      }
    },
    [isOnline, persistOfflineMutations, persistOfflineQueue, showToast, syncOfflineQueue],
  );

  const resolveOfflineConflictPair = useCallback(
    async (options: {
      keepTarget: {source: 'sale' | 'mutation'; id: string};
      removeTargets: Array<{source: 'sale' | 'mutation'; id: string}>;
      mergedPayload?: Record<string, unknown>;
      regenerateIdempotencyKey?: boolean;
      retryNow?: boolean;
    }) => {
      const {keepTarget, removeTargets, mergedPayload, regenerateIdempotencyKey, retryNow} = options;
      const rmSales = new Set(removeTargets.filter((t) => t.source === 'sale').map((t) => t.id));
      const rmMuts = new Set(removeTargets.filter((t) => t.source === 'mutation').map((t) => t.id));
      // Never delete the record we chose to keep
      if (keepTarget.source === 'sale') rmSales.delete(keepTarget.id);
      else rmMuts.delete(keepTarget.id);

      const regen = Boolean(regenerateIdempotencyKey);
      const maxAuto = retryPolicyRef.current.maxAutoRetries;

      const updatedSales = offlineQueueRef.current
        .filter((item) => !rmSales.has(item.id))
        .map((item) => {
          if (keepTarget.source !== 'sale' || item.id !== keepTarget.id) return item;
          const basePayload = mergedPayload ?? item.payload;
          const patchedPayload = regen
            ? {...basePayload, idempotencyKey: createOfflineIdempotencyKey('KSR', item.id.slice(0, 8))}
            : basePayload;
          return {
            ...item,
            payload: patchedPayload,
            status: 'PENDING' as const,
            error: '',
            conflictType: undefined,
            conflictReason: undefined,
            nextRetryAt: undefined,
            attempts: regen ? 0 : item.attempts,
            maxAutoRetries: maxAuto,
          };
        });
      persistOfflineQueue(updatedSales);

      const updatedMuts = offlineMutationQueueRef.current
        .filter((item) => !rmMuts.has(item.id))
        .map((item) => {
          if (keepTarget.source !== 'mutation' || item.id !== keepTarget.id) return item;
          const basePayload = mergedPayload ?? item.payload;
          const prefix =
            item.kind === 'stockOpname'
              ? 'OPN'
              : item.kind === 'saleReturn'
                ? 'RJ'
                : item.kind === 'purchase'
                  ? 'PB'
                  : 'RB';
          const patchedPayload = regen
            ? {...basePayload, idempotencyKey: createOfflineIdempotencyKey(prefix, item.id.slice(0, 8))}
            : basePayload;
          return {
            ...item,
            payload: patchedPayload,
            summary: buildQueueItemSummary(item.kind, patchedPayload),
            status: 'PENDING' as const,
            error: '',
            conflictType: undefined,
            conflictReason: undefined,
            nextRetryAt: undefined,
            attempts: regen ? 0 : item.attempts,
            maxAutoRetries: maxAuto,
          };
        });
      persistOfflineMutations(updatedMuts);

      if (retryNow && isOnline && apotekApi.isAuthenticated()) {
        await syncOfflineQueue(true, {
          saleIds: keepTarget.source === 'sale' ? [keepTarget.id] : [],
          mutationIds: keepTarget.source === 'mutation' ? [keepTarget.id] : [],
        });
      } else {
        showToast(
          `Konflik selesai: data terpilih dipertahankan${rmSales.size + rmMuts.size > 0 ? ` dan ${rmSales.size + rmMuts.size} duplikat dihapus` : ''}.`,
          'success',
        );
      }
    },
    [isOnline, persistOfflineMutations, persistOfflineQueue, showToast, syncOfflineQueue],
  );

  useEffect(() => {
    if (!isOnline || !isAuthenticated || !retryPolicy.autoRetryEnabled) return;
    const activeUser = user || apotekApi.getUser();
    const nowMs = Date.now();
    const allPending = [
      ...offlineQueue.filter((x) => x.status === 'PENDING' && isQueueItemForCurrentTenant(x, activeUser)),
      ...offlineMutationQueue.filter(
        (x) => x.status === 'PENDING' && isQueueItemForCurrentTenant(x, activeUser),
      ),
    ];
    if (!allPending.length) return;

    if (allPending.some((x) => isItemEligibleForAutoSync(x, nowMs))) {
      void syncOfflineQueue(false);
      return;
    }

    const nextTimestamp = allPending
      .map((x) => (x.nextRetryAt ? Date.parse(x.nextRetryAt) : Number.POSITIVE_INFINITY))
      .filter((t) => Number.isFinite(t) && t > nowMs)
      .sort((a, b) => a - b)[0];

    if (!nextTimestamp) return;
    const maxCap = Math.max(180_000, retryPolicy.maxDelayMs + 10_000);
    const waitMs = Math.max(500, Math.min(nextTimestamp - nowMs + 100, maxCap));
    const timer = window.setTimeout(() => {
      void syncOfflineQueue(false);
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [
    isOnline,
    isAuthenticated,
    offlineQueue,
    offlineMutationQueue,
    retryPolicy.autoRetryEnabled,
    retryPolicy.maxDelayMs,
    syncOfflineQueue,
    user,
  ]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && apotekApi.isAuthenticated()) {
        void syncOfflineQueue(false);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [syncOfflineQueue]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const auth = await apotekApi.login(email, password, {includeFastBundle: true});
      if (Array.isArray(auth.features)) {
        setFeatureAccess(auth.features);
        setFeatureAccessReady(true);
        featureAccessReadyRef.current = true;
      } else {
        setFeatureAccess([]);
        setFeatureAccessReady(false);
        featureAccessReadyRef.current = false;
      }
      profileStatusLoadedRef.current = auth.profileComplete !== undefined;

      const loginHasDashboard = Boolean(auth.dashboard?.cards);
      const loginHasMaster = Boolean(auth.master && Array.isArray(auth.master.produk));
      const snapshot = !loginHasDashboard && auth.user ? loadDashboardSnapshot(auth.user) : null;
      const snapshotRevisionsMatch = Boolean(
        loginHasDashboard ||
          (snapshot?.dataRevision &&
            auth.dataRevision &&
            JSON.stringify(snapshot.dataRevision) === JSON.stringify(auth.dataRevision)),
      );

      if (loginHasDashboard && auth.user) {
        applyFastBundleToState(
          {
            user: auth.user,
            features: auth.features,
            profileComplete: auth.profileComplete,
            profileMissing: auth.profileMissing,
            pendingOrdersCount: auth.pendingOrdersCount,
            notifications: auth.notifications,
            branding: auth.branding,
            dashboard: auth.dashboard,
            dataRevision: auth.dataRevision as Record<string, string | number> | undefined,
            master: auth.master,
          },
          auth.user,
        );
      } else {
        if (auth.user) {
          setData({
            user: auth.user,
            master: auth.master || {kategori: [], satuan: [], rak: [], supplier: [], produk: []},
            dashboard: snapshot?.dashboard || undefined,
            dataRevision: auth.dataRevision as Record<string, string | number> | undefined,
          });
          if (auth.dataRevision) {
            lastRevisionRef.current = JSON.stringify(auth.dataRevision);
          }
        }
        if (snapshot?.notifications) {
          setNotifications(snapshot.notifications);
        }
        if (typeof snapshot?.pendingOrdersCount === 'number') {
          setPendingOrdersCount(snapshot.pendingOrdersCount);
        }
        if (snapshot?.branding) {
          applyBrandingData(snapshot.branding);
        }
      }

      setUser(auth.user);
      setIsOfflineSession(false);
      setIsAuthenticated(true);
      setProfileComplete(auth.profileComplete !== false);
      setProfileMissing(Array.isArray(auth.profileMissing) ? auth.profileMissing : []);
      lastActivityRef.current = Date.now();
      lastRevisionCheckRef.current = Date.now();
      setActivePage(auth.profileComplete === false ? 'profilApotek' : 'dashboard');

      // Automatically encrypt & save the last authenticated account for offline email+password login
      if (offlineVaultEnabled && isOfflineVaultSupported() && password) {
        const snapshotForVault = apotekApi.createSessionSnapshot({
          features: Array.isArray(auth.features) ? auth.features : undefined,
          profileComplete: auth.profileComplete !== undefined ? auth.profileComplete !== false : undefined,
          profileMissing: Array.isArray(auth.profileMissing) ? auth.profileMissing : undefined,
        });
        if (snapshotForVault) {
          void saveOfflineSessionVault(auth.user?.email || email, password, snapshotForVault, {
            ttlDays: offlineVaultTtlDays,
          })
            .then((meta) => {
              setOfflineVaultMeta(meta);
            })
            .catch(() => {
              // Non-blocking: online login still succeeds even if local encryption storage fails
            });
        }
      }

      showToast(`Selamat datang, ${auth.user?.nama || 'Pengguna'}.`);

      if (!(loginHasDashboard && loginHasMaster)) {
        void runProgressiveBootstrap({
          hasInitialDashboard: loginHasDashboard || Boolean(snapshot?.dashboard?.cards),
          revisionFresh: snapshotRevisionsMatch,
          needsBrandingRefresh: !(auth.branding?.logoData || snapshot?.branding?.logoData),
          loginUser: auth.user,
        });
      }
    },
    [
      applyBrandingData,
      applyFastBundleToState,
      offlineVaultEnabled,
      offlineVaultTtlDays,
      runProgressiveBootstrap,
      showToast,
    ],
  );

  const resetLocalSessionState = useCallback(() => {
    bootstrapGenRef.current += 1;
    clearDashboardChartMemoryCache();
    void import('../services/kasirSearchIndex')
      .then((m) => m.clearKasirPrefetchMemoryCache())
      .catch(() => {});
    try {
      sessionStorage.removeItem(ACTIVE_PAGE_SESSION_KEY);
    } catch {
      // Ignore storage failures
    }
    featureAccessReadyRef.current = false;
    profileStatusLoadedRef.current = false;
    lastRevisionRef.current = '';
    setIsAuthenticated(false);
    setIsOfflineSession(false);
    setIsDashboardSyncing(false);
    setUser(null);
    setData(null);
    setCart([]);
    setFeatureAccess([]);
    setFeatureAccessReady(false);
    setProfileComplete(true);
    setProfileMissing([]);
    setPendingOrdersCount(0);
    saleNotifyCursorRef.current = '';
    setActivePage('dashboard');
  }, []);

  const signOut = useCallback(async () => {
    await apotekApi.logout();
    clearOfflineSessionVault();
    setOfflineVaultMeta(getOfflineVaultMeta(apotekApi.getEndpoint()));
    resetLocalSessionState();
    showToast('Anda telah keluar dari sistem.', 'info');
  }, [resetLocalSessionState, showToast]);

  const setOfflineVaultEnabled = useCallback((enabled: boolean) => {
    saveOfflineVaultEnabledPref(enabled);
    setOfflineVaultEnabledState(enabled);
    if (!enabled) {
      clearOfflineSessionVault();
      setOfflineVaultMeta(getOfflineVaultMeta(apotekApi.getEndpoint()));
    }
  }, []);

  const setOfflineVaultTtlDays = useCallback((days: number) => {
    const saved = saveOfflineVaultTtlPrefDays(days);
    setOfflineVaultTtlDaysState(saved);
  }, []);

  const saveOfflineVaultWithPassword = useCallback(
    async (password: string, ttlDays?: number): Promise<OfflineVaultMeta> => {
      const snapshot = apotekApi.createSessionSnapshot({
        features: featureAccessReadyRef.current ? featureAccess : undefined,
        profileComplete: profileStatusLoadedRef.current ? profileComplete : undefined,
        profileMissing: profileStatusLoadedRef.current ? profileMissing : undefined,
      });
      if (!snapshot || !snapshot.user?.email) {
        throw new Error('Tidak ada sesi login aktif. Silakan masuk terlebih dahulu.');
      }
      const nextTtl =
        typeof ttlDays === 'number' ? saveOfflineVaultTtlPrefDays(ttlDays) : offlineVaultTtlDays;
      setOfflineVaultTtlDaysState(nextTtl);
      saveOfflineVaultEnabledPref(true);
      setOfflineVaultEnabledState(true);
      const meta = await saveOfflineSessionVault(snapshot.user.email, password, snapshot, {
        ttlDays: nextTtl,
      });
      setOfflineVaultMeta(meta);
      showToast('Sesi offline terenkripsi berhasil diperbarui di perangkat ini.');
      return meta;
    },
    [featureAccess, offlineVaultTtlDays, profileComplete, profileMissing, showToast],
  );

  const disableOfflineVault = useCallback(() => {
    clearOfflineSessionVault();
    setOfflineVaultMeta(getOfflineVaultMeta(apotekApi.getEndpoint()));
    showToast('Sesi offline telah dihapus dari perangkat ini.', 'info');
  }, [showToast]);

  const lockSessionOffline = useCallback(() => {
    const meta = getOfflineVaultMeta(apotekApi.getEndpoint());
    if (!meta.exists || meta.isExpired || !meta.endpointMatches) {
      showToast(
        'Belum ada sesi offline tersimpan. Perbarui sesi offline di menu profil atau login ulang saat online.',
        'warning',
      );
      return;
    }
    apotekApi.clearLocalAuthOnly();
    resetLocalSessionState();
    setOfflineVaultMeta(meta);
    showToast('Sesi dikunci. Masuk kembali dengan email & password terdaftar.', 'info');
  }, [resetLocalSessionState, showToast]);

  const unlockWithOfflineCredentials = useCallback(
    async (email: string, password: string): Promise<OfflineVaultUnlockResult> => {
      const res = await unlockOfflineSessionVault(email, password, apotekApi.getEndpoint());
      if (!res.ok) {
        setOfflineVaultMeta(res.meta);
        return res;
      }
      const unlocked = res.payload;
      apotekApi.restoreUnlockedSession(unlocked);
      setOfflineVaultMeta(getOfflineVaultMeta(apotekApi.getEndpoint()));

      if (Array.isArray(unlocked.features)) {
        setFeatureAccess(unlocked.features);
        setFeatureAccessReady(true);
        featureAccessReadyRef.current = true;
      } else {
        setFeatureAccess([]);
        setFeatureAccessReady(false);
        featureAccessReadyRef.current = false;
      }
      profileStatusLoadedRef.current = unlocked.profileComplete !== undefined;

      const snapshot = unlocked.user ? loadDashboardSnapshot(unlocked.user) : null;
      if (unlocked.user) {
        setData({
          user: unlocked.user,
          master: {kategori: [], satuan: [], rak: [], supplier: [], produk: []},
          dashboard: snapshot?.dashboard || undefined,
          dataRevision: snapshot?.dataRevision,
        });
        if (snapshot?.dataRevision) {
          lastRevisionRef.current = JSON.stringify(snapshot.dataRevision);
        }
      }
      if (snapshot?.notifications) {
        setNotifications(snapshot.notifications);
      }
      if (typeof snapshot?.pendingOrdersCount === 'number') {
        setPendingOrdersCount(snapshot.pendingOrdersCount);
      }
      if (snapshot?.branding) {
        applyBrandingData(snapshot.branding);
      }

      setUser(unlocked.user);
      offlineReverifyRef.current = false;
      setIsOfflineSession(true);
      setIsAuthenticated(true);
      setProfileComplete(unlocked.profileComplete !== false);
      setProfileMissing(Array.isArray(unlocked.profileMissing) ? unlocked.profileMissing : []);
      lastActivityRef.current = Date.now();
      lastRevisionCheckRef.current = Date.now();
      setActivePage(unlocked.profileComplete === false ? 'profilApotek' : 'dashboard');
      showToast(
        isOnline
          ? `Sesi dibuka kembali untuk ${unlocked.user?.nama || 'Pengguna'}.`
          : `Sesi offline dibuka untuk ${unlocked.user?.nama || 'Pengguna'}. Data tersimpan siap digunakan.`,
      );
      return res;
    },
    [applyBrandingData, isOnline, showToast],
  );

  // Re-verify encrypted offline session quietly once connectivity returns
  useEffect(() => {
    if (!isOnline) {
      offlineReverifyRef.current = false;
      return;
    }
    if (!isAuthenticated || !isOfflineSession || !user || offlineReverifyRef.current) {
      return;
    }
    offlineReverifyRef.current = true;
    let cancelled = false;
    void runProgressiveBootstrap({
      hasInitialDashboard: Boolean(data?.dashboard?.cards),
      revisionFresh: false,
      needsBrandingRefresh: !profile?.logoData,
      loginUser: user,
    })
      .then(() => {
        if (!cancelled) {
          setIsOfflineSession(false);
        }
      })
      .catch(async (err) => {
        if (cancelled) return;
        if (isAuthSessionError(err) && navigator.onLine) {
          await signOut();
          showToast(
            'Sesi server sudah kedaluwarsa. Silakan login kembali dengan email dan password.',
            'warning',
          );
        } else {
          offlineReverifyRef.current = false;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    data?.dashboard?.cards,
    isAuthenticated,
    isOfflineSession,
    isOnline,
    profile?.logoData,
    runProgressiveBootstrap,
    showToast,
    signOut,
    user,
  ]);

  // Verify & sync tab-restored session after first paint without a redundant validateSession roundtrip
  const restoredSyncRanRef = useRef(false);
  useEffect(() => {
    if (restoredSyncRanRef.current) return;
    restoredSyncRanRef.current = true;
    const restored = restoredTabRef.current;
    if (!restored?.user || !isOnline) return;
    const snap = loadDashboardSnapshot(restored.user);
    lastRevisionCheckRef.current = Date.now();
    let cancelled = false;

    const runSync = () => {
      if (cancelled) return;
      void runProgressiveBootstrap({
        hasInitialDashboard: Boolean(snap?.dashboard?.cards),
        revisionFresh: false,
        needsBrandingRefresh: !snap?.branding?.logoData,
        loginUser: restored.user,
      }).catch(async (err) => {
        if (cancelled) return;
        if (isAuthSessionError(err)) {
          await signOut();
        }
      });
    };

    const rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(runSync, 120);
    });
    let timerId = 0;

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [isOnline, runProgressiveBootstrap, signOut]);

  useEffect(() => {
    if (!isAuthenticated || !apotekApi.isTabSessionEnabled()) return;
    try {
      sessionStorage.setItem(ACTIVE_PAGE_SESSION_KEY, activePage);
    } catch {
      // Ignore storage restrictions
    }
  }, [activePage, isAuthenticated]);

  const changeMyPassword = useCallback(
    async (oldPassword: string, newPassword: string) => {
      await apotekApi.call('changeMyPassword', oldPassword, newPassword);
      // Keep offline encrypted vault synchronized with the new password
      if (offlineVaultEnabled && isOfflineVaultSupported() && newPassword) {
        const snapshot = apotekApi.createSessionSnapshot({
          features: featureAccessReadyRef.current ? featureAccess : undefined,
          profileComplete: profileStatusLoadedRef.current ? profileComplete : undefined,
          profileMissing: profileStatusLoadedRef.current ? profileMissing : undefined,
        });
        if (snapshot?.user?.email) {
          try {
            const meta = await saveOfflineSessionVault(snapshot.user.email, newPassword, snapshot, {
              ttlDays: offlineVaultTtlDays,
            });
            setOfflineVaultMeta(meta);
          } catch {
            clearOfflineSessionVault();
            setOfflineVaultMeta(getOfflineVaultMeta(apotekApi.getEndpoint()));
          }
        }
      }
      showToast('Password berhasil diperbarui.');
    },
    [featureAccess, offlineVaultEnabled, offlineVaultTtlDays, profileComplete, profileMissing, showToast],
  );

  // Background dataRevision sync every 25s + throttled tab-focus check
  useEffect(() => {
    if (!isAuthenticated || !isOnline) return;
    const checkRevision = async () => {
      if (document.hidden || isBootstrapping) return;
      const now = Date.now();
      if (now - lastRevisionCheckRef.current < 10000) return;
      lastRevisionCheckRef.current = now;
      try {
        const rev = await apotekApi.call<Record<string, string | number>>('getDataRevision');
        const changedDomains = apotekApi.syncRevision(rev);
        const nextStr = JSON.stringify(rev || {});
        if (!lastRevisionRef.current && nextStr !== '{}') {
          lastRevisionRef.current = nextStr;
        } else if (lastRevisionRef.current && nextStr !== '{}' && nextStr !== lastRevisionRef.current) {
          lastRevisionRef.current = nextStr;
          void refreshBootstrap({silent: true});
          if (changedDomains.includes('tenantModules') || changedDomains.includes('auth')) {
            void refreshFeatureAccess();
          }
        }
      } catch {
        // Ignore transient revision polling failure
      }
    };

    const timer = window.setInterval(() => {
      void checkRevision();
    }, 25000);
    const onVisibilityOrFocus = () => {
      if (!document.hidden) {
        void checkRevision();
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [isAuthenticated, isOnline, isBootstrapping, refreshBootstrap, refreshFeatureAccess]);

  // Real-time sales notification feed polling for authorized roles
  useEffect(() => {
    const role = String(user?.role || '').toUpperCase();
    if (!isAuthenticated || !isOnline || role === 'ADMIN' || !hasFeature('kasirSaleNotify')) {
      saleNotifyCursorRef.current = '';
      return;
    }

    let cancelled = false;
    const poll = async (initial: boolean) => {
      try {
        const res = await apotekApi.call<{
          latestKey?: string;
          sales?: SaleNotificationFeedItem[];
        }>('getSalesNotificationFeed', saleNotifyCursorRef.current);
        if (cancelled || !res) return;
        if (initial || !saleNotifyCursorRef.current) {
          saleNotifyCursorRef.current = res.latestKey || '';
          return;
        }
        const sales = Array.isArray(res.sales) ? res.sales : [];
        if (sales.length > 0) {
          sales.forEach((sale) => {
            const qty = (sale.items || []).reduce((n, it) => n + Number(it.qty || 0), 0);
            const names = (sale.items || [])
              .slice(0, 2)
              .map((it) => `${it.nama} (${it.qty})`)
              .join(', ');
            showToast(
              `Penjualan baru ${sale.noStruk}: ${sale.customer || 'Umum'} · ${qty} unit (${names})`,
              'info',
            );
          });
          playSaleChime();
          saleNotifyCursorRef.current = res.latestKey || saleNotifyCursorRef.current;
        }
      } catch {
        // Non-blocking
      }
    };

    void poll(true);
    const interval = window.setInterval(() => {
      if (!document.hidden) void poll(false);
    }, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isAuthenticated, isOnline, user, hasFeature, showToast]);

  // 15-minute idle auto-logout + tab session activity sync
  useEffect(() => {
    if (!isAuthenticated) return;
    const touch = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      apotekApi.touchTabSessionActivity(now);
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, touch, {passive: true}));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= IDLE_LOGOUT_MS) {
        const meta = getOfflineVaultMeta(apotekApi.getEndpoint());
        if (meta.exists && !meta.isExpired && meta.endpointMatches) {
          lockSessionOffline();
        } else {
          void signOut();
        }
      }
    }, 30000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, touch));
      window.clearInterval(timer);
    };
  }, [isAuthenticated, lockSessionOffline, signOut]);

  const updateGasEndpoint = useCallback(
    (url: string) => {
      apotekApi.setEndpoint(url);
      setGasEndpoint(apotekApi.getEndpoint());
      setOfflineVaultMeta(getOfflineVaultMeta(apotekApi.getEndpoint()));
      showToast('Endpoint API Apps Script diperbarui.');
    },
    [showToast],
  );

  const resetGasEndpoint = useCallback(() => {
    apotekApi.resetEndpoint();
    setGasEndpoint(apotekApi.getEndpoint());
    setOfflineVaultMeta(getOfflineVaultMeta(apotekApi.getEndpoint()));
    showToast('Endpoint dikembalikan ke URL default aplikasi.');
  }, [showToast]);

  const openStockWithPreset = useCallback((preset: StockFilterPreset) => {
    setStockPreset(preset);
    setActivePage('stok');
  }, []);

  const clearStockPreset = useCallback(() => setStockPreset(null), []);

  const openPurchaseReturnFromInvoice = useCallback((noFaktur: string) => {
    setPurchaseReturnPresetInvoice(noFaktur);
    setActivePage('returBeli');
  }, []);

  const clearPurchaseReturnPreset = useCallback(() => setPurchaseReturnPresetInvoice(null), []);

  const openSaleReturnFromStruk = useCallback((noStruk: string) => {
    setSaleReturnPresetStruk(noStruk);
    setActivePage('returJual');
  }, []);

  const clearSaleReturnPreset = useCallback(() => setSaleReturnPresetStruk(null), []);

  return (
    <ApotekContext.Provider
      value={{
        isOnline,
        isAuthenticated,
        isBootstrapping,
        isDashboardSyncing,
        user,
        data,
        profile,
        profileComplete,
        profileMissing,
        featureAccess,
        featureAccessReady,
        hasFeature,
        refreshFeatureAccess,
        refreshProfileStatus,
        notifications,
        pendingOrdersCount,
        refreshSidebarCounts,
        activePage,
        setActivePage,
        stockPreset,
        openStockWithPreset,
        clearStockPreset,
        purchaseReturnPresetInvoice,
        openPurchaseReturnFromInvoice,
        clearPurchaseReturnPreset,
        saleReturnPresetStruk,
        openSaleReturnFromStruk,
        clearSaleReturnPreset,
        darkMode,
        toggleDarkMode,
        cart,
        setCart,
        offlineQueue,
        enqueueOfflineSale,
        removeOfflineQueueItem,
        clearSyncedOfflineQueue,
        offlineMutationQueue,
        enqueueOfflineMutation,
        removeOfflineMutationItem,
        clearSyncedOfflineMutations,
        retryOfflineItems,
        updateOfflineItemPayload,
        resolveOfflineConflictPair,
        markOfflineItemsResolved,
        removeOfflineItemsBatch,
        retryPolicy,
        updateRetryPolicy,
        resetRetryPolicy,
        syncOfflineQueue,
        isSyncingOffline,
        receiptPrefs,
        saveReceiptPrefs,
        resetReceiptPrefs,
        printerState,
        connectThermalPrinter,
        disconnectThermalPrinter,
        printReceiptThermal,
        testPrintThermal,
        toasts,
        showToast,
        dismissToast,
        confirmState,
        askConfirm,
        signIn,
        signOut,
        offlineVaultMeta,
        offlineVaultEnabled,
        offlineVaultTtlDays,
        isOfflineSession,
        setOfflineVaultEnabled,
        setOfflineVaultTtlDays,
        saveOfflineVaultWithPassword,
        disableOfflineVault,
        lockSessionOffline,
        unlockWithOfflineCredentials,
        changeMyPassword,
        refreshBootstrap,
        applyLocalSaleUpdate,
        refreshNotifications,
        gasEndpoint,
        updateGasEndpoint,
        resetGasEndpoint,
      }}
    >
      {children}
    </ApotekContext.Provider>
  );
}

export function useApotek() {
  const ctx = useContext(ApotekContext);
  if (!ctx) throw new Error('useApotek harus digunakan di dalam ApotekProvider');
  return ctx;
}
