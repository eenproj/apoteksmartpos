export interface SubFeatureItem {
  key: string;
  label: string;
}

export interface ModuleNode {
  key: string;
  label: string;
  subFeatures?: SubFeatureItem[];
}

export interface FeatureCategoryGroup {
  id: string;
  label: string;
  modules: ModuleNode[];
}

export const FEATURE_CATALOG_CATEGORIES: FeatureCategoryGroup[] = [
  {
    id: 'kasir_penjualan',
    label: 'Kasir & Penjualan',
    modules: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        subFeatures: [
          {
            key: 'dashboardFilterRentang',
            label: 'Filter Rentang Tanggal Cepat (Hari Ini, 7 Hari, Bulan Ini)',
          },
          {
            key: 'dashboardFinanceSummary',
            label: 'Ringkasan Omzet, Pembelian & Laba (KPI & Grafik Nilai)',
          },
        ],
      },
      {
        key: 'kasir',
        label: 'Menu Kasir (Transaksi)',
        subFeatures: [
          {key: 'kasirShift', label: 'Buka/Tutup Shift Kasir & Rekonsiliasi Laci Kas'},
          {key: 'kasirEtiket', label: 'Cetak Etiket Obat & Aturan Pakai (Signa)'},
          {key: 'kasirDiskonManual', label: 'Ubah Diskon & Pajak Transaksi Secara Manual'},
          {key: 'kasirRacikan', label: 'Obat Racikan, Komposisi FEFO & Biaya Racik'},
          {key: 'kasirHoldCart', label: 'Tahan & Panggil Ulang Keranjang (Hold)'},
          {key: 'kasirRecent', label: 'Kartu Transaksi Terbaru (Lihat Saja)'},
          {key: 'kasirRecentActions', label: 'Aksi Detail & Cetak Ulang Kartu Transaksi Terbaru'},
          {key: 'kasirSaleNotify', label: 'Notifikasi Penjualan Real-time (Gudang)'},
        ],
      },
      {
        key: 'penjualan',
        label: 'Daftar Penjualan',
        subFeatures: [
          {key: 'salesDetailAction', label: 'Tombol Detail Daftar Penjualan'},
          {key: 'salesKebabAction', label: 'Menu Kebab (Aksi Baris) Daftar Penjualan'},
        ],
      },
      {
        key: 'returJual',
        label: 'Retur Penjualan',
      },
    ],
  },
  {
    id: 'persediaan',
    label: 'Persediaan & Mutasi Stok',
    modules: [
      {
        key: 'stok',
        label: 'Stok & Daftar Produk',
        subFeatures: [
          {key: 'stokKebabAction', label: 'Menu Kebab Daftar Produk / Stok'},
          {
            key: 'stokKontrolPersediaan',
            label: 'Tab Kontrol Persediaan (ABC, ROP & Safety Stock)',
          },
          {key: 'stokMutasiRingkas', label: 'Tab Ringkasan Mutasi Harian / Bulanan'},
          {key: 'stokQuickReorder', label: 'Aksi 1-Klik Rencana / PO Stok Kritis'},
        ],
      },
      {
        key: 'opname',
        label: 'Stok Opname',
      },
      {
        key: 'kartuStok',
        label: 'Buku Kartu Stok Mutasi Obat',
        subFeatures: [
          {key: 'kartuStokKebabAction', label: 'Menu Kebab Buku Kartu Stok Mutasi'},
        ],
      },
    ],
  },
  {
    id: 'pembelian',
    label: 'Pembelian & Supplier',
    modules: [
      {key: 'rencana', label: 'Rencana Pembelian'},
      {key: 'pesanan', label: 'Pesanan Pembelian (PO)'},
      {key: 'pembelian', label: 'Faktur Pembelian'},
      {key: 'returBeli', label: 'Retur Pembelian'},
    ],
  },
  {
    id: 'master_users',
    label: 'Master Data & Pengguna',
    modules: [
      {
        key: 'produk',
        label: 'Master Produk',
        subFeatures: [
          {
            key: 'produkImportExport',
            label: 'Template Excel, Impor Excel & Ekspor CSV/XLSX',
          },
        ],
      },
      {key: 'kategori', label: 'Master Kategori'},
      {key: 'satuan', label: 'Master Satuan'},
      {key: 'rak', label: 'Master Rak'},
      {key: 'supplier', label: 'Master Supplier'},
      {
        key: 'users',
        label: 'Manajemen Pengguna',
        subFeatures: [
          {
            key: 'usersRbacManage',
            label: 'Pengaturan Hak Akses Peran (RBAC) & Delegasi Lisensi',
          },
        ],
      },
    ],
  },
  {
    id: 'laporan',
    label: 'Laporan & Analitik',
    modules: [
      {
        key: 'laporan',
        label: 'Laporan & Kartu Stok',
        subFeatures: [
          {key: 'reportPenjualan', label: 'Laporan Penjualan'},
          {key: 'reportPembelian', label: 'Laporan Pembelian'},
          {key: 'reportPersediaan', label: 'Laporan Persediaan'},
          {key: 'reportKartuStok', label: 'Laporan Kartu Stok'},
          {key: 'reportLabaRugi', label: 'Laporan Keuangan (Laba-Rugi)'},
          {key: 'reportStokNegatif', label: 'Laporan Stok Negatif'},
          {key: 'reportStokKadaluarsa', label: 'Laporan Stok Kadaluarsa'},
          {key: 'reportRetur', label: 'Laporan Retur'},
          {key: 'reportPriceHistory', label: 'Laporan Riwayat Harga (Price History)'},
        ],
      },
    ],
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan & Pemeliharaan',
    modules: [
      {key: 'profilApotek', label: 'Profil Apotek'},
      {key: 'pengaturan', label: 'Pajak & Diskon'},
      {key: 'printerStruk', label: 'Printer & Struk'},
      {
        key: 'backupRestore',
        label: 'Backup & Restore',
        subFeatures: [
          {
            key: 'backupRestoreDatabase',
            label: 'Backup & Restore Database Toko',
          },
          {
            key: 'backupRestoreImport',
            label: 'Restore Timpa Database dari File JSON',
          },
          {
            key: 'backupRestoreMonitoring',
            label: 'Ketahanan Data & Monitoring (Owner)',
          },
        ],
      },
      {
        key: 'auditLog',
        label: 'Aktivitas Log (Audit Log)',
        subFeatures: [
          {
            key: 'auditLogRetention',
            label: 'Tab Retensi, Cadangan & Pemulihan Audit Log',
          },
        ],
      },
    ],
  },
  {
    id: 'system_health',
    label: 'System Health Center',
    modules: [
      {
        key: 'systemHealthDashboard',
        label: 'Dashboard Health & Integritas',
        subFeatures: [
          {
            key: 'systemHealthRunFullScan',
            label: 'Jalankan Pemeriksaan Menyeluruh (Tenant Aktif)',
          },
        ],
      },
      {
        key: 'systemHealth',
        label: 'Monitor System Health DB',
        subFeatures: [
          {
            key: 'systemHealthHistory',
            label: 'Riwayat Eksekusi System Health Tenant',
          },
        ],
      },
      {
        key: 'dataIntegrity',
        label: 'Data Integrity Engine',
        subFeatures: [
          {key: 'dataIntegrityScan', label: 'Tab 01 — Integrity Scan'},
          {key: 'dataIntegrityDiagnosis', label: 'Tab 02 — Diagnosis & Repair'},
          {key: 'dataIntegrityStockRecon', label: 'Tab 03 — Rekonsiliasi Stok'},
          {key: 'dataIntegrityRecovery', label: 'Tab 04 — Backup & Recovery Engine'},
          {key: 'dataIntegrityPrevention', label: 'Tab 05 — Prevention & Stress Test'},
        ],
      },
      {
        key: 'pwaOfflineSync',
        label: 'Sinkronisasi Offline PWA',
        subFeatures: [
          {
            key: 'pwaOfflineOverview',
            label: 'Sinkronisasi Offline PWA & Cache Lokal',
          },
          {
            key: 'pwaOfflineQueueView',
            label: 'Antrean Penjualan Offline',
          },
          {
            key: 'pwaOfflineServiceWorker',
            label: 'Service Worker & Cache API',
          },
          {
            key: 'pwaOfflineBrowserStorage',
            label: 'Penyimpanan Cache Browser',
          },
          {
            key: 'pwaOfflineSyncButton',
            label: 'Tombol "Sinkronkan Antrean"',
          },
          {
            key: 'pwaOfflineCheckDbButton',
            label: 'Tombol "Cek Integritas DB"',
          },
          {
            key: 'pwaOfflinePingGasButton',
            label: 'Tombol "Uji Latensi GAS"',
          },
          {
            key: 'pwaOfflineDiagnostics',
            label: 'Uji Koneksi, Service Worker & Cache API',
          },
          {
            key: 'pwaOfflineQueueActions',
            label: 'Kelola & Sinkronkan Antrean Offline',
          },
        ],
      },
      {
        key: 'realtimeLogs',
        label: 'Diagnostik Log Real-Time',
        subFeatures: [
          {
            key: 'realtimeLogsExport',
            label: 'Ekspor Log Diagnostik (.json)',
          },
        ],
      },
      {
        key: 'dataArchiving',
        label: 'Arsip & Retensi Data',
        subFeatures: [
          {
            key: 'dataArchivingSettings',
            label: 'Ubah Pengaturan Retensi & Jadwal Otomatis',
          },
          {
            key: 'dataArchivingExecute',
            label: 'Eksekusi Pengarsipan Manual',
          },
        ],
      },
    ],
  },
];

