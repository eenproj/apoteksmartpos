import React, {useEffect, useMemo, useState} from 'react';
import {
  Activity,
  Archive,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  ChevronDown,
  ClipboardList,
  Code2,
  DatabaseBackup,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderKanban,
  HeartPulse,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  PackageCheck,
  Percent,
  Pill,
  Printer,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Sun,
  Tags,
  Trash2,
  Truck,
  UserCog,
  Users,
  Warehouse,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {
  formatOfflineVaultExpiryId,
  OFFLINE_VAULT_DEFAULT_TTL_DAYS,
  validateOfflineCredentials,
} from '../services/offlineSessionVault';
import {sanitizeImageSrc} from '../services/security';
import type {AppPageId} from '../types/apotek';
import {prefetchRoute, scheduleIdleRoutePrefetch} from '../utils/routePrefetch';
import {OfflineIndicator} from './OfflineIndicator';
import {PWAInstallButton} from './PWAInstallButton';

interface NavGroup {
  id: string;
  label: string;
  ownerOnly?: boolean;
  adminOnly?: boolean;
  items: Array<{
    id: AppPageId;
    label: string;
    icon: React.ComponentType<{className?: string; width?: number; height?: number}>;
    adminOnly?: boolean;
    ownerOnly?: boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'penjualan',
    label: 'Kasir & Penjualan',
    items: [
      {id: 'kasir', label: 'Menu Kasir', icon: ShoppingCart},
      {id: 'penjualan', label: 'Daftar Penjualan', icon: ReceiptText},
      {id: 'returJual', label: 'Retur Penjualan', icon: RotateCcw},
    ],
  },
  {
    id: 'persediaan',
    label: 'Persediaan',
    items: [
      {id: 'stok', label: 'Stok & Batch', icon: Boxes},
      {id: 'opname', label: 'Stok Opname', icon: ClipboardList},
      {id: 'kartuStok', label: 'Kartu Stok Mutasi', icon: History},
    ],
  },
  {
    id: 'pembelian',
    label: 'Pembelian',
    items: [
      {id: 'rencana', label: 'Rencana Pembelian', icon: FolderKanban},
      {id: 'pesanan', label: 'Pesanan (PO)', icon: ShoppingBag},
      {id: 'pembelian', label: 'Faktur Pembelian', icon: PackageCheck},
      {id: 'returBeli', label: 'Retur Pembelian', icon: RotateCcw},
    ],
  },
  {
    id: 'master',
    label: 'Master Data',
    items: [
      {id: 'produk', label: 'Master Produk', icon: Pill},
      {id: 'kategori', label: 'Kategori', icon: Tags},
      {id: 'satuan', label: 'Satuan', icon: Scale},
      {id: 'rak', label: 'Rak', icon: Warehouse},
      {id: 'supplier', label: 'Supplier', icon: Truck},
      {id: 'users', label: 'Pengguna', icon: Users},
    ],
  },
  {
    id: 'laporan',
    label: 'Laporan & Pengaturan',
    items: [
      {id: 'laporan', label: 'Laporan PDF / Excel', icon: FileSpreadsheet},
      {id: 'profilApotek', label: 'Profil Apotek', icon: Building2},
      {id: 'pengaturan', label: 'Pajak & Diskon', icon: Percent},
      {id: 'backupRestore', label: 'Backup & Restore', icon: DatabaseBackup},
      {id: 'printerStruk', label: 'Printer & Struk', icon: Printer},
      {id: 'auditLog', label: 'Audit Log', icon: Activity},
      {id: 'panduan', label: 'Panduan Aplikasi', icon: BookOpen},
      {id: 'hostingModular', label: 'GitHub & Modul GAS', icon: Code2, ownerOnly: true},
    ],
  },
  {
    id: 'ownerLicensing',
    label: 'Lisensi & Toko',
    ownerOnly: true,
    items: [
      {id: 'licenses', label: 'Daftar Lisensi', icon: KeyRound, ownerOnly: true},
      {id: 'tenants', label: 'Manajemen Toko', icon: Store, ownerOnly: true},
    ],
  },
  {
    id: 'ownerHealth',
    label: 'System Health Center',
    items: [
      {id: 'systemHealthDashboard', label: 'Health & Integritas', icon: ShieldCheck},
      {id: 'systemHealth', label: 'System Health', icon: HeartPulse},
      {id: 'dataIntegrity', label: 'Data Integrity Engine', icon: ShieldAlert},
      {id: 'pwaOfflineSync', label: 'Sinkronisasi Offline PWA', icon: RefreshCw},
      {id: 'realtimeLogs', label: 'Diagnostik Log Real-Time', icon: Activity},
      {id: 'dataArchiving', label: 'Arsip & Retensi Data', icon: Archive},
    ],
  },
];

const PAGE_LABELS: Record<AppPageId, string> = {
  dashboard: 'Dashboard',
  kasir: 'Menu Kasir POS',
  penjualan: 'Daftar Penjualan',
  returJual: 'Retur Penjualan',
  stok: 'Stok & Batch Persediaan',
  opname: 'Stok Opname',
  kartuStok: 'Kartu Stok Mutasi',
  rencana: 'Rencana Pembelian',
  pesanan: 'Pesanan Pembelian (PO)',
  pembelian: 'Faktur Pembelian',
  returBeli: 'Retur Pembelian',
  produk: 'Master Produk',
  kategori: 'Master Kategori',
  satuan: 'Master Satuan',
  rak: 'Master Rak',
  supplier: 'Master Supplier',
  users: 'Manajemen Pengguna',
  laporan: 'Laporan Keuangan & Stok',
  profilApotek: 'Profil Apotek',
  pengaturan: 'Konfigurasi Pajak & Diskon',
  backupRestore: 'Backup & Restore',
  printerStruk: 'Pengaturan Printer & Struk',
  auditLog: 'Audit Log Aktivitas',
  hostingModular: 'GitHub Hosting & Modul GAS',
  panduan: 'Panduan Penggunaan Aplikasi',
  licenses: 'Lisensi Penggunaan',
  tenants: 'Manajemen Toko (Tenant)',
  systemHealthDashboard: 'Dashboard Health & Integritas',
  systemHealth: 'System Health Monitor',
  dataIntegrity: 'Integrity Diagnosis & Repair Engine',
  pwaOfflineSync: 'Sinkronisasi Offline PWA',
  realtimeLogs: 'Diagnostik Log Real-Time',
  dataArchiving: 'Arsip & Retensi Data',
};

const HeaderClock: React.FC = React.memo(() => {
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit', second: '2-digit'}),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span className="hidden min-w-[68px] text-right font-mono text-xs text-slate-500 xl:inline tabular-nums dark:text-slate-400">
      {clockText}
    </span>
  );
});

