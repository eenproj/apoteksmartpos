export type AppPageId =
  | 'dashboard'
  | 'kasir'
  | 'penjualan'
  | 'returJual'
  | 'stok'
  | 'opname'
  | 'kartuStok'
  | 'produk'
  | 'kategori'
  | 'satuan'
  | 'rak'
  | 'supplier'
  | 'users'
  | 'rencana'
  | 'pesanan'
  | 'pembelian'
  | 'returBeli'
  | 'laporan'
  | 'profilApotek'
  | 'pengaturan'
  | 'backupRestore'
  | 'printerStruk'
  | 'auditLog'
  | 'hostingModular'
  | 'panduan'
  | 'licenses'
  | 'tenants'
  | 'systemHealthDashboard'
  | 'systemHealth'
  | 'dataIntegrity'
  | 'pwaOfflineSync'
  | 'realtimeLogs'
  | 'dataArchiving';

export interface UserSession {
  id?: string;
  userId?: string;
  username?: string;
  nama: string;
  email: string;
  role: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  isLicenseOwner?: boolean;
}

export interface ApotekProfile {
  namaApotek?: string;
  alamat?: string;
  provinsi?: string;
  kabupaten?: string;
  kecamatan?: string;
  kelurahan?: string;
  nomorSIA?: string;
  masaBerlakuSIA?: string;
  apotekerNama?: string;
  apotekerHP?: string;
  apotekerEmail?: string;
  nomorSIPA?: string;
  teleponSarana?: string;
  logoData?: string;
  logoName?: string;
}

export interface ApotekProfileStatus {
  complete: boolean;
  missing: string[];
}

export interface Product {
  ID: string | number;
  KodeProduk: string;
  Barcode?: string;
  NamaProduk: string;
  KategoriID?: string | number;
  KategoriNama?: string;
  SatuanID?: string | number;
  Satuan?: string;
  RakID?: string | number;
  RakNama?: string;
  JenisObat?: string;
  HargaBeli: number;
  HargaJual: number;
  SifatHarga?: 'FLEKSIBEL' | 'KHUSUS' | string;
  Stok?: number;
  StokMinimal: number;
  LeadTimeHari?: number;
  SafetyStock?: number;
  StokMaksimal?: number;
  KelasABC?: 'A' | 'B' | 'C' | string;
  ModeInventory?: 'OTOMATIS' | 'MANUAL' | string;
  Status?: 'AKTIF' | 'NONAKTIF' | string;
}

export interface MasterItem {
  ID: string | number;
  Nama: string;
  Status?: 'AKTIF' | 'NONAKTIF' | string;
}

export interface Supplier {
  ID: string | number;
  IDSupplier?: string;
  Nama: string;
  Kontak?: string;
  Telepon?: string;
  Alamat?: string;
  Email?: string;
  Status?: 'AKTIF' | 'NONAKTIF' | string;
}

export interface ManagedUser {
  ID: string | number;
  Username?: string;
  Nama: string;
  Email: string;
  Role: string;
  Status?: 'AKTIF' | 'NONAKTIF' | string;
}

export interface StockBatch {
  ID: string | number;
  ProdukID: string | number;
  NamaProduk: string;
  KodeProduk: string;
  Kategori?: string;
  NoBatch?: string;
  Qty: number;
  TotalQty?: number;
  HargaBeli?: number;
  Satuan?: string;
  StatusStok: 'POSITIF' | 'NEGATIF' | 'KOSONG' | 'NORMAL' | string;
  Expired?: string;
  LokasiRak?: string;
  LokasiDetail?: string;
}

export interface DashboardCards {
  totalSales: number;
  totalSalesCurrentWeek?: number;
  totalSalesPreviousWeek?: number;
  totalPurch: number;
  totalReturSales?: number;
  totalReturPurch?: number;
  profit: number;
  profitCurrentWeek?: number;
  profitPreviousWeek?: number;
  totalJenis: number;
  totalProduk: number;
  negative: number;
  near: number;
  expired: number;
}

