export type ModuleCategory = 'gas-entry' | 'html-shell' | 'css' | 'javascript' | 'pwa';

export interface ModularFileItem {
  id: string;
  filename: string;
  gasName: string;
  category: ModuleCategory;
  path: string;
  summary: string;
  exportsOrIds: string[];
}

export const MODULAR_FILES: ModularFileItem[] = [
  {
    id: 'code-gs',
    filename: 'Code.gs',
    gasName: 'Code.gs (Modular)',
    category: 'gas-entry',
    path: './gas-modular/Code.gs',
    summary: 'Entry point modular HTML Google Apps Script: include(filename) dan doGet(e) dengan respons instan ?pwaWarmup=1.',
    exportsOrIds: ['include(filename)', 'doGet(e)', 'pwaWarmup=1'],
  },
  {
    id: 'code-backend-optimized-gs',
    filename: 'Code.gs',
    gasName: 'Code.gs (Backend Lengkap)',
    category: 'gas-entry',
    path: './gas-modular/Code_Backend_Optimized.gs',
    summary: 'File Code.gs backend lengkap siap menggantikan Code.gs lama di GAS: sudah mencakup include(filename), warmup ?pwaWarmup=1, CacheService user/RBAC, manajemen modul & fitur per-Tenant (Admin Pemilik Skrip), login 1-roundtrip dengan fast bundle, dan proteksi batas 100 KB CacheService.',
    exportsOrIds: [
      'include(filename) + doGet(e)',
      'login() + CacheService User/RBAC',
      'getTenantModuleAccess() / saveTenantModuleAccess()',
      'pwaLoginV12_() + FastBundle',
    ],
  },
  {
    id: 'login-fast-opt-gs',
    filename: 'LoginFastOptimization.gs',
    gasName: 'LoginFastOptimization.gs',
    category: 'gas-entry',
    path: './gas-modular/LoginFastOptimization.gs',
    summary: 'Patch optimasi login GAS: pemanasan doGet ringan, CacheService user/RBAC/profil (TTL 5 menit), dan penggabungan fast-bundle Dashboard ke respons pwaLoginV12.',
    exportsOrIds: [
      'handlePwaWarmupGet_()',
      'getCachedAuthUserByEmail_()',
      'getCachedLoginMeta_()',
      'enrichPwaLoginResponseFast_()',
      'invalidateLoginFastCache_()',
    ],
  },
  {
    id: 'index-html',
    filename: 'index.html',
    gasName: 'index.html',
    category: 'gas-entry',
    path: './gas-modular/index.html',
    summary: 'Kerangka utama aplikasi yang memanggil seluruh pecahan CSS, partial HTML, dan JS melalui <?!= include(...); ?> serta metadata PWA.',
    exportsOrIds: ['#app', '#view', 'APOTEK_PWA_MODE', 'manifest.webmanifest'],
  },
  {
    id: 'css-html',
    filename: 'css.html',
    gasName: 'css',
    category: 'css',
    path: './gas-modular/css.html',
    summary: 'CSS global: variabel warna, layout sidebar/content, login/reset modal, tabel virtual, form, modal, toast CNMS, dan tema enterprise.',
    exportsOrIds: ['.app', '.side', '.content', '.top', '.login-shell', '.table-wrap', '.modal'],
  },
  {
    id: 'css-features-html',
    filename: 'css_features.html',
    gasName: 'css_features',
    category: 'css',
    path: './gas-modular/css_features.html',
    summary: 'CSS khusus fitur/tab: Dashboard kartu & grafik, Integrity Engine, System Health Dashboard, Printer, Profil Apotek, Data Archive slider, USB/BT Monitor & UI PWA.',
    exportsOrIds: ['.dashboard-cards', '#integrityEngine', '.shd-wrap', '.printer-discovery-card', '.pwa-install-btn'],
  },
  {
    id: 'tab-auth-html',
    filename: 'tab_auth.html',
    gasName: 'tab_auth',
    category: 'html-shell',
    path: './gas-modular/tab_auth.html',
    summary: 'Kerangka autentikasi: overlay session bootstrap, halaman login split-card, modal Lupa Password & Buat Password Baru.',
    exportsOrIds: ['#sessionBootstrap', '#login', '#forgotPasswordModal', '#resetPasswordModal'],
  },
  {
    id: 'tab-sidebar-html',
    filename: 'tab_sidebar.html',
    gasName: 'tab_sidebar',
    category: 'html-shell',
    path: './gas-modular/tab_sidebar.html',
    summary: 'Kerangka navigasi samping (sidebar collapsible groups), overlay mobile, dan bilah navigasi cepat bawah (.bottom-nav).',
    exportsOrIds: ['.side', '#sidebarBrand', '#group-master', '#group-pembelian', '.bottom-nav'],
  },
  {
    id: 'tab-topbar-html',
    filename: 'tab_topbar.html',
    gasName: 'tab_topbar',
    category: 'html-shell',
    path: './gas-modular/tab_topbar.html',
    summary: 'Header atas lengket (sticky topbar): judul halaman, jam, indikator offline, tombol instal PWA, dropdown notifikasi, dan menu akun pengguna.',
    exportsOrIds: ['#title', '#clock', '#offlineStatus', '#pwaInstallHeaderBtn', '#topNotification', '#userDropdown'],
  },
  {
    id: 'tab-modals-html',
    filename: 'tab_modals.html',
    gasName: 'tab_modals',
    category: 'html-shell',
    path: './gas-modular/tab_modals.html',
    summary: 'Wadah dialog global (#modal, #customDialog, #toast) beserta banner offline PWA dan panduan instalasi Safari iOS.',
    exportsOrIds: ['#modal', '#toast', '#customDialog', '#pwaOfflineBanner', '#pwaIosGuideModal'],
  },
  {
    id: 'js-global-html',
    filename: 'js_global.html',
    gasName: 'js_global',
    category: 'javascript',
    path: './gas-modular/js_global.html',
    summary: 'State global, API transport (ApotekApiBridge/google.script.run), sesi/login/reset, IndexedDB cache, optimistik stok, router page(), tabel virtual, ikon SVG & select searchable.',
    exportsOrIds: ['call()', 'init()', 'doLogin()', 'startApp()', 'page()', 'refreshData()', 'showToast()'],
  },
  {
    id: 'js-dashboard-html',
    filename: 'js_dashboard.html',
    gasName: 'js_dashboard',
    category: 'javascript',
    path: './gas-modular/js_dashboard.html',
    summary: 'Render Dashboard utama, grafik batang interaktif pembelian/penjualan, notifikasi stok menipis/kedaluwarsa & bell topbar.',
    exportsOrIds: ['renderDashboard()', 'loadDashboardCharts()', 'renderNotifTables()', 'loadNotifications()'],
  },
  {
    id: 'js-master-html',
    filename: 'js_master.html',
    gasName: 'js_master',
    category: 'javascript',
    path: './gas-modular/js_master.html',
    summary: 'Master Produk (ekspor/impor Excel), Kategori/Satuan/Rak, Supplier, Manajemen Akses, Pengguna, Lisensi Penggunaan & Manajemen Toko Multi-Tenant.',
    exportsOrIds: ['renderProduk()', 'renderSimpleMaster()', 'renderSupplier()', 'renderUsers()', 'renderTenantManagement()'],
  },
  {
    id: 'js-pembelian-html',
    filename: 'js_pembelian.html',
    gasName: 'js_pembelian',
    category: 'javascript',
    path: './gas-modular/js_pembelian.html',
    summary: 'Rencana Pembelian, Pesanan Pembelian (PO) + cetak Surat Pesanan, Faktur Pembelian multi-item & Retur Pembelian.',
    exportsOrIds: ['renderRencana()', 'renderPesananPembelian()', 'cetakSuratPesanan()', 'renderPembelian()', 'renderReturBeli()'],
  },
  {
    id: 'js-kasir-html',
    filename: 'js_kasir_penjualan.html',
    gasName: 'js_kasir_penjualan',
    category: 'javascript',
    path: './gas-modular/js_kasir_penjualan.html',
    summary: 'Unified Barcode Engine (kamera + HID USB/Bluetooth), Kasir & Keranjang, pemulihan produk expired, modal bayar tunai, ReceiptPrintController, Penjualan & Retur Jual.',
    exportsOrIds: ['openBarcodeScanner()', 'renderKasir()', 'checkout()', 'ReceiptPrintController', 'renderPenjualan()', 'renderReturJual()'],
  },
  {
    id: 'js-persediaan-html',
    filename: 'js_persediaan.html',
    gasName: 'js_persediaan',
    category: 'javascript',
    path: './gas-modular/js_persediaan.html',
    summary: 'Daftar Produk/Stok batch & lokasi, Stok Opname (impor stok awal & opname Excel), serta Kartu Stok Mutasi Obat & ekspor CSV.',
    exportsOrIds: ['renderStok()', 'renderOpname()', 'uploadInitialStockTemplate()', 'renderKartuStokMutasi()'],
  },
  {
    id: 'js-laporan-html',
    filename: 'js_laporan_config.html',
    gasName: 'js_laporan_config',
    category: 'javascript',
    path: './gas-modular/js_laporan_config.html',
    summary: 'Printer & Struk, Audit Log & Retensi Backup, Laporan PDF/Excel + Pratinjau, Profil Apotek, Pajak & Diskon, serta Backup & Restore Tahap 4D.',
    exportsOrIds: ['renderPrinterStruk()', 'renderAuditLog()', 'renderLaporan()', 'renderProfilApotek()', 'renderBackupRestore()'],
  },
  {
    id: 'js-admin-html',
    filename: 'js_admin_centers.html',
    gasName: 'js_admin_centers',
    category: 'javascript',
    path: './gas-modular/js_admin_centers.html',
    summary: 'Pusat Owner: Data Archiving Engine, System Health Center, Data Integrity Diagnosis & Repair Engine, serta Dashboard System Health.',
    exportsOrIds: ['renderDataArchivingCenter()', 'renderSystemHealthCenter()', 'renderDataIntegrityCenter()', 'renderSystemHealthIntegrityDashboard_()'],
  },
  {
    id: 'js-pwa-html',
    filename: 'js_pwa.html',
    gasName: 'js_pwa',
    category: 'pwa',
    path: './gas-modular/js_pwa.html',
    summary: 'Registrasi service-worker.js, penangan beforeinstallprompt + panduan Safari iOS, sinkronisasi banner offline, dan bootstrap initSidebarGroups() + init().',
    exportsOrIds: ['initApotekPwaShell()', 'openPwaIosGuide()', 'closePwaIosGuide()'],
  },
  {
    id: 'sw-js',
    filename: 'service-worker.js',
    gasName: 'pwa/service-worker.js',
    category: 'pwa',
    path: './gas-modular/pwa/service-worker.js',
    summary: 'Service Worker dengan strategi Cache First untuk aset statis + fallback offline.html, serta bypass Network-Only untuk API GAS & mutasi POST.',
    exportsOrIds: ['CACHE_VERSION', 'STATIC_ASSETS', 'install', 'activate', 'fetch (Cache First)'],
  },
  {
    id: 'manifest-json',
    filename: 'manifest.webmanifest',
    gasName: 'pwa/manifest.webmanifest',
    category: 'pwa',
    path: './gas-modular/pwa/manifest.webmanifest',
    summary: 'Web App Manifest lengkap dengan id, start_url, display standalone, dan ikon PNG 192x192, 512x512 (any & maskable).',
    exportsOrIds: ['id', 'short_name: APOTEK POS', 'display: standalone', 'icons (192 & 512 PNG)'],
  },
  {
    id: 'offline-html',
    filename: 'offline.html',
    gasName: 'pwa/offline.html',
    category: 'pwa',
    path: './gas-modular/pwa/offline.html',
    summary: 'Halaman fallback saat perangkat benar-benar offline dan halaman navigasi belum tersimpan di cache.',
    exportsOrIds: ['Offline Mode UI', 'Coba Muat Ulang'],
  },
];