export const DEFAULT_TENANT_FEATURE_CATALOG: Record<string, string> = {
  dashboard: 'Dashboard',
  dashboardFilterRentang: 'Dashboard — Filter Rentang Tanggal Cepat',
  dashboardFinanceSummary: 'Dashboard — Ringkasan Omzet, Pembelian & Laba',
  produk: 'Master Produk',
  produkImportExport: 'Master Produk — Template, Impor Excel & Ekspor CSV/XLSX',
  kategori: 'Master Kategori',
  satuan: 'Master Satuan',
  rak: 'Master Rak',
  supplier: 'Master Supplier',
  users: 'Manajemen Pengguna',
  usersRbacManage: 'Pengguna — Pengaturan Hak Akses Peran (RBAC) & Delegasi',
  rencana: 'Rencana Pembelian',
  pesanan: 'Pesanan Pembelian',
  pembelian: 'Faktur Pembelian',
  returBeli: 'Retur Pembelian',
  kasir: 'Menu Kasir (Transaksi)',
  kasirShift: 'Kasir — Buka/Tutup Shift & Rekonsiliasi Laci Kas',
  kasirEtiket: 'Kasir — Cetak Etiket Obat & Aturan Pakai (Signa)',
  kasirDiskonManual: 'Kasir — Ubah Diskon & Pajak Transaksi',
  kasirRacikan: 'Kasir — Obat Racikan, Komposisi FEFO & Biaya Racik',
  kasirHoldCart: 'Kasir — Tahan & Panggil Ulang Keranjang (Hold)',
  kasirRecent: 'Kasir — Kartu Transaksi Terbaru (Lihat Saja)',
  kasirRecentActions: 'Aksi Detail & Cetak Ulang — Kartu Transaksi Terbaru',
  salesDetailAction: 'Tombol Detail — Daftar Penjualan',
  salesKebabAction: 'Menu Kebab — Daftar Penjualan',
  kasirSaleNotify: 'Notifikasi Penjualan Real-time (Gudang)',
  penjualan: 'Daftar Penjualan',
  returJual: 'Retur Penjualan',
  stok: 'Daftar Produk',
  stokKontrolPersediaan: 'Persediaan — Tab Kontrol Persediaan (ABC/ROP/Safety Stock)',
  stokMutasiRingkas: 'Persediaan — Tab Ringkasan Mutasi Harian/Bulanan',
  stokQuickReorder: 'Persediaan — Aksi 1-Klik Rencana/PO Stok Kritis',
  opname: 'Stok Opname',
  stokKebabAction: 'Menu Kebab — Daftar Produk/Stok',
  kartuStok: 'Buku Kartu Stok Mutasi Obat',
  kartuStokKebabAction: 'Menu Kebab — Buku Kartu Stok Mutasi Obat',
  laporan: 'Laporan & Kartu Stok',
  reportKartuStok: 'Laporan Kartu Stok',
  reportLabaRugi: 'Laporan Keuangan (Laba-Rugi)',
  reportPembelian: 'Laporan Pembelian',
  reportPenjualan: 'Laporan Penjualan',
  reportPersediaan: 'Laporan Persediaan',
  reportStokNegatif: 'Laporan Stok Negatif',
  reportStokKadaluarsa: 'Laporan Stok Kadaluarsa',
  reportRetur: 'Laporan Retur',
  reportPriceHistory: 'Laporan Riwayat Harga (Price History Report)',
  profilApotek: 'Profil Apotek',
  pengaturan: 'Pajak & Diskon',
  backupRestore: 'Backup & Restore',
  backupRestoreDatabase: 'Backup & Restore — Backup & Restore Database Toko',
  backupRestoreImport: 'Backup & Restore — Restore Timpa Database dari File JSON',
  backupRestoreMonitoring: 'Backup & Restore — Ketahanan Data & Monitoring (Owner)',
  printerStruk: 'Printer & Struk',
  auditLog: 'Aktivitas Log',
  auditLogRetention: 'Audit Log — Tab Retensi, Cadangan & Pemulihan',
  systemHealthDashboard: 'Health Center — Dashboard Ringkasan',
  systemHealthRunFullScan: 'Health Center — Jalankan Pemeriksaan Menyeluruh',
  systemHealth: 'Health Center — Monitor System Health DB',
  systemHealthHistory: 'Health Center — Riwayat Eksekusi System Health',
  dataIntegrity: 'Health Center — Data Integrity Engine',
  dataIntegrityScan: 'Integrity Engine — Tab 01 Integrity Scan',
  dataIntegrityDiagnosis: 'Integrity Engine — Tab 02 Diagnosis & Repair',
  dataIntegrityStockRecon: 'Integrity Engine — Tab 03 Rekonsiliasi Stok',
  dataIntegrityRecovery: 'Integrity Engine — Tab 04 Backup & Recovery Engine',
  dataIntegrityPrevention: 'Integrity Engine — Tab 05 Prevention & Stress Test',
  pwaOfflineSync: 'Health Center — Sinkronisasi Offline PWA',
  pwaOfflineOverview: 'Offline PWA — Sinkronisasi Offline PWA & Cache Lokal',
  pwaOfflineQueueView: 'Offline PWA — Antrean Penjualan Offline',
  pwaOfflineServiceWorker: 'Offline PWA — Service Worker & Cache API',
  pwaOfflineBrowserStorage: 'Offline PWA — Penyimpanan Cache Browser',
  pwaOfflineSyncButton: 'Offline PWA — Tombol "Sinkronkan Antrean"',
  pwaOfflineCheckDbButton: 'Offline PWA — Tombol "Cek Integritas DB"',
  pwaOfflinePingGasButton: 'Offline PWA — Tombol "Uji Latensi GAS"',
  pwaOfflineDiagnostics: 'Offline PWA — Uji Koneksi, Service Worker & Cache API',
  pwaOfflineQueueActions: 'Offline PWA — Kelola & Sinkronkan Antrean Offline',
  realtimeLogs: 'Health Center — Diagnostik Log Real-Time',
  realtimeLogsExport: 'Log Real-Time — Ekspor Log Diagnostik (.json)',
  dataArchiving: 'Health Center — Arsip & Retensi Data',
  dataArchivingSettings: 'Arsip Data — Ubah Pengaturan Retensi & Jadwal',
  dataArchivingExecute: 'Arsip Data — Eksekusi Pengarsipan Manual',
};