export interface DashboardPayload {
  cards: DashboardCards;
  topProducts: Array<{nama: string; qty: number}>;
  topCustomers: Array<{nama: string; total: number}>;
  defaultChart?: ChartResponse | null;
}

export interface ChartSeriesPoint {
  label: string;
  title?: string;
  pembelian?: number;
  penjualan?: number;
  transaksiPembelian?: number;
  transaksiPenjualan?: number;
}

export interface ChartResponse {
  title: string;
  data: ChartSeriesPoint[];
}

export interface NotificationItem {
  ProdukID?: string | number;
  NamaProduk: string;
  KodeProduk?: string;
  NoBatch?: string;
  Lokasi?: string;
  Stok?: number;
  Qty?: number;
  StokMinimal?: number;
  Satuan?: string;
  StatusStok?: string;
  Expired?: string;
  HariTersisa?: number;
}

export interface NotificationSummary {
  lowStock: NotificationItem[];
  expired: NotificationItem[];
  expiring: NotificationItem[];
}

export interface AppSettings {
  taxPercent: number;
  defaultDiscount: number;
}

export interface BootstrapData {
  user?: UserSession;
  apotek?: ApotekProfile;
  settings?: AppSettings;
  dashboard?: DashboardPayload;
  master: {
    produk: Product[];
    kategori: MasterItem[];
    satuan: MasterItem[];
    rak: MasterItem[];
    supplier: Supplier[];
  };
  dataRevision?: Record<string, string | number>;
}

export interface CartItem {
  cartLineId?: string;
  ProdukID: string;
  kode?: string;
  barcode?: string;
  nama: string;
  satuan?: string;
  SatuanID?: string | number;
  JenisObat?: string;
  HargaJual: number;
  SifatHarga?: string;
  Qty: number;
  StokTersedia: number;
  _serverPriceAtAdd?: number;
  racikanGroupId?: string;
  racikanNama?: string;
  racikanQty?: number;
  biayaRacik?: number;
  signa?: string;
  labelType?: 'DALAM' | 'LUAR';
}

export interface HeldKasirCart {
  id: string;
  createdAt: string;
  label: string;
  customer: string;
  jenisTransaksi: 'Tanpa Resep' | 'Resep';
  noResep: string;
  metodePembayaran: 'Cash' | 'QRIS' | 'Transfer' | 'Debit';
  discountPercent: number;
  taxPercent: number;
  cart: CartItem[];
}

export interface SaleReceiptItem {
  ProdukID?: string | number;
  nama: string;
  qty: number;
  harga: number;
  subtotal: number;
  satuan?: string;
  batch?: string;
  expired?: string;
  lokasi?: string;
  racikanNama?: string;
  biayaRacik?: number;
  signa?: string;
  labelType?: 'DALAM' | 'LUAR';
}

export interface SaleStockChange {
  ProdukID: string;
  NoBatch?: string;
  delta: number;
}

export interface SaleReceipt {
  noStruk: string;
  tanggal: string;
  customer: string;
  metodePembayaran: string;
  jenisTransaksi: string;
  noResep?: string;
  items: SaleReceiptItem[];
  gross: number;
  discount: number;
  tax: number;
  total: number;
  uangDiterima?: number | null;
  kembalian?: number | null;
  kasir?: string;
  offlinePending?: boolean;
  createdAt?: string;
  stockChanges?: SaleStockChange[];
  dataRevision?: Record<string, string | number>;
}

export type OfflineQueueStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED' | 'CONFLICT';

export type OfflineConflictType = 'duplicate' | 'stock_batch' | 'validation' | 'server_busy';

export interface OfflineRetryPolicy {
  baseDelayMs: number;
  backoffMultiplier: number;
  maxDelayMs: number;
  jitterRatio: number;
  maxAutoRetries: number;
  autoRetryEnabled: boolean;
}

