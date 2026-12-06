import React, {createContext, useCallback, useContext, useEffect, useState} from 'react';
import {apotekApi} from '../services/apotekApi';
import type {
  ApotekProfile,
  AppPageId,
  BootstrapData,
  CartItem,
  NotificationSummary,
  OfflineSaleQueueItem,
  ReceiptPrefs,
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
  user: UserSession | null;
  data: BootstrapData | null;
  profile: ApotekProfile;
  notifications: NotificationSummary;
  activePage: AppPageId;
  setActivePage: (page: AppPageId) => void;
  stockPreset: StockFilterPreset | null;
  openStockWithPreset: (preset: StockFilterPreset) => void;
  clearStockPreset: () => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  offlineQueue: OfflineSaleQueueItem[];
  enqueueOfflineSale: (item: OfflineSaleQueueItem) => void;
  syncOfflineQueue: (includeFailed?: boolean) => Promise<void>;
  isSyncingOffline: boolean;
  receiptPrefs: ReceiptPrefs;
  saveReceiptPrefs: (next: ReceiptPrefs) => void;
  toasts: ToastMessage[];
  showToast: (message: string, kind?: ToastKind) => void;
  dismissToast: (id: string) => void;
  confirmState: ConfirmState | null;
  askConfirm: (options: ConfirmOptions) => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  gasEndpoint: string;
  updateGasEndpoint: (url: string) => void;
  resetGasEndpoint: () => void;
}

const DEFAULT_RECEIPT_PREFS: ReceiptPrefs = {
  printerName: '',
  receiptWidth: '80',
  fontSize: '11',
  headerAlign: 'center',
  showAddress: true,
  showReceiptNo: true,
  showPayment: true,
  showTransactionType: true,
  showSubtotal: true,
  showDiscount: true,
  showTax: true,
  showCashInfo: true,
  showThankYou: true,
  footerText: 'Terima kasih telah berbelanja. Semoga lekas sehat.',
};

const OFFLINE_QUEUE_KEY = 'apotek_react_offline_queue_v1';
const RECEIPT_PREFS_KEY = 'apotek_printer_struk_v2';
const THEME_STORAGE_KEY = 'apotek_theme_mode_v1';

const ApotekContext = createContext<ApotekContextValue | null>(null);