export const FEATURE_PARENT_BY_CHILD: Record<string, string> = {};
export const FEATURE_CHILDREN_BY_PARENT: Record<string, string[]> = {};

for (const cat of FEATURE_CATALOG_CATEGORIES) {
  for (const mod of cat.modules) {
    if (mod.subFeatures && mod.subFeatures.length > 0) {
      FEATURE_CHILDREN_BY_PARENT[mod.key] = mod.subFeatures.map((s) => s.key);
      for (const sub of mod.subFeatures) {
        FEATURE_PARENT_BY_CHILD[sub.key] = mod.key;
      }
    }
  }
}

export function getAllKeysInCategory(cat: FeatureCategoryGroup, featureMap?: Record<string, string>): string[] {
  const keys: string[] = [];
  for (const mod of cat.modules) {
    if (!featureMap || featureMap[mod.key]) keys.push(mod.key);
    for (const sub of mod.subFeatures || []) {
      if (!featureMap || featureMap[sub.key]) keys.push(sub.key);
    }
  }
  return keys;
}

export function getAllKeysForModule(mod: ModuleNode, featureMap?: Record<string, string>): string[] {
  const keys: string[] = [];
  if (!featureMap || featureMap[mod.key]) keys.push(mod.key);
  for (const sub of mod.subFeatures || []) {
    if (!featureMap || featureMap[sub.key]) keys.push(sub.key);
  }
  return keys;
}