export interface OfflineSaleQueueItem {
  id: string;
  status: OfflineQueueStatus;
  createdAt: string;
  error?: string;
  tenantScope?: string;
  userId?: string;
  lastAttemptAt?: string;
  attempts?: number;
  nextRetryAt?: string;
  maxAutoRetries?: number;
  conflictType?: OfflineConflictType;
  conflictReason?: string;
  payload: Record<string, unknown>;
  receipt: SaleReceipt;
}

export type OfflineMutationKind =
  | 'stockOpname'
  | 'saleReturn'
  | 'purchase'
  | 'purchaseReturn';

export interface OfflineMutationQueueItem {
  id: string;
  kind: OfflineMutationKind;
  method: 'saveStockOpname' | 'saveSaleReturn' | 'savePurchase' | 'savePurchaseReturn';
  label: string;
  summary: string;
  status: OfflineQueueStatus;
  createdAt: string;
  lastAttemptAt?: string;
  attempts?: number;
  nextRetryAt?: string;
  maxAutoRetries?: number;
  conflictType?: OfflineConflictType;
  conflictReason?: string;
  error?: string;
  tenantScope?: string;
  userId?: string;
  payload: Record<string, unknown>;
}

export interface PaginatedResult<T = Record<string, unknown>> {
  rows: T[];
  page: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
  summary?: Record<string, number>;
}

export interface ReportPreviewResponse {
  headers: string[];
  rows: unknown[][];
  currencyIndexes?: number[];
  totalRows?: number;
  totalPages?: number;
  page?: number;
  pageSize?: number;
  totalProducts?: number;
  totalBatches?: number;
  totalAssets?: number;
  totalSales?: number;
  totalPurchase?: number;
  totalLoss?: number;
  returnPurchaseProducts?: number;
  returnSalesProducts?: number;
}

export type ThermalTransportType = 'bluetooth' | 'usb' | 'serial' | 'browser';

export interface ReceiptPrefs {
  printerName: string;
  preferredTransport: ThermalTransportType;
  serialBaudRate: number;
  receiptWidth: '58' | '80';
  charsPerLine: number;
  fontSize: string;
  headerAlign: 'center' | 'left';
  headerTitle: string;
  headerSubtitle: string;
  headerExtraLines: string;
  showLogo: boolean;
  showAddress: boolean;
  showLicenseInfo: boolean;
  showReceiptNo: boolean;
  showCashier: boolean;
  showPayment: boolean;
  showTransactionType: boolean;
  showSubtotal: boolean;
  showDiscount: boolean;
  showTax: boolean;
  showCashInfo: boolean;
  showBatchInfo: boolean;
  showThankYou: boolean;
  footerText: string;
  footerNote: string;
  autoCut: boolean;
  autoPrintThermal: boolean;
  updatedAt?: number;
}

export interface ThermalPrinterState {
  supported: {
    bluetooth: boolean;
    usb: boolean;
    serial: boolean;
    secureContext: boolean;
  };
  connected: boolean;
  transport: 'bluetooth' | 'usb' | 'serial' | null;
  deviceName: string;
  connecting: boolean;
  printing: boolean;
  lastError: string;
}

export interface MyFeatureAccessResponse {
  role: string;
  features: string[];
  tenantModulesMode?: 'ALL' | 'CUSTOM' | string;
  tenantAllowedFeatures?: string[];
  isLicenseOwner?: boolean;
}

export interface FeatureAccessConfig {
  features: Record<string, string>;
  roles: Record<string, string[]>;
  tenantModulesMode?: 'ALL' | 'CUSTOM' | string;
}

export interface LicenseRecord {
  LicenseID: string;
  Email: string;
  StartDate: string;
  DurationDays: number;
  ExpiryDate: string;
  Status: string;
  CreatedAt?: string;
  UpdatedAt?: string;
  CreatedBy?: string;
  ParentLicenseID?: string;
  OwnerAdminEmail?: string;
  LicenseType?: 'MASTER' | 'DELEGATED' | string;
}

