import type {
  ApotekProfile,
  BootstrapData,
  DashboardPayload,
  NotificationSummary,
  ReceiptPrefs,
  UserSession,
} from '../types/apotek';
import {
  fetchPublicIpAddress,
  getCurrentDeviceInfo,
  normalizeIpAddress,
  type DeviceInfoPayload,
} from './deviceInfo';
import {
  classifySilentIframeLoadError,
  getPostLoadGraceMs,
  isConstrainedNetwork,
  shouldAutoRetryPostLoad,
} from './gatewayDiagnostics';
import {
  DEFAULT_GAS_ENDPOINT,
  isTrustedGoogleOrigin,
  isValidGasEndpoint,
  resolveInitialGasEndpoint,
} from './security';
import {isSafeNetworkOfflineError} from './offlineQueue';
import {
  getReadRetryDelayMs,
  isRetryableReadNetworkError,
  loadReadSnapshot,
  PERSISTENT_SNAPSHOT_METHODS,
  saveReadSnapshot,
  type CachedFallbackEvent,
} from './readSnapshotCache';

const TAB_SESSION_STORAGE_KEY = 'apotek_tab_session_v1';
const TAB_SESSION_PREF_KEY = 'apotek_tab_session_pref_v1';
const PREWARM_COOLDOWN_MS = 120_000;
const IDLE_SESSION_EXPIRY_MS = 15 * 60 * 1000;
const MAX_DIAGNOSTIC_LOGS = 250;

export interface ApiDiagnosticLogEntry {
  id: string;
  timestamp: number;
  source: 'API' | 'CACHE' | 'AUTH' | 'GATEWAY' | 'WARMUP';
  level: 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR';
  method: string;
  requestId?: string;
  durationMs?: number;
  attempts?: number;
  message: string;
  detail?: string;
}

export interface CacheTelemetryStats {
  readCacheEntries: number;
  inflightReads: number;
  pendingGatewayRequests: number;
  revisionDomains: Record<string, string>;
  endpoint: string;
  isGasHosted: boolean;
}

export interface TabSessionSnapshot {
  endpoint: string;
  accessToken: string;
  refreshToken: string;
  accessDeadline: number;
  user: UserSession;
  tenant: Record<string, unknown> | null;
  features?: string[];
  profileComplete?: boolean;
  profileMissing?: string[];
  savedAt: number;
  lastActivityAt: number;
}

export interface LoginFastOptions {
  includeFastBundle?: boolean;
  knownDataRevision?: Record<string, string | number>;
  deviceInfo?: DeviceInfoPayload;
}

export interface AuthLoginResponse {
  user: UserSession | null;
  profileComplete?: boolean;
  profileMissing?: string[];
  features?: string[];
  permissions?: string[];
  settings?: Record<string, unknown>;
  dataRevision?: Record<string, unknown>;
  dashboard?: DashboardPayload | null;
  notifications?: NotificationSummary;
  pendingOrdersCount?: number;
  branding?: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null;
  master?: BootstrapData['master'];
}

interface GatewayResponse {
  channel?: string;
  requestId?: string;
  deliveryTrace?: {attempt?: number; elapsedMs?: number};
  transportTrace?: Record<string, unknown>;
  result?: {
    ok?: boolean;
    code?: string;
    message?: string;
    data?: unknown;
    retryAfterMs?: number;
  };
}

interface PendingEntry {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: number;
  method: string;
  frame: HTMLIFrameElement;
  attempts: number;
  responseAccepted: boolean;
  submitAttempt?: (isRetry: boolean) => void;
  retryTimer?: number | null;
  postLoadTimer?: number | null;
}

interface AuthMemoryState {
  accessToken: string;
  refreshToken: string;
  accessDeadline: number;
  user: UserSession | null;
  tenant: Record<string, unknown> | null;
}

type CacheDomain =
  | 'master'
  | 'product'
  | 'masterProduct'
  | 'kategori'
  | 'satuan'
  | 'rak'
  | 'supplier'
  | 'stock'
  | 'sales'
  | 'purchase'
  | 'salesReturn'
  | 'purchaseReturn'
  | 'plan'
  | 'stockCard'
  | 'dashboard'
  | 'priceHistory'
  | 'archive'
  | 'tenantModules'
  | 'global'
  | 'auth';

interface ReadCachePolicy {
  domains: CacheDomain[];
  ttlMs: number;
}

interface ReadCacheEntry {
  data: unknown;
  expiresAt: number;
  domains: CacheDomain[];
  epochSnapshot: Record<string, number>;
  revisionSnapshot: Record<string, string>;
}

const MAX_READ_CACHE_ENTRIES = 100;

const READ_METHODS = new Set([
  'bootstrap',
  'bootstrapShell',
  'bootstrapStartupBundle',
  'getBootstrapMaster',
  'getBootstrapProducts',
  'getBootstrapProductsPage',
  'getDashboard',
  'getDashboardChart',
  'getDashboardFastBundle',
  'getMasterHydrationBundle',
  'getNotifications',
  'getPurchaseOrderOptions',
  'getPurchasePlanOptions',
  'getPurchaseInvoiceOptions',
  'getPurchaseInvoicePlanOptions',
  'getPurchasePriceSummary',
  'getPurchaseOrderPrintData',
  'getPurchaseReturnPrintData',
  'getApotekBranding',
  'getApotekProfile',
  'getApotekProfileStatus',
  'getConfig',
  'getActiveCashierShift',
  'getCashierShiftHistory',
  'getKasirRecentTransactions',
  'getSalesNotificationFeed',
  'getStockCard',
  'getStockCardPage',
  'getStockMutationSummary',
  'getStockHistory',
  'getReportPreview',
  'getInventory',
  'getInventoryPage',
  'getInventoryControlAnalysis',
  'getProductBatches',
  'getTransactions',
  'getTransactionsPage',
  'getBarcodeProductFast',
  'getProductDetail',
  'getProductSearch',
  'getSaleReturnEligibility',
  'getSoldProductIds',
  'getAuditLogs',
  'getAuditLogRetentionSettings',
  'listAuditLogBackups',
  'getAuditLogBackupFile',
  'getAuditLogBackupDeletePreview',
  'getUsersPage',
  'getDataRevision',
  'getMyFeatureAccess',
  'getFeatureAccess',
  'getMyLicenseInfo',
  'listMyDelegatedUsers',
  'listLicenses',
  'listTenants',
  'getTenantLicenseDetails',
  'getTenantModuleAccess',
  'getBackupStatus',
  'validateBackupFile',
  'validateBackupDryRun',
  'getBatchStockIntegrity',
  'getSpreadsheetHealth',
  'runTahap4DReadOnlyStressTest',
  'getSystemHealthDashboardSnapshot',
  'getSystemHealthHistory',
  'getDataArchiveStatus',
  'getDataArchiveStatusForTenants',
  'getIntegrityMonitoringStatus',
  'getIntegrityRecoveryAudit',
  'getIntegrityRepairHistory',
  'getTransactionRecoveryQueue',
  'getTransactionWalReport',
  'verifyTransactionWalSnapshot',
]);