export function applyHierarchyToggle(
  currentSet: Set<string>,
  featKey: string,
  availableKeys?: Set<string>,
): Set<string> {
  const next = new Set(currentSet);
  const children = FEATURE_CHILDREN_BY_PARENT[featKey] || [];
  const parent = FEATURE_PARENT_BY_CHILD[featKey];

  if (next.has(featKey)) {
    next.delete(featKey);
    for (const childKey of children) {
      next.delete(childKey);
    }
  } else {
    next.add(featKey);
    if (parent) {
      next.add(parent);
    }
    for (const childKey of children) {
      if (!availableKeys || availableKeys.has(childKey)) {
        next.add(childKey);
      }
    }
  }
  return next;
}

export const TENANT_MODULE_PRESETS: Array<{id: string; label: string; keys: string[]}> = [
  {
    id: 'kasir_stok_dasar',
    label: 'Kasir & Stok Dasar',
    keys: [
      'dashboard',
      'dashboardFilterRentang',
      'dashboardFinanceSummary',
      'kasir',
      'kasirShift',
      'kasirEtiket',
      'kasirDiskonManual',
      'kasirRacikan',
      'kasirHoldCart',
      'kasirRecent',
      'kasirRecentActions',
      'penjualan',
      'salesDetailAction',
      'returJual',
      'stok',
      'stokMutasiRingkas',
      'kartuStok',
      'produk',
      'kategori',
      'satuan',
      'rak',
      'profilApotek',
      'printerStruk',
    ],
  },
  {
    id: 'operasional_standar',
    label: 'Operasional Standar',
    keys: [
      'dashboard',
      'dashboardFilterRentang',
      'dashboardFinanceSummary',
      'kasir',
      'kasirShift',
      'kasirEtiket',
      'kasirDiskonManual',
      'kasirRacikan',
      'kasirHoldCart',
      'kasirRecent',
      'kasirRecentActions',
      'salesDetailAction',
      'salesKebabAction',
      'kasirSaleNotify',
      'penjualan',
      'returJual',
      'stok',
      'opname',
      'stokKebabAction',
      'stokKontrolPersediaan',
      'stokMutasiRingkas',
      'stokQuickReorder',
      'kartuStok',
      'kartuStokKebabAction',
      'rencana',
      'pesanan',
      'pembelian',
      'returBeli',
      'produk',
      'produkImportExport',
      'kategori',
      'satuan',
      'rak',
      'supplier',
      'users',
      'usersRbacManage',
      'laporan',
      'reportPenjualan',
      'reportPersediaan',
      'reportKartuStok',
      'reportStokNegatif',
      'reportStokKadaluarsa',
      'reportRetur',
      'profilApotek',
      'pengaturan',
      'printerStruk',
    ],
  },
  {
    id: 'operasional_plus_health',
    label: 'Lengkap + Health Center (Tenant)',
    keys: [
      'dashboard',
      'dashboardFilterRentang',
      'dashboardFinanceSummary',
      'kasir',
      'kasirShift',
      'kasirEtiket',
      'kasirDiskonManual',
      'kasirRacikan',
      'kasirHoldCart',
      'kasirRecent',
      'kasirRecentActions',
      'salesDetailAction',
      'salesKebabAction',
      'kasirSaleNotify',
      'penjualan',
      'returJual',
      'stok',
      'opname',
      'stokKebabAction',
      'stokKontrolPersediaan',
      'stokMutasiRingkas',
      'stokQuickReorder',
      'kartuStok',
      'kartuStokKebabAction',
      'rencana',
      'pesanan',
      'pembelian',
      'returBeli',
      'produk',
      'produkImportExport',
      'kategori',
      'satuan',
      'rak',
      'supplier',
      'users',
      'usersRbacManage',
      'laporan',
      'reportPenjualan',
      'reportPembelian',
      'reportPersediaan',
      'reportKartuStok',
      'reportLabaRugi',
      'reportStokNegatif',
      'reportStokKadaluarsa',
      'reportRetur',
      'reportPriceHistory',
      'profilApotek',
      'pengaturan',
      'printerStruk',
      'backupRestore',
      'backupRestoreDatabase',
      'backupRestoreImport',
      'backupRestoreMonitoring',
      'auditLog',
      'auditLogRetention',
      'systemHealthDashboard',
      'systemHealthRunFullScan',
      'systemHealth',
      'systemHealthHistory',
      'dataIntegrity',
      'dataIntegrityScan',
      'dataIntegrityStockRecon',
      'pwaOfflineSync',
      'pwaOfflineOverview',
      'pwaOfflineQueueView',
      'pwaOfflineServiceWorker',
      'pwaOfflineBrowserStorage',
      'pwaOfflineSyncButton',
      'pwaOfflineCheckDbButton',
      'pwaOfflinePingGasButton',
      'pwaOfflineDiagnostics',
      'pwaOfflineQueueActions',
      'realtimeLogs',
      'realtimeLogsExport',
      'dataArchiving',
      'dataArchivingSettings',
      'dataArchivingExecute',
    ],
  },
  {
    id: 'tanpa_backup_audit',
    label: 'Tanpa Backup & Audit',
    keys: [
      'dashboard',
      'dashboardFilterRentang',
      'dashboardFinanceSummary',
      'kasir',
      'kasirShift',
      'kasirEtiket',
      'kasirDiskonManual',
      'kasirRacikan',
      'kasirHoldCart',
      'kasirRecent',
      'kasirRecentActions',
      'salesDetailAction',
      'salesKebabAction',
      'kasirSaleNotify',
      'penjualan',
      'returJual',
      'stok',
      'opname',
      'stokKebabAction',
      'stokKontrolPersediaan',
      'stokMutasiRingkas',
      'stokQuickReorder',
      'kartuStok',
      'kartuStokKebabAction',
      'rencana',
      'pesanan',
      'pembelian',
      'returBeli',
      'produk',
      'produkImportExport',
      'kategori',
      'satuan',
      'rak',
      'supplier',
      'users',
      'usersRbacManage',
      'laporan',
      'reportPenjualan',
      'reportPembelian',
      'reportPersediaan',
      'reportKartuStok',
      'reportLabaRugi',
      'reportStokNegatif',
      'reportStokKadaluarsa',
      'reportRetur',
      'reportPriceHistory',
      'profilApotek',
      'pengaturan',
      'printerStruk',
    ],
  },
];
