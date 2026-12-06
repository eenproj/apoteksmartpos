/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {AppShell} from './components/AppShell';
import {ConfirmModal} from './components/ConfirmModal';
import {ToastContainer} from './components/ToastContainer';
import {ApotekProvider, useApotek} from './context/ApotekContext';
import {DashboardPage} from './pages/DashboardPage';
import {HostingModularPage} from './pages/HostingModularPage';
import {KasirPage} from './pages/KasirPage';
import {LaporanConfigPage} from './pages/LaporanConfigPage';
import {LoginView} from './pages/LoginView';
import {MasterDataPage} from './pages/MasterDataPage';
import {PembelianPage} from './pages/PembelianPage';
import {PenjualanPage} from './pages/PenjualanPage';
import {PersediaanPage} from './pages/PersediaanPage';

const ApotekWorkspace: React.FC = () => {
  const {isAuthenticated, isBootstrapping, activePage} = useApotek();

  if (!isAuthenticated) {
    return <LoginView />;
  }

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
      case 'hostingModular':
        return <HostingModularPage />;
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