const STATIC_CACHE_POLICIES: Record<string, ReadCachePolicy> = {
  bootstrapStartupBundle: {
    domains: ['master', 'product', 'masterProduct', 'stock', 'dashboard', 'plan', 'tenantModules', 'global'],
    ttlMs: 45_000,
  },
  getDashboardFastBundle: {
    domains: ['stock', 'dashboard', 'sales', 'purchase', 'salesReturn', 'purchaseReturn', 'plan', 'tenantModules', 'global'],
    ttlMs: 45_000,
  },
  getMasterHydrationBundle: {
    domains: ['master', 'product', 'masterProduct', 'kategori', 'satuan', 'rak', 'supplier', 'stock', 'global'],
    ttlMs: 90_000,
  },
  getDashboard: {domains: ['dashboard', 'sales', 'purchase', 'stock', 'global'], ttlMs: 45_000},
  getDashboardChart: {domains: ['dashboard', 'sales', 'purchase', 'global'], ttlMs: 90_000},
  getNotifications: {domains: ['stock', 'product', 'global'], ttlMs: 45_000},
  getBootstrapProducts: {domains: ['product', 'masterProduct', 'stock', 'global'], ttlMs: 90_000},
  getBootstrapProductsPage: {
    domains: ['product', 'masterProduct', 'stock', 'global'],
    ttlMs: 90_000,
  },
  getPurchaseOrderOptions: {domains: ['plan', 'purchase', 'global'], ttlMs: 60_000},
  getPurchasePlanOptions: {domains: ['plan', 'global'], ttlMs: 60_000},
  getPurchaseInvoiceOptions: {
    domains: ['purchase', 'purchaseReturn', 'stock', 'global'],
    ttlMs: 60_000,
  },
  getPurchaseInvoicePlanOptions: {domains: ['plan', 'purchase', 'global'], ttlMs: 60_000},
  getPurchasePriceSummary: {
    domains: ['purchase', 'priceHistory', 'archive', 'product', 'supplier', 'global'],
    ttlMs: 90_000,
  },
  getPurchaseOrderPrintData: {domains: ['plan', 'global'], ttlMs: 120_000},
  getPurchaseReturnPrintData: {domains: ['purchaseReturn', 'global'], ttlMs: 120_000},
  getApotekBranding: {domains: ['global'], ttlMs: 300_000},
  getApotekProfile: {domains: ['global'], ttlMs: 300_000},
  getApotekProfileStatus: {domains: ['global'], ttlMs: 300_000},
  getConfig: {domains: ['global'], ttlMs: 300_000},
  getActiveCashierShift: {domains: ['sales', 'global'], ttlMs: 10_000},
  getCashierShiftHistory: {domains: ['sales', 'global'], ttlMs: 20_000},
  getKasirRecentTransactions: {domains: ['sales', 'global'], ttlMs: 30_000},
  getStockCard: {domains: ['stockCard', 'stock', 'global'], ttlMs: 60_000},
  getStockCardPage: {domains: ['stockCard', 'stock', 'global'], ttlMs: 60_000},
  getStockMutationSummary: {
    domains: ['stockCard', 'stock', 'sales', 'purchase', 'salesReturn', 'purchaseReturn', 'global'],
    ttlMs: 20_000,
  },
  getStockHistory: {domains: ['stock', 'stockCard', 'global'], ttlMs: 60_000},
  getReportPreview: {
    domains: ['sales', 'purchase', 'salesReturn', 'purchaseReturn', 'stock', 'stockCard', 'global'],
    ttlMs: 60_000,
  },
  getInventory: {domains: ['stock', 'product', 'global'], ttlMs: 60_000},
  getInventoryPage: {domains: ['stock', 'product', 'global'], ttlMs: 60_000},
  getInventoryControlAnalysis: {
    domains: ['stock', 'product', 'masterProduct', 'sales', 'purchase', 'plan', 'global'],
    ttlMs: 60_000,
  },
  getProductBatches: {domains: ['stock', 'product', 'global'], ttlMs: 60_000},
  getProductDetail: {domains: ['product', 'stock', 'global'], ttlMs: 60_000},
  getSoldProductIds: {domains: ['sales', 'salesReturn', 'global'], ttlMs: 90_000},
  getAuditLogs: {domains: ['global'], ttlMs: 30_000},
  getAuditLogRetentionSettings: {domains: ['global'], ttlMs: 120_000},
  listAuditLogBackups: {domains: ['global'], ttlMs: 120_000},
  getUsersPage: {domains: ['auth', 'global'], ttlMs: 60_000},
  getMyFeatureAccess: {domains: ['auth', 'tenantModules', 'global'], ttlMs: 180_000},
  getFeatureAccess: {domains: ['auth', 'tenantModules', 'global'], ttlMs: 120_000},
  getMyLicenseInfo: {domains: ['auth', 'global'], ttlMs: 180_000},
  listMyDelegatedUsers: {domains: ['auth', 'global'], ttlMs: 180_000},
  listLicenses: {domains: ['global'], ttlMs: 60_000},
  listTenants: {domains: ['tenantModules', 'global'], ttlMs: 60_000},
  getTenantLicenseDetails: {domains: ['global'], ttlMs: 60_000},
  getTenantModuleAccess: {domains: ['tenantModules', 'auth', 'global'], ttlMs: 60_000},
  getBackupStatus: {domains: ['global'], ttlMs: 60_000},
  getDataArchiveStatus: {domains: ['archive', 'global'], ttlMs: 60_000},
};

