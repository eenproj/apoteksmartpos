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
  | 'printerStruk'
  | 'auditLog'
  | 'hostingModular';

export interface UserSession {
  id?: string;
  userId?: string;
  nama: string;
  email: string;
  role: string;
  tenantCode?: string;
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
  logoData?: string;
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
  ProdukID: string;
  kode?: string;
  barcode?: string;
  nama: string;
  satuan?: string;
  HargaJual: number;
  SifatHarga?: string;
  Qty: number;
  StokTersedia: number;
  _serverPriceAtAdd?: number;
}

export interface SaleReceiptItem {
  nama: string;
  qty: number;
  harga: number;
  subtotal: number;
  batch?: string;
  expired?: string;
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
  offlinePending?: boolean;
  createdAt?: string;
}

export interface OfflineSaleQueueItem {
  id: string;
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED';
  createdAt: string;
  error?: string;
  payload: Record<string, unknown>;
  receipt: SaleReceipt;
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

export interface ReceiptPrefs {
  printerName: string;
  receiptWidth: '58' | '80';
  fontSize: string;
  headerAlign: 'center' | 'left';
  showAddress: boolean;
  showReceiptNo: boolean;
  showPayment: boolean;
  showTransactionType: boolean;
  showSubtotal: boolean;
  showDiscount: boolean;
  showTax: boolean;
  showCashInfo: boolean;
  showThankYou: boolean;
  footerText: string;
}
