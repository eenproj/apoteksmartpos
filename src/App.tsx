/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {AppShell} from './components/AppShell';
import {ConfirmModal} from './components/ConfirmModal';
import {ToastContainer} from './components/ToastContainer';
import {ApotekProvider, useApotek} from './context/ApotekContext';
import {BackupRestorePage} from './pages/BackupRestorePage';
import {DashboardPage} from './pages/DashboardPage';
import {HostingModularPage} from './pages/HostingModularPage';
import {KasirPage} from './pages/KasirPage';
import {LaporanConfigPage} from './pages/LaporanConfigPage';
import {LicensingTenantsPage} from './pages/LicensingTenantsPage';
import {LoginView} from './pages/LoginView';
import {MasterDataPage} from './pages/MasterDataPage';
import {PembelianPage} from './pages/PembelianPage';
import {PenjualanPage} from './pages/PenjualanPage';
import {PersediaanPage} from './pages/PersediaanPage';
import {SystemHealthCenterPage} from './pages/SystemHealthCenterPage';
import {UserGuidePage} from './pages/UserGuidePage';
import type {AppPageId} from './types/apotek';

const OWNER_PAGES = new Set<AppPageId>([
  'licenses',
  'tenants',
  'systemHealthDashboard',
  'systemHealth',
  'dataIntegrity',
  'dataArchiving',
]);

const ADMIN_ONLY_PAGES = new Set<AppPageId>([
  'users',
  'pengaturan',
  'auditLog',
  'backupRestore',
  'hostingModular',
]);

const ApotekWorkspace: React.FC = () => {
  const {
    isAuthenticated,
    isBootstrapping,
    activePage,
    profileComplete,
    user,
    hasFeature,
    featureAccessReady,
  } = useApotek();

  if (!isAuthenticated) {
    return <LoginView />;
  }

  const role = String(user?.role || '').toUpperCase();
  const isAdmin = role === 'ADMIN';
  const isOwner = isAdmin && Boolean(user?.isLicenseOwner);

  const renderPage = () => {
    if (isBootstrapping && activePage === 'dashboard') {
      return (
        <div className="space-y-4">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            {Array.from({length: 5}).map((_, i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        </div>
      );
    }

    if (
      !profileComplete &&
      activePage !== 'profilApotek' &&
      activePage !== 'hostingModular' &&
      activePage !== 'panduan' &&
      !OWNER_PAGES.has(activePage)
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
      !isAdmin &&
      featureAccessReady &&
      !OWNER_PAGES.has(activePage) &&
      activePage !== 'hostingModular' &&
      activePage !== 'panduan'
    ) {
      const allowed =
        activePage === 'kasir' && role === 'GUDANG'
          ? hasFeature('kasirRecent')
          : hasFeature(activePage);
      if (!allowed) {
        return (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            Anda tidak memiliki hak akses ke modul ini. Hubungi Admin untuk pengaturan RBAC.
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

  return <AppShell>{renderPage()}</AppShell>;
};

export default function App() {
  return (
    <ApotekProvider>
      <ApotekWorkspace />
      <ConfirmModal />
      <ToastContainer />
    </ApotekProvider>
  );
}
