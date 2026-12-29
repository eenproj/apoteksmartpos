/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {Suspense, lazy, useEffect, useState} from 'react';
import {ToastContainer} from './components/ToastContainer';
import {ApotekProvider, useApotek} from './context/ApotekContext';
import type {AppPageId} from './types/apotek';
import {pageImporters} from './utils/routePrefetch';

const LoginView = lazy(() =>
  pageImporters.loginView().then((m) => ({default: m.LoginView})),
);
const ConfirmModal = lazy(() =>
  pageImporters.confirmModal().then((m) => ({default: m.ConfirmModal})),
);
const AppShell = lazy(() =>
  pageImporters.appShell().then((m) => ({default: m.AppShell})),
);
const DashboardPage = lazy(() =>
  pageImporters.dashboard().then((m) => ({default: m.DashboardPage})),
);
const KasirPage = lazy(() =>
  pageImporters.kasir().then((m) => ({default: m.KasirPage})),
);
const PenjualanPage = lazy(() =>
  pageImporters.penjualan().then((m) => ({default: m.PenjualanPage})),
);
const PersediaanPage = lazy(() =>
  pageImporters.persediaan().then((m) => ({default: m.PersediaanPage})),
);
const PembelianPage = lazy(() =>
  pageImporters.pembelian().then((m) => ({default: m.PembelianPage})),
);
const MasterDataPage = lazy(() =>
  pageImporters.masterData().then((m) => ({default: m.MasterDataPage})),
);
const LaporanConfigPage = lazy(() =>
  pageImporters.laporanConfig().then((m) => ({default: m.LaporanConfigPage})),
);
const PrinterSettingsPage = lazy(() =>
  pageImporters.printerSettings().then((m) => ({default: m.PrinterSettingsPage})),
);
const BackupRestorePage = lazy(() =>
  pageImporters.backupRestore().then((m) => ({default: m.BackupRestorePage})),
);
const LicensingTenantsPage = lazy(() =>
  pageImporters.licensingTenants().then((m) => ({default: m.LicensingTenantsPage})),
);
const SystemHealthCenterPage = lazy(() =>
  pageImporters.systemHealthCenter().then((m) => ({default: m.SystemHealthCenterPage})),
);
const HostingModularPage = lazy(() =>
  pageImporters.hostingModular().then((m) => ({default: m.HostingModularPage})),
);
const UserGuidePage = lazy(() =>
  pageImporters.userGuide().then((m) => ({default: m.UserGuidePage})),
);

const LoginShellFallback: React.FC = () => (
  <div
    className="flex min-h-screen flex-col justify-center bg-slate-100 p-4 sm:p-6 lg:p-10 dark:bg-slate-950"
    aria-hidden="true"
  >
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-stretch overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
      <div className="min-h-[296px] bg-slate-900 sm:min-h-[304px] lg:col-span-5 lg:min-h-[600px]" />
      <div className="flex min-h-[420px] flex-col gap-4 p-6 sm:p-10 lg:col-span-7 lg:min-h-[600px]">
        <div className="skeleton-shimmer h-3.5 w-36 rounded-md" />
        <div className="skeleton-shimmer h-7 w-64 max-w-full rounded-lg" />
        <div className="skeleton-shimmer h-4 w-56 max-w-full rounded-md" />
        <div className="mt-4 space-y-4">
          <div className="skeleton-shimmer h-11 w-full rounded-xl" />
          <div className="skeleton-shimmer h-11 w-full rounded-xl" />
          <div className="skeleton-shimmer h-12 w-full rounded-xl" />
        </div>
      </div>
    </div>
  </div>
);

const WorkspaceShellFallback: React.FC = () => (
  <div className="min-h-screen bg-slate-50 p-4 sm:p-6 dark:bg-slate-950" aria-hidden="true">
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="skeleton-shimmer h-[60px] rounded-2xl border border-slate-200 dark:border-slate-800" />
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 md:grid-cols-3 xl:grid-cols-5">
        <div className="skeleton-shimmer h-[84px] rounded-2xl border border-slate-200 sm:h-[96px] dark:border-slate-800" />
        <div className="skeleton-shimmer h-[84px] rounded-2xl border border-slate-200 sm:h-[96px] dark:border-slate-800" />
        <div className="skeleton-shimmer h-[84px] rounded-2xl border border-slate-200 sm:h-[96px] dark:border-slate-800" />
        <div className="skeleton-shimmer h-[84px] rounded-2xl border border-slate-200 sm:h-[96px] dark:border-slate-800" />
        <div className="skeleton-shimmer h-[84px] rounded-2xl border border-slate-200 sm:h-[96px] dark:border-slate-800" />
      </div>
      <div className="skeleton-shimmer h-72 rounded-2xl border border-slate-200 dark:border-slate-800" />
    </div>
  </div>
);

const PageChunkFallback: React.FC = () => (
  <div className="min-h-[60vh] space-y-4" aria-hidden="true">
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
      <Suspense fallback={<LoginShellFallback />}>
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
      case 'auditLog':
        return <LaporanConfigPage mode={activePage} />;
      case 'printerStruk':
        return <PrinterSettingsPage />;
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
