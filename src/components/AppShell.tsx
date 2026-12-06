import React, {useMemo, useState} from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronDown,
  ClipboardList,
  Code2,
  FileSpreadsheet,
  FolderKanban,
  History,
  LayoutDashboard,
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
  ShoppingBag,
  ShoppingCart,
  Sun,
  Tags,
  Truck,
  Users,
  Warehouse,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {sanitizeImageSrc} from '../services/security';
import type {AppPageId} from '../types/apotek';
import {OfflineIndicator} from './OfflineIndicator';
import {PWAInstallButton} from './PWAInstallButton';

interface NavGroup {
  id: string;
  label: string;
  items: Array<{
    id: AppPageId;
    label: string;
    icon: React.ComponentType<{className?: string}>;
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
      {id: 'printerStruk', label: 'Printer & Struk', icon: Printer},
      {id: 'auditLog', label: 'Audit Log', icon: Activity},
      {id: 'hostingModular', label: 'GitHub & Modul GAS', icon: Code2},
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
  printerStruk: 'Pengaturan Printer & Struk',
  auditLog: 'Audit Log Aktivitas',
  hostingModular: 'GitHub Hosting & Modul GAS',
};

export const AppShell: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {
    isOnline,
    user,
    profile,
    notifications,
    activePage,
    setActivePage,
    darkMode,
    toggleDarkMode,
    signOut,
    refreshBootstrap,
    isBootstrapping,
    openStockWithPreset,
    offlineQueue,
    syncOfflineQueue,
  } = useApotek();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    penjualan: true,
    persediaan: true,
    pembelian: false,
    master: false,
    laporan: false,
  });

  const alertCount = useMemo(
    () =>
      notifications.lowStock.length +
      notifications.expired.length +
      notifications.expiring.length,
    [notifications],
  );

  const pendingOffline = useMemo(
    () => offlineQueue.filter((x) => x.status === 'PENDING' || x.status === 'FAILED').length,
    [offlineQueue],
  );

  const safeLogo = sanitizeImageSrc(profile.logoData);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({...prev, [id]: !prev[id]}));
  };

  const navigateTo = (id: AppPageId) => {
    setActivePage(id);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          {safeLogo ? (
            <img
              src={safeLogo}
              alt="Logo Apotek"
              referrerPolicy="no-referrer"
              className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-1"
            />
          ) : (
            <img src="./icon.svg" alt="APOTEK SMART POS" className="h-9 w-9 shrink-0 rounded-lg" />
          )}
          <span className="truncate text-base font-bold tracking-tight text-white">
            {profile.namaApotek || 'Apotek Smart'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Tutup menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        <button
          type="button"
          onClick={() => navigateTo('dashboard')}
          className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap transition ${
            activePage === 'dashboard'
              ? 'bg-cyan-700 text-white'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span>Dashboard</span>
        </button>

        {NAV_GROUPS.map((group) => {
          const isOpen = Boolean(openGroups[group.id]);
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
                          <span className="font-mono text-xs text-amber-300 tabular-nums">
                            {notifications.lowStock.length}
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
          <div className="truncate">{user?.role || 'STAFF'} · {user?.email || '-'}</div>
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
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
            {/* Breadcrumb Zone */}
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="hidden font-bold tracking-tight text-slate-900 sm:inline whitespace-nowrap dark:text-white">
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

            {/* Action Zone */}
            <div className="flex shrink-0 items-center gap-2">
              {pendingOffline > 0 && isOnline && (
                <button
                  type="button"
                  onClick={() => void syncOfflineQueue(true)}
                  className="hidden items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap hover:bg-amber-100 sm:inline-flex"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sinkronkan ({pendingOffline})</span>
                </button>
              )}

              <span
                className={`hidden items-center gap-1.5 text-xs font-medium whitespace-nowrap md:inline-flex ${
                  isOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                <span>{isOnline ? 'Terhubung' : 'Offline'}</span>
              </span>

              <button
                type="button"
                onClick={() => void refreshBootstrap()}
                disabled={isBootstrapping || !isOnline}
                title="Muat ulang data dari server"
                aria-label="Muat ulang data dari server"
                className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-4 w-4 ${isBootstrapping ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={toggleDarkMode}
                title={darkMode ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
                aria-label="Ubah tema"
                className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  aria-label="Peringatan stok dan kedaluwarsa"
                  className="relative rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Bell className="h-4 w-4" />
                  {alertCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {alertCount > 99 ? '99+' : alertCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        Peringatan Persediaan ({alertCount})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          openStockWithPreset({expiry: 'all', status: 'all'});
                        }}
                        className="text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                      >
                        Lihat Semua
                      </button>
                    </div>
                    <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto">
                      {alertCount === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-500">
                          Semua stok dan masa kedaluwarsa dalam kondisi aman.
                        </p>
                      ) : (
                        <>
                          {notifications.expired.slice(0, 4).map((item, idx) => (
                            <button
                              key={`exp-${idx}`}
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                openStockWithPreset({expiry: 'expired', search: item.NamaProduk});
                              }}
                              className="w-full rounded-xl border border-rose-200 bg-rose-50/70 p-2.5 text-left text-xs transition hover:bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30"
                            >
                              <div className="font-bold text-rose-800 dark:text-rose-300">
                                Kedaluwarsa · {item.NamaProduk}
                              </div>
                              <div className="mt-0.5 text-rose-700/80 dark:text-rose-400">
                                Batch {item.NoBatch || '-'} · Exp {item.Expired || '-'}
                              </div>
                            </button>
                          ))}
                          {notifications.expiring.slice(0, 4).map((item, idx) => (
                            <button
                              key={`near-${idx}`}
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                openStockWithPreset({expiry: '90d', search: item.NamaProduk});
                              }}
                              className="w-full rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-left text-xs transition hover:bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30"
                            >
                              <div className="font-bold text-amber-800 dark:text-amber-300">
                                Dekat Kedaluwarsa · {item.NamaProduk}
                              </div>
                              <div className="mt-0.5 text-amber-700/80 dark:text-amber-400">
                                {item.HariTersisa ?? '?'} hari lagi · Batch {item.NoBatch || '-'}
                              </div>
                            </button>
                          ))}
                          {notifications.lowStock.slice(0, 4).map((item, idx) => (
                            <button
                              key={`low-${idx}`}
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                openStockWithPreset({lowStock: true, search: item.NamaProduk});
                              }}
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left text-xs transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/60"
                            >
                              <div className="font-bold text-slate-900 dark:text-slate-100">
                                Stok Menipis · {item.NamaProduk}
                              </div>
                              <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                                Sisa {item.Stok ?? 0} {item.Satuan || 'unit'} (min {item.StokMinimal ?? 0})
                              </div>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden sm:block">
                <PWAInstallButton />
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="no-print fixed right-0 bottom-0 left-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 px-1 py-1.5 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {[
          {id: 'kasir' as AppPageId, label: 'Kasir', icon: ShoppingCart},
          {id: 'stok' as AppPageId, label: 'Stok', icon: Boxes},
          {id: 'dashboard' as AppPageId, label: 'Ringkasan', icon: BarChart3},
          {id: 'penjualan' as AppPageId, label: 'Riwayat', icon: ReceiptText},
        ].map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold ${
                active
                  ? 'text-cyan-700 dark:text-cyan-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
        >
          <Menu className="h-4 w-4" />
          <span>Menu</span>
        </button>
      </nav>

      <OfflineIndicator />
    </div>
  );
};