export const ARCHITECTURE_SECTIONS = [
  {
    title: '1. Kerangka Utama (Layout, Header & Sidebar)',
    target: 'index.html, tab_auth.html, tab_sidebar.html, tab_topbar.html, tab_modals.html',
    description:
      'Memisahkan overlay pemeriksaan sesi (#sessionBootstrap), halaman login & modal lupa/reset sandi, sidebar grup navigasi (#app > .side), header atas lengket (#title, notifikasi, akun, tombol instal PWA), wadah dinamis #view, navigasi bawah mobile (.bottom-nav), dan wadah modal/toast global.',
  },
  {
    title: '2. CSS Global & CSS Khusus Fitur',
    target: 'css.html & css_features.html',
    description:
      'Seluruh blok <style> dokumen utama diekstrak sesuai urutan cascade asli. Blok CSS yang sebelumnya tersisip di dalam template HTML tab (Integrity Engine, Profil Apotek, Backup & Archive, Printer) dan dua blok <style> yang tersasar di dalam w.document.write(...) cetak berhasil dipindahkan ke css_features.html tanpa merusak CSS cetak popup.',
  },
  {
    title: '3. Fungsi JavaScript Global',
    target: 'js_global.html',
    description:
      'Berisi variabel state (TOKEN, USER, DATA, CART), transport call() & callWithDispatch_(), caching IndexedDB D4, antrean offline kasir, CNMS customAlert/Confirm/Prompt/Toast, router page(p), tabel virtual, ikon SVG, searchable select, dan observer ringkasan collapsible.',
  },
  {
    title: '4. Modul Khusus Per Menu / Fitur',
    target: 'js_dashboard.html s.d. js_admin_centers.html & js_pwa.html',
    description:
      'Karena seluruh tab dirender dinamis ke #view oleh fungsi JS, kode dipisahkan secara utuh berdasarkan domain bisnis: Dashboard, Master & Tenant/Lisensi, Pembelian & PO, Kasir/Barcode/Penjualan, Persediaan & Mutasi, Laporan & Konfigurasi, Owner Centers, serta siklus hidup PWA.',
  },
];

