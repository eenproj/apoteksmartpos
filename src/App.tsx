/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {Suspense, lazy, useEffect, useState} from 'react';
import {ToastContainer} from './components/ToastContainer';
import {ApotekProvider, useApotek} from './context/ApotekContext';
import type {AppPageId} from './types/apotek';

const LoginView = lazy(() =>
  import('./pages/LoginView').then((m) => ({default: m.LoginView})),
);
const ConfirmModal = lazy(() =>
  import('./components/ConfirmModal').then((m) => ({default: m.ConfirmModal})),
);
const AppShell = lazy(() =>
  import('./components/AppShell').then((m) => ({default: m.AppShell})),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({default: m.DashboardPage})),
);
const KasirPage = lazy(() =>
  import('./pages/KasirPage').then((m) => ({default: m.KasirPage})),
);
const PenjualanPage = lazy(() =>
  import('./pages/PenjualanPage').then((m) => ({default: m.PenjualanPage})),
);
const PersediaanPage = lazy(() =>
  import('./pages/PersediaanPage').then((m) => ({default: m.PersediaanPage})),
);
const PembelianPage = lazy(() =>
  import('./pages/PembelianPage').then((m) => ({default: m.PembelianPage})),
);
const MasterDataPage = lazy(() =>
  import('./pages/MasterDataPage').then((m) => ({default: m.MasterDataPage})),
);
const LaporanConfigPage = lazy(() =>
  import('./pages/LaporanConfigPage').then((m) => ({default: m.LaporanConfigPage})),
);
const BackupRestorePage = lazy(() =>
  import('./pages/BackupRestorePage').then((m) => ({default: m.BackupRestorePage})),
);
const LicensingTenantsPage = lazy(() =>
  import('./pages/LicensingTenantsPage').then((m) => ({default: m.LicensingTenantsPage})),
);
const SystemHealthCenterPage = lazy(() =>
  import('./pages/SystemHealthCenterPage').then((m) => ({default: m.SystemHealthCenterPage})),
);
const HostingModularPage = lazy(() =>
  import('./pages/HostingModularPage').then((m) => ({default: m.HostingModularPage})),
);
const UserGuidePage = lazy(() =>
  import('./pages/UserGuidePage').then((m) => ({default: m.UserGuidePage})),
);

const WorkspaceShellFallback: React.FC = () => (
  <div className="min-h-screen bg-slate-50 p-4 sm:p-6 dark:bg-slate-950">
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="skeleton-shimmer h-14 rounded-2xl border border-slate-200 dark:border-slate-800" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="skeleton-shimmer h-28 rounded-2xl border border-slate-200 dark:border-slate-800" />
        <div className="skeleton-shimmer h-28 rounded-2xl border border-slate-200 dark:border-slate-800" />
        <div className="skeleton-shimmer h-28 rounded-2xl border border-slate-200 dark:border-slate-800" />
        <div className="skeleton-shimmer h-28 rounded-2xl border border-slate-200 dark:border-slate-800" />
      </div>
      <div className="skeleton-shimmer h-72 rounded-2xl border border-slate-200 dark:border-slate-800" />
    </div>
  </div>
);

const PageChunkFallback: React.FC = () => (
  <div className="space-y-4">
    <div className="skeleton-shimmer h-24 rounded-2xl border border-slate-200 dark:border-slate-800" />
    <div className="skeleton-shimmer h-64 rounded-2xl border border-slate-200 dark:border-slate-800" />
  </div>
);

const OWNER_PAGES = new Set<AppPageId>(['licenses', 'tenants']);

const ADMIN_ONLY_PAGES = new Set<AppPageId>(['hostingModular']);