export function ApotekProvider({children}: {children: React.ReactNode}) {
  const isOnline = useOnlineStatus();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [user, setUser] = useState<UserSession | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [profile, setProfile] = useState<ApotekProfile>({});
  const [notifications, setNotifications] = useState<NotificationSummary>({
    lowStock: [],
    expired: [],
    expiring: [],
  });
  const [activePage, setActivePage] = useState<AppPageId>('dashboard');
  const [stockPreset, setStockPreset] = useState<StockFilterPreset | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [gasEndpoint, setGasEndpoint] = useState<string>(() => apotekApi.getEndpoint());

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
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });

  const [receiptPrefs, setReceiptPrefs] = useState<ReceiptPrefs>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RECEIPT_PREFS_KEY) || '{}');
      return {...DEFAULT_RECEIPT_PREFS, ...saved};
    } catch {
      return DEFAULT_RECEIPT_PREFS;
    }
  });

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
      window.setTimeout(() => dismissToast(id), 4200);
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

  const saveReceiptPrefs = useCallback(
    (next: ReceiptPrefs) => {
      setReceiptPrefs(next);
      try {
        localStorage.setItem(RECEIPT_PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      showToast('Pengaturan tampilan struk berhasil disimpan.');
    },
    [showToast],
  );

  const persistOfflineQueue = useCallback((next: OfflineSaleQueueItem[]) => {
    setOfflineQueue(next);
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const enqueueOfflineSale = useCallback(
    (item: OfflineSaleQueueItem) => {
      persistOfflineQueue([...offlineQueue, item]);
      showToast('Transaksi disimpan lokal dalam antrean offline.', 'warning');
    },
    [offlineQueue, persistOfflineQueue, showToast],
  );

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

  const refreshBootstrap = useCallback(async () => {
    if (!apotekApi.isAuthenticated()) return;
    setIsBootstrapping(true);
    try {
      const boot = await apotekApi.call<BootstrapData>('bootstrap');
      setData(boot);
      if (boot.user) setUser(boot.user);
      if (boot.apotek) setProfile(boot.apotek);
      void refreshNotifications();
    } finally {
      setIsBootstrapping(false);
    }
  }, [refreshNotifications]);

  const syncOfflineQueue = useCallback(
    async (includeFailed = false) => {
      if (isSyncingOffline || !isOnline || !apotekApi.isAuthenticated()) return;
      const targets = offlineQueue.filter(
        (x) => x.status === 'PENDING' || (includeFailed && x.status === 'FAILED'),
      );
      if (!targets.length) return;

      setIsSyncingOffline(true);
      const updated = [...offlineQueue];
      let successCount = 0;
      let failCount = 0;

      try {
        for (let i = 0; i < updated.length; i += 1) {
          const item = updated[i];
          if (item.status !== 'PENDING' && !(includeFailed && item.status === 'FAILED')) {
            continue;
          }
          try {
            await apotekApi.call('saveSale', item.payload);
            updated[i] = {...item, status: 'SYNCED', error: ''};
            successCount += 1;
          } catch (err) {
            updated[i] = {
              ...item,
              status: 'FAILED',
              error: err instanceof Error ? err.message : 'Gagal sinkronisasi.',
            };
            failCount += 1;
          }
        }
        persistOfflineQueue(updated);
        if (successCount > 0) {
          await refreshBootstrap();
        }
        if (successCount > 0 || failCount > 0) {
          showToast(
            `Sinkronisasi offline selesai: ${successCount} berhasil${failCount ? `, ${failCount} gagal` : ''}.`,
            failCount > 0 ? 'warning' : 'success',
          );
        }
      } finally {
        setIsSyncingOffline(false);
      }
    },
    [isSyncingOffline, isOnline, offlineQueue, persistOfflineQueue, refreshBootstrap, showToast],
  );

  useEffect(() => {
    if (isOnline && isAuthenticated && offlineQueue.some((x) => x.status === 'PENDING')) {
      void syncOfflineQueue(false);
    }
  }, [isOnline, isAuthenticated, offlineQueue, syncOfflineQueue]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const auth = await apotekApi.login(email, password);
      setUser(auth.user);
      setIsAuthenticated(true);
      await refreshBootstrap();
      setActivePage(auth.profileComplete === false ? 'profilApotek' : 'dashboard');
      showToast(`Selamat datang, ${auth.user?.nama || 'Pengguna'}.`);
    },
    [refreshBootstrap, showToast],
  );

  const signOut = useCallback(async () => {
    await apotekApi.logout();
    setIsAuthenticated(false);
    setUser(null);
    setData(null);
    setCart([]);
    setActivePage('dashboard');
    showToast('Anda telah keluar dari sistem.', 'info');
  }, [showToast]);

  const updateGasEndpoint = useCallback(
    (url: string) => {
      apotekApi.setEndpoint(url);
      setGasEndpoint(apotekApi.getEndpoint());
      showToast('Endpoint API Apps Script diperbarui.');
    },
    [showToast],
  );

  const resetGasEndpoint = useCallback(() => {
    apotekApi.resetEndpoint();
    setGasEndpoint(apotekApi.getEndpoint());
    showToast('Endpoint dikembalikan ke URL default aplikasi.');
  }, [showToast]);

  const openStockWithPreset = useCallback((preset: StockFilterPreset) => {
    setStockPreset(preset);
    setActivePage('stok');
  }, []);

  const clearStockPreset = useCallback(() => setStockPreset(null), []);

  return (
    <ApotekContext.Provider
      value={{
        isOnline,
        isAuthenticated,
        isBootstrapping,
        user,
        data,
        profile,
        notifications,
        activePage,
        setActivePage,
        stockPreset,
        openStockWithPreset,
        clearStockPreset,
        darkMode,
        toggleDarkMode,
        cart,
        setCart,
        offlineQueue,
        enqueueOfflineSale,
        syncOfflineQueue,
        isSyncingOffline,
        receiptPrefs,
        saveReceiptPrefs,
        toasts,
        showToast,
        dismissToast,
        confirmState,
        askConfirm,
        signIn,
        signOut,
        refreshBootstrap,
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