export const LIGHTHOUSE_STEPS = [
  {
    step: '1',
    title: 'Buka Chrome DevTools',
    detail: 'Jalankan aplikasi melalui HTTPS atau localhost, lalu tekan F12 (atau Ctrl+Shift+I / Cmd+Option+I) untuk membuka Chrome DevTools.',
  },
  {
    step: '2',
    title: 'Periksa Tab Application → Manifest & Service Workers',
    detail: 'Pastikan bagian Manifest terbaca tanpa error (ikon 192x192 & 512x512 muncul) dan di bagian Service Workers status worker menunjukkan "activated and is running".',
  },
  {
    step: '3',
    title: 'Uji Mode Offline secara Langsung',
    detail: 'Pada tab Application → Service Workers (atau tab Network), centang kotak "Offline", lalu tekan Ctrl+R. Shell aplikasi harus tetap termuat dari Cache Storage (atau menampilkan offline.html bila halaman baru).',
  },
  {
    step: '4',
    title: 'Jalankan Audit Lighthouse (Tab Lighthouse)',
    detail: 'Buka tab Lighthouse, centang kategori "Progressive Web App" (serta Performance/Best Practices), pilih mode Desktop atau Mobile, lalu klik "Analyze page load". Pastikan seluruh checklist Installable & PWA Optimized lulus hijau.',
  },
];