HeaderClock.displayName = 'HeaderClock';

export const AppShell: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {
    isOnline,
    user,
    profile,
    profileComplete,
    profileMissing,
    hasFeature,
    notifications,
    pendingOrdersCount,
    activePage,
    setActivePage,
    darkMode,
    toggleDarkMode,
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
    changeMyPassword,
    refreshBootstrap,
    isBootstrapping,
    openStockWithPreset,
    offlineQueue,
    offlineMutationQueue,
    syncOfflineQueue,
    showToast,
  } = useApotek();

  const hasUsableOfflineVault =
    offlineVaultMeta.exists && !offlineVaultMeta.isExpired && offlineVaultMeta.endpointMatches;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'expired' | 'expiring' | 'lowStock'>('all');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);

  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [offlinePwd, setOfflinePwd] = useState('');
  const [offlineTtlDraft, setOfflineTtlDraft] = useState(
    () => offlineVaultTtlDays || OFFLINE_VAULT_DEFAULT_TTL_DAYS,
  );
  const [showOfflinePwd, setShowOfflinePwd] = useState(false);
  const [offlineError, setOfflineError] = useState('');
  const [offlineSaving, setOfflineSaving] = useState(false);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    penjualan: true,
    persediaan: true,
    pembelian: false,
    master: false,
    laporan: false,
    ownerLicensing: false,
    ownerHealth: true,
  });

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const role = String(user?.role || '').toUpperCase();
  const isAdmin = role === 'ADMIN';
  const isOwner = isAdmin && Boolean(user?.isLicenseOwner);

  useEffect(() => {
    if (!profileComplete && !isOwner) return;
    const candidates: AppPageId[] = ['kasir', 'stok', 'penjualan', 'dashboard'];
    const allowed = candidates.filter((id) => {
      if (id === activePage) return false;
      if (isOwner) return true;
      if (id === 'kasir') return hasFeature('kasir') || hasFeature('kasirRecent');
      return hasFeature(id);
    });
    return scheduleIdleRoutePrefetch(allowed, 3);
  }, [activePage, hasFeature, isOwner, profileComplete]);

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.filter((g) => (!g.ownerOnly || isOwner) && (!g.adminOnly || isAdmin))
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          if (item.ownerOnly) return isOwner;
          if (item.adminOnly) return isAdmin;
          if (item.id === 'panduan') return true;
          if (!profileComplete && !isOwner && item.id !== 'profilApotek') return false;
          if (item.id === 'kasir') {
            return hasFeature('kasir') || hasFeature('kasirRecent');
          }
          return hasFeature(item.id);
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [isOwner, isAdmin, hasFeature, profileComplete]);

  const alertCount = useMemo(
    () =>
      notifications.lowStock.length +
      notifications.expired.length +
      notifications.expiring.length,
    [notifications],
  );

  const pendingOffline = useMemo(
    () =>
      offlineQueue.filter(
        (x) => x.status === 'PENDING' || x.status === 'SYNCING' || x.status === 'FAILED',
      ).length,
    [offlineQueue],
  );

  const pendingOfflineTotal = useMemo(
    () =>
      pendingOffline +
      offlineMutationQueue.filter(
        (x) => x.status === 'PENDING' || x.status === 'SYNCING' || x.status === 'FAILED',
      ).length,
    [offlineMutationQueue, pendingOffline],
  );

  const showOfflineEncryptedBanner =
    !isOnline && (hasUsableOfflineVault || isOfflineSession);
  const canOpenPwaSync = isOwner || hasFeature('pwaOfflineSync');

  const safeLogo = sanitizeImageSrc(profile.logoData);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({...prev, [id]: !prev[id]}));
  };

  const navigateTo = (id: AppPageId) => {
    if (!profileComplete && !isOwner && id !== 'profilApotek' && id !== 'panduan') {
      showToast('Lengkapi Profil Apotek terlebih dahulu sebelum membuka modul lain.', 'warning');
      setActivePage('profilApotek');
    } else {
      setActivePage(id);
    }
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setUserMenuOpen(false);
  };

  const submitPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPwd || !newPwd) {
      showToast('Password lama dan baru wajib diisi.', 'warning');
      return;
    }
    if (newPwd.length < 6) {
      showToast('Password baru minimal 6 karakter.', 'warning');
      return;
    }
    if (newPwd !== confirmPwd) {
      showToast('Konfirmasi password baru tidak cocok.', 'error');
      return;
    }
    setPwdSaving(true);
    try {
      await changeMyPassword(oldPwd, newPwd);
      setPwdModalOpen(false);
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah password.', 'error');
    } finally {
      setPwdSaving(false);
    }
  };

  const openOfflineModal = () => {
    setUserMenuOpen(false);
    setOfflinePwd('');
    setOfflineTtlDraft(offlineVaultTtlDays || OFFLINE_VAULT_DEFAULT_TTL_DAYS);
    setOfflineError('');
    setShowOfflinePwd(false);
    setOfflineModalOpen(true);
  };

  const submitOfflineVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setOfflineError('');
    const check = validateOfflineCredentials(user?.email || '', offlinePwd);
    if (!check.valid) {
      setOfflineError(check.error || 'Masukkan password akun Anda.');
      return;
    }
    setOfflineSaving(true);
    try {
      await saveOfflineVaultWithPassword(offlinePwd, offlineTtlDraft);
      setOfflinePwd('');
      setOfflineModalOpen(false);
    } catch (err) {
      setOfflineError(
        err instanceof Error ? err.message : 'Gagal memperbarui sesi offline terenkripsi.',
      );
    } finally {
      setOfflineSaving(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          {safeLogo ? (
            <img
              src={safeLogo}
              alt="Logo Apotek"
              width={36}
              height={36}
              referrerPolicy="no-referrer"
              className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-1"
            />
          ) : (
            <img
              src="./icon.svg"
              alt="APOTEK SMART POS"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-lg"
            />
          )}
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-white">
              {profile.namaApotek || 'Apotek Smart'}
            </div>
            {user?.tenantCode && (
              <div className="truncate font-mono text-[10px] text-cyan-400">
                {user.tenantCode}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Tutup menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        {profileComplete && hasFeature('dashboard') && (
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            onMouseEnter={() => prefetchRoute('dashboard')}
            onFocus={() => prefetchRoute('dashboard')}
            onTouchStart={() => prefetchRoute('dashboard')}
            className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap transition ${
              activePage === 'dashboard'
                ? 'bg-cyan-700 text-white'
                : 'text-slate-300 hover:bg-slate-900 hover:text-white'
            }`}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span>Dashboard</span>
          </button>
        )}

        {visibleGroups.map((group) => {
          const isOpen = Boolean(openGroups[group.id]) || group.items.some((i) => i.id === activePage);
          const hasActiveChild = group.items.some((i) => i.id === activePage);

          return (
            <div key={group.id} className="pt-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isOpen}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-xs font-bold tracking-wide transition ${
                  hasActiveChild ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="truncate">{group.label}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="mt-1 space-y-0.5 pl-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        onMouseEnter={() => prefetchRoute(item.id)}
                        onFocus={() => prefetchRoute(item.id)}
                        onTouchStart={() => prefetchRoute(item.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition ${
                          active
                            ? 'bg-cyan-700/90 text-white'
                            : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'stok' && notifications.lowStock.length > 0 && (
                          <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                            {notifications.lowStock.length}
                          </span>
                        )}
                        {item.id === 'pesanan' && pendingOrdersCount > 0 && (
                          <span className="font-mono text-xs font-bold text-cyan-300 tabular-nums">
                            {pendingOrdersCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-slate-800/80 p-3">
        <div className="mb-2 px-2 text-xs text-slate-400">
          <div className="truncate font-semibold text-slate-200">{user?.nama || 'Pengguna'}</div>
          <div className="truncate">
            {user?.role || 'STAFF'} · {user?.email || '-'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-rose-300 transition hover:bg-rose-950/50 hover:text-rose-200"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex h-[60px] items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Menu className="h-4 w-4" width={16} height={16} />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="hidden font-bold tracking-tight whitespace-nowrap text-slate-900 sm:inline dark:text-white">
                  APOTEK · SMART POS
                </span>
                <span className="hidden text-slate-400 sm:inline" aria-hidden="true">
                  /
                </span>
                <span className="truncate font-semibold text-cyan-700 dark:text-cyan-400">
                  {PAGE_LABELS[activePage]}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {pendingOffline > 0 && isOnline && (
                <button
                  type="button"
                  onClick={() => void syncOfflineQueue(true)}
                  className="hidden items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-amber-800 hover:bg-amber-100 sm:inline-flex"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" width={14} height={14} />
                  <span>Sinkronkan ({pendingOffline})</span>
                </button>
              )}

              <HeaderClock />

              <span
                className={`hidden items-center gap-1.5 text-xs font-medium whitespace-nowrap md:inline-flex ${
                  isOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {isOnline ? (
                  <Wifi className="h-3.5 w-3.5 shrink-0" width={14} height={14} />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 shrink-0" width={14} height={14} />
                )}
                <span>{isOnline ? 'Terhubung' : 'Offline'}</span>
              </span>

              <button
                type="button"
                onClick={() => void refreshBootstrap()}
                disabled={isBootstrapping || !isOnline}
                title="Muat ulang data dari server"
                aria-label="Muat ulang data dari server"
                className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isBootstrapping ? 'animate-spin' : ''}`}
                  width={16}
                  height={16}
                />
              </button>

              <button
                type="button"
                onClick={toggleDarkMode}
                title={darkMode ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
                aria-label="Ubah tema"
                className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4" width={16} height={16} />
                ) : (
                  <Moon className="h-4 w-4" width={16} height={16} />
                )}
              </button>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setUserMenuOpen(false);
                  }}
                  aria-label={
                    alertCount > 0
                      ? `Peringatan stok dan kedaluwarsa, ${alertCount > 99 ? '99+' : alertCount}`
                      : 'Peringatan stok dan kedaluwarsa'
                  }
                  className="relative rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Bell className="h-4 w-4" width={16} height={16} />
                  {alertCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums"
                    >
                      {alertCount > 99 ? '99+' : alertCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <>
                    {/* Mobile dimmed backdrop */}
                    <button
                      type="button"
                      aria-label="Tutup peringatan persediaan"
                      onClick={() => setNotifOpen(false)}
                      className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] sm:hidden"
                    />
                    <div
                      role="dialog"
                      aria-label="Peringatan Persediaan"
                      className="fixed inset-x-0 bottom-0 z-50 flex max-h-[84dvh] flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:bottom-auto sm:mt-2 sm:max-h-[75vh] sm:w-[25rem] sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900"
                    >
                      {/* Drag handle (mobile) */}
                      <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

                      {/* Header */}
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                        <div className="min-w-0">
                          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            Peringatan Persediaan ({alertCount})
                          </h2>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {notifications.expired.length} kedaluwarsa · {notifications.expiring.length} dekat ED · {notifications.lowStock.length} menipis
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          aria-label="Tutup panel peringatan"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {/* Category filter tabs */}
                      {alertCount > 0 && (
                        <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
                          {(
                            [
                              {id: 'all', label: 'Semua', count: alertCount},
                              {id: 'expired', label: 'Kedaluwarsa', count: notifications.expired.length},
                              {id: 'expiring', label: 'Dekat ED', count: notifications.expiring.length},
                              {id: 'lowStock', label: 'Menipis', count: notifications.lowStock.length},
                            ] as const
                          ).map((tab) => {
                            const active = notifFilter === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setNotifFilter(tab.id)}
                                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:py-1 ${
                                  active
                                    ? 'border-cyan-700 bg-cyan-700 text-white dark:border-cyan-500 dark:bg-cyan-600'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                                }`}
                              >
                                <span>{tab.label}</span>
                                <span
                                  className={`font-mono text-[10px] tabular-nums ${
                                    active ? 'text-cyan-100' : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {tab.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Scrollable alerts list */}
                      <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
                        {alertCount === 0 ? (
                          <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                            Semua stok dan masa kedaluwarsa dalam kondisi aman.
                          </p>
                        ) : (
                          <>
                            {(notifFilter === 'all' || notifFilter === 'expired') &&
                              notifications.expired
                                .slice(0, notifFilter === 'expired' ? 25 : 6)
                                .map((item, idx) => (
                                  <button
                                    key={`exp-${idx}`}
                                    type="button"
                                    onClick={() => {
                                      setNotifOpen(false);
                                      openStockWithPreset({expiry: 'expired', search: item.NamaProduk});
                                    }}
                                    className="w-full rounded-xl border border-rose-200 border-l-4 border-l-rose-600 bg-rose-50/80 p-3 text-left transition active:scale-[0.99] hover:bg-rose-50 dark:border-rose-900/60 dark:border-l-rose-500 dark:bg-rose-950/35"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 text-[13px] font-bold leading-snug text-rose-900 sm:text-xs dark:text-rose-200">
                                        {item.NamaProduk}
                                      </div>
                                      <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                                        ED
                                      </span>
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-rose-800/90 tabular-nums dark:text-rose-300">
                                      <span>Batch {item.NoBatch || '-'}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>Exp {item.Expired || '-'}</span>
                                      {item.Lokasi && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-sans">{item.Lokasi}</span>
                                        </>
                                      )}
                                    </div>
                                  </button>
                                ))}
                            {(notifFilter === 'all' || notifFilter === 'expiring') &&
                              notifications.expiring
                                .slice(0, notifFilter === 'expiring' ? 25 : 6)
                                .map((item, idx) => (
                                  <button
                                    key={`near-${idx}`}
                                    type="button"
                                    onClick={() => {
                                      setNotifOpen(false);
                                      openStockWithPreset({expiry: '90d', search: item.NamaProduk});
                                    }}
                                    className="w-full rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/80 p-3 text-left transition active:scale-[0.99] hover:bg-amber-50 dark:border-amber-900/60 dark:border-l-amber-400 dark:bg-amber-950/35"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 text-[13px] font-bold leading-snug text-amber-950 sm:text-xs dark:text-amber-200">
                                        {item.NamaProduk}
                                      </div>
                                      <span className="shrink-0 font-mono text-[10px] font-extrabold text-amber-800 tabular-nums dark:text-amber-300">
                                        {item.HariTersisa ?? '?'}h lagi
                                      </span>
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-amber-900/85 tabular-nums dark:text-amber-300">
                                      <span>Batch {item.NoBatch || '-'}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>Exp {item.Expired || '-'}</span>
                                      {item.Lokasi && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-sans">{item.Lokasi}</span>
                                        </>
                                      )}
                                    </div>
                                  </button>
                                ))}
                            {(notifFilter === 'all' || notifFilter === 'lowStock') &&
                              notifications.lowStock
                                .slice(0, notifFilter === 'lowStock' ? 25 : 6)
                                .map((item, idx) => (
                                  <button
                                    key={`low-${idx}`}
                                    type="button"
                                    onClick={() => {
                                      setNotifOpen(false);
                                      openStockWithPreset({lowStock: true, search: item.NamaProduk});
                                    }}
                                    className="w-full rounded-xl border border-slate-200 border-l-4 border-l-cyan-600 bg-slate-50 p-3 text-left transition active:scale-[0.99] hover:bg-slate-100 dark:border-slate-800 dark:border-l-cyan-500 dark:bg-slate-800/70"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 text-[13px] font-bold leading-snug text-slate-900 sm:text-xs dark:text-slate-100">
                                        {item.NamaProduk}
                                      </div>
                                      <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                                        {item.StatusStok || 'MENIPIS'}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                                      <span>
                                        Sisa <strong className="text-slate-900 dark:text-white">{item.Stok ?? 0}</strong> / min {item.StokMinimal ?? 0} {item.Satuan || 'unit'}
                                      </span>
                                      {item.Lokasi && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-sans">{item.Lokasi}</span>
                                        </>
                                      )}
                                    </div>
                                  </button>
                                ))}
                            {((notifFilter === 'expired' && notifications.expired.length === 0) ||
                              (notifFilter === 'expiring' && notifications.expiring.length === 0) ||
                              (notifFilter === 'lowStock' && notifications.lowStock.length === 0)) && (
                              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                Tidak ada peringatan pada kategori ini.
                              </p>
                            )}
                          </>
                        )}
                      </div>

                      {/* Footer CTA */}
                      <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            if (notifFilter === 'expired') {
                              openStockWithPreset({expiry: 'expired'});
                            } else if (notifFilter === 'expiring') {
                              openStockWithPreset({expiry: '90d'});
                            } else if (notifFilter === 'lowStock') {
                              openStockWithPreset({lowStock: true});
                            } else {
                              openStockWithPreset({expiry: 'all', status: 'all'});
                            }
                          }}
                          className="min-h-[42px] w-full rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-cyan-800 sm:min-h-[36px]"
                        >
                          {notifFilter === 'expired'
                            ? 'Lihat Semua Batch Kedaluwarsa'
                            : notifFilter === 'expiring'
                              ? 'Lihat Semua Batch Dekat ED'
                              : notifFilter === 'lowStock'
                                ? 'Lihat Semua Stok Menipis'
                                : 'Buka Semua Peringatan Persediaan'}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen((p) => !p);
                    setNotifOpen(false);
                  }}
                  aria-label="Menu akun pengguna"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <UserCog className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
                  <span className="hidden max-w-[110px] truncate sm:inline">
                    {user?.nama || 'Akun'}
                  </span>
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                    <div className="border-b border-slate-100 px-3 py-2 text-xs dark:border-slate-800">
                      <div className="truncate font-bold text-slate-900 dark:text-white">
                        {user?.nama}
                      </div>
                      <div className="truncate text-slate-500">
                        {user?.role} · {user?.email}
                      </div>
                    </div>
                    {(isOwner || !profileComplete || hasFeature('profilApotek')) && (
                      <button
                        type="button"
                        onClick={() => navigateTo('profilApotek')}
                        onMouseEnter={() => prefetchRoute('profilApotek')}
                        onFocus={() => prefetchRoute('profilApotek')}
                        className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Building2 className="h-3.5 w-3.5" />
                        <span>Profil Apotek</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigateTo('panduan')}
                      onMouseEnter={() => prefetchRoute('panduan')}
                      onFocus={() => prefetchRoute('panduan')}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Panduan Aplikasi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setPwdModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Ubah Password</span>
                    </button>
                    <button
                      type="button"
                      onClick={openOfflineModal}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Sesi Offline Perangkat</span>
                      </span>
                      {hasUsableOfflineVault && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Aktif
                        </span>
                      )}
                    </button>
                    {hasUsableOfflineVault && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          lockSessionOffline();
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-cyan-700 hover:bg-cyan-50 dark:text-cyan-400 dark:hover:bg-cyan-950/40"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Kunci Layar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        void signOut();
                      }}
                      title={
                        hasUsableOfflineVault
                          ? 'Keluar dan hapus sesi offline dari perangkat ini'
                          : 'Keluar dari sistem'
                      }
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Keluar</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="hidden shrink-0 sm:flex sm:items-center">
                <PWAInstallButton />
              </div>
            </div>
          </div>

          {showOfflineEncryptedBanner && (
            <div
              role="status"
              aria-live="polite"
              className="border-t border-amber-300/90 bg-amber-50/95 px-4 py-2 text-amber-950 sm:px-6 dark:border-amber-800/80 dark:bg-amber-950/90 dark:text-amber-100"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-200/80 text-amber-900 sm:mt-0 dark:bg-amber-900/70 dark:text-amber-200">
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 text-xs leading-snug">
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-bold">
                      <span>Koneksi internet terputus</span>
                      <span className="text-amber-700 dark:text-amber-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-900 dark:text-amber-200">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Mode sesi offline terenkripsi aktif</span>
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-amber-900/85 dark:text-amber-200/85">
                      {hasUsableOfflineVault
                        ? `Perangkat tetap aman dibuka dengan email & password terdaftar (berlaku s/d ${formatOfflineVaultExpiryId(offlineVaultMeta.expiresAt)}).`
                        : 'Sesi aktif berjalan dari penyimpanan lokal terenkripsi.'}{' '}
                      Transaksi baru akan disimpan di antrean dan disinkronkan otomatis saat online.
                    </p>
                  </div>
                </div>

                <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                  {pendingOfflineTotal > 0 && canOpenPwaSync && (
                    <button
                      type="button"
                      onClick={() => navigateTo('pwaOfflineSync')}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-400/80 bg-white/85 px-2.5 py-1 text-[11px] font-bold text-amber-900 whitespace-nowrap transition hover:bg-white sm:flex-none dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
                    >
                      <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Antrean ({pendingOfflineTotal})</span>
                    </button>
                  )}
                  {hasUsableOfflineVault && (
                    <button
                      type="button"
                      onClick={() => lockSessionOffline()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-800 px-2.5 py-1 text-[11px] font-bold text-white whitespace-nowrap transition hover:bg-amber-900 sm:flex-none dark:bg-amber-600 dark:hover:bg-amber-500"
                    >
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Kunci Layar</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-8">
          {!profileComplete && (
            <div className="no-print mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold">Profil Apotek Belum Lengkap</div>
                  <div className="mt-0.5 text-amber-800/90 dark:text-amber-300">
                    {isAdmin
                      ? `Lengkapi kolom wajib terlebih dahulu (${profileMissing.join(', ') || 'Nama Apotek, Alamat, Wilayah, Apoteker, No. SIPA'}) agar semua modul transaksi dan cetak Surat Pesanan aktif.`
                      : 'Admin belum melengkapi Profil Apotek. Hubungi Admin untuk melengkapi data wajib apotek.'}
                  </div>
                </div>
                {isAdmin && activePage !== 'profilApotek' && (
                  <button
                    type="button"
                    onClick={() => setActivePage('profilApotek')}
                    className="rounded-xl bg-amber-700 px-3.5 py-2 font-bold text-white hover:bg-amber-800"
                  >
                    Lengkapi Profil
                  </button>
                )}
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="no-print fixed right-0 bottom-0 left-0 z-30 flex min-h-[56px] items-center justify-around border-t border-slate-200 bg-white/95 px-1 py-1.5 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {[
          {id: 'kasir' as AppPageId, label: 'Kasir', icon: ShoppingCart},
          {id: 'stok' as AppPageId, label: 'Stok', icon: Boxes},
          {id: 'dashboard' as AppPageId, label: 'Ringkasan', icon: BarChart3},
          {id: 'penjualan' as AppPageId, label: 'Riwayat', icon: ReceiptText},
        ]
          .filter((item) => {
            if (!profileComplete) return false;
            if (item.id === 'kasir') return hasFeature('kasir') || hasFeature('kasirRecent');
            return hasFeature(item.id);
          })
          .map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                onMouseEnter={() => prefetchRoute(item.id)}
                onFocus={() => prefetchRoute(item.id)}
                onTouchStart={() => prefetchRoute(item.id)}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold ${
                  active
                    ? 'text-cyan-700 dark:text-cyan-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" width={16} height={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
        >
          <Menu className="h-4 w-4 shrink-0" width={16} height={16} />
          <span>Menu</span>
        </button>
      </nav>

      {/* Change Password Modal */}
      {pwdModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitPasswordChange}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Ubah Password Akun
              </h3>
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Password Saat Ini
                </label>
                <div className="relative mt-1">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={oldPwd}
                    onChange={(e) => setOldPwd(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-9 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400"
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Password Baru (min. 6 karakter)
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Konfirmasi Password Baru
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={pwdSaving}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                {pwdSaving ? 'Menyimpan...' : 'Simpan Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Offline Session Settings Modal (Email + Password) */}
      {offlineModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="offlineSessionModalTitle"
        >
          <form
            onSubmit={submitOfflineVault}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3
                id="offlineSessionModalTitle"
                className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white"
              >
                <ShieldCheck className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
                <span>Sesi Offline Perangkat</span>
              </h3>
              <button
                type="button"
                onClick={() => setOfflineModalOpen(false)}
                aria-label="Tutup pengaturan sesi offline"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Sesi login akun terakhir otomatis dienkripsi (AES-256-GCM) menggunakan <strong>email &amp; password terdaftar</strong> agar perangkat kasir tetap bisa dibuka saat internet mati.
            </p>

            {offlineVaultMeta.exists && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">
                    {hasUsableOfflineVault
                      ? 'Sesi Offline Aktif'
                      : !offlineVaultMeta.endpointMatches
                        ? 'Perlu Diperbarui (Endpoint Berubah)'
                        : 'Sesi Offline Kedaluwarsa'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      disableOfflineVault();
                      setOfflinePwd('');
                      setOfflineError('');
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline dark:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Hapus Sesi</span>
                  </button>
                </div>
                <p className="mt-1 text-[11px] opacity-90">
                  {offlineVaultMeta.userHint?.nama || user?.nama} (
                  {offlineVaultMeta.userHint?.email || user?.email})
                </p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  Berlaku hingga {formatOfflineVaultExpiryId(offlineVaultMeta.expiresAt)}
                </p>
              </div>
            )}

            {!offlineVaultMeta.supported ? (
              <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                Browser ini tidak mendukung enkripsi lokal (Web Crypto API) sehingga fitur sesi offline tidak tersedia.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Simpan Otomatis Saat Login
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Menyimpan 1 akun terakhir di perangkat ini
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={offlineVaultEnabled}
                    onClick={() => {
                      const next = !offlineVaultEnabled;
                      setOfflineVaultEnabled(next);
                      showToast(
                        next
                          ? 'Penyimpanan otomatis sesi offline diaktifkan.'
                          : 'Sesi offline dinonaktifkan dan dihapus dari perangkat ini.',
                        'info',
                      );
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      offlineVaultEnabled ? 'bg-cyan-700' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        offlineVaultEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="setupOfflineTtl"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Masa Berlaku Sesi Offline
                  </label>
                  <select
                    id="setupOfflineTtl"
                    value={offlineTtlDraft}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setOfflineTtlDraft(val);
                      setOfflineVaultTtlDays(val);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value={1}>1 hari (paling aman untuk perangkat bergantian)</option>
                    <option value={3}>3 hari</option>
                    <option value={7}>7 hari (disarankan)</option>
                    <option value={14}>14 hari</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="setupOfflinePassword"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {hasUsableOfflineVault
                      ? 'Perbarui Masa Berlaku dengan Password Saat Ini'
                      : 'Password Akun Saat Ini (untuk mengaktifkan sekarang)'}
                  </label>
                  <div className="relative mt-1">
                    <input
                      id="setupOfflinePassword"
                      type={showOfflinePwd ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={offlinePwd}
                      onChange={(e) => {
                        setOfflinePwd(e.target.value);
                        if (offlineError) setOfflineError('');
                      }}
                      placeholder="Masukkan password akun Anda"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-9 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOfflinePwd((v) => !v)}
                      aria-label={showOfflinePwd ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400"
                    >
                      {showOfflinePwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <p className="rounded-xl bg-slate-100 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  Password tidak pernah disimpan di browser. Setelah 5 kali salah memasukkan password saat offline, sesi offline otomatis dihapus. Menekan <strong>Keluar</strong> juga menghapus sesi offline dari perangkat ini.
                </p>

                {offlineError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                  >
                    {offlineError}
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOfflineModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Tutup
              </button>
              {offlineVaultMeta.supported && (
                <button
                  type="submit"
                  disabled={offlineSaving || !offlinePwd}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  {offlineSaving
                    ? 'Mengenkripsi...'
                    : hasUsableOfflineVault
                      ? 'Perbarui Sesi'
                      : 'Aktifkan Sekarang'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
};