const MUTATION_DOMAIN_MAP: Record<string, CacheDomain[]> = {
  saveSale: ['sales', 'stock', 'dashboard', 'stockCard', 'product'],
  openCashierShift: ['sales', 'global'],
  addShiftCashMovement: ['sales', 'global'],
  closeCashierShift: ['sales', 'global'],
  cancelSaleTransaction: ['sales', 'stock', 'dashboard', 'stockCard', 'product'],
  saveSaleReturn: ['salesReturn', 'sales', 'stock', 'dashboard', 'stockCard', 'product'],
  savePurchase: ['purchase', 'plan', 'stock', 'dashboard', 'stockCard', 'priceHistory', 'product'],
  savePurchaseReturn: [
    'purchaseReturn',
    'purchase',
    'stock',
    'dashboard',
    'stockCard',
    'product',
  ],
  updatePurchaseReturnQty: [
    'purchaseReturn',
    'purchase',
    'stock',
    'dashboard',
    'stockCard',
    'product',
  ],
  savePurchasePlan: ['plan'],
  updatePurchasePlanQty: ['plan'],
  deletePurchasePlan: ['plan'],
  createPurchaseOrders: ['plan'],
  setPurchaseOrderStatus: ['plan'],
  saveStockOpname: ['stock', 'dashboard', 'stockCard', 'product'],
  saveStockOpnameBatch: ['stock', 'dashboard', 'stockCard', 'product'],
  updateBatchLocation: ['stock', 'product'],
  saveMaster: [
    'master',
    'product',
    'masterProduct',
    'kategori',
    'satuan',
    'rak',
    'supplier',
    'stock',
    'dashboard',
  ],
  deleteMaster: [
    'master',
    'product',
    'masterProduct',
    'kategori',
    'satuan',
    'rak',
    'supplier',
    'stock',
    'dashboard',
  ],
  saveSupplier: ['master', 'supplier'],
  deleteSupplier: ['master', 'supplier'],
  uploadProductTemplate: ['master', 'product', 'masterProduct', 'stock', 'dashboard'],
  saveInventoryControlConfig: ['global', 'stock', 'product'],
  applyInventoryControlRecommendations: ['master', 'product', 'masterProduct', 'stock', 'dashboard'],
  createPurchasePlansFromRecommendations: ['plan', 'stock', 'dashboard'],
  saveConfig: ['global', 'dashboard'],
  saveApotekProfile: ['global'],
  saveUser: ['auth'],
  deleteUser: ['auth'],
  deleteManagedUser: ['auth'],
  saveFeatureAccess: ['auth'],
  updateDelegatedUserFeatureAccess: ['auth'],
  setDelegatedLicenseStatus: ['auth', 'global'],
  issueOrRenewLicense: ['global', 'auth'],
  setLicenseStatus: ['global', 'auth'],
  deleteLicenseRecord: ['global', 'auth'],
  saveLicense: ['global', 'auth'],
  deleteLicense: ['global', 'auth'],
  createTenant: ['global', 'tenantModules'],
  setTenantStatus: ['global'],
  updateTenantStatus: ['global'],
  deleteTenant: ['global', 'tenantModules'],
  saveTenantModuleAccess: ['tenantModules', 'global', 'auth'],
  saveAuditLogRetentionSettings: ['global'],
  createAuditLogBackup: ['global'],
  confirmDeleteAuditLogBackup: ['global'],
  deleteAuditLogBackup: ['global'],
  restoreAuditLogBackup: ['global'],
  processAuditLogRetentionNow: ['global'],
  runDataArchiveNow: [
    'archive',
    'sales',
    'purchase',
    'salesReturn',
    'purchaseReturn',
    'stockCard',
    'dashboard',
  ],
  restoreDataArchive: [
    'archive',
    'sales',
    'purchase',
    'salesReturn',
    'purchaseReturn',
    'stockCard',
    'dashboard',
  ],
  changeMyPassword: ['auth'],
};

function resolveCachePolicy(method: string, args: unknown[]): ReadCachePolicy | null {
  if (method === 'getBootstrapMaster') {
    const masterType = String(args[0] || '');
    if (
      masterType === 'kategori' ||
      masterType === 'satuan' ||
      masterType === 'rak' ||
      masterType === 'supplier'
    ) {
      return {domains: [masterType, 'master', 'global'], ttlMs: 120_000};
    }
    return {domains: ['master', 'global'], ttlMs: 120_000};
  }
  if (method === 'getTransactions' || method === 'getTransactionsPage') {
    const txType = String(args[0] || '');
    const domainByType: Record<string, CacheDomain> = {
      purchase: 'purchase',
      purchaseReturn: 'purchaseReturn',
      sales: 'sales',
      salesReturn: 'salesReturn',
      plan: 'plan',
    };
    const domain = domainByType[txType];
    if (domain) {
      return {
        domains: [domain, 'archive', 'global'],
        ttlMs: method === 'getTransactions' ? 90_000 : 60_000,
      };
    }
  }
  return STATIC_CACHE_POLICIES[method] || null;
}

function cloneCachedValue<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  try {
    if (typeof structuredClone === 'function') {
      return structuredClone(value);
    }
  } catch {
    // Fallback below
  }
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

const PUBLIC_AUTH_METHODS = new Set([
  'requestPasswordReset',
  'validatePasswordResetToken',
  'completePasswordReset',
]);

declare global {
  interface Window {
    google?: {
      script?: {
        run?: {
          withSuccessHandler: (cb: (res: unknown) => void) => {
            withFailureHandler: (cb: (err: Error) => void) => Record<string, (...args: unknown[]) => void>;
          };
        };
      };
    };
  }
}

class ApotekSecureClient {
  private endpoint: string = resolveInitialGasEndpoint();
  private auth: AuthMemoryState = {
    accessToken: '',
    refreshToken: '',
    accessDeadline: 0,
    user: null,
    tenant: null,
  };
  private pending = new Map<string, PendingEntry>();
  private completed = new Map<string, {expiresAt: number; frame: HTMLIFrameElement}>();
  private lateWatches = new Map<string, {expiresAt: number; frame: HTMLIFrameElement; cleanupTimer: number}>();
  private inflightReads = new Map<string, Promise<unknown>>();
  private readCache = new Map<string, ReadCacheEntry>();
  private domainEpochs: Record<string, number> = {};
  private currentRevision: Record<string, string> = {};
  private refreshPromise: Promise<string> | null = null;
  private listenerAttached = false;
  private lastPrewarmAt = 0;
  private lastPrewarmEndpoint = '';
  private diagnosticLogs: ApiDiagnosticLogEntry[] = [];
  private logListeners = new Set<(logs: ApiDiagnosticLogEntry[]) => void>();
  private lastCachedFallback: CachedFallbackEvent | null = null;
  private fallbackListeners = new Set<(event: CachedFallbackEvent | null) => void>();
  private tabMeta: {
    features?: string[];
    profileComplete?: boolean;
    profileMissing?: string[];
    lastActivityAt: number;
  } = {lastActivityAt: Date.now()};

  constructor() {
    this.ensureMessageListener();
  }

  private getSnapshotScope(): string {
    const raw = this.auth.user?.tenantId || this.auth.user?.tenantCode || '';
    const clean = String(raw).trim().toUpperCase();
    return clean || 'GLOBAL';
  }

