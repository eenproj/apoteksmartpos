import type {UserSession} from '../types/apotek';
import {
  DEFAULT_GAS_ENDPOINT,
  isTrustedGoogleOrigin,
  isValidGasEndpoint,
  resolveInitialGasEndpoint,
} from './security';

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

const READ_METHODS = new Set([
  'bootstrap',
  'bootstrapShell',
  'getBootstrapMaster',
  'getBootstrapProducts',
  'getBootstrapProductsPage',
  'getDashboard',
  'getDashboardChart',
  'getNotifications',
  'getPurchaseOrderOptions',
  'getPurchasePlanOptions',
  'getPurchaseInvoiceOptions',
  'getPurchaseInvoicePlanOptions',
  'getPurchaseOrderPrintData',
  'getPurchaseReturnPrintData',
  'getApotekBranding',
  'getApotekProfile',
  'getApotekProfileStatus',
  'getConfig',
  'getKasirRecentTransactions',
  'getSalesNotificationFeed',
  'getStockCard',
  'getStockHistory',
  'getReportPreview',
  'getInventory',
  'getInventoryPage',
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
  private refreshPromise: Promise<string> | null = null;
  private listenerAttached = false;

  constructor() {
    this.ensureMessageListener();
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
    try {
      localStorage.setItem('apotek_gas_endpoint_v1', trimmed);
    } catch {
      // Ignore storage failures
    }
  }

  public resetEndpoint(): void {
    this.endpoint = DEFAULT_GAS_ENDPOINT;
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
      return Promise.reject(new Error('Perangkat sedang offline. API server tidak dapat diakses.'));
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
    const timeoutMs = isLookup ? 30000 : isHeavyOwnerCall ? 180000 : 75000;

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
        reject(
          new Error(
            isLookup
              ? 'Pencarian barcode melewati batas waktu 30 detik.'
              : 'Gateway backend tidak memberikan respons tepat waktu. Periksa koneksi Anda.',
          ),
        );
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
          const entry = this.pending.get(requestId);
          if (!entry || entry.responseAccepted) return;
          if (entry.postLoadTimer) window.clearTimeout(entry.postLoadTimer);
          entry.postLoadTimer = window.setTimeout(() => {
            const current = this.pending.get(requestId);
            if (!current || current.responseAccepted) return;
            window.clearTimeout(current.timer);
            if (current.retryTimer) window.clearTimeout(current.retryTimer);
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
            const isEmbedded = typeof window !== 'undefined' && window.top !== window.self;
            reject(
              new Error(
                isEmbedded
                  ? `Aplikasi sedang dibuka di dalam iframe/preview sehingga balasan gateway (window.top.postMessage ke "${window.location.origin}") terblokir. Buka langsung di tab browser utama.`
                  : `Backend Apps Script merespons tanpa pesan gateway (kemungkinan origin "${window.location.origin}" belum didaftarkan / Forbidden atau deployment lama). Pastikan configurePwaGatewayOrigins(['${window.location.origin}']) sudah dijalankan lalu coba lagi.`,
              ),
            );
          }, 20000);
        });
      };

      frame.addEventListener(
        'load',
        () => {
          window.setTimeout(() => {
            if (!this.pending.has(requestId)) return;
            attachResponseLoadListener();
            submitAttempt();
          }, 0);
        },
        {once: true},
      );

      frame.src = 'about:blank';
      document.body.appendChild(frame);
    });
  }

  private applyAuthResponse(payload: unknown): {
    user: UserSession | null;
    profileComplete?: boolean;
    profileMissing?: string[];
  } {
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

    return {
      user: this.auth.user,
      profileComplete: r.profileComplete,
      profileMissing: r.profileMissing,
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
      const res = await this.rawPost('pwaRefreshV12', [token]);
      this.applyAuthResponse(res);
      return this.auth.accessToken;
    })().finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  public async login(email: string, password: string) {
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) {
      throw new Error('Email dan password wajib diisi.');
    }
    const res = await this.rawPost('pwaLoginV12', [cleanEmail, cleanPass]);
    return this.applyAuthResponse(res);
  }

  public async logout(): Promise<void> {
    const access = this.auth.accessToken;
    const refresh = this.auth.refreshToken;
    this.auth = {
      accessToken: '',
      refreshToken: '',
      accessDeadline: 0,
      user: null,
      tenant: null,
    };
    try {
      if (access || refresh) {
        await this.rawPost('pwaLogoutV12', [access, refresh]);
      }
    } catch {
      // Local memory state is already cleared
    }
  }

  public async call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    if (PUBLIC_AUTH_METHODS.has(method)) {
      return this.rawPost<T>(method, args);
    }

    const canDedupe = READ_METHODS.has(method);
    const cacheKey = `${method}|${JSON.stringify(args)}`;
    if (canDedupe && this.inflightReads.has(cacheKey)) {
      return this.inflightReads.get(cacheKey) as Promise<T>;
    }

    const task = (async () => {
      const accessToken = await this.ensureAccessToken();
      if (method === 'validateSession') {
        return this.rawPost<T>('validateSession', [accessToken]);
      }
      return this.rawPost<T>(method, [accessToken, ...args]);
    })();

    if (canDedupe) {
      this.inflightReads.set(cacheKey, task);
      task.finally(() => {
        if (this.inflightReads.get(cacheKey) === task) {
          this.inflightReads.delete(cacheKey);
        }
      });
    }

    return task;
  }
}

export const apotekApi = new ApotekSecureClient();