const ApotekWorkspace: React.FC = () => {
  const {
    isAuthenticated,
    activePage,
    profileComplete,
    user,
    hasFeature,
    featureAccessReady,
  } = useApotek();

  if (!isAuthenticated) {
    return (
      <Suspense fallback={<WorkspaceShellFallback />}>
        <LoginView />
      </Suspense>
    );
  }

  const role = String(user?.role || '').toUpperCase();
  const isAdmin = role === 'ADMIN';
  const isOwner = isAdmin && Boolean(user?.isLicenseOwner);

  const renderPage = () => {
    if (
      !profileComplete &&
      !isOwner &&
      activePage !== 'profilApotek' &&
      activePage !== 'hostingModular' &&
      activePage !== 'panduan'
    ) {
      if (isAdmin) {
        return <LaporanConfigPage mode="profilApotek" />;
      }
      return (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          Profil apotek belum dilengkapi. Hubungi Admin apotek untuk melengkapi Profil Apotek terlebih dahulu.
        </div>
      );
    }

    if (!isAdmin && ADMIN_ONLY_PAGES.has(activePage)) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          Akses halaman ini hanya tersedia untuk Admin apotek.
        </div>
      );
    }

    if (OWNER_PAGES.has(activePage) && !isOwner) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          Akses fitur ini hanya tersedia untuk Admin Pemilik Skrip.
        </div>
      );
    }

    if (
      !isOwner &&
      featureAccessReady &&
      !OWNER_PAGES.has(activePage) &&
      !ADMIN_ONLY_PAGES.has(activePage) &&
      activePage !== 'panduan' &&
      !(!profileComplete && activePage === 'profilApotek')
    ) {
      const allowed =
        activePage === 'kasir'
          ? hasFeature('kasir') || hasFeature('kasirRecent')
          : hasFeature(activePage);
      if (!allowed) {
        return (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {isAdmin
              ? 'Modul atau fitur ini dibatasi untuk Tenant Anda oleh Admin Pemilik Skrip.'
              : 'Anda tidak memiliki hak akses ke modul ini. Hubungi Admin toko atau Admin Pemilik Skrip.'}
          </div>
        );
      }
    }

    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'kasir':
        return <KasirPage />;
      case 'penjualan':
        return <PenjualanPage mode="sales" />;
      case 'returJual':
        return <PenjualanPage mode="returns" />;
      case 'stok':
      case 'opname':
      case 'kartuStok':
        return <PersediaanPage mode={activePage} />;
      case 'rencana':
      case 'pesanan':
      case 'pembelian':
      case 'returBeli':
        return <PembelianPage mode={activePage} />;
      case 'produk':
      case 'kategori':
      case 'satuan':
      case 'rak':
      case 'supplier':
      case 'users':
        return <MasterDataPage mode={activePage} />;
      case 'laporan':
      case 'profilApotek':
      case 'pengaturan':
      case 'printerStruk':
      case 'auditLog':
        return <LaporanConfigPage mode={activePage} />;
      case 'backupRestore':
        return <BackupRestorePage />;
      case 'licenses':
      case 'tenants':
        return <LicensingTenantsPage mode={activePage} />;
      case 'systemHealthDashboard':
      case 'systemHealth':
      case 'dataIntegrity':
      case 'pwaOfflineSync':
      case 'realtimeLogs':
      case 'dataArchiving':
        return <SystemHealthCenterPage mode={activePage} />;
      case 'hostingModular':
        return <HostingModularPage />;
      case 'panduan':
        return <UserGuidePage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <Suspense fallback={<WorkspaceShellFallback />}>
      <AppShell>
        <Suspense fallback={<PageChunkFallback />}>{renderPage()}</Suspense>
      </AppShell>
    </Suspense>
  );
};

const LazyConfirmModal: React.FC = () => {
  const {confirmState} = useApotek();
  const [activated, setActivated] = useState(false);

  useEffect(() => {
    if (confirmState && !activated) {
      setActivated(true);
    }
  }, [activated, confirmState]);

  if (!activated) return null;
  return (
    <Suspense fallback={null}>
      <ConfirmModal />
    </Suspense>
  );
};

export default function App() {
  return (
    <ApotekProvider>
      <ApotekWorkspace />
      <LazyConfirmModal />
      <ToastContainer />
    </ApotekProvider>
  );
}