export interface MyLicenseInfo {
  found?: boolean;
  Email?: string;
  StartDate?: string;
  ExpiryDate?: string;
  Status?: string;
  IsValid?: boolean;
  Message?: string;
}

export interface TenantRecord {
  id?: string;
  code: string;
  name: string;
  adminEmail?: string;
  status: string;
  spreadsheetId?: string;
  folderId?: string;
  createdAt?: string;
  moduleMode?: 'ALL' | 'CUSTOM' | string;
  modulePresetId?: string;
  enabledFeaturesCount?: number;
  totalFeaturesCount?: number;
}

export interface TenantModuleAccessResponse {
  tenantCode: string;
  tenantName?: string;
  mode: 'ALL' | 'CUSTOM' | string;
  presetId?: string;
  allowedFeatures: string[];
  features: Record<string, string>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TenantLicenseDetails {
  tenant: {code: string; name: string; status: string};
  licenseExpiry?: string;
  daysRemaining: number | null;
  master: Array<{email: string; status: string; expiryDate?: string; allowed: boolean}>;
  delegated: Array<{email: string; status: string; expiryDate?: string; allowed: boolean}>;
  unlicensed: Array<{email: string}>;
}

export interface PurchaseOrderPrintData {
  NoPesanan: string;
  Tanggal: string;
  Config: {
    namaSarana?: string;
    alamatApotek?: string;
    provinsi?: string;
    kabupaten?: string;
    kecamatan?: string;
    kelurahan?: string;
    nomorSIA?: string;
    apotekerNama?: string;
    nomorSIPA?: string;
    kotaSurat?: string;
    logoData?: string;
  };
  Supplier: {
    Nama?: string;
    Alamat?: string;
    Telepon?: string;
    Kontak?: string;
  };
  Items: Array<{
    NamaProduk: string;
    Satuan: string;
    Qty: number;
    Keterangan?: string;
  }>;
}

export interface PurchaseReturnPrintData {
  NoRetur: string;
  Tanggal: string;
  NoFaktur: string;
  TanggalFaktur?: string;
  Supplier: string;
  Kontak?: string;
  Telepon?: string;
  AlamatSupplier?: string;
  Alasan?: string;
  Terbilang?: string;
  taxPercent?: number;
  total: number;
  totalPajak: number;
  grandTotal: number;
  items: Array<{
    NamaProduk: string;
    KodeProduk?: string;
    Satuan?: string;
    NoBatch?: string;
    Expired?: string;
    Qty: number;
    HargaBeli: number;
    Subtotal: number;
    Alasan?: string;
  }>;
  profile?: ApotekProfile;
}

export interface SaleNotificationFeedItem {
  noStruk: string;
  tanggal: string;
  customer: string;
  items: Array<{nama: string; qty: number}>;
}

export interface BackupStatusInfo {
  scheduled?: boolean;
  lastSuccess?: string;
  lastError?: string;
  auditLastError?: string;
  lastDurationMs?: number;
  folderConfigured?: boolean;
  folderName?: string;
  tenantCode?: string;
}

export interface AuditLogRetentionSettings {
  retentionDays: number;
  totalLogs?: number;
  eligibleForRetention?: number;
  lastBackupAt?: string;
  lastRetentionAt?: string;
}

export interface AuditLogBackupItem {
  id: string;
  name: string;
  createdAt?: string;
  rowCount?: number;
  sizeBytes?: number;
}

export interface SystemHealthCheckItem {
  name: string;
  status: 'PASS' | 'WARNING' | 'FAIL' | string;
  summary?: string;
  message?: string;
  checkedAt?: string;
  details?: Record<string, unknown>;
}

export interface SystemHealthTenantResult {
  tenantId?: string;
  tenantCode: string;
  tenantName: string;
  status: 'PASS' | 'WARNING' | 'FAIL' | string;
  checks: SystemHealthCheckItem[];
}

export interface SystemHealthReport {
  executionId?: string;
  status: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  tenantCount?: number;
  counts?: {PASS?: number; WARNING?: number; FAIL?: number};
  results: SystemHealthTenantResult[];
}

export interface SystemHealthHistoryItem {
  executionId?: string;
  startedAt?: string;
  finishedAt?: string;
  savedAt?: string;
  tenantCount?: number;
  status?: string;
  counts?: {PASS?: number; WARNING?: number; FAIL?: number};
}

export interface DataArchiveStatus {
  enabled: boolean;
  retentionDays: number;
  lastRunAt?: string;
  lastSummary?: string;
  archivedCount?: number;
  eligibleCounts?: Record<string, number>;
  note?: string;
}

export interface InventoryControlConfig {
  lookbackDays: number;
  defaultLeadTimeDays: number;
  orderCycleDays: number;
  nearExpiryDays: number;
  excludeNearExpiryFromAvailableStock: boolean;
  abcBasis: 'REVENUE' | 'QTY';
  abcThresholdA: number;
  abcThresholdB: number;
  safetyDaysA: number;
  safetyDaysB: number;
  safetyDaysC: number;
  updatedAt?: string;
}

export interface InventoryControlItem {
  ProdukID: string;
  KodeProduk: string;
  Barcode?: string;
  NamaProduk: string;
  Kategori?: string;
  Satuan?: string;
  SatuanID?: string;
  JenisObat?: string;
  HargaBeli: number;
  HargaJual: number;
  ModeInventory: 'OTOMATIS' | 'MANUAL';
  LeadTimeHari: number;
  // FEFO & Batch health
  totalStok: number;
  expiredQty: number;
  nearExpiryQty: number;
  usableStok: number;
  effectiveStock: number;
  nearestBatch?: string;
  nearestExpiry?: string;
  nearestExpiryDays?: number | null;
  expiryRiskStatus: 'AMAN' | 'DEKAT_ED' | 'ADA_EXPIRED';
  // Pareto / ABC
  soldQty: number;
  salesRevenue: number;
  avgDailyUsage: number;
  revenueSharePct: number;
  cumulativeSharePct: number;
  kelasABC: 'A' | 'B' | 'C';
  savedKelasABC?: string;
  // Min-Max (ROP & Safety Stock)
  currentStokMinimal: number;
  currentSafetyStock: number;
  currentStokMaksimal: number;
  recommendedSafetyStock: number;
  recommendedROP: number;
  recommendedMaxStock: number;
  effectiveSafetyStock: number;
  effectiveROP: number;
  effectiveMaxStock: number;
  stockStatus: 'KRITIS' | 'PERLU_ORDER' | 'AMAN' | 'OVERSTOCK';
  daysOfCover: number | null;
  suggestedOrderQty: number;
  estimatedOrderCost: number;
  inActivePlanQty: number;
  lastSupplierId?: string;
  lastSupplierName?: string;
  lastBuyPrice?: number;
}

export interface InventoryControlSummary {
  totalActiveProducts: number;
  totalSalesRevenue: number;
  totalSoldQty: number;
  classACount: number;
  classARevenuePct: number;
  classBCount: number;
  classBRevenuePct: number;
  classCCount: number;
  classCRevenuePct: number;
  criticalCount: number;
  reorderCount: number;
  overstockCount: number;
  safeCount: number;
  nearExpiryProductCount: number;
  expiredProductCount: number;
  totalSuggestedOrderItems: number;
  totalEstimatedOrderValue: number;
}

export interface InventoryControlAnalysisResponse {
  ok: boolean;
  generatedAt: string;
  config: InventoryControlConfig;
  summary: InventoryControlSummary;
  items: InventoryControlItem[];
}

export type OpnameDiscrepancyStatus = 'SESUAI' | 'LEBIH' | 'KURANG';

export const OPNAME_DISCREPANCY_REASONS = [
  'Sesuai Fisik',
  'Salah Hitung Sebelumnya',
  'Hilang / Susut',
  'Rusak / Kedaluwarsa',
  'Retur / Bonus Belum Tercatat',
  'Salah Input / Mutasi',
  'Stok Awal / Penyesuaian Batch',
  'Lainnya',
] as const;

export interface StockOpnameRecord {
  ID?: string;
  Tanggal: string;
  ProdukID: string | number;
  KodeProduk?: string;
  NamaProduk?: string;
  Satuan?: string;
  LokasiRak?: string;
  JenisObat?: string;
  NoBatch?: string;
  NoOpname?: string;
  QtySistem: number;
  QtyFisik: number;
  Penyesuaian: number;
  HargaBeli?: number;
  NilaiSistem?: number;
  NilaiFisik?: number;
  HargaPenyesuaian?: number;
  StatusSelisih?: OpnameDiscrepancyStatus | string;
  AlasanSelisih?: string;
  Expired?: string;
  Catatan?: string;
  DibuatOleh?: string;
  Dibuat?: string;
}

export type StockMutationPeriodMode = 'daily' | 'monthly';

export interface StockMutationTypeBreakdown {
  jenis: string;
  label: string;
  txCount: number;
  qtyMasuk: number;
  qtyKeluar: number;
  netQty: number;
}

export interface StockMutationDayBucket {
  date: string;
  txCount: number;
  inCount: number;
  outCount: number;
  qtyMasuk: number;
  qtyKeluar: number;
  netQty: number;
  nilaiMasuk: number;
  nilaiKeluar: number;
}

export interface StockMutationProductBucket {
  ProdukID: string;
  KodeProduk: string;
  NamaProduk: string;
  Satuan: string;
  LokasiRak: string;
  HargaBeli: number;
  qtyMasuk: number;
  qtyKeluar: number;
  netQty: number;
  nilaiMasuk: number;
  nilaiKeluar: number;
  saldoAkhir: number;
  txCount: number;
  pembelianQty: number;
  penjualanQty: number;
  opnameNetQty: number;
  returMasukQty: number;
  returKeluarQty: number;
  batches?: string[];
  lastTime: string;
}

export interface StockMutationSummaryResponse {
  mode: StockMutationPeriodMode;
  refDate: string;
  periodFrom: string;
  periodTo: string;
  generatedAt: string;
  totals: {
    txCount: number;
    inTxCount: number;
    outTxCount: number;
    activeProductCount: number;
    qtyMasuk: number;
    qtyKeluar: number;
    netQty: number;
    nilaiMasuk: number;
    nilaiKeluar: number;
    netNilai: number;
  };
  byType: StockMutationTypeBreakdown[];
  dailySeries: StockMutationDayBucket[];
  products: StockMutationProductBucket[];
  recentEntries: Array<Record<string, unknown>>;
}

export type EtiketLabelType = 'DALAM' | 'LUAR';

export interface EtiketLabelItem {
  id: string;
  nama: string;
  qtyLabel: string;
  signa: string;
  extraNote: string;
  labelType: EtiketLabelType;
  batch?: string;
  expired?: string;
  racikanNama?: string;
  included: boolean;
}

export interface CashierShiftMovement {
  id: string;
  tipe: 'MASUK' | 'KELUAR';
  jumlah: number;
  keterangan: string;
  waktu: string;
  user: string;
}

export interface CashierShiftRecord {
  id: string;
  noShift: string;
  username: string;
  kasirNama: string;
  waktuBuka: string;
  waktuTutup: string;
  status: 'OPEN' | 'CLOSED';
  modalAwal: number;
  totalPenjualan: number;
  totalCash: number;
  totalNonCash: number;
  totalReturCash: number;
  kasMasukLain: number;
  kasKeluarLain: number;
  kasSeharusnya: number;
  kasFisik: number | null;
  selisihKas: number | null;
  jumlahTransaksi: number;
  catatanBuka: string;
  catatanTutup: string;
  serahTerimaKepada: string;
  movements: CashierShiftMovement[];
  paymentBreakdown: {
    cash: number;
    qris: number;
    transfer: number;
    debit: number;
  };
  offlinePending?: boolean;
}