  private emitCachedFallback(event: CachedFallbackEvent | null): void {
    this.lastCachedFallback = event;
    this.fallbackListeners.forEach((listener) => {
      try {
        listener(event);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  public subscribeCachedFallback(
    listener: (event: CachedFallbackEvent | null) => void,
  ): () => void {
    this.fallbackListeners.add(listener);
    listener(this.lastCachedFallback);
    return () => {
      this.fallbackListeners.delete(listener);
    };
  }

  public dismissCachedFallback(): void {
    this.emitCachedFallback(null);
  }

  private emitDiagnosticLog(entry: Omit<ApiDiagnosticLogEntry, 'id' | 'timestamp'>): void {
    const full: ApiDiagnosticLogEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      ...entry,
    };
    this.diagnosticLogs = [full, ...this.diagnosticLogs].slice(0, MAX_DIAGNOSTIC_LOGS);
    this.logListeners.forEach((listener) => {
      try {
        listener(this.diagnosticLogs);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  public getDiagnosticLogs(): ApiDiagnosticLogEntry[] {
    return this.diagnosticLogs;
  }

  public clearDiagnosticLogs(): void {
    this.diagnosticLogs = [];
    this.logListeners.forEach((listener) => {
      try {
        listener(this.diagnosticLogs);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  public subscribeDiagnosticLogs(listener: (logs: ApiDiagnosticLogEntry[]) => void): () => void {
    this.logListeners.add(listener);
    listener(this.diagnosticLogs);
    return () => {
      this.logListeners.delete(listener);
    };
  }

  public getCacheTelemetryStats(): CacheTelemetryStats {
    return {
      readCacheEntries: this.readCache.size,
      inflightReads: this.inflightReads.size,
      pendingGatewayRequests: this.pending.size,
      revisionDomains: {...this.currentRevision},
      endpoint: this.endpoint,
      isGasHosted: this.isGasHosted(),
    };
  }

  public async pingGatewayLatency(): Promise<{
    ok: boolean;
    latencyMs: number;
    mode: 'GAS' | 'FETCH';
    checkedAt: number;
    message: string;
  }> {
    const started = performance.now();
    if (this.isGasHosted() && window.google?.script?.run) {
      try {
        await this.rawPost('getDataRevision', [this.auth.accessToken]);
        const latencyMs = Math.max(1, Math.round(performance.now() - started));
        this.emitDiagnosticLog({
          source: 'WARMUP',
          level: 'SUCCESS',
          method: 'pingGatewayLatency',
          durationMs: latencyMs,
          message: `Ping GAS runtime berhasil dalam ${latencyMs} ms`,
        });
        return {
          ok: true,
          latencyMs,
          mode: 'GAS',
          checkedAt: Date.now(),
          message: 'Koneksi langsung Google Apps Script aktif.',
        };
      } catch (err) {
        const latencyMs = Math.max(1, Math.round(performance.now() - started));
        const message = err instanceof Error ? err.message : 'Ping GAS gagal.';
        this.emitDiagnosticLog({
          source: 'WARMUP',
          level: 'ERROR',
          method: 'pingGatewayLatency',
          durationMs: latencyMs,
          message,
        });
        return {ok: false, latencyMs, mode: 'GAS', checkedAt: Date.now(), message};
      }
    }
    if (!isValidGasEndpoint(this.endpoint)) {
      return {
        ok: false,
        latencyMs: 0,
        mode: 'FETCH',
        checkedAt: Date.now(),
        message: 'Endpoint GAS belum valid.',
      };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        ok: false,
        latencyMs: 0,
        mode: 'FETCH',
        checkedAt: Date.now(),
        message: 'Perangkat dalam mode offline.',
      };
    }
    try {
      const separator = this.endpoint.includes('?') ? '&' : '?';
      const url = `${this.endpoint}${separator}pwaWarmup=1&_t=${Date.now()}`;
      await fetch(url, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      this.emitDiagnosticLog({
        source: 'WARMUP',
        level: 'SUCCESS',
        method: 'pwaWarmup',
        durationMs: latencyMs,
        message: `Warmup gateway /exec merespons (${latencyMs} ms)`,
      });
      return {
        ok: true,
        latencyMs,
        mode: 'FETCH',
        checkedAt: Date.now(),
        message: 'Endpoint Google Apps Script merespons ping warmup.',
      };
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const message = err instanceof Error ? err.message : 'Gagal menghubungi endpoint GAS.';
      this.emitDiagnosticLog({
        source: 'WARMUP',
        level: 'ERROR',
        method: 'pwaWarmup',
        durationMs: latencyMs,
        message,
      });
      return {ok: false, latencyMs, mode: 'FETCH', checkedAt: Date.now(), message};
    }
  }

  public isTabSessionEnabled(): boolean {
    if (typeof sessionStorage === 'undefined') return false;
    try {
      const val = sessionStorage.getItem(TAB_SESSION_PREF_KEY);
      if (val === '0') return false;
      return true;
    } catch {
      return false;
    }
  }

  public setTabSessionEnabled(enabled: boolean): void {
    if (typeof sessionStorage === 'undefined') return;
    try {
      sessionStorage.setItem(TAB_SESSION_PREF_KEY, enabled ? '1' : '0');
      if (!enabled) {
        this.clearTabSession();
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  public persistTabSession(meta?: {
    features?: string[];
    profileComplete?: boolean;
    profileMissing?: string[];
    lastActivityAt?: number;
  }): void {
    if (meta) {
      this.tabMeta = {
        features: meta.features ?? this.tabMeta.features,
        profileComplete:
          meta.profileComplete !== undefined ? meta.profileComplete : this.tabMeta.profileComplete,
        profileMissing: meta.profileMissing ?? this.tabMeta.profileMissing,
        lastActivityAt: meta.lastActivityAt ?? Date.now(),
      };
    }
    if (!this.isTabSessionEnabled() || typeof sessionStorage === 'undefined') return;
    if (!this.auth.accessToken || !this.auth.refreshToken || !this.auth.user) return;
    try {
      const payload: TabSessionSnapshot = {
        endpoint: this.endpoint,
        accessToken: this.auth.accessToken,
        refreshToken: this.auth.refreshToken,
        accessDeadline: this.auth.accessDeadline,
        user: this.auth.user,
        tenant: this.auth.tenant,
        features: this.tabMeta.features,
        profileComplete: this.tabMeta.profileComplete,
        profileMissing: this.tabMeta.profileMissing,
        savedAt: Date.now(),
        lastActivityAt: this.tabMeta.lastActivityAt || Date.now(),
      };
      sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore sessionStorage quota or restricted environments
    }
  }

  public touchTabSessionActivity(now = Date.now()): void {
    if (now - this.tabMeta.lastActivityAt < 15_000) return;
    this.tabMeta.lastActivityAt = now;
    if (this.isAuthenticated()) {
      this.persistTabSession({lastActivityAt: now});
    }
  }

  public tryRestoreTabSession(): TabSessionSnapshot | null {
    if (!this.isTabSessionEnabled() || typeof sessionStorage === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(TAB_SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as TabSessionSnapshot;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.endpoint !== this.endpoint ||
        !parsed.accessToken ||
        !parsed.refreshToken ||
        !parsed.user
      ) {
        this.clearTabSession();
        return null;
      }
      const idleMs = Date.now() - Number(parsed.lastActivityAt || parsed.savedAt || 0);
      if (!Number.isFinite(idleMs) || idleMs < 0 || idleMs >= IDLE_SESSION_EXPIRY_MS) {
        this.clearTabSession();
        return null;
      }
      this.auth = {
        accessToken: parsed.accessToken,
        refreshToken: parsed.refreshToken,
        accessDeadline: Number(parsed.accessDeadline || 0),
        user: parsed.user,
        tenant: parsed.tenant || null,
      };
      this.tabMeta = {
        features: parsed.features,
        profileComplete: parsed.profileComplete,
        profileMissing: parsed.profileMissing,
        lastActivityAt: Date.now(),
      };
      return parsed;
    } catch {
      this.clearTabSession();
      return null;
    }
  }

  public clearTabSession(): void {
    if (typeof sessionStorage === 'undefined') return;
    try {
      sessionStorage.removeItem(TAB_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
  }

  public createSessionSnapshot(metaOverride?: {
    features?: string[];
    profileComplete?: boolean;
    profileMissing?: string[];
  }): TabSessionSnapshot | null {
    if (!this.auth.accessToken || !this.auth.refreshToken || !this.auth.user) return null;
    const now = Date.now();
    return {
      endpoint: this.endpoint,
      accessToken: this.auth.accessToken,
      refreshToken: this.auth.refreshToken,
      accessDeadline: this.auth.accessDeadline,
      user: this.auth.user,
      tenant: this.auth.tenant,
      features: metaOverride?.features ?? this.tabMeta.features,
      profileComplete:
        metaOverride?.profileComplete !== undefined
          ? metaOverride.profileComplete
          : this.tabMeta.profileComplete,
      profileMissing: metaOverride?.profileMissing ?? this.tabMeta.profileMissing,
      savedAt: now,
      lastActivityAt: now,
    };
  }

  public restoreUnlockedSession(snapshot: TabSessionSnapshot): void {
    this.auth = {
      accessToken: snapshot.accessToken,
      refreshToken: snapshot.refreshToken,
      accessDeadline: Number(snapshot.accessDeadline || 0),
      user: snapshot.user,
      tenant: snapshot.tenant || null,
    };
    this.tabMeta = {
      features: snapshot.features,
      profileComplete: snapshot.profileComplete,
      profileMissing: snapshot.profileMissing,
      lastActivityAt: Date.now(),
    };
    this.persistTabSession({
      features: snapshot.features,
      profileComplete: snapshot.profileComplete,
      profileMissing: snapshot.profileMissing,
      lastActivityAt: Date.now(),
    });
  }

  public clearLocalAuthOnly(): void {
    this.clearAllReadCaches();
    this.clearTabSession();
    this.auth = {
      accessToken: '',
      refreshToken: '',
      accessDeadline: 0,
      user: null,
      tenant: null,
    };
    this.tabMeta = {
      lastActivityAt: 0,
    };
  }

  public prewarm(): void {
    if (typeof window === 'undefined' || this.isGasHosted()) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!isValidGasEndpoint(this.endpoint)) return;
    const now = Date.now();
    if (this.lastPrewarmEndpoint === this.endpoint && now - this.lastPrewarmAt < PREWARM_COOLDOWN_MS) {
      return;
    }
    this.lastPrewarmEndpoint = this.endpoint;
    this.lastPrewarmAt = now;
    try {
      const separator = this.endpoint.includes('?') ? '&' : '?';
      const url = `${this.endpoint}${separator}pwaWarmup=1&_t=${now}`;
      void fetch(url, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
      }).catch(() => {});
    } catch {
      // Best-effort silent connection warm-up
    }
  }

  private clearAllReadCaches(): void {
    this.readCache.clear();
    this.inflightReads.clear();
    this.domainEpochs = {};
    this.currentRevision = {};
    this.emitCachedFallback(null);
  }

  public invalidateCache(domains?: CacheDomain[]): void {
    if (!domains || domains.length === 0) {
      this.readCache.clear();
      return;
    }
    const targetSet = new Set<CacheDomain>(domains);
    domains.forEach((domain) => {
      this.domainEpochs[domain] = (this.domainEpochs[domain] || 0) + 1;
    });
    for (const [key, entry] of this.readCache.entries()) {
      if (entry.domains.some((d) => targetSet.has(d))) {
        this.readCache.delete(key);
      }
    }
  }

  public syncRevision(revision: Record<string, unknown> | null | undefined): CacheDomain[] {
    if (!revision || typeof revision !== 'object') return [];
    const changed: CacheDomain[] = [];
    Object.entries(revision).forEach(([key, rawVal]) => {
      const nextVal = String(rawVal ?? '');
      const prevVal = this.currentRevision[key];
      if (prevVal !== undefined && prevVal !== nextVal) {
        changed.push(key as CacheDomain);
        if (key === 'tenantModules') {
          changed.push('auth', 'global');
        }
      }
      this.currentRevision[key] = nextVal;
    });
    if (changed.length > 0) {
      this.invalidateCache(changed);
      this.emitDiagnosticLog({
        source: 'CACHE',
        level: 'WARN',
        method: 'syncRevision',
        message: `Revisi berubah pada domain: ${changed.join(', ')} (cache disegarkan)`,
      });
    }
    return changed;
  }

  private buildReadCacheEntry(policy: ReadCachePolicy, data: unknown): ReadCacheEntry {
    const epochSnapshot: Record<string, number> = {};
    const revisionSnapshot: Record<string, string> = {};
    policy.domains.forEach((domain) => {
      epochSnapshot[domain] = this.domainEpochs[domain] || 0;
      revisionSnapshot[domain] = this.currentRevision[domain] || '';
    });
    return {
      data: cloneCachedValue(data),
      expiresAt: Date.now() + policy.ttlMs,
      domains: policy.domains,
      epochSnapshot,
      revisionSnapshot,
    };
  }

  private getValidCachedRead<T>(cacheKey: string, policy: ReadCachePolicy): T | undefined {
    const entry = this.readCache.get(cacheKey);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.readCache.delete(cacheKey);
      return undefined;
    }
    for (const domain of entry.domains) {
      if ((this.domainEpochs[domain] || 0) !== (entry.epochSnapshot[domain] || 0)) {
        this.readCache.delete(cacheKey);
        return undefined;
      }
      if ((this.currentRevision[domain] || '') !== (entry.revisionSnapshot[domain] || '')) {
        this.readCache.delete(cacheKey);
        return undefined;
      }
    }
    // Refresh insertion order for lightweight LRU eviction
    this.readCache.delete(cacheKey);
    this.readCache.set(cacheKey, entry);
    return cloneCachedValue(entry.data) as T;
  }

  private setCachedRead(cacheKey: string, policy: ReadCachePolicy, data: unknown): void {
    if (this.readCache.has(cacheKey)) {
      this.readCache.delete(cacheKey);
    }
    while (this.readCache.size >= MAX_READ_CACHE_ENTRIES) {
      const oldestKey = this.readCache.keys().next().value;
      if (!oldestKey) break;
      this.readCache.delete(oldestKey);
    }
    this.readCache.set(cacheKey, this.buildReadCacheEntry(policy, data));
  }

  public isGasHosted(): boolean {
    return (
      typeof window !== 'undefined' &&
      (window.location.hostname === 'script.google.com' ||
        window.location.hostname.endsWith('.googleusercontent.com')) &&
      Boolean(window.google?.script?.run)
    );
  }

  public getEndpoint(): string {
    return this.endpoint;
  }

  public setEndpoint(nextUrl: string): void {
    const trimmed = String(nextUrl || '').trim();
    if (!isValidGasEndpoint(trimmed)) {
      throw new Error(
        'URL endpoint harus berupa HTTPS Google Apps Script yang valid (https://script.google.com/macros/s/.../exec).',
      );
    }
    this.endpoint = trimmed;
    this.clearAllReadCaches();
    this.clearTabSession();
    try {
      localStorage.setItem('apotek_gas_endpoint_v1', trimmed);
    } catch {
      // Ignore storage failures
    }
  }

  public resetEndpoint(): void {
    this.endpoint = DEFAULT_GAS_ENDPOINT;
    this.clearAllReadCaches();
    this.clearTabSession();
    try {
      localStorage.removeItem('apotek_gas_endpoint_v1');
    } catch {
      // Ignore storage failures
    }
  }

  public isAuthenticated(): boolean {
    return Boolean(this.auth.accessToken || this.auth.refreshToken);
  }

  public getUser(): UserSession | null {
    return this.auth.user;
  }

  private makeRequestId(): string {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  private ensureMessageListener(): void {
    if (typeof window === 'undefined' || this.listenerAttached) return;
    this.listenerAttached = true;

    window.addEventListener('message', (event: MessageEvent<GatewayResponse>) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || data.channel !== 'APOTEK_PWA_GATEWAY_V1') {
        return;
      }
      if (!isTrustedGoogleOrigin(event.origin)) {
        return;
      }
      const id = String(data.requestId || '');
      if (!/^[A-Za-z0-9_-]{16,100}$/.test(id)) {
        return;
      }

      const done = this.completed.get(id);
      if (done && done.expiresAt > Date.now()) {
        this.postAck(event, id, data.deliveryTrace);
        return;
      }

      const late = this.lateWatches.get(id);
      if (late && late.expiresAt > Date.now()) {
        this.postAck(event, id, data.deliveryTrace);
        window.clearTimeout(late.cleanupTimer);
        this.lateWatches.delete(id);
        late.frame.remove();
        return;
      }

      const entry = this.pending.get(id);
      if (!entry) return;

      if (entry.method !== 'login' && data.result?.code === 'GATEWAY_REQUEST_IN_PROGRESS') {
        this.postAck(event, id, data.deliveryTrace);
        const retryMs = Math.max(1000, Math.min(5000, Number(data.result.retryAfterMs) || 2000));
        if (entry.retryTimer) window.clearTimeout(entry.retryTimer);
        entry.retryTimer = window.setTimeout(() => {
          if (this.pending.has(id) && entry.submitAttempt && entry.attempts < 7) {
            entry.submitAttempt(true);
          }
        }, retryMs);
        return;
      }

      if (entry.responseAccepted) {
        this.postAck(event, id, data.deliveryTrace);
        return;
      }

      entry.responseAccepted = true;
      this.postAck(event, id, data.deliveryTrace);
      window.clearTimeout(entry.timer);
      if (entry.retryTimer) window.clearTimeout(entry.retryTimer);
      if (entry.postLoadTimer) window.clearTimeout(entry.postLoadTimer);
      this.pending.delete(id);

      this.completed.set(id, {expiresAt: Date.now() + 12000, frame: entry.frame});
      window.setTimeout(() => {
        this.completed.delete(id);
        entry.frame.remove();
      }, 12000);

      if (!data.result || data.result.ok !== true) {
        const msg = String(data.result?.message || 'Permintaan backend gagal.');
        const err = new Error(msg) as Error & {code?: string};
        err.code = String(data.result?.code || 'BACKEND_ERROR');
        entry.reject(err);
        return;
      }

      entry.resolve(data.result.data);
    });
  }

  private postAck(
    event: MessageEvent,
    requestId: string,
    deliveryTrace?: {attempt?: number; elapsedMs?: number},
  ): void {
    try {
      if (event.source && typeof (event.source as Window).postMessage === 'function') {
        (event.source as Window).postMessage(
          {
            channel: 'APOTEK_PWA_GATEWAY_ACK_V1',
            requestId,
            ackVersion: '1.1',
            clientAckAt: Date.now(),
            deliveryAttempt: Number(deliveryTrace?.attempt) || null,
            deliveryElapsedMs: Number(deliveryTrace?.elapsedMs) || null,
          },
          event.origin,
        );
      }
    } catch {
      // Best effort ACK
    }
  }

  private rawPost<T = unknown>(method: string, args: unknown[], requestIdOverride?: string): Promise<T> {
    if (this.isGasHosted() && window.google?.script?.run) {
      return new Promise<T>((resolve, reject) => {
        const runner = window.google!.script!.run!
          .withSuccessHandler((res) => resolve(res as T))
          .withFailureHandler((err) => reject(new Error(err?.message || 'Pemanggilan GAS gagal.')));
        const fn = runner[method];
        if (typeof fn !== 'function') {
          reject(new Error(`Fungsi backend ${method} tidak ditemukan pada deployment Apps Script.`));
          return;
        }
        fn(...args);
      });
    }

    if (!isValidGasEndpoint(this.endpoint)) {
      return Promise.reject(new Error('Endpoint Google Apps Script belum valid atau belum dikonfigurasi.'));
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const err = new Error('Perangkat sedang offline. API server tidak dapat diakses.') as Error & {
        code?: string;
      };
      err.code = 'NETWORK_OFFLINE';
      return Promise.reject(err);
    }

    const requestId = requestIdOverride || this.makeRequestId();
    const isLookup = method === 'getBarcodeProductFast';
    const isHeavyOwnerCall =
      method === 'runSystemHealthCenter' ||
      method === 'runDataIntegrityCenter' ||
      method === 'runIntegrityEngineTenantAction' ||
      method === 'exportFullBackup' ||
      method === 'importFullBackup' ||
      method === 'runTahap4DFailureInjectionSuite';
    const constrained = isConstrainedNetwork();
    const timeoutMs = isLookup
      ? constrained
        ? 35000
        : 30000
      : isHeavyOwnerCall
        ? 180000
        : constrained
          ? 90000
          : 75000;

    return new Promise<T>((resolve, reject) => {
      const frame = document.createElement('iframe');
      frame.name = `apotek_gateway_${requestId.slice(0, 20)}`;
      frame.title = 'APOTEK Secure API Gateway';
      frame.setAttribute('aria-hidden', 'true');
      frame.tabIndex = -1;
      frame.style.cssText = 'position:absolute;width:1px;height:1px;left:-10000px;border:0';

      let dispatched = false;
      const submitAttempt = () => {
        if (!navigator.onLine) return;
        const entry = this.pending.get(requestId);
        if (!entry) return;
        if (entry.postLoadTimer) {
          window.clearTimeout(entry.postLoadTimer);
          entry.postLoadTimer = null;
        }
        entry.attempts += 1;
        dispatched = true;

        const form = document.createElement('form');
        form.method = 'POST';
        form.action = this.endpoint;
        form.target = frame.name;
        form.acceptCharset = 'UTF-8';
        form.style.display = 'none';

        const fields: Record<string, string> = {
          mode: 'pwa_api_v1',
          payloadVersion: '1',
          method,
          requestId,
          origin: window.location.origin,
          args: JSON.stringify(args),
        };

        Object.entries(fields).forEach(([k, v]) => {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = k;
          input.value = v;
          form.appendChild(input);
        });

        document.body.appendChild(form);
        try {
          form.submit();
        } catch (err) {
          form.remove();
          window.clearTimeout(entry.timer);
          if (entry.postLoadTimer) window.clearTimeout(entry.postLoadTimer);
          this.pending.delete(requestId);
          frame.remove();
          reject(err instanceof Error ? err : new Error('Gagal mengirim permintaan API.'));
          return;
        }
        window.setTimeout(() => form.remove(), 1000);
      };

      const timer = window.setTimeout(() => {
        const entry = this.pending.get(requestId);
        if (entry?.retryTimer) window.clearTimeout(entry.retryTimer);
        if (entry?.postLoadTimer) window.clearTimeout(entry.postLoadTimer);
        this.pending.delete(requestId);
        const cleanupTimer = window.setTimeout(() => {
          this.lateWatches.delete(requestId);
          frame.remove();
        }, 12000);
        this.lateWatches.set(requestId, {
          expiresAt: Date.now() + 12000,
          frame,
          cleanupTimer,
        });
        const timeoutErr = new Error(
          isLookup
            ? 'Pencarian barcode melewati batas waktu 30 detik.'
            : 'Gateway backend tidak memberikan respons tepat waktu. Periksa koneksi internet Anda lalu coba lagi.',
        ) as Error & {code?: string};
        timeoutErr.code = 'NETWORK_TIMEOUT';
        reject(timeoutErr);
      }, timeoutMs);

      this.pending.set(requestId, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
        method,
        frame,
        attempts: 0,
        responseAccepted: false,
        submitAttempt,
        retryTimer: null,
        postLoadTimer: null,
      });

      const attachResponseLoadListener = () => {
        frame.addEventListener('load', () => {
          if (!dispatched) return;
          try {
            const frameHref = frame.contentWindow?.location?.href || '';
            if (!frameHref || frameHref === 'about:blank') return;
          } catch {
            // Cross-origin frame (may be Apps Script response OR browser network error page).
          }
          const entry = this.pending.get(requestId);
          if (!entry || entry.responseAccepted) return;
          if (entry.postLoadTimer) window.clearTimeout(entry.postLoadTimer);
          const postLoadGraceMs = getPostLoadGraceMs(method);
          entry.postLoadTimer = window.setTimeout(() => {
            void (async () => {
              const current = this.pending.get(requestId);
              if (!current || current.responseAccepted) return;

              const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
              if (
                onlineNow &&
                shouldAutoRetryPostLoad(method) &&
                current.attempts < 2
              ) {
                this.emitDiagnosticLog({
                  source: 'GATEWAY',
                  level: 'WARN',
                  method,
                  requestId,
                  attempts: current.attempts,
                  message: `Belum ada balasan gateway pada ${method} — mencoba ulang otomatis (${current.attempts + 1}/2)...`,
                });
                current.submitAttempt?.(true);
                return;
              }

              window.clearTimeout(current.timer);
              if (current.retryTimer) window.clearTimeout(current.retryTimer);
              this.pending.delete(requestId);
              const cleanupTimer = window.setTimeout(() => {
                this.lateWatches.delete(requestId);
                frame.remove();
              }, 20000);
              this.lateWatches.set(requestId, {
                expiresAt: Date.now() + 20000,
                frame,
                cleanupTimer,
              });

              const endpointReachable = onlineNow
                ? await this.probeEndpointReachability(4500)
                : false;
              const isEmbedded = typeof window !== 'undefined' && window.top !== window.self;
              const classified = classifySilentIframeLoadError({
                origin: window.location.origin,
                isEmbedded,
                isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
                endpointReachable,
                isSlowConnection: isConstrainedNetwork(),
                method,
              });
              const err = new Error(classified.message) as Error & {code?: string};
              err.code = classified.code;
              reject(err);
            })();
          }, postLoadGraceMs);
        });
      };

      document.body.appendChild(frame);
      attachResponseLoadListener();
      submitAttempt();
    });
  }

  private async probeEndpointReachability(timeoutMs = 4500): Promise<boolean> {
    if (typeof fetch !== 'function' || !isValidGasEndpoint(this.endpoint)) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;
    try {
      const separator = this.endpoint.includes('?') ? '&' : '?';
      const url = `${this.endpoint}${separator}pwaWarmup=1&_t=${Date.now()}`;
      await fetch(url, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
        signal: controller?.signal,
      });
      return true;
    } catch {
      return false;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  }

  private rawPostTracked<T = unknown>(method: string, args: unknown[], requestIdOverride?: string): Promise<T> {
    const startedAt = performance.now();
    return this.rawPost<T>(method, args, requestIdOverride).then(
      (res) => {
        const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
        this.emitDiagnosticLog({
          source: 'GATEWAY',
          level: 'SUCCESS',
          method,
          durationMs,
          message: `${method} selesai (${durationMs} ms)`,
        });
        return res;
      },
      (err) => {
        const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
        this.emitDiagnosticLog({
          source: 'GATEWAY',
          level: 'ERROR',
          method,
          durationMs,
          message: err instanceof Error ? err.message : `${method} gagal.`,
        });
        throw err;
      },
    );
  }

  private applyAuthResponse(payload: unknown): AuthLoginResponse {
    const r = payload as {
      ok?: boolean;
      message?: string;
      accessToken?: string;
      refreshToken?: string;
      accessExpiresIn?: number;
      user?: UserSession;
      tenant?: Record<string, unknown>;
      profileComplete?: boolean;
      profileMissing?: string[];
      features?: string[];
      permissions?: string[];
      settings?: Record<string, unknown>;
      dataRevision?: Record<string, unknown>;
      dashboard?: DashboardPayload | null;
      notifications?: NotificationSummary;
      pendingOrdersCount?: number;
      branding?: (ApotekProfile & {receiptPrefs?: Partial<ReceiptPrefs> | null}) | null;
      master?: BootstrapData['master'];
    };

    if (!r || r.ok !== true || !r.accessToken || !r.refreshToken) {
      throw new Error(r?.message || 'Kredensial atau respons autentikasi tidak valid.');
    }

    this.auth = {
      accessToken: r.accessToken,
      refreshToken: r.refreshToken,
      accessDeadline: Date.now() + Math.max(30, Number(r.accessExpiresIn) || 900) * 1000,
      user: r.user || null,
      tenant: r.tenant || null,
    };

    if (r.dataRevision && typeof r.dataRevision === 'object') {
      this.syncRevision(r.dataRevision);
    }

    this.persistTabSession({
      features: Array.isArray(r.features) ? r.features : undefined,
      profileComplete: r.profileComplete,
      profileMissing: Array.isArray(r.profileMissing) ? r.profileMissing : undefined,
      lastActivityAt: Date.now(),
    });

    return {
      user: this.auth.user,
      profileComplete: r.profileComplete,
      profileMissing: r.profileMissing,
      features: Array.isArray(r.features) ? r.features : undefined,
      permissions: Array.isArray(r.permissions) ? r.permissions : undefined,
      settings: r.settings && typeof r.settings === 'object' ? r.settings : undefined,
      dataRevision:
        r.dataRevision && typeof r.dataRevision === 'object' ? r.dataRevision : undefined,
      dashboard: r.dashboard,
      notifications: r.notifications,
      pendingOrdersCount:
        typeof r.pendingOrdersCount === 'number' ? r.pendingOrdersCount : undefined,
      branding: r.branding,
      master: r.master,
    };
  }

  private async ensureAccessToken(): Promise<string> {
    if (this.auth.accessToken && Date.now() < this.auth.accessDeadline - 30000) {
      return this.auth.accessToken;
    }
    if (!this.auth.refreshToken) {
      throw new Error('Sesi autentikasi tidak aktif. Silakan masuk kembali.');
    }
    if (this.refreshPromise) {
      return this.refreshPromise;
    }
    const token = this.auth.refreshToken;
    this.refreshPromise = (async () => {
      try {
        const res = await this.rawPostTracked('pwaRefreshV12', [token]);
        this.applyAuthResponse(res);
        this.emitDiagnosticLog({
          source: 'AUTH',
          level: 'SUCCESS',
          method: 'pwaRefreshV12',
          message: 'Token sesi PWA berhasil diperbarui.',
        });
        return this.auth.accessToken;
      } catch (err) {
        this.clearTabSession();
        throw err;
      }
    })().finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  public async login(email: string, password: string, options?: LoginFastOptions) {
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) {
      throw new Error('Email dan password wajib diisi.');
    }
    this.clearAllReadCaches();
    this.clearTabSession();
    const baseDeviceInfo = options?.deviceInfo || getCurrentDeviceInfo();
    const detectedIp = normalizeIpAddress(baseDeviceInfo.ipAddress) || (await fetchPublicIpAddress(2500));
    const deviceInfo: DeviceInfoPayload = detectedIp
      ? {...baseDeviceInfo, ipAddress: detectedIp}
      : baseDeviceInfo;
    const payloadOptions: LoginFastOptions = {
      ...(options || {}),
      deviceInfo,
    };
    const args: unknown[] = [cleanEmail, cleanPass, payloadOptions];
    const res = await this.rawPostTracked('pwaLoginV12', args);
    const applied = this.applyAuthResponse(res);
    this.emitDiagnosticLog({
      source: 'AUTH',
      level: 'SUCCESS',
      method: 'pwaLoginV12',
      message: `Login berhasil sebagai ${applied.user?.email || cleanEmail} · ${deviceInfo.summary}`,
    });
    return applied;
  }

  public async logout(): Promise<void> {
    const access = this.auth.accessToken;
    const refresh = this.auth.refreshToken;
    this.clearAllReadCaches();
    this.clearTabSession();
    this.auth = {
      accessToken: '',
      refreshToken: '',
      accessDeadline: 0,
      user: null,
      tenant: null,
    };
    try {
      if (access || refresh) {
        await this.rawPostTracked('pwaLogoutV12', [access, refresh]);
      }
    } catch {
      // Local memory state is already cleared
    }
  }

  private executeCall<T = unknown>(
    method: string,
    args: unknown[],
    options?: {bypassCache?: boolean},
  ): Promise<T> {
    if (PUBLIC_AUTH_METHODS.has(method)) {
      return this.rawPostTracked<T>(method, args);
    }

    const isRead = READ_METHODS.has(method);
    const cacheKey = `${method}|${JSON.stringify(args)}`;
    const policy = isRead ? resolveCachePolicy(method, args) : null;
    const snapshotEligible = isRead && PERSISTENT_SNAPSHOT_METHODS.has(method);
    const snapshotScope = this.getSnapshotScope();

    if (options?.bypassCache) {
      this.readCache.delete(cacheKey);
    } else if (isRead && policy) {
      const cached = this.getValidCachedRead<T>(cacheKey, policy);
      if (cached !== undefined) {
        this.emitDiagnosticLog({
          source: 'CACHE',
          level: 'INFO',
          method,
          durationMs: 0,
          message: `${method} dilayani dari cache memori lokal`,
        });
        return Promise.resolve(cached);
      }
    }

    // Immediate offline snapshot serving (avoids waiting on dead radio)
    if (
      snapshotEligible &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false
    ) {
      const snap = loadReadSnapshot<T>(snapshotScope, method, args);
      if (snap) {
        this.emitCachedFallback({method, savedAt: snap.savedAt, reason: 'offline'});
        this.emitDiagnosticLog({
          source: 'CACHE',
          level: 'WARN',
          method,
          durationMs: 0,
          message: `${method} disajikan dari snapshot lokal (offline)`,
        });
        return Promise.resolve(snap.data);
      }
    }

    if (isRead && !options?.bypassCache && this.inflightReads.has(cacheKey)) {
      return this.inflightReads.get(cacheKey) as Promise<T>;
    }

    const task = (async () => {
      const maxAttempts = isRead ? 3 : 1;
      let lastErr: unknown;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const accessToken = await this.ensureAccessToken();
          const result =
            method === 'validateSession'
              ? await this.rawPostTracked<T>('validateSession', [accessToken])
              : await this.rawPostTracked<T>(method, [accessToken, ...args]);

          if (isRead) {
            if (method === 'getDataRevision' && result && typeof result === 'object') {
              this.syncRevision(result as Record<string, unknown>);
            } else if (
              (method === 'bootstrap' ||
                method === 'bootstrapShell' ||
                method === 'bootstrapStartupBundle' ||
                method === 'getDashboardFastBundle') &&
              result &&
              typeof result === 'object' &&
              'dataRevision' in (result as Record<string, unknown>)
            ) {
              this.syncRevision(
                (result as {dataRevision?: Record<string, unknown>}).dataRevision,
              );
            }
            if (policy) {
              this.setCachedRead(cacheKey, policy, result);
            }
            if (snapshotEligible) {
              saveReadSnapshot(snapshotScope, method, args, result);
            }
            if (this.lastCachedFallback) {
              this.emitCachedFallback(null);
            }
          } else {
            const affectedDomains = MUTATION_DOMAIN_MAP[method];
            this.invalidateCache(affectedDomains);
          }

          return result;
        } catch (err) {
          lastErr = err;
          if (isRead && attempt < maxAttempts && isRetryableReadNetworkError(err)) {
            const delayMs = getReadRetryDelayMs(attempt);
            this.emitDiagnosticLog({
              source: 'GATEWAY',
              level: 'WARN',
              method,
              attempts: attempt,
              message: `Koneksi lambat pada ${method}, mencoba ulang otomatis (${attempt + 1}/${maxAttempts}) dalam ${delayMs} ms...`,
            });
            await new Promise<void>((resolve) => {
              window.setTimeout(resolve, delayMs);
            });
            continue;
          }
          break;
        }
      }

      if (snapshotEligible && isSafeNetworkOfflineError(lastErr)) {
        const snap = loadReadSnapshot<T>(snapshotScope, method, args);
        if (snap) {
          const reason =
            typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'offline'
              : 'network';
          this.emitCachedFallback({method, savedAt: snap.savedAt, reason});
          this.emitDiagnosticLog({
            source: 'CACHE',
            level: 'WARN',
            method,
            message: `${method} gagal tersambung; menyajikan data tersimpan lokal`,
          });
          return snap.data;
        }
      }

      throw lastErr;
    })();

    if (isRead) {
      this.inflightReads.set(cacheKey, task);
      task.finally(() => {
        if (this.inflightReads.get(cacheKey) === task) {
          this.inflightReads.delete(cacheKey);
        }
      });
    }

    return task;
  }

  public call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    return this.executeCall<T>(method, args);
  }

  public callFresh<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    return this.executeCall<T>(method, args, {bypassCache: true});
  }
}

export const apotekApi = new ApotekSecureClient();
