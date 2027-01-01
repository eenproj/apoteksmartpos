import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  FileUp,
  KeyRound,
  LayoutTemplate,
  Pill,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Scale,
  Search,
  Shield,
  Tag,
  Tags,
  Trash2,
  Truck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import type {LabelPrintSeed} from '../components/BatchLabelPrintModal';
import {AnimatedDataSheet, AnimatedSheet} from '../components/AnimatedSheet';
import {TableRowActionButton, TableRowActionSheet} from '../components/TableRowActionSheet';

const BatchLabelPrintModal = lazy(() =>
  import('../components/BatchLabelPrintModal').then((m) => ({default: m.BatchLabelPrintModal})),
);
const LocationQrLabelPrintModal = lazy(() =>
  import('../components/LocationQrLabelPrintModal').then((m) => ({
    default: m.LocationQrLabelPrintModal,
  })),
);
const LocationQrScannerModal = lazy(() =>
  import('../components/LocationQrScannerModal').then((m) => ({
    default: m.LocationQrScannerModal,
  })),
);
const LocationDetailModal = lazy(() =>
  import('../components/LocationDetailModal').then((m) => ({
    default: m.LocationDetailModal,
  })),
);
import {
  clearPendingLocationFromUrl,
  formatLocationCode,
  matchRackFromCode,
  readPendingLocationFromUrl,
} from '../services/locationQr';
import {
  applyHierarchyToggle,
  FEATURE_CATALOG_CATEGORIES,
  FEATURE_PARENT_BY_CHILD,
} from '../constants/featureCatalog';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {exportRowsToCsv, formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {
  FeatureAccessConfig,
  LicenseRecord,
  ManagedUser,
  MasterItem,
  MyLicenseInfo,
  PaginatedResult,
  Product,
  StockBatch,
  Supplier,
} from '../types/apotek';

const RBAC_ROLES = ['APOTEKER', 'KASIR', 'PEMBELIAN', 'GUDANG'] as const;
type RbacRoleKey = (typeof RBAC_ROLES)[number];

const DEFAULT_ROLE_FEATURES: Record<RbacRoleKey, string[]> = {
  APOTEKER: [
    'dashboard',
    'dashboardFilterRentang',
    'dashboardFinanceSummary',
    'kasir',
    'kasirDiskonManual',
    'kasirRecentActions',
    'penjualan',
    'salesDetailAction',
    'salesKebabAction',
    'returJual',
    'stok',
    'stokKebabAction',
    'stokKontrolPersediaan',
    'stokMutasiRingkas',
    'opname',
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
    'laporan',
    'reportKartuStok',
    'reportLabaRugi',
    'reportPembelian',
    'reportPenjualan',
    'reportPersediaan',
    'reportStokNegatif',
    'reportStokKadaluarsa',
    'reportRetur',
    'reportPriceHistory',
    'profilApotek',
    'printerStruk',
  ],
  KASIR: [
    'dashboard',
    'dashboardFilterRentang',
    'dashboardFinanceSummary',
    'kasir',
    'kasirDiskonManual',
    'penjualan',
    'returJual',
    'stok',
    'stokKebabAction',
    'stokMutasiRingkas',
    'kartuStok',
    'kartuStokKebabAction',
    'profilApotek',
    'kasirRecentActions',
    'salesDetailAction',
    'salesKebabAction',
  ],
  PEMBELIAN: [
    'dashboard',
    'dashboardFilterRentang',
    'dashboardFinanceSummary',
    'produk',
    'produkImportExport',
    'kategori',
    'satuan',
    'rak',
    'supplier',
    'rencana',
    'pesanan',
    'pembelian',
    'returBeli',
    'stok',
    'stokKebabAction',
    'stokKontrolPersediaan',
    'stokMutasiRingkas',
    'kartuStok',
    'kartuStokKebabAction',
    'profilApotek',
  ],
  GUDANG: [
    'dashboard',
    'dashboardFinanceSummary',
    'produk',
    'produkImportExport',
    'kategori',
    'satuan',
    'rak',
    'supplier',
    'stok',
    'stokKebabAction',
    'stokKontrolPersediaan',
    'stokMutasiRingkas',
    'opname',
    'kartuStok',
    'kartuStokKebabAction',
    'profilApotek',
    'kasirRecent',
    'kasirSaleNotify',
  ],
};

function normalizeMasterDate(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

function addDaysInputDate(daysOffset: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MasterDataPage: React.FC<{
  mode: 'produk' | 'kategori' | 'satuan' | 'rak' | 'supplier' | 'users';
}> = ({mode}) => {
  const {
    user,
    data,
    hasFeature,
    setActivePage,
    showToast,
    askConfirm,
    refreshBootstrap,
    refreshFeatureAccess,
  } = useApotek();
  const isAdmin = String(user?.role || '').toUpperCase() === 'ADMIN';
  const isOwner = isAdmin && Boolean(user?.isLicenseOwner);
  const canManageUsers = isOwner || hasFeature('users');
  const canManageRbac = isOwner || (isAdmin && hasFeature('usersRbacManage'));
  const canImportExportProducts = isOwner || hasFeature('produkImportExport');
  const isNonOwnerAdmin = isAdmin && !user?.isLicenseOwner;

  const masterNavTabs = useMemo(
    () =>
      (
        [
          {id: 'produk', label: 'Produk', icon: Pill},
          {id: 'kategori', label: 'Kategori', icon: Tags},
          {id: 'satuan', label: 'Satuan', icon: Scale},
          {id: 'rak', label: 'Rak', icon: Warehouse},
          {id: 'supplier', label: 'Supplier', icon: Truck},
          {id: 'users', label: 'Pengguna', icon: Users},
        ] as const
      ).filter((t) => isOwner || hasFeature(t.id)),
    [hasFeature, isOwner],
  );

  const masterTabListRef = useRef<HTMLDivElement | null>(null);
  const activeMasterTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = masterTabListRef.current;
    const activeEl = activeMasterTabRef.current;
    if (!container || !activeEl) return;
    const targetLeft = activeEl.offsetLeft - (container.clientWidth - activeEl.offsetWidth) / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [mode, masterNavTabs.length]);

  const renderMasterTabs = () =>
    masterNavTabs.length > 1 ? (
      <div
        ref={masterTabListRef}
        role="tablist"
        aria-label="Navigasi Master Data"
        className="no-scrollbar w-full max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 sm:rounded-2xl sm:p-2 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex w-max min-w-full flex-nowrap items-center gap-0.5 sm:gap-1.5">
          {masterNavTabs.map((t) => {
            const Icon = t.icon;
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                ref={active ? activeMasterTabRef : undefined}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActivePage(t.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition sm:gap-2 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs ${
                  active
                    ? 'bg-cyan-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    ) : null;

  // Produk paginated state
  const [search, setSearch] = useState('');
  const [barcodeFilter, setBarcodeFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [products, setProducts] = useState<Product[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<Record<string, Product>>({});
  const [labelModalSeeds, setLabelModalSeeds] = useState<LabelPrintSeed[] | null>(null);
  const [labelLayoutMode, setLabelLayoutMode] = useState<'fefo_batch' | 'shelf_price'>('fefo_batch');
  const [loadingLabelForProdId, setLoadingLabelForProdId] = useState<string | null>(null);

  // Import Excel product state
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreviewModal, setImportPreviewModal] = useState<{
    records: Array<Record<string, unknown>>;
    total: number;
    missing: {kategori: string[]; satuan: string[]; rak: string[]};
    createMissingMasters: boolean;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  // Product modal + camera barcode scanner inside modal
  const [prodModal, setProdModal] = useState<
    | (Partial<Product> & {
        AlasanPerubahan?: string;
        _origHargaBeli?: number;
        _origHargaJual?: number;
      })
    | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Simple master modal (kategori/satuan/rak)
  const [simpleModal, setSimpleModal] = useState<{
    ID?: string | number;
    Nama: string;
    Status: string;
  } | null>(null);
  const [simpleActionItem, setSimpleActionItem] = useState<{
    ID: string | number;
    Nama: string;
    Status: string;
  } | null>(null);
  const [locationPrintModal, setLocationPrintModal] = useState<{
    open: boolean;
    initialIds?: string[];
  }>({open: false});
  const [locationScannerOpen, setLocationScannerOpen] = useState(false);
  const [locationDetailRack, setLocationDetailRack] = useState<MasterItem | null>(null);
  const locationDeepLinkHandledRef = useRef(false);

  const rackSkuCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const racks = data?.master?.rak || [];
    const codeToId = new Map<string, string>();
    for (const r of racks) {
      const idStr = String(r.ID);
      counts[idStr] = 0;
      codeToId.set(formatLocationCode(r.Nama, r.ID), idStr);
    }
    for (const p of data?.master?.produk || []) {
      if (String(p.Status || 'AKTIF').toUpperCase() === 'NONAKTIF') continue;
      const rid = p.RakID !== undefined && p.RakID !== null ? String(p.RakID) : '';
      if (rid && rid in counts) {
        counts[rid] += 1;
        continue;
      }
      if (p.RakNama) {
        const matched = codeToId.get(formatLocationCode(p.RakNama));
        if (matched) counts[matched] += 1;
      }
    }
    return counts;
  }, [data?.master?.rak, data?.master?.produk]);

  useEffect(() => {
    if (mode !== 'rak' || locationDeepLinkHandledRef.current) return;
    const pendingLoc = readPendingLocationFromUrl();
    if (!pendingLoc) return;
    const racks = data?.master?.rak || [];
    if (racks.length === 0) return;
    locationDeepLinkHandledRef.current = true;
    clearPendingLocationFromUrl();
    const matched = matchRackFromCode(racks, pendingLoc);
    if (matched) {
      setLocationDetailRack(matched);
      showToast(`Membuka stok real-time lokasi ${formatLocationCode(matched.Nama, matched.ID)}.`);
    } else {
      showToast(`Lokasi "${pendingLoc}" tidak ditemukan di Master Rak.`, 'warning');
    }
  }, [mode, data?.master?.rak, showToast]);

  const handleLocationQrDetected = useCallback(
    (_raw: string, parsedCode: string) => {
      const racks = data?.master?.rak || [];
      const matched = matchRackFromCode(racks, parsedCode);
      if (!matched) {
        showToast(
          `Kode lokasi "${parsedCode}" tidak cocok dengan data Master Rak saat ini.`,
          'warning',
        );
        return;
      }
      setLocationScannerOpen(false);
      setLocationDetailRack(matched);
      showToast(`Lokasi ${formatLocationCode(matched.Nama, matched.ID)} terdeteksi.`);
    },
    [data?.master?.rak, showToast],
  );

  // Supplier modal + filter + detail modal
  const [supSearch, setSupSearch] = useState('');
  const [supModal, setSupModal] = useState<Partial<Supplier> | null>(null);
  const [supDetailModal, setSupDetailModal] = useState<Supplier | null>(null);
  const [supDetailTab, setSupDetailTab] = useState<'products' | 'invoices'>('products');
  const [supDetailFrom, setSupDetailFrom] = useState('');
  const [supDetailTo, setSupDetailTo] = useState('');
  const [supDetailProdSearch, setSupDetailProdSearch] = useState('');
  const [supPurchaseRows, setSupPurchaseRows] = useState<Array<Record<string, unknown>>>([]);
  const [supDetailLoading, setSupDetailLoading] = useState(false);
  const [supDetailError, setSupDetailError] = useState('');
  const supHistoryFetchedRef = useRef(false);
  const [actionProduct, setActionProduct] = useState<Product | null>(null);
  const [actionSupplier, setActionSupplier] = useState<Supplier | null>(null);

  // Users + RBAC + Non-owner License state
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [userModal, setUserModal] = useState<{
    ID?: string | number;
    Username: string;
    Nama: string;
    Email: string;
    Role: string;
    Status: string;
    Password: string;
  } | null>(null);
  const [showUserPass, setShowUserPass] = useState(false);

  const [rbacOpen, setRbacOpen] = useState(false);
  const [rbacConfig, setRbacConfig] = useState<FeatureAccessConfig | null>(null);
  const [rbacSaving, setRbacSaving] = useState(false);
  const [rbacSearch, setRbacSearch] = useState('');
  const [rbacMobileRole, setRbacMobileRole] = useState<RbacRoleKey>('APOTEKER');
  const [actionUser, setActionUser] = useState<ManagedUser | null>(null);

  const [myLicense, setMyLicense] = useState<MyLicenseInfo | null>(null);
  const [delegatedUsers, setDelegatedUsers] = useState<LicenseRecord[]>([]);

  const loadProducts = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'produk') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<PaginatedResult<Product>>(
          'getBootstrapProductsPage',
          targetPage,
          pageSize,
          {q: barcodeFilter.trim() || search, category: catFilter, kind: kindFilter},
        );
        setProducts(Array.isArray(res?.rows) ? res.rows : []);
        setPage(Number(res?.page || targetPage));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
        setTotalRecords(Number(res?.totalRecords || 0));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat produk.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, pageSize, search, barcodeFilter, catFilter, kindFilter, showToast],
  );

  const loadUsers = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'users') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<{
          rows?: ManagedUser[];
          page?: number;
          totalPages?: number;
        }>('getUsersPage', userSearch.trim(), targetPage, 25);
        setUsers(Array.isArray(res?.rows) ? res.rows : []);
        setUserPage(Number(res?.page || targetPage));
        setUserTotalPages(Math.max(1, Number(res?.totalPages || 1)));

        if (isNonOwnerAdmin && canManageRbac) {
          void Promise.all([
            apotekApi.call<MyLicenseInfo>('getMyLicenseInfo').catch(() => null),
            apotekApi.call<LicenseRecord[]>('listMyDelegatedUsers').catch(() => []),
          ]).then(([lic, del]) => {
            if (lic) setMyLicense(lic);
            if (Array.isArray(del)) setDelegatedUsers(del);
          });
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat pengguna.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, userSearch, isNonOwnerAdmin, canManageRbac, showToast],
  );

  useEffect(() => {
    if (mode === 'produk') void loadProducts(1);
    if (mode === 'users') void loadUsers(1);
  }, [mode, loadProducts, loadUsers]);

  const stopScanCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanModalOpen(false);
  }, []);

  useEffect(() => () => stopScanCamera(), [stopScanCamera]);

  const loadSupplierPurchaseHistory = useCallback(async (forceFresh = false) => {
    setSupDetailLoading(true);
    setSupDetailError('');
    try {
      const invoke = <T,>(method: string, ...args: unknown[]) =>
        forceFresh ? apotekApi.callFresh<T>(method, ...args) : apotekApi.call<T>(method, ...args);
      let rows: Array<Record<string, unknown>> | null = null;
      try {
        const raw = await invoke<unknown>('getTransactions', 'purchase');
        if (Array.isArray(raw)) {
          rows = raw as Array<Record<string, unknown>>;
        } else if (raw && Array.isArray((raw as {rows?: unknown[]}).rows)) {
          rows = (raw as {rows: Array<Record<string, unknown>>}).rows;
        }
      } catch {
        rows = null;
      }

      if (!rows) {
        const collected: Array<Record<string, unknown>> = [];
        for (let pg = 1; pg <= 20; pg += 1) {
          const res = await invoke<PaginatedResult<Record<string, unknown>>>(
            'getTransactionsPage',
            'purchase',
            pg,
            100,
            {},
          );
          const chunk = Array.isArray(res?.rows) ? res.rows : [];
          collected.push(...chunk);
          const maxPages = Math.max(1, Number(res?.totalPages || 1));
          if (pg >= maxPages || chunk.length === 0) break;
        }
        rows = collected;
      }

      supHistoryFetchedRef.current = true;
      setSupPurchaseRows(rows);
    } catch (err) {
      setSupDetailError(
        err instanceof Error ? err.message : 'Gagal memuat riwayat pembelian supplier.',
      );
    } finally {
      setSupDetailLoading(false);
    }
  }, []);

  const openSupplierDetail = useCallback(
    (supplier: Supplier) => {
      setSupDetailModal(supplier);
      setSupDetailTab('products');
      setSupDetailFrom('');
      setSupDetailTo('');
      setSupDetailProdSearch('');
      void loadSupplierPurchaseHistory();
    },
    [loadSupplierPurchaseHistory],
  );

  const supDetailComputed = useMemo(() => {
    if (!supDetailModal) {
      return {
        totalPurchase: 0,
        invoiceCount: 0,
        totalQty: 0,
        productRows: [] as Array<{
          key: string;
          kode: string;
          nama: string;
          satuan: string;
          lastPrice: number;
          minPrice: number;
          maxPrice: number;
          avgPrice: number;
          totalQty: number;
          totalSpend: number;
          lastDate: string;
          lastInvoice: string;
          txCount: number;
        }>,
        invoiceRows: [] as Array<{
          noFaktur: string;
          noPesanan: string;
          tanggal: string;
          dateKey: string;
          itemCount: number;
          totalQty: number;
          total: number;
        }>,
      };
    }

    const prodMap = new Map((data?.master?.produk || []).map((p) => [String(p.ID), p]));
    const unitLookup = new Map(
      (data?.master?.satuan || []).map((u) => [String(u.ID), u.Nama]),
    );

    const targetId = String(supDetailModal.ID || '').trim();
    const targetCode = String(supDetailModal.IDSupplier || '')
      .trim()
      .toLowerCase();
    const targetName = String(supDetailModal.Nama || '')
      .trim()
      .toLowerCase();

    const matchedRows = supPurchaseRows.filter((r) => {
      const status = String(r.Status || '').toUpperCase();
      if (status === 'DIBATALKAN' || status === 'BATAL' || status === 'VOID') {
        return false;
      }

      const rowSupId = String(r.SupplierID || '').trim();
      const rowSupName = String(r.SupplierNama || '')
        .trim()
        .toLowerCase();
      const isSupplierMatch =
        (targetId && rowSupId === targetId) ||
        (targetCode && rowSupId.toLowerCase() === targetCode) ||
        (targetName && rowSupName === targetName);
      if (!isSupplierMatch) return false;

      if (supDetailFrom || supDetailTo) {
        const dateKey = normalizeMasterDate(r.Tanggal);
        if (!dateKey) return false;
        if (supDetailFrom && dateKey < supDetailFrom) return false;
        if (supDetailTo && dateKey > supDetailTo) return false;
      }
      return true;
    });

    let totalPurchase = 0;
    let totalQty = 0;
    const invoiceGroupMap = new Map<
      string,
      {
        noFaktur: string;
        noPesanan: string;
        tanggal: string;
        dateKey: string;
        itemCount: number;
        totalQty: number;
        total: number;
      }
    >();
    const prodGroupMap = new Map<
      string,
      {
        key: string;
        kode: string;
        nama: string;
        satuan: string;
        lastPrice: number;
        minPrice: number;
        maxPrice: number;
        totalQty: number;
        totalSpend: number;
        lastDate: string;
        lastDateKey: string;
        lastInvoice: string;
        invoices: Set<string>;
      }
    >();

    matchedRows.forEach((r, idx) => {
      const pid = String(r.ProdukID || '').trim();
      const masterProd = prodMap.get(pid);
      const nama = String(masterProd?.NamaProduk || r.NamaProduk || pid || 'Produk');
      const kode = String(masterProd?.KodeProduk || r.KodeProduk || '-');
      const satuan = String(
        masterProd?.Satuan ||
          (masterProd?.SatuanID ? unitLookup.get(String(masterProd.SatuanID)) : '') ||
          r.Satuan ||
          'unit',
      );
      const qty = Number(r.Qty || 0);
      const hargaBeli = Number(r.HargaBeli || 0);
      const lineTotal = Number(r.Total ?? qty * hargaBeli);
      const dateRaw = String(r.Tanggal || '');
      const dateKey = normalizeMasterDate(dateRaw);
      const noFaktur = String(r.NoFaktur || r.ID || `FAK-${idx + 1}`);
      const noPesanan = String(r.NoPesanan || '-');

      totalPurchase += lineTotal;
      totalQty += qty;

      const invKey = `${noFaktur}|${dateKey}`;
      if (!invoiceGroupMap.has(invKey)) {
        invoiceGroupMap.set(invKey, {
          noFaktur,
          noPesanan,
          tanggal: dateRaw,
          dateKey,
          itemCount: 0,
          totalQty: 0,
          total: 0,
        });
      }
      const invEntry = invoiceGroupMap.get(invKey)!;
      invEntry.itemCount += 1;
      invEntry.totalQty += qty;
      invEntry.total += lineTotal;

      const pKey = pid || nama.toLowerCase();
      if (!prodGroupMap.has(pKey)) {
        prodGroupMap.set(pKey, {
          key: pKey,
          kode,
          nama,
          satuan,
          lastPrice: hargaBeli,
          minPrice: hargaBeli,
          maxPrice: hargaBeli,
          totalQty: 0,
          totalSpend: 0,
          lastDate: dateRaw,
          lastDateKey: dateKey,
          lastInvoice: noFaktur,
          invoices: new Set<string>(),
        });
      }
      const entry = prodGroupMap.get(pKey)!;
      entry.totalQty += qty;
      entry.totalSpend += lineTotal;
      if (hargaBeli > 0) {
        entry.minPrice = entry.minPrice === 0 ? hargaBeli : Math.min(entry.minPrice, hargaBeli);
        entry.maxPrice = Math.max(entry.maxPrice, hargaBeli);
      }
      if (!entry.lastDateKey || (dateKey && dateKey >= entry.lastDateKey)) {
        entry.lastDateKey = dateKey;
        entry.lastDate = dateRaw;
        entry.lastPrice = hargaBeli;
        entry.lastInvoice = noFaktur;
      }
      entry.invoices.add(noFaktur);
    });

    const pq = supDetailProdSearch.trim().toLowerCase();
    const productRows = Array.from(prodGroupMap.values())
      .map((item) => ({
        key: item.key,
        kode: item.kode,
        nama: item.nama,
        satuan: item.satuan,
        lastPrice: item.lastPrice,
        minPrice: item.minPrice,
        maxPrice: item.maxPrice,
        avgPrice: item.totalQty > 0 ? item.totalSpend / item.totalQty : item.lastPrice,
        totalQty: item.totalQty,
        totalSpend: item.totalSpend,
        lastDate: item.lastDate,
        lastInvoice: item.lastInvoice,
        txCount: item.invoices.size,
      }))
      .filter((item) =>
        pq
          ? [item.nama, item.kode, item.lastInvoice].some((v) =>
              v.toLowerCase().includes(pq),
            )
          : true,
      )
      .sort((a, b) => b.totalSpend - a.totalSpend);

    const invoiceRows = Array.from(invoiceGroupMap.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey),
    );

    return {
      totalPurchase,
      invoiceCount: invoiceGroupMap.size,
      totalQty,
      productRows,
      invoiceRows,
    };
  }, [supDetailModal, supPurchaseRows, supDetailFrom, supDetailTo, supDetailProdSearch, data]);

  useEffect(() => {
    if (!actionProduct) return;
    if (!supHistoryFetchedRef.current && !supDetailLoading) {
      supHistoryFetchedRef.current = true;
      void loadSupplierPurchaseHistory();
    }
  }, [actionProduct, supDetailLoading, loadSupplierPurchaseHistory]);

  const actionProductSuppliers = useMemo(() => {
    if (!actionProduct) {
      return {
        rows: [] as Array<{
          key: string;
          supplierName: string;
          supplierCode: string;
          lastPrice: number;
          minPrice: number;
          maxPrice: number;
          lastDate: string;
          lastDateKey: string;
          txCount: number;
          totalQty: number;
        }>,
        lowestPrice: 0,
      };
    }

    const masterSuppliers = data?.master?.supplier || [];
    const supplierById = new Map<string, Supplier>();
    const supplierByCode = new Map<string, Supplier>();
    const supplierByName = new Map<string, Supplier>();
    masterSuppliers.forEach((s) => {
      const idKey = String(s.ID || '').trim();
      const codeKey = String(s.IDSupplier || '')
        .trim()
        .toLowerCase();
      const nameKey = String(s.Nama || '')
        .trim()
        .toLowerCase();
      if (idKey) supplierById.set(idKey, s);
      if (codeKey) supplierByCode.set(codeKey, s);
      if (nameKey) supplierByName.set(nameKey, s);
    });

    const targetPid = String(actionProduct.ID || '').trim();
    const targetCode = String(actionProduct.KodeProduk || '')
      .trim()
      .toLowerCase();
    const targetName = String(actionProduct.NamaProduk || '')
      .trim()
      .toLowerCase();

    const groupMap = new Map<
      string,
      {
        key: string;
        supplierName: string;
        supplierCode: string;
        lastPrice: number;
        minPrice: number;
        maxPrice: number;
        lastDate: string;
        lastDateKey: string;
        invoices: Set<string>;
        totalQty: number;
      }
    >();

    supPurchaseRows.forEach((r, idx) => {
      const status = String(r.Status || '').toUpperCase();
      if (status === 'DIBATALKAN' || status === 'BATAL' || status === 'VOID') return;

      const rowPid = String(r.ProdukID || '').trim();
      const rowCode = String(r.KodeProduk || '')
        .trim()
        .toLowerCase();
      const rowName = String(r.NamaProduk || '')
        .trim()
        .toLowerCase();

      const matched =
        (targetPid && rowPid && rowPid === targetPid) ||
        (!rowPid && targetCode && rowCode === targetCode) ||
        (!rowPid && !rowCode && targetName && rowName === targetName);
      if (!matched) return;

      const rowSupId = String(r.SupplierID || '').trim();
      const rowSupName = String(r.SupplierNama || '').trim();
      const masterSup =
        (rowSupId ? supplierById.get(rowSupId) || supplierByCode.get(rowSupId.toLowerCase()) : undefined) ||
        (rowSupName ? supplierByName.get(rowSupName.toLowerCase()) : undefined);

      const supplierName = String(masterSup?.Nama || rowSupName || rowSupId || 'Supplier Tanpa Nama').trim();
      const supplierCode = String(masterSup?.IDSupplier || '').trim();
      const key = String(masterSup?.ID || rowSupId || supplierName.toLowerCase());
      const hargaBeli = Number(r.HargaBeli || 0);
      const qty = Number(r.Qty || 0);
      const dateRaw = String(r.Tanggal || '');
      const dateKey = normalizeMasterDate(dateRaw);
      const invoiceKey = String(r.NoFaktur || r.ID || `${dateKey}-${idx}`);

      if (!groupMap.has(key)) {
        groupMap.set(key, {
          key,
          supplierName,
          supplierCode,
          lastPrice: hargaBeli,
          minPrice: hargaBeli,
          maxPrice: hargaBeli,
          lastDate: dateRaw,
          lastDateKey: dateKey,
          invoices: new Set([invoiceKey]),
          totalQty: qty,
        });
      } else {
        const entry = groupMap.get(key)!;
        entry.totalQty += qty;
        entry.invoices.add(invoiceKey);
        if (hargaBeli > 0) {
          entry.minPrice = entry.minPrice > 0 ? Math.min(entry.minPrice, hargaBeli) : hargaBeli;
          entry.maxPrice = Math.max(entry.maxPrice, hargaBeli);
        }
        if (dateKey && (!entry.lastDateKey || dateKey >= entry.lastDateKey)) {
          entry.lastDateKey = dateKey;
          entry.lastDate = dateRaw;
          if (hargaBeli > 0) entry.lastPrice = hargaBeli;
        }
      }
    });

    const rows = Array.from(groupMap.values())
      .map((entry) => ({
        key: entry.key,
        supplierName: entry.supplierName,
        supplierCode: entry.supplierCode,
        lastPrice: entry.lastPrice,
        minPrice: entry.minPrice,
        maxPrice: entry.maxPrice,
        lastDate: entry.lastDate,
        lastDateKey: entry.lastDateKey,
        txCount: entry.invoices.size,
        totalQty: entry.totalQty,
      }))
      .sort((a, b) => {
        if (a.lastDateKey !== b.lastDateKey) {
          return b.lastDateKey.localeCompare(a.lastDateKey);
        }
        return (a.lastPrice || Infinity) - (b.lastPrice || Infinity);
      });

    const positivePrices = rows.map((r) => r.lastPrice).filter((v) => v > 0);
    const lowestPrice = positivePrices.length > 0 ? Math.min(...positivePrices) : 0;

    return {rows, lowestPrice};
  }, [actionProduct, supPurchaseRows, data]);

  const startBarcodeScanForProduct = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Browser tidak mendukung akses kamera.', 'error');
      return;
    }
    setScanModalOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}});
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const Detector = (
        window as unknown as {
          BarcodeDetector?: new (opts: {formats: string[]}) => {
            detect: (src: HTMLVideoElement) => Promise<Array<{rawValue: string}>>;
          };
        }
      ).BarcodeDetector;
      if (!Detector) {
        showToast('Kamera aktif, gunakan scanner USB atau ketik barcode manual.', 'warning');
        return;
      }
      const detector = new Detector({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a'],
      });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const hits = await detector.detect(videoRef.current);
          if (hits.length && hits[0].rawValue) {
            const val = hits[0].rawValue;
            stopScanCamera();
            setProdModal((prev) => (prev ? {...prev, Barcode: val} : prev));
            showToast(`Barcode ${val} terisi otomatis.`);
            return;
          }
        } catch {
          // Keep scanning
        }
        window.requestAnimationFrame(() => void tick());
      };
      window.requestAnimationFrame(() => void tick());
    } catch (err) {
      stopScanCamera();
      showToast(err instanceof Error ? err.message : 'Izin kamera ditolak.', 'error');
    }
  };

  const catMap = useMemo(
    () => Object.fromEntries((data?.master?.kategori || []).map((x) => [String(x.ID), x.Nama])),
    [data],
  );
  const unitMap = useMemo(
    () => Object.fromEntries((data?.master?.satuan || []).map((x) => [String(x.ID), x.Nama])),
    [data],
  );
  const rackMap = useMemo(
    () => Object.fromEntries((data?.master?.rak || []).map((x) => [String(x.ID), x.Nama])),
    [data],
  );

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodModal) return;
    const hb = Number(prodModal.HargaBeli || 0);
    const hj = Number(prodModal.HargaJual || 0);
    const priceChanged =
      Boolean(prodModal.ID) &&
      (hb !== Number(prodModal._origHargaBeli ?? hb) ||
        hj !== Number(prodModal._origHargaJual ?? hj));

    if (priceChanged && !String(prodModal.AlasanPerubahan || '').trim()) {
      showToast('Alasan Perubahan Harga wajib diisi saat mengubah Harga Beli atau Harga Jual.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await apotekApi.call('saveMaster', 'produk', {
        ID: prodModal.ID,
        KodeProduk: prodModal.KodeProduk || '',
        Barcode: prodModal.Barcode || '',
        NamaProduk: prodModal.NamaProduk || '',
        KategoriID: prodModal.KategoriID || '',
        SatuanID: prodModal.SatuanID || '',
        HargaBeli: hb,
        HargaJual: hj,
        SifatHarga: prodModal.SifatHarga || 'FLEKSIBEL',
        JenisObat: prodModal.JenisObat || 'Bebas',
        StokMinimal: Number(prodModal.StokMinimal || 0),
        LeadTimeHari:
          prodModal.LeadTimeHari !== undefined && String(prodModal.LeadTimeHari) !== ''
            ? Number(prodModal.LeadTimeHari)
            : '',
        SafetyStock:
          prodModal.SafetyStock !== undefined && String(prodModal.SafetyStock) !== ''
            ? Number(prodModal.SafetyStock)
            : '',
        StokMaksimal:
          prodModal.StokMaksimal !== undefined && String(prodModal.StokMaksimal) !== ''
            ? Number(prodModal.StokMaksimal)
            : '',
        KelasABC: prodModal.KelasABC || '',
        ModeInventory: prodModal.ModeInventory || 'OTOMATIS',
        RakID: prodModal.RakID || '',
        Status: prodModal.Status || 'AKTIF',
        AlasanPerubahan: prodModal.AlasanPerubahan || '',
      });
      showToast('Data produk berhasil disimpan.');
      setProdModal(null);
      await refreshBootstrap();
      void loadProducts(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan produk.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleProductStatus = async (prod: Product) => {
    const current = String(prod.Status || 'AKTIF').toUpperCase();
    const next = current === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: next === 'NONAKTIF' ? 'Nonaktifkan Produk' : 'Aktifkan Produk',
      message: `${next === 'NONAKTIF' ? 'Nonaktifkan' : 'Aktifkan kembali'} ${prod.NamaProduk}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteMaster', 'produk', prod.ID, next);
      showToast(`Produk ${prod.NamaProduk} diperbarui menjadi ${next}.`);
      await refreshBootstrap();
      void loadProducts(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await apotekApi.call<{name: string; base64: string}>('downloadProductTemplate');
      if (!res?.base64) throw new Error('File template kosong.');
      const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.name || 'Template_Master_Produk.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Template Master Produk berhasil diunduh.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunduh template.', 'error');
    }
  };

  const handleExportProductsXlsx = async () => {
    const XLSX = await import('xlsx');
    const rows = (data?.master?.produk || products).map((p) => ({
      KodeProduk: p.KodeProduk,
      Barcode: p.Barcode || '',
      NamaProduk: p.NamaProduk,
      Kategori: p.KategoriNama || catMap[String(p.KategoriID)] || '',
      Satuan: unitMap[String(p.SatuanID)] || '',
      JenisObat: p.JenisObat || 'Bebas',
      HargaBeli: p.HargaBeli,
      HargaJual: p.HargaJual,
      SifatHarga: p.SifatHarga || 'FLEKSIBEL',
      Stok: p.Stok ?? 0,
      StokMinimal: p.StokMinimal,
      Rak: p.RakNama || rackMap[String(p.RakID)] || '',
      Status: p.Status || 'AKTIF',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MasterProduk');
    XLSX.writeFile(wb, `master_produk_${todayInputDate()}.xlsx`);
    showToast('Master produk diekspor ke Excel.');
  };

  const exportProductSuppliersExcel = async (p: Product) => {
    if (actionProductSuppliers.rows.length === 0) {
      showToast('Belum ada data supplier untuk diekspor.', 'warning');
      return;
    }
    const XLSX = await import('xlsx');
    const unitLabel = unitMap[String(p.SatuanID)] || p.Satuan || '';
    const rows = actionProductSuppliers.rows.map((sup) => {
      const isCheapest =
        actionProductSuppliers.rows.length > 1 &&
        sup.lastPrice > 0 &&
        sup.lastPrice === actionProductSuppliers.lowestPrice;
      return {
        KodeProduk: p.KodeProduk || '',
        NamaProduk: p.NamaProduk || '',
        Satuan: unitLabel,
        KodeSupplier: sup.supplierCode || '',
        NamaSupplier: sup.supplierName,
        HargaBeliTerakhir: sup.lastPrice || 0,
        HargaBeliMin: sup.minPrice || 0,
        HargaBeliMax: sup.maxPrice || 0,
        Termurah: isCheapest ? 'Ya' : 'Tidak',
        JumlahFaktur: sup.txCount,
        TotalQty: sup.totalQty,
        TanggalTerakhir: sup.lastDate ? formatDateID(sup.lastDate) : '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      {wch: 14},
      {wch: 28},
      {wch: 10},
      {wch: 14},
      {wch: 26},
      {wch: 18},
      {wch: 14},
      {wch: 14},
      {wch: 10},
      {wch: 13},
      {wch: 10},
      {wch: 16},
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SupplierHargaBeli');
    const safeCode = String(p.KodeProduk || p.NamaProduk || 'produk')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'produk';
    XLSX.writeFile(wb, `supplier_${safeCode}_${todayInputDate()}.xlsx`);
    showToast(`Data supplier ${p.NamaProduk} diekspor ke Excel.`);
  };

  const productToMasterSeed = (p: Product): LabelPrintSeed => ({
    key: `${String(p.ID)}|MASTER`,
    ProdukID: String(p.ID),
    KodeProduk: p.KodeProduk,
    Barcode: p.Barcode || '',
    NamaProduk: p.NamaProduk,
    Satuan: p.Satuan || unitMap[String(p.SatuanID)] || '',
    NoBatch: '',
    Expired: '',
    QtyStok: Number(p.Stok ?? 0),
    HargaJual: Number(p.HargaJual || 0),
    LokasiRak: p.RakNama || rackMap[String(p.RakID)] || '',
    copies: 1,
    source: 'master',
  });

  const openProductLabelPrint = async (p: Product) => {
    const pid = String(p.ID);
    setLoadingLabelForProdId(pid);
    try {
      let batches: StockBatch[] = [];
      if (typeof navigator === 'undefined' || navigator.onLine) {
        try {
          const res = await apotekApi.call<StockBatch[]>('getProductBatches', pid);
          batches = Array.isArray(res) ? res : [];
        } catch {
          batches = [];
        }
      }
      const activeBatches = batches.filter((b) => Number(b.Qty || 0) > 0);
      const chosenBatches = activeBatches.length > 0 ? activeBatches : batches;
      if (chosenBatches.length > 0) {
        setLabelModalSeeds(
          chosenBatches.map((b, idx) => {
            const batchNo = String(b.NoBatch || 'DEFAULT').trim();
            return {
              key: `${pid}|${batchNo.toUpperCase()}_${String(b.ID || idx)}`,
              ProdukID: pid,
              KodeProduk: p.KodeProduk || b.KodeProduk || '',
              Barcode: p.Barcode || '',
              NamaProduk: p.NamaProduk || b.NamaProduk || '',
              Satuan: b.Satuan || p.Satuan || unitMap[String(p.SatuanID)] || '',
              NoBatch: batchNo,
              Expired: b.Expired ? String(b.Expired).slice(0, 10) : '',
              QtyStok: Number(b.Qty ?? 0),
              HargaJual: Number(p.HargaJual || 0),
              LokasiRak: b.LokasiRak || p.RakNama || rackMap[String(p.RakID)] || '',
              LokasiDetail: b.LokasiDetail || '',
              copies: 1,
              source: 'batch',
            };
          }),
        );
      } else {
        setLabelModalSeeds([productToMasterSeed(p)]);
      }
    } finally {
      setLoadingLabelForProdId(null);
    }
  };

  const handleImportProductsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const [XLSX, buf] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
      const wb = XLSX.read(buf, {type: 'array'});
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {defval: ''});
      if (!records.length) {
        showToast('File Excel kosong.', 'warning');
        return;
      }
      const prev = await apotekApi.call<{
        total: number;
        missing: {kategori: string[]; satuan: string[]; rak: string[]};
      }>('previewProductTemplateImport', records);
      setImportPreviewModal({
        records,
        total: prev.total || records.length,
        missing: prev.missing || {kategori: [], satuan: [], rak: []},
        createMissingMasters: false,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file Excel.', 'error');
    }
  };

  const confirmUploadProducts = async () => {
    if (!importPreviewModal) return;
    setImportBusy(true);
    try {
      const res = await apotekApi.call<{success: number; failed: number; errors?: string[]}>(
        'uploadProductTemplate',
        importPreviewModal.records,
        {createMissingMasters: importPreviewModal.createMissingMasters},
      );
      showToast(
        `Impor selesai: ${res.success || 0} berhasil${res.failed ? `, ${res.failed} gagal` : ''}.`,
        res.failed ? 'warning' : 'success',
      );
      setImportPreviewModal(null);
      await refreshBootstrap();
      void loadProducts(1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengimpor produk.', 'error');
    } finally {
      setImportBusy(false);
    }
  };

  const handleSaveSimple = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simpleModal || (mode !== 'kategori' && mode !== 'satuan' && mode !== 'rak')) return;
    setSaving(true);
    try {
      await apotekApi.call('saveMaster', mode, {
        ID: simpleModal.ID || '',
        Nama: simpleModal.Nama.trim(),
        Status: simpleModal.Status,
      });
      showToast('Master data tersimpan.');
      setSimpleModal(null);
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleSimpleStatus = async (
    masterType: 'kategori' | 'satuan' | 'rak' | 'supplier',
    id: string | number,
    name: string,
    currentStatus?: string,
  ) => {
    const next = String(currentStatus || 'AKTIF').toUpperCase() === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: `${next === 'NONAKTIF' ? 'Nonaktifkan' : 'Aktifkan'} ${name}`,
      message: `Ubah status ${name} menjadi ${next}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteMaster', masterType, id, next);
      showToast(`${name} diperbarui menjadi ${next}.`);
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supModal) return;
    setSaving(true);
    try {
      await apotekApi.call('saveMaster', 'supplier', {
        ID: supModal.ID || '',
        IDSupplier: supModal.IDSupplier || '',
        Nama: String(supModal.Nama || '').trim(),
        Kontak: String(supModal.Kontak || '').trim(),
        Telepon: String(supModal.Telepon || '').trim(),
        Email: String(supModal.Email || '').trim(),
        Alamat: String(supModal.Alamat || '').trim(),
        Status: supModal.Status || 'AKTIF',
      });
      showToast('Data supplier tersimpan.');
      setSupModal(null);
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan supplier.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userModal) return;
    if (!userModal.ID && userModal.Password.length < 8) {
      showToast('Password pengguna baru minimal 8 karakter.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await apotekApi.call('saveUser', userModal);
      showToast('Data pengguna berhasil disimpan.');
      setUserModal(null);
      void loadUsers(userPage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengguna.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleUserStatus = async (u: ManagedUser) => {
    const next = String(u.Status || 'AKTIF').toUpperCase() === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: next === 'NONAKTIF' ? 'Nonaktifkan Pengguna' : 'Aktifkan Pengguna',
      message: `Ubah status akun "${u.Nama}" menjadi ${next}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteUser', String(u.ID), next);
      showToast(`Status pengguna ${u.Nama} diubah menjadi ${next}.`);
      void loadUsers(userPage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status pengguna.', 'error');
    }
  };

  const handleDeleteManagedUser = async (u: ManagedUser) => {
    const ok = await askConfirm({
      title: 'Hapus Pengguna Permanen',
      message: `Hapus akun "${u.Nama}" (${u.Email}) secara permanen? Tindakan ini tidak dapat dibatalkan.`,
      confirmText: 'Hapus Permanen',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteManagedUser', String(u.ID));
      showToast(`Pengguna ${u.Nama} dihapus.`);
      void loadUsers(userPage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus pengguna.', 'error');
    }
  };

  const openRbacModal = async () => {
    setRbacSearch('');
    setRbacOpen(true);
    try {
      const cfg = await apotekApi.call<FeatureAccessConfig>('getFeatureAccess');
      setRbacConfig(cfg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat matriks akses fitur.', 'error');
      setRbacOpen(false);
    }
  };

  const toggleRbacFeature = (roleKey: RbacRoleKey, featKey: string) => {
    if (!rbacConfig) return;
    const availableKeys = new Set(Object.keys(rbacConfig.features || {}));
    const currentSet = new Set(rbacConfig.roles[roleKey] || []);
    const next = Array.from(applyHierarchyToggle(currentSet, featKey, availableKeys));
    setRbacConfig({
      ...rbacConfig,
      roles: {...rbacConfig.roles, [roleKey]: next},
    });
  };

  const toggleAllRbacForRole = (roleKey: RbacRoleKey) => {
    if (!rbacConfig) return;
    const allKeys = Object.keys(rbacConfig.features || {});
    const current = rbacConfig.roles[roleKey] || [];
    const allSelected = allKeys.length > 0 && allKeys.every((k) => current.includes(k));
    setRbacConfig({
      ...rbacConfig,
      roles: {...rbacConfig.roles, [roleKey]: allSelected ? [] : allKeys},
    });
  };

  const saveRbac = async () => {
    if (!rbacConfig) return;
    setRbacSaving(true);
    try {
      const rolesPayload = RBAC_ROLES.reduce(
        (acc, roleKey) => {
          acc[roleKey] = rbacConfig.roles[roleKey] || [];
          return acc;
        },
        {} as Record<RbacRoleKey, string[]>,
      );
      await apotekApi.call('saveFeatureAccess', {
        roles: rolesPayload,
      });
      showToast('Konfigurasi hak akses peran berhasil disimpan dan diterapkan di server.');
      setRbacOpen(false);
      await refreshFeatureAccess();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan hak akses.', 'error');
    } finally {
      setRbacSaving(false);
    }
  };

  const toggleDelegatedLicense = async (lic: LicenseRecord) => {
    const next = String(lic.Status || 'AKTIF').toUpperCase() === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: 'Ubah Status Lisensi Pengguna',
      message: `Ubah status lisensi ${lic.Email} menjadi ${next}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('setDelegatedLicenseStatus', lic.LicenseID, next);
      showToast(`Status lisensi ${lic.Email} diubah menjadi ${next}.`);
      const refreshed = await apotekApi.call<LicenseRecord[]>('listMyDelegatedUsers');
      setDelegatedUsers(Array.isArray(refreshed) ? refreshed : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status lisensi.', 'error');
    }
  };

  if (mode === 'produk') {
    const hasProductFilter = Boolean(search || barcodeFilter || catFilter || kindFilter);
    return (
      <div className="min-w-0 max-w-full space-y-3 sm:space-y-4">
        {renderMasterTabs()}
        <section className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-2.5 sm:gap-3">
            <div className="grid w-full grid-cols-2 gap-1.5 sm:gap-2.5 lg:grid-cols-4">
              <div className="relative col-span-2 min-w-0 sm:col-span-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 sm:left-3 sm:h-4 sm:w-4" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kode atau nama..."
                  className={`w-full min-w-0 rounded-xl border border-slate-300 py-1.5 pl-8 text-xs outline-none focus:border-cyan-700 sm:py-2 sm:pl-9 dark:border-slate-700 dark:bg-slate-800 ${
                    search ? 'pr-8' : 'pr-3'
                  }`}
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => setSearch('')}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <input
                type="text"
                value={barcodeFilter}
                onChange={(e) => setBarcodeFilter(e.target.value)}
                placeholder="Filter cepat barcode..."
                className="col-span-2 w-full min-w-0 rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs outline-none focus:border-cyan-700 sm:col-span-1 sm:py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs sm:px-3 sm:py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Kategori</option>
                {(data?.master?.kategori || []).map((c) => (
                  <option key={String(c.ID)} value={String(c.ID)}>
                    {c.Nama}
                  </option>
                ))}
              </select>
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs sm:px-3 sm:py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Jenis Obat</option>
                {['Bebas', 'Bebas Terbatas', 'Keras', 'Narkotika', 'Psikotropika'].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto sm:flex-wrap sm:justify-start sm:gap-2 lg:justify-end">
              {hasProductFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setBarcodeFilter('');
                    setCatFilter('');
                    setKindFilter('');
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2 text-[11px] font-semibold whitespace-nowrap text-slate-600 hover:bg-slate-50 sm:h-auto sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs dark:border-slate-700 dark:text-slate-300"
                >
                  <X className="h-3 w-3 shrink-0" />
                  <span>Reset</span>
                </button>
              )}
              {Object.keys(selectedProducts).length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedProducts({})}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2 text-[11px] font-semibold whitespace-nowrap text-slate-600 hover:bg-slate-50 sm:h-auto sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs dark:border-slate-700 dark:text-slate-300"
                >
                  <span className="sm:hidden">Batal ({Object.keys(selectedProducts).length})</span>
                  <span className="hidden sm:inline">Batal Pilih ({Object.keys(selectedProducts).length})</span>
                </button>
              )}
              <button
                type="button"
                title="Cetak Label QR/Barcode"
                aria-label="Cetak Label QR/Barcode"
                disabled={products.length === 0 && Object.keys(selectedProducts).length === 0}
                onClick={() => {
                  const chosen =
                    Object.keys(selectedProducts).length > 0
                      ? Object.values(selectedProducts)
                      : products;
                  if (chosen.length === 0) {
                    showToast('Tidak ada produk untuk dicetak labelnya.', 'warning');
                    return;
                  }
                  setLabelLayoutMode('fefo_batch');
                  setLabelModalSeeds(chosen.map(productToMasterSeed));
                }}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-cyan-600 px-2 text-[11px] font-bold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 disabled:opacity-40 sm:h-auto sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
              >
                <QrCode className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">
                  {Object.keys(selectedProducts).length > 0
                    ? `Label (${Object.keys(selectedProducts).length})`
                    : 'Label'}
                </span>
                <span className="hidden sm:inline">
                  {Object.keys(selectedProducts).length > 0
                    ? `Cetak Label (${Object.keys(selectedProducts).length})`
                    : 'Cetak Label QR/Barcode'}
                </span>
              </button>
              <button
                type="button"
                title="Cetak Label Harga Rak Massal"
                aria-label="Cetak Label Harga Rak Massal"
                disabled={products.length === 0 && Object.keys(selectedProducts).length === 0}
                onClick={() => {
                  const chosen =
                    Object.keys(selectedProducts).length > 0
                      ? Object.values(selectedProducts)
                      : products;
                  if (chosen.length === 0) {
                    showToast('Tidak ada produk untuk dicetak label harganya.', 'warning');
                    return;
                  }
                  setLabelLayoutMode('shelf_price');
                  setLabelModalSeeds(chosen.map(productToMasterSeed));
                }}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-600 px-2 text-[11px] font-bold whitespace-nowrap text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 sm:h-auto sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
              >
                <Tag className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">
                  {Object.keys(selectedProducts).length > 0
                    ? `Harga (${Object.keys(selectedProducts).length})`
                    : 'Harga Rak'}
                </span>
                <span className="hidden sm:inline">
                  {Object.keys(selectedProducts).length > 0
                    ? `Label Harga (${Object.keys(selectedProducts).length})`
                    : 'Label Harga Rak'}
                </span>
              </button>
              {canImportExportProducts && (
                <>
                  <button
                    type="button"
                    title="Template Excel"
                    aria-label="Template Excel"
                    onClick={() => void handleDownloadTemplate()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-xs font-semibold sm:h-auto sm:w-auto sm:rounded-xl sm:px-3 sm:py-2 dark:border-slate-700"
                  >
                    <LayoutTemplate className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Template Excel</span>
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={(e) => void handleImportProductsFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    title="Impor Excel"
                    aria-label="Impor Excel"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-xs font-semibold sm:h-auto sm:w-auto sm:rounded-xl sm:px-3 sm:py-2 dark:border-slate-700"
                  >
                    <FileUp className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Impor Excel</span>
                  </button>
                  <button
                    type="button"
                    title="Ekspor Excel"
                    aria-label="Ekspor Excel"
                    onClick={() => void handleExportProductsXlsx()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-xs font-semibold sm:h-auto sm:w-auto sm:rounded-xl sm:px-3 sm:py-2 dark:border-slate-700"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Ekspor Excel</span>
                  </button>
                  <button
                    type="button"
                    title="Ekspor CSV"
                    aria-label="Ekspor CSV"
                    onClick={() =>
                      exportRowsToCsv(
                        'master-produk.csv',
                        ['Kode', 'Barcode', 'Nama', 'Harga Beli', 'Harga Jual', 'Stok Min', 'Status'],
                        products.map((p) => [
                          p.KodeProduk,
                          p.Barcode || '',
                          p.NamaProduk,
                          p.HargaBeli,
                          p.HargaJual,
                          p.StokMinimal,
                          p.Status || 'AKTIF',
                        ]),
                      )
                    }
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-xs font-semibold sm:h-auto sm:w-auto sm:rounded-xl sm:px-3 sm:py-2 dark:border-slate-700"
                  >
                    <FileDown className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">CSV</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() =>
                  setProdModal({
                    KodeProduk: '',
                    NamaProduk: '',
                    Barcode: '',
                    HargaBeli: 0,
                    HargaJual: 0,
                    StokMinimal: 5,
                    LeadTimeHari: 3,
                    ModeInventory: 'OTOMATIS',
                    JenisObat: 'Bebas',
                    SifatHarga: 'FLEKSIBEL',
                    Status: 'AKTIF',
                  })
                }
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-cyan-700 px-2.5 text-[11px] font-bold whitespace-nowrap text-white hover:bg-cyan-800 sm:h-auto sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">Tambah</span>
                <span className="hidden sm:inline">Tambah Obat</span>
              </button>
            </div>
          </div>

          {/* Mobile Card View (< md) */}
          <div className="mt-3 space-y-2 md:hidden">
            {loading ? (
              <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                Memuat daftar produk...
              </div>
            ) : products.length === 0 ? (
              <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                Tidak ada produk ditemukan.
              </div>
            ) : (
              products.map((p) => {
                const active = String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF';
                const isSelected = Boolean(selectedProducts[String(p.ID)]);
                const unitLabel = unitMap[String(p.SatuanID)] || p.Satuan || '-';
                const catLabel = p.KategoriNama || catMap[String(p.KategoriID)] || '-';
                return (
                  <div
                    key={String(p.ID)}
                    onClick={() => setActionProduct(p)}
                    className={`cursor-pointer rounded-xl border p-3 text-xs transition active:bg-slate-50 dark:active:bg-slate-800/60 ${
                      isSelected
                        ? 'border-cyan-500 bg-cyan-50/40 dark:border-cyan-700 dark:bg-cyan-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${p.NamaProduk}`}
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const key = String(p.ID);
                          setSelectedProducts((prev) => {
                            const next = {...prev};
                            if (checked) next[key] = p;
                            else delete next[key];
                            return next;
                          });
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 text-[13px] font-bold leading-snug text-slate-900 break-words dark:text-slate-100">
                            {p.NamaProduk}
                          </div>
                          <span
                            className={`shrink-0 text-[10px] font-extrabold uppercase tracking-wide ${
                              active
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {active ? 'AKTIF' : 'NONAKTIF'}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {p.KodeProduk}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{unitLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{catLabel}</span>
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums">
                            <span className="font-bold text-cyan-700 dark:text-cyan-400">
                              {formatRupiah(p.HargaJual)}
                            </span>
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              Beli {formatRupiah(p.HargaBeli)}
                            </span>
                          </div>
                          <TableRowActionButton
                            label={`Detail & aksi ${p.NamaProduk}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActionProduct(p);
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="w-8 py-2.5 pr-2">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua produk di halaman ini"
                      checked={
                        products.length > 0 &&
                        products.every((p) => Boolean(selectedProducts[String(p.ID)]))
                      }
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSelectedProducts((prev) => {
                          const next = {...prev};
                          products.forEach((p) => {
                            const key = String(p.ID);
                            if (checked) next[key] = p;
                            else delete next[key];
                          });
                          return next;
                        });
                      }}
                    />
                  </th>
                  <th className="py-2.5 pr-3 font-semibold">Kode / Barcode</th>
                  <th className="py-2.5 pr-3 font-semibold">Nama Obat</th>
                  <th className="py-2.5 pr-3 font-semibold">Kategori / Rak</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Harga Beli</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Harga Jual</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Memuat daftar produk...
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Tidak ada produk ditemukan.
                    </td>
                  </tr>
                ) : (
                  products.map((p) => {
                    const active = String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF';
                    const isSelected = Boolean(selectedProducts[String(p.ID)]);
                    return (
                      <tr
                        key={String(p.ID)}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                          isSelected ? 'bg-cyan-50/50 dark:bg-cyan-950/20' : ''
                        }`}
                      >
                        <td className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${p.NamaProduk}`}
                            checked={isSelected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              const key = String(p.ID);
                              setSelectedProducts((prev) => {
                                const next = {...prev};
                                if (checked) next[key] = p;
                                else delete next[key];
                                return next;
                              });
                            }}
                          />
                        </td>
                        <td className="py-2.5 pr-3 font-mono">
                          <div className="font-semibold">{p.KodeProduk}</div>
                          <div className="text-[11px] text-slate-500">{p.Barcode || '—'}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {p.NamaProduk}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.JenisObat || 'Bebas'} · {unitMap[String(p.SatuanID)] || '-'} ·{' '}
                            {p.SifatHarga || 'FLEKSIBEL'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                          {p.KategoriNama || catMap[String(p.KategoriID)] || '-'} ·{' '}
                          {p.RakNama || rackMap[String(p.RakID)] || '-'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {formatRupiah(p.HargaBeli)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(p.HargaJual)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`font-semibold ${
                              active ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {active ? 'AKTIF' : 'NONAKTIF'}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              disabled={loadingLabelForProdId === String(p.ID)}
                              onClick={() => void openProductLabelPrint(p)}
                              title="Cetak Label QR Code & Barcode FEFO"
                              className="rounded-lg border border-slate-200 p-1.5 text-cyan-700 hover:bg-cyan-50 disabled:opacity-50 dark:border-slate-700 dark:text-cyan-400 dark:hover:bg-cyan-950/40"
                            >
                              {loadingLabelForProdId === String(p.ID) ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <QrCode className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setProdModal({
                                  ...p,
                                  AlasanPerubahan: '',
                                  _origHargaBeli: Number(p.HargaBeli || 0),
                                  _origHargaJual: Number(p.HargaJual || 0),
                                })
                              }
                              title="Edit produk"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleProductStatus(p)}
                              title="Ubah status aktif produk"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-col gap-2 text-xs text-slate-500 sm:mt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
              <span className="tabular-nums">
                {totalRecords} produk · Hal {page}/{totalPages}
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {[10, 25, 50, 100].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} / hal
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void loadProducts(page - 1)}
                className="min-h-[36px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40 sm:min-h-0 sm:flex-none sm:py-1 dark:border-slate-700"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void loadProducts(page + 1)}
                className="min-h-[36px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40 sm:min-h-0 sm:flex-none sm:py-1 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        <TableRowActionSheet
          data={actionProduct}
          onClose={() => setActionProduct(null)}
          eyebrow="Detail Master Produk"
          maxWidthClass="max-w-md"
          actionsLayout="row"
          title={(p) => p.NamaProduk}
          subtitle={(p) => `Kode: ${p.KodeProduk} · Barcode: ${p.Barcode || '-'}`}
          metrics={(p) => {
            const active = String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF';
            const unitLabel = unitMap[String(p.SatuanID)] || p.Satuan || '-';
            const beli = Number(p.HargaBeli || 0);
            const jual = Number(p.HargaJual || 0);
            const margin = jual - beli;
            const marginPct = beli > 0 ? Math.round((margin / beli) * 100) : 0;
            return [
              {
                label: 'Status',
                value: active ? 'AKTIF' : 'NONAKTIF',
                toneClass: active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400',
              },
              {
                label: 'Jenis / Satuan',
                value: `${p.JenisObat || 'Bebas'} · ${unitLabel}`,
                align: 'right',
              },
              {
                label: 'Kategori',
                value: p.KategoriNama || catMap[String(p.KategoriID)] || '-',
              },
              {
                label: 'Rak / Lokasi',
                value: p.RakNama || rackMap[String(p.RakID)] || '-',
                align: 'right',
              },
              {
                label: 'Harga Beli',
                value: formatRupiah(beli),
                mono: true,
              },
              {
                label: 'Harga Jual',
                value: formatRupiah(jual),
                align: 'right',
                mono: true,
                toneClass: 'text-cyan-700 dark:text-cyan-400',
              },
              {
                label: 'Margin Estimasi',
                value: `${formatRupiah(margin)}${beli > 0 ? ` (${marginPct}%)` : ''}`,
                mono: true,
                toneClass:
                  margin < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400',
              },
              {
                label: 'Stok Minimal',
                value: `${p.StokMinimal ?? 0} ${unitLabel}`,
                align: 'right',
                mono: true,
              },
            ];
          }}
          body={(p) => (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                  <Truck className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
                  <span className="truncate">
                    Daftar Supplier &amp; Harga Beli
                    {actionProductSuppliers.rows.length > 0
                      ? ` (${actionProductSuppliers.rows.length})`
                      : ''}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={supDetailLoading || actionProductSuppliers.rows.length === 0}
                    onClick={() => void exportProductSuppliersExcel(p)}
                    title="Ekspor daftar supplier dan harga beli ke Excel (.xlsx)"
                    aria-label="Ekspor daftar supplier ke Excel"
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[10px] font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-45 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                  >
                    <FileSpreadsheet className="h-3 w-3 shrink-0" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    disabled={supDetailLoading}
                    onClick={() => void loadSupplierPurchaseHistory(true)}
                    title="Muat ulang daftar supplier"
                    aria-label="Muat ulang daftar supplier"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                  >
                    <RefreshCw className={`h-3 w-3 ${supDetailLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {supDetailLoading && actionProductSuppliers.rows.length === 0 ? (
                <div className="px-3 py-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
                  Memuat daftar supplier...
                </div>
              ) : supDetailError && actionProductSuppliers.rows.length === 0 ? (
                <div className="flex items-center justify-between gap-2 bg-amber-50/80 px-3 py-2.5 text-[11px] text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                  <span className="min-w-0 truncate">{supDetailError}</span>
                  <button
                    type="button"
                    onClick={() => void loadSupplierPurchaseHistory(true)}
                    className="shrink-0 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : actionProductSuppliers.rows.length === 0 ? (
                <div className="px-3 py-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
                  Belum ada riwayat pembelian supplier untuk produk ini.
                </div>
              ) : (
                <div className="max-h-44 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                  {actionProductSuppliers.rows.map((sup) => {
                    const isCheapest =
                      actionProductSuppliers.rows.length > 1 &&
                      sup.lastPrice > 0 &&
                      sup.lastPrice === actionProductSuppliers.lowestPrice;
                    const hasRange = sup.maxPrice > sup.minPrice && sup.minPrice > 0;
                    return (
                      <div
                        key={sup.key}
                        className="flex items-start justify-between gap-2.5 px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {sup.supplierName}
                            </span>
                            {isCheapest && (
                              <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                Termurah
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            {sup.supplierCode && (
                              <span className="font-mono">{sup.supplierCode} ·</span>
                            )}
                            <span>{sup.txCount} faktur</span>
                            {sup.lastDate && <span>· {formatDateID(sup.lastDate)}</span>}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div
                            className={`font-mono font-bold tabular-nums ${
                              isCheapest
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {sup.lastPrice > 0 ? formatRupiah(sup.lastPrice) : '-'}
                          </div>
                          {hasRange && (
                            <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                              {formatRupiah(sup.minPrice)}–{formatRupiah(sup.maxPrice)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          actions={(p) => {
            const active = String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF';
            const busyLabel = loadingLabelForProdId === String(p.ID);
            return [
              {
                key: 'edit-prod',
                label: 'Edit Produk',
                icon: <Edit3 className="h-4 w-4" />,
                variant: 'primary',
                onClick: () => {
                  setActionProduct(null);
                  setProdModal({
                    ...p,
                    AlasanPerubahan: '',
                    _origHargaBeli: Number(p.HargaBeli || 0),
                    _origHargaJual: Number(p.HargaJual || 0),
                  });
                },
              },
              {
                key: 'print-label',
                label: busyLabel ? 'Memuat...' : 'Cetak Label',
                icon: busyLabel ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Tag className="h-4 w-4" />
                ),
                variant: 'secondary',
                disabled: busyLabel,
                onClick: () => {
                  setActionProduct(null);
                  setLabelLayoutMode('fefo_batch');
                  void openProductLabelPrint(p);
                },
              },
              {
                key: 'toggle-status',
                label: active ? 'Nonaktif Produk' : 'Aktifkan Produk',
                icon: <Power className="h-4 w-4" />,
                variant: active ? 'danger' : 'secondary',
                onClick: () => {
                  setActionProduct(null);
                  void toggleProductStatus(p);
                },
              },
            ];
          }}
        />

        <AnimatedDataSheet data={prodModal}>
          {(prodModal, anim) => (
          <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}>
            <form
              onSubmit={handleSaveProduct}
              className={`${anim.panelClass} flex max-h-[96dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:border-0 sm:px-6 sm:pt-6 sm:pb-0 dark:border-slate-800">
                <h3 className="text-base font-bold">
                  {prodModal.ID ? 'Edit Produk Obat' : 'Tambah Produk Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setProdModal(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto px-4 py-4 sm:grid-cols-2 sm:px-6">
                <div>
                  <label className="block text-xs font-semibold">Kode Produk *</label>
                  <input
                    required
                    value={prodModal.KodeProduk || ''}
                    onChange={(e) => setProdModal({...prodModal, KodeProduk: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Barcode</label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={prodModal.Barcode || ''}
                      onChange={(e) => setProdModal({...prodModal, Barcode: e.target.value})}
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => void startBarcodeScanForProduct()}
                      title="Scan Barcode Kamera"
                      className="rounded-xl border border-slate-300 px-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold">Nama Produk *</label>
                  <input
                    required
                    value={prodModal.NamaProduk || ''}
                    onChange={(e) => setProdModal({...prodModal, NamaProduk: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Kategori</label>
                  <select
                    value={String(prodModal.KategoriID || '')}
                    onChange={(e) => setProdModal({...prodModal, KategoriID: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih kategori...</option>
                    {(data?.master?.kategori || []).map((k) => (
                      <option key={String(k.ID)} value={String(k.ID)}>
                        {k.Nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Satuan</label>
                  <select
                    value={String(prodModal.SatuanID || '')}
                    onChange={(e) => setProdModal({...prodModal, SatuanID: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih satuan...</option>
                    {(data?.master?.satuan || []).map((u) => (
                      <option key={String(u.ID)} value={String(u.ID)}>
                        {u.Nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Jenis Obat</label>
                  <select
                    value={String(prodModal.JenisObat || 'Bebas')}
                    onChange={(e) => setProdModal({...prodModal, JenisObat: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    {['Bebas', 'Bebas Terbatas', 'Keras', 'Narkotika', 'Psikotropika'].map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Lokasi Rak</label>
                  <select
                    value={String(prodModal.RakID || '')}
                    onChange={(e) => setProdModal({...prodModal, RakID: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih rak...</option>
                    {(data?.master?.rak || []).map((r) => (
                      <option key={String(r.ID)} value={String(r.ID)}>
                        {r.Nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Sifat Harga</label>
                  <select
                    value={String(prodModal.SifatHarga || 'FLEKSIBEL')}
                    onChange={(e) => setProdModal({...prodModal, SifatHarga: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="FLEKSIBEL">FLEKSIBEL (Bisa ubah di kasir)</option>
                    <option value="TETAP">TETAP (Mengikuti master)</option>
                    <option value="KHUSUS">KHUSUS (Input wajib saat transaksi)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Stok Minimal / ROP</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(prodModal.StokMinimal || 0)}
                    onChange={(e) =>
                      setProdModal({...prodModal, StokMinimal: Number(e.target.value)})
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Mode Kontrol Stok</label>
                  <select
                    value={String(prodModal.ModeInventory || 'OTOMATIS')}
                    onChange={(e) => setProdModal({...prodModal, ModeInventory: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="OTOMATIS">Otomatis (Pareto ABC &amp; ROP)</option>
                    <option value="MANUAL">Manual (Kunci nilai sendiri)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Lead Time PBF (Hari)</label>
                  <input
                    type="number"
                    min={0}
                    value={prodModal.LeadTimeHari ?? ''}
                    placeholder="Default global"
                    onChange={(e) =>
                      setProdModal({
                        ...prodModal,
                        LeadTimeHari: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Safety Stock</label>
                  <input
                    type="number"
                    min={0}
                    value={prodModal.SafetyStock ?? ''}
                    placeholder="Otomatis"
                    onChange={(e) =>
                      setProdModal({
                        ...prodModal,
                        SafetyStock: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Stok Maksimal</label>
                  <input
                    type="number"
                    min={0}
                    value={prodModal.StokMaksimal ?? ''}
                    placeholder="Otomatis"
                    onChange={(e) =>
                      setProdModal({
                        ...prodModal,
                        StokMaksimal: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Kelas Pareto ABC</label>
                  <select
                    value={String(prodModal.KelasABC || '')}
                    onChange={(e) => setProdModal({...prodModal, KelasABC: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Belum diklasifikasi</option>
                    <option value="A">Kelas A (Fast / Nilai Tinggi)</option>
                    <option value="B">Kelas B (Menengah)</option>
                    <option value="C">Kelas C (Slow Moving)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Harga Beli</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(prodModal.HargaBeli || 0)}
                    onChange={(e) =>
                      setProdModal({...prodModal, HargaBeli: Number(e.target.value)})
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Harga Jual</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(prodModal.HargaJual || 0)}
                    onChange={(e) =>
                      setProdModal({...prodModal, HargaJual: Number(e.target.value)})
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                {prodModal.ID && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold">
                      Alasan Perubahan Harga (wajib bila harga beli/jual berubah)
                    </label>
                    <input
                      value={prodModal.AlasanPerubahan || ''}
                      onChange={(e) =>
                        setProdModal({...prodModal, AlasanPerubahan: e.target.value})
                      }
                      placeholder="Catatan riwayat harga..."
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>
              <div className="flex shrink-0 gap-2 border-t border-slate-100 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:justify-end sm:border-0 sm:px-6 sm:pt-1 sm:pb-6 dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setProdModal(null)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
          )}
        </AnimatedDataSheet>

        <AnimatedSheet open={scanModalOpen}>
          {(anim) => (
          <div className={`${anim.backdropClass} fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/75 p-0 sm:items-center sm:p-4`}>
            <div className={`${anim.panelClass} max-h-[92dvh] w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Scan Barcode Produk</h3>
                <button
                  type="button"
                  onClick={stopScanCamera}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <video
                ref={videoRef}
                playsInline
                muted
                className="mt-3 aspect-video w-full rounded-xl bg-slate-950 object-cover"
              />
            </div>
          </div>
          )}
        </AnimatedSheet>

        <AnimatedDataSheet data={importPreviewModal}>
          {(importPreviewModal, anim) => (
          <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}>
            <div className={`${anim.panelClass} max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900`}>
              <h3 className="text-base font-bold">Pratinjau Impor Master Produk</h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                Total baris ditemukan: <strong>{importPreviewModal.total}</strong> produk.
              </p>
              {(importPreviewModal.missing.kategori.length > 0 ||
                importPreviewModal.missing.satuan.length > 0 ||
                importPreviewModal.missing.rak.length > 0) && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <p className="font-bold">Ditemukan master baru yang belum terdaftar:</p>
                  {importPreviewModal.missing.kategori.length > 0 && (
                    <p className="mt-1">
                      Kategori: {importPreviewModal.missing.kategori.join(', ')}
                    </p>
                  )}
                  {importPreviewModal.missing.satuan.length > 0 && (
                    <p>Satuan: {importPreviewModal.missing.satuan.join(', ')}</p>
                  )}
                  {importPreviewModal.missing.rak.length > 0 && (
                    <p>Rak: {importPreviewModal.missing.rak.join(', ')}</p>
                  )}
                  <label className="mt-2.5 flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={importPreviewModal.createMissingMasters}
                      onChange={(e) =>
                        setImportPreviewModal({
                          ...importPreviewModal,
                          createMissingMasters: e.target.checked,
                        })
                      }
                    />
                    <span>Buat master Kategori/Satuan/Rak baru secara otomatis</span>
                  </label>
                </div>
              )}
              <div className="mt-5 flex gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setImportPreviewModal(null)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => void confirmUploadProducts()}
                  className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
                >
                  {importBusy ? 'Mengimpor...' : 'Mulai Impor Produk'}
                </button>
              </div>
            </div>
          </div>
          )}
        </AnimatedDataSheet>

        {Boolean(labelModalSeeds) && (
          <Suspense fallback={null}>
            <BatchLabelPrintModal
              open
              initialItems={labelModalSeeds || []}
              initialLayoutMode={labelLayoutMode}
              title={
                labelLayoutMode === 'shelf_price'
                  ? 'Cetak Label Harga Rak Produk (Massal)'
                  : 'Cetak Label QR Code & Barcode Produk / Batch FEFO'
              }
              onClose={() => setLabelModalSeeds(null)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  if (mode === 'users') {
    return (
      <div className="min-w-0 max-w-full space-y-3 sm:space-y-6">
        {renderMasterTabs()}
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Pengguna &amp; Hak Akses
              </h2>
              <p className="text-xs text-slate-500">
                Kelola akun pegawai apotek dan matriks akses per peran.
              </p>
            </div>
            <div className="flex w-full flex-nowrap items-center gap-1.5 sm:w-auto sm:flex-wrap sm:gap-2">
              <div className="relative min-w-0 flex-1 sm:flex-none">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama/email/username..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs sm:w-56 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              {canManageRbac && (
                <button
                  type="button"
                  title="Manajemen Akses"
                  aria-label="Manajemen Akses"
                  onClick={() => void openRbacModal()}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-xs font-semibold sm:h-auto sm:w-auto sm:px-3 sm:py-2 dark:border-slate-700"
                >
                  <Shield className="h-3.5 w-3.5 shrink-0 text-cyan-700" />
                  <span className="hidden sm:inline">Manajemen Akses</span>
                </button>
              )}
              {canManageUsers && (
                <button
                  type="button"
                  onClick={() =>
                    setUserModal({
                      Username: '',
                      Nama: '',
                      Email: '',
                      Role: 'KASIR',
                      Status: 'AKTIF',
                      Password: '',
                    })
                  }
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-cyan-700 px-3 text-xs font-bold whitespace-nowrap text-white sm:h-auto sm:px-3.5 sm:py-2"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">Tambah</span>
                  <span className="hidden sm:inline">Tambah Pengguna</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 space-y-2 md:hidden">
            {!loading && users.length > 0 && (
              <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-semibold">Pengguna ({users.length})</span>
                <span>Ketuk kartu untuk aksi</span>
              </div>
            )}
            {loading ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Memuat pengguna...
              </div>
            ) : users.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Data pengguna tidak ditemukan atau Anda tidak memiliki hak akses.
              </div>
            ) : (
              users.map((u) => {
                const isActive = String(u.Status || 'AKTIF').toUpperCase() === 'AKTIF';
                return (
                  <button
                    type="button"
                    key={String(u.ID)}
                    onClick={() => setActionUser(u)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs transition active:scale-[0.99] active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:active:bg-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-bold break-words text-slate-900 dark:text-white">
                            {u.Nama}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              isActive
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {u.Status || 'AKTIF'}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          @{u.Username || '-'} ·{' '}
                          <span className="font-semibold text-cyan-700 dark:text-cyan-400">
                            {u.Role}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[11px] text-slate-600 dark:text-slate-300">
                          {u.Email}
                        </div>
                      </div>
                      <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Username</th>
                  <th className="py-2.5 pr-3 font-semibold">Nama</th>
                  <th className="py-2.5 pr-3 font-semibold">Email</th>
                  <th className="py-2.5 pr-3 font-semibold">Peran</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  {canManageUsers && <th className="py-2.5 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Memuat pengguna...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Data pengguna tidak ditemukan atau Anda tidak memiliki hak akses.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isTargetAdmin = String(u.Role || '').toUpperCase() === 'ADMIN';
                    const canMutateRow = isAdmin || !isTargetAdmin;
                    return (
                      <tr key={String(u.ID)}>
                        <td className="py-2.5 pr-3 font-mono">{u.Username || '-'}</td>
                        <td className="py-2.5 pr-3 font-semibold">{u.Nama}</td>
                        <td className="py-2.5 pr-3">{u.Email}</td>
                        <td className="py-2.5 pr-3 font-mono font-semibold">{u.Role}</td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`font-semibold ${
                              String(u.Status || 'AKTIF').toUpperCase() === 'AKTIF'
                                ? 'text-emerald-600'
                                : 'text-rose-600'
                            }`}
                          >
                            {u.Status || 'AKTIF'}
                          </span>
                        </td>
                        {canManageUsers && (
                          <td className="py-2.5 text-right">
                            {canMutateRow ? (
                              <div className="inline-flex gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUserModal({
                                      ID: u.ID,
                                      Username: u.Username || '',
                                      Nama: u.Nama,
                                      Email: u.Email,
                                      Role: u.Role,
                                      Status: u.Status || 'AKTIF',
                                      Password: '',
                                    })
                                  }
                                  title="Edit Pengguna"
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void toggleUserStatus(u)}
                                  title="Ubah Status Aktif"
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                                >
                                  <Power className="h-3.5 w-3.5" />
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteManagedUser(u)}
                                    title="Hapus Pengguna Permanen"
                                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 dark:border-rose-900"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] font-medium text-slate-400">
                                Dilindungi Admin
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Halaman {userPage} / {userTotalPages}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={userPage <= 1}
                onClick={() => void loadUsers(userPage - 1)}
                className="min-h-[38px] flex-1 rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={userPage >= userTotalPages}
                onClick={() => void loadUsers(userPage + 1)}
                className="min-h-[38px] flex-1 rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        {isNonOwnerAdmin && canManageRbac && (
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 shrink-0 text-cyan-700" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Informasi Lisensi Toko &amp; Delegasi Pengguna
              </h3>
            </div>
            {myLicense && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-4 sm:gap-3 sm:p-3.5 dark:bg-slate-800/60">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Email Admin</div>
                  <div className="mt-0.5 font-semibold break-all">{myLicense.Email || '-'}</div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Status Lisensi</div>
                  <div
                    className={`mt-0.5 font-bold ${
                      myLicense.IsValid ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {myLicense.Status || (myLicense.IsValid ? 'AKTIF' : 'NONAKTIF')}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Mulai Berlaku</div>
                  <div className="mt-0.5 font-mono">{formatDateID(myLicense.StartDate)}</div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Kedaluwarsa</div>
                  <div className="mt-0.5 font-mono font-bold">
                    {formatDateID(myLicense.ExpiryDate)}
                  </div>
                </div>
              </div>
            )}
            <div className="mt-3 space-y-2 md:hidden">
              {delegatedUsers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-4 text-center text-xs text-slate-500 dark:border-slate-700">
                  Belum ada lisensi pengguna bawahan yang didelegasikan.
                </div>
              ) : (
                delegatedUsers.map((lic) => (
                  <div
                    key={lic.LicenseID}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 font-medium break-all">{lic.Email}</span>
                      <span
                        className={`shrink-0 font-bold ${
                          lic.Status === 'AKTIF' ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {lic.Status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-500">
                        s.d. {formatDateID(lic.ExpiryDate)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void toggleDelegatedLicense(lic)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                      >
                        {lic.Status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Email Pengguna Delegasi</th>
                    <th className="py-2 pr-3 font-semibold">Berlaku Hingga</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {delegatedUsers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-500">
                        Belum ada lisensi pengguna bawahan yang didelegasikan.
                      </td>
                    </tr>
                  ) : (
                    delegatedUsers.map((lic) => (
                      <tr key={lic.LicenseID}>
                        <td className="py-2 pr-3 font-medium">{lic.Email}</td>
                        <td className="py-2 pr-3 font-mono">{formatDateID(lic.ExpiryDate)}</td>
                        <td className="py-2 pr-3 font-semibold">{lic.Status}</td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void toggleDelegatedLicense(lic)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                          >
                            {lic.Status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <AnimatedDataSheet data={actionUser}>
          {(actionUser, anim) => {
          const isTargetAdmin = String(actionUser.Role || '').toUpperCase() === 'ADMIN';
          const canMutateRow = isAdmin || !isTargetAdmin;
          const isActive = String(actionUser.Status || 'AKTIF').toUpperCase() === 'AKTIF';
          return (
            <div
              className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
              onClick={() => setActionUser(null)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Detail dan aksi pengguna"
                onClick={(e) => e.stopPropagation()}
                className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                      Detail Pengguna
                    </div>
                    <h3 className="mt-0.5 text-sm font-bold break-words text-slate-900 sm:text-base dark:text-white">
                      {actionUser.Nama}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionUser(null)}
                    aria-label="Tutup detail pengguna"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 overflow-y-auto px-4 py-3 text-xs sm:px-5">
                  <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:divide-slate-700/70 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="text-slate-500">Username</span>
                      <span className="font-mono font-semibold">@{actionUser.Username || '-'}</span>
                    </div>
                    <div className="flex items-start justify-between gap-3 px-3 py-2">
                      <span className="shrink-0 text-slate-500">Email</span>
                      <span className="min-w-0 text-right font-medium break-all">
                        {actionUser.Email || '-'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="text-slate-500">Peran</span>
                      <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400">
                        {actionUser.Role}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="text-slate-500">Status</span>
                      <span
                        className={`font-bold ${
                          isActive ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {actionUser.Status || 'AKTIF'}
                      </span>
                    </div>
                  </div>

                  {canManageUsers &&
                    (canMutateRow ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            const target = actionUser;
                            setActionUser(null);
                            setUserModal({
                              ID: target.ID,
                              Username: target.Username || '',
                              Nama: target.Nama,
                              Email: target.Email,
                              Role: target.Role,
                              Status: target.Status || 'AKTIF',
                              Password: '',
                            });
                          }}
                          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit Pengguna</span>
                        </button>
                        <div className={`grid gap-2 ${isAdmin ? 'grid-cols-2' : 'grid-cols-1'}`}>
                          <button
                            type="button"
                            onClick={() => {
                              const target = actionUser;
                              setActionUser(null);
                              void toggleUserStatus(target);
                            }}
                            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                              isActive
                                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                            }`}
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>{isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                const target = actionUser;
                                setActionUser(null);
                                void handleDeleteManagedUser(target);
                              }}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                        Akun ini dilindungi Admin dan tidak dapat diubah.
                      </div>
                    ))}
                </div>

                <div className="border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActionUser(null)}
                    className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:text-slate-200"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          );
          }}
        </AnimatedDataSheet>

        <AnimatedDataSheet data={userModal}>
          {(userModal, anim) => (
          <div
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            onClick={() => setUserModal(null)}
          >
            <form
              onSubmit={handleSaveUser}
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {userModal.ID ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setUserModal(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="block font-semibold">Username *</label>
                  <input
                    required
                    maxLength={50}
                    value={userModal.Username}
                    onChange={(e) => setUserModal({...userModal, Username: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nama Lengkap *</label>
                  <input
                    required
                    value={userModal.Nama}
                    onChange={(e) => setUserModal({...userModal, Nama: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Email (Lisensi) *</label>
                  <input
                    type="email"
                    required
                    value={userModal.Email}
                    onChange={(e) => setUserModal({...userModal, Email: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold">Peran (Role) *</label>
                    <select
                      value={userModal.Role}
                      onChange={(e) => setUserModal({...userModal, Role: e.target.value})}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      {isAdmin && <option value="ADMIN">ADMIN</option>}
                      <option value="APOTEKER">APOTEKER</option>
                      <option value="KASIR">KASIR</option>
                      <option value="PEMBELIAN">PEMBELIAN</option>
                      <option value="GUDANG">GUDANG</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold">Status</label>
                    <select
                      value={userModal.Status}
                      onChange={(e) => setUserModal({...userModal, Status: e.target.value})}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="AKTIF">AKTIF</option>
                      <option value="NONAKTIF">NONAKTIF</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold">
                    Password {userModal.ID ? '(Kosongkan jika tidak diubah)' : '* (Min. 8 karakter)'}
                  </label>
                  <div className="relative mt-1">
                    <input
                      type={showUserPass ? 'text' : 'password'}
                      required={!userModal.ID}
                      value={userModal.Password}
                      onChange={(e) => setUserModal({...userModal, Password: e.target.value})}
                      className="w-full rounded-xl border border-slate-300 py-2 pr-9 pl-3 dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUserPass((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400"
                    >
                      {showUserPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
              <div className="mt-5 flex gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setUserModal(null)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pengguna'}
                </button>
              </div>
            </form>
          </div>
          )}
        </AnimatedDataSheet>

        <AnimatedSheet open={Boolean(rbacOpen && rbacConfig)}>
          {(anim) => rbacConfig ? (
          <div
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            onClick={() => {
              if (!rbacSaving) setRbacOpen(false);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white sm:h-auto sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 pt-2.5 pb-3 sm:items-center sm:px-6 sm:py-4 dark:border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold sm:text-base">
                    Manajemen Hak Akses Fitur per Peran
                  </h3>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 sm:line-clamp-none sm:text-xs">
                    {rbacConfig.tenantModulesMode === 'CUSTOM'
                      ? 'Pembatasan modul Tenant aktif: hanya modul & fitur yang diizinkan Admin Pemilik Skrip untuk Tenant ini yang tampil dan dapat diatur.'
                      : 'Perubahan centang langsung menyinkronkan izin tampilan aplikasi dan validasi API server. Peran ADMIN toko mengikuti batas modul Tenant.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRbacOpen(false)}
                  aria-label="Tutup modal hak akses"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 border-b border-slate-100 px-3.5 py-2.5 sm:px-6 sm:py-3 dark:border-slate-800">
                <div className="relative max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={rbacSearch}
                    onChange={(e) => setRbacSearch(e.target.value)}
                    placeholder="Cari nama fitur atau kode izin..."
                    className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="flex items-center gap-1.5 md:hidden">
                  <div className="no-scrollbar flex min-w-0 flex-1 flex-nowrap gap-1 overflow-x-auto">
                    {RBAC_ROLES.map((r) => {
                      const allowedKeys = Object.keys(rbacConfig.features || {});
                      const allowedSet = new Set(allowedKeys);
                      const activeCount = (rbacConfig.roles[r] || []).filter((k) =>
                        allowedSet.has(k),
                      ).length;
                      const selected = rbacMobileRole === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRbacMobileRole(r)}
                          className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap ${
                            selected
                              ? 'bg-cyan-700 text-white'
                              : 'border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {r}{' '}
                          <span className="font-mono text-[10px] opacity-80">
                            {activeCount}/{allowedKeys.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleAllRbacForRole(rbacMobileRole)}
                    className="shrink-0 rounded-lg border border-cyan-700 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-cyan-700 dark:border-cyan-500 dark:text-cyan-400"
                  >
                    {(() => {
                      const allowedKeys = Object.keys(rbacConfig.features || {});
                      const allowedSet = new Set(allowedKeys);
                      const activeCount = (rbacConfig.roles[rbacMobileRole] || []).filter((k) =>
                        allowedSet.has(k),
                      ).length;
                      return allowedKeys.length > 0 && activeCount >= allowedKeys.length
                        ? 'Kosongkan'
                        : 'Semua';
                    })()}
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 sm:p-6">
                {/* Mobile Single-Role Checklist */}
                <div className="space-y-3 md:hidden">
                  {(() => {
                    const featMap = rbacConfig.features || {};
                    const q = rbacSearch.trim().toLowerCase();
                    const matchKey = (k: string, fallbackLabel?: string) => {
                      if (!q) return true;
                      const text = String(featMap[k] || fallbackLabel || '').toLowerCase();
                      return k.toLowerCase().includes(q) || text.includes(q);
                    };
                    const renderedKeys = new Set<string>();
                    const sections: React.ReactNode[] = [];
                    const roleList = rbacConfig.roles[rbacMobileRole] || [];

                    FEATURE_CATALOG_CATEGORIES.forEach((cat) => {
                      const items: React.ReactNode[] = [];
                      cat.modules.forEach((mod) => {
                        const hasMod = Boolean(featMap[mod.key]);
                        const visibleSubs = (mod.subFeatures || []).filter(
                          (sub) =>
                            Boolean(featMap[sub.key]) &&
                            (matchKey(sub.key, sub.label) || matchKey(mod.key, mod.label)),
                        );
                        const modVisible =
                          hasMod && (matchKey(mod.key, mod.label) || visibleSubs.length > 0);
                        if (modVisible) {
                          renderedKeys.add(mod.key);
                          items.push(
                            <label
                              key={mod.key}
                              className="flex min-h-[42px] cursor-pointer items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <span className="min-w-0 break-words">
                                {featMap[mod.key] || mod.label}
                                <span className="ml-1 font-mono text-[10px] font-normal text-slate-400">
                                  ({mod.key})
                                </span>
                              </span>
                              <input
                                type="checkbox"
                                className="h-4 w-4 shrink-0 accent-cyan-700"
                                checked={roleList.includes(mod.key)}
                                onChange={() => toggleRbacFeature(rbacMobileRole, mod.key)}
                              />
                            </label>,
                          );
                        }
                        visibleSubs.forEach((sub) => {
                          renderedKeys.add(sub.key);
                          items.push(
                            <label
                              key={sub.key}
                              className="flex min-h-[38px] cursor-pointer items-center justify-between gap-3 rounded-lg bg-slate-50/70 py-1.5 pr-3 pl-6 text-xs text-slate-700 dark:bg-slate-800/40 dark:text-slate-300"
                            >
                              <span className="min-w-0 break-words">
                                <span className="mr-1 text-slate-400" aria-hidden="true">
                                  └
                                </span>
                                {sub.label}
                              </span>
                              <input
                                type="checkbox"
                                className="h-4 w-4 shrink-0 accent-cyan-700"
                                checked={roleList.includes(sub.key)}
                                onChange={() => toggleRbacFeature(rbacMobileRole, sub.key)}
                              />
                            </label>,
                          );
                        });
                      });
                      if (items.length > 0) {
                        sections.push(
                          <div
                            key={`mob-cat-${cat.id}`}
                            className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/40 p-2 dark:border-slate-800 dark:bg-slate-800/20"
                          >
                            <div className="px-1.5 pt-0.5 pb-1 text-[10px] font-bold tracking-wide uppercase text-slate-500">
                              {cat.label}
                            </div>
                            {items}
                          </div>,
                        );
                      }
                    });

                    const extraEntries = Object.entries(featMap).filter(
                      ([k, label]) => !renderedKeys.has(k) && matchKey(k, label),
                    );
                    if (extraEntries.length > 0) {
                      sections.push(
                        <div
                          key="mob-cat-extra"
                          className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/40 p-2 dark:border-slate-800 dark:bg-slate-800/20"
                        >
                          <div className="px-1.5 pt-0.5 pb-1 text-[10px] font-bold tracking-wide uppercase text-slate-500">
                            Fitur Lainnya
                          </div>
                          {extraEntries.map(([featKey, label]) => (
                            <label
                              key={featKey}
                              className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs text-slate-800 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <span className="min-w-0 break-words">
                                {label}
                                <span className="ml-1 font-mono text-[10px] text-slate-400">
                                  ({featKey})
                                </span>
                              </span>
                              <input
                                type="checkbox"
                                className="h-4 w-4 shrink-0 accent-cyan-700"
                                checked={roleList.includes(featKey)}
                                onChange={() => toggleRbacFeature(rbacMobileRole, featKey)}
                              />
                            </label>
                          ))}
                        </div>,
                      );
                    }
                    return sections;
                  })()}
                </div>

                {/* Desktop Matrix Table */}
                <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Fitur / Menu</th>
                      {RBAC_ROLES.map((r) => {
                        const allowedKeys = Object.keys(rbacConfig.features || {});
                        const allowedSet = new Set(allowedKeys);
                        const totalFeat = allowedKeys.length;
                        const activeCount = (rbacConfig.roles[r] || []).filter((k) =>
                          allowedSet.has(k),
                        ).length;
                        return (
                          <th key={r} className="px-2 py-2 text-center font-semibold">
                            <div>{r}</div>
                            <div className="mt-0.5 flex items-center justify-center gap-1.5 text-[10px] font-normal text-slate-400">
                              <span>
                                {activeCount}/{totalFeat}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleAllRbacForRole(r)}
                                className="font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                              >
                                {totalFeat > 0 && activeCount >= totalFeat ? 'Kosongkan' : 'Semua'}
                              </button>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(() => {
                      const featMap = rbacConfig.features || {};
                      const q = rbacSearch.trim().toLowerCase();
                      const matchKey = (k: string, fallbackLabel?: string) => {
                        if (!q) return true;
                        const text = String(featMap[k] || fallbackLabel || '').toLowerCase();
                        return k.toLowerCase().includes(q) || text.includes(q);
                      };
                      const renderedKeys = new Set<string>();
                      const rowsToRender: React.ReactNode[] = [];

                      FEATURE_CATALOG_CATEGORIES.forEach((cat) => {
                        const catRows: React.ReactNode[] = [];
                        cat.modules.forEach((mod) => {
                          const hasMod = Boolean(featMap[mod.key]);
                          const visibleSubs = (mod.subFeatures || []).filter(
                            (sub) => Boolean(featMap[sub.key]) && (matchKey(sub.key, sub.label) || matchKey(mod.key, mod.label)),
                          );
                          const modVisible = hasMod && (matchKey(mod.key, mod.label) || visibleSubs.length > 0);
                          if (modVisible) {
                            renderedKeys.add(mod.key);
                            catRows.push(
                              <tr key={mod.key} className="bg-white dark:bg-slate-900">
                                <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                                  {featMap[mod.key] || mod.label}{' '}
                                  <span className="font-mono text-[10px] font-normal text-slate-400">
                                    ({mod.key})
                                  </span>
                                </td>
                                {RBAC_ROLES.map((r) => (
                                  <td key={r} className="py-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={(rbacConfig.roles[r] || []).includes(mod.key)}
                                      onChange={() => toggleRbacFeature(r, mod.key)}
                                    />
                                  </td>
                                ))}
                              </tr>,
                            );
                          }
                          visibleSubs.forEach((sub) => {
                            renderedKeys.add(sub.key);
                            catRows.push(
                              <tr key={sub.key} className="bg-slate-50/50 dark:bg-slate-900/40">
                                <td className="py-1.5 pr-3 pl-6 text-slate-700 dark:text-slate-300">
                                  <span className="mr-1.5 text-slate-400" aria-hidden="true">
                                    └
                                  </span>
                                  {sub.label}{' '}
                                  <span className="font-mono text-[10px] text-slate-400">
                                    ({sub.key})
                                  </span>
                                </td>
                                {RBAC_ROLES.map((r) => (
                                  <td key={r} className="py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      checked={(rbacConfig.roles[r] || []).includes(sub.key)}
                                      onChange={() => toggleRbacFeature(r, sub.key)}
                                    />
                                  </td>
                                ))}
                              </tr>,
                            );
                          });
                        });

                        if (catRows.length > 0) {
                          rowsToRender.push(
                            <tr
                              key={`cat-${cat.id}`}
                              className="bg-slate-100/90 dark:bg-slate-800/80"
                            >
                              <td
                                colSpan={1 + RBAC_ROLES.length}
                                className="px-2 py-1.5 text-[11px] font-bold tracking-wide uppercase text-slate-600 dark:text-slate-300"
                              >
                                {cat.label}
                              </td>
                            </tr>,
                          );
                          rowsToRender.push(...catRows);
                        }
                      });

                      const extraEntries = Object.entries(featMap).filter(
                        ([k, label]) => !renderedKeys.has(k) && matchKey(k, label),
                      );
                      if (extraEntries.length > 0) {
                        rowsToRender.push(
                          <tr key="cat-extra" className="bg-slate-100/90 dark:bg-slate-800/80">
                            <td
                              colSpan={1 + RBAC_ROLES.length}
                              className="px-2 py-1.5 text-[11px] font-bold tracking-wide uppercase text-slate-600 dark:text-slate-300"
                            >
                              Fitur Lainnya
                            </td>
                          </tr>,
                        );
                        extraEntries.forEach(([featKey, label]) => {
                          const isChild = Boolean(FEATURE_PARENT_BY_CHILD[featKey]);
                          rowsToRender.push(
                            <tr key={featKey}>
                              <td className={`py-2 pr-3 font-medium ${isChild ? 'pl-6' : ''}`}>
                                {label}{' '}
                                <span className="font-mono text-[10px] text-slate-400">
                                  ({featKey})
                                </span>
                              </td>
                              {RBAC_ROLES.map((r) => (
                                <td key={r} className="py-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={(rbacConfig.roles[r] || []).includes(featKey)}
                                    onChange={() => toggleRbacFeature(r, featKey)}
                                  />
                                </td>
                              ))}
                            </tr>,
                          );
                        });
                      }
                      return rowsToRender;
                    })()}
                  </tbody>
                </table>
                </div>
              </div>
              <div className="flex flex-col gap-2 border-t border-slate-200 px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6 sm:py-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const allowedSet = new Set(Object.keys(rbacConfig.features || {}));
                    const filteredDefaults = RBAC_ROLES.reduce(
                      (acc, roleKey) => {
                        acc[roleKey] = (DEFAULT_ROLE_FEATURES[roleKey] || []).filter((k) =>
                          allowedSet.has(k),
                        );
                        return acc;
                      },
                      {} as Record<RbacRoleKey, string[]>,
                    );
                    setRbacConfig({
                      ...rbacConfig,
                      roles: {...rbacConfig.roles, ...filteredDefaults},
                    });
                  }}
                  className="min-h-[38px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold sm:min-h-0 sm:w-auto dark:border-slate-700"
                >
                  <span className="sm:hidden">Reset Default</span>
                  <span className="hidden sm:inline">Reset ke Default</span>
                </button>
                <div className="flex w-full gap-2 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setRbacOpen(false)}
                    className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={rbacSaving}
                    onClick={() => void saveRbac()}
                    className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
                  >
                    {rbacSaving ? 'Menyimpan...' : (
                      <>
                        <span className="sm:hidden">Simpan</span>
                        <span className="hidden sm:inline">Simpan Hak Akses</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
          ) : null}
        </AnimatedSheet>
      </div>
    );
  }

  if (mode === 'supplier') {
    const q = supSearch.trim().toLowerCase();
    const suppliers = (data?.master?.supplier || []).filter((s) =>
      q
        ? [s.Nama, s.IDSupplier, s.Kontak, s.Telepon, s.Email].some((v) =>
            String(v || '').toLowerCase().includes(q),
          )
        : true,
    );
    return (
      <div className="min-w-0 max-w-full space-y-3 sm:space-y-4">
        {renderMasterTabs()}
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Master Supplier ({suppliers.length})
          </h2>
          <div className="flex w-full flex-nowrap items-center gap-2 sm:w-auto sm:flex-wrap">
            <input
              type="search"
              value={supSearch}
              onChange={(e) => setSupSearch(e.target.value)}
              placeholder="Cari supplier..."
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:w-52 sm:flex-none dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={() =>
                setSupModal({
                  IDSupplier: '',
                  Nama: '',
                  Kontak: '',
                  Telepon: '',
                  Email: '',
                  Alamat: '',
                  Status: 'AKTIF',
                })
              }
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-cyan-700 px-3 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 sm:h-auto sm:px-3.5 sm:py-2"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">Tambah</span>
              <span className="hidden sm:inline">Tambah Supplier</span>
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Card View (< lg) */}
        <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:mt-4 sm:grid-cols-2 sm:gap-3 lg:hidden">
          {suppliers.length === 0 ? (
            <div className="col-span-full rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Tidak ada data supplier yang cocok.
            </div>
          ) : (
            suppliers.map((s) => {
              const isInactive = String(s.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
              const contactLine = [s.Kontak, s.Telepon].filter(Boolean).join(' · ') || 'Belum ada kontak';
              return (
                <div
                  key={String(s.ID)}
                  onClick={() => setActionSupplier(s)}
                  className="flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-xs transition active:bg-slate-50 sm:p-4 dark:border-slate-800 dark:bg-slate-900 dark:active:bg-slate-800/60"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-bold leading-snug text-slate-900 sm:text-sm dark:text-white">
                          {s.Nama}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {s.IDSupplier || s.ID}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-extrabold uppercase tracking-wide text-[10px] ${
                              isInactive
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {s.Status || 'AKTIF'}
                          </span>
                        </div>
                      </div>
                      {/* Compact action button for smartphone */}
                      <TableRowActionButton
                        label={`Detail & aksi ${s.Nama}`}
                        className="sm:hidden"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionSupplier(s);
                        }}
                      />
                    </div>

                    {/* Compact contact line on smartphone */}
                    <div className="mt-2 truncate text-[11px] text-slate-600 sm:hidden dark:text-slate-300">
                      {contactLine}
                    </div>

                    {/* Expanded metadata on tablet (>= sm) */}
                    <div className="mt-3 hidden space-y-1.5 border-t border-slate-100 pt-3 text-xs sm:block dark:border-slate-800">
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">
                          Kontak / Telp
                        </span>
                        <span className="text-right font-medium text-slate-800 dark:text-slate-200">
                          {contactLine}
                        </span>
                      </div>
                      {s.Email && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">
                            Email
                          </span>
                          <span className="break-all text-right text-slate-700 dark:text-slate-300">
                            {s.Email}
                          </span>
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">
                          Alamat
                        </span>
                        <span className="text-right text-slate-600 dark:text-slate-300">
                          {s.Alamat || '-'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Tablet inline action row (>= sm) */}
                  <div className="mt-3.5 hidden items-center justify-end gap-1.5 border-t border-slate-100 pt-3 sm:flex dark:border-slate-800">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openSupplierDetail(s);
                      }}
                      title="Detail Produk & Total Pembelian"
                      aria-label={`Detail ${s.Nama}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-cyan-200 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-cyan-700 transition-colors hover:bg-cyan-50 dark:border-cyan-800 dark:text-cyan-400 dark:hover:bg-cyan-950/40"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Detail</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSupModal({...s});
                      }}
                      title="Edit Supplier"
                      aria-label={`Edit ${s.Nama}`}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleSimpleStatus('supplier', s.ID, s.Nama, s.Status);
                      }}
                      title={s.Status === 'NONAKTIF' ? 'Aktifkan Supplier' : 'Nonaktifkan Supplier'}
                      aria-label={`Ubah status ${s.Nama}`}
                      className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View (>= lg) */}
        <div className="mt-4 hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Kode</th>
                <th className="py-2.5 pr-3 font-semibold">Nama Supplier</th>
                <th className="py-2.5 pr-3 font-semibold">Kontak / Telepon</th>
                <th className="py-2.5 pr-3 font-semibold">Alamat</th>
                <th className="py-2.5 pr-3 font-semibold">Status</th>
                <th className="py-2.5 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {suppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tidak ada data supplier yang cocok.
                  </td>
                </tr>
              ) : (
                suppliers.map((s) => (
                  <tr key={String(s.ID)}>
                    <td className="py-2.5 pr-3 font-mono">{s.IDSupplier || s.ID}</td>
                    <td className="py-2.5 pr-3 font-semibold">{s.Nama}</td>
                    <td className="py-2.5 pr-3">
                      {[s.Kontak, s.Telepon].filter(Boolean).join(' · ') || '-'}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500">{s.Alamat || '-'}</td>
                    <td className="py-2.5 pr-3 font-semibold">{s.Status || 'AKTIF'}</td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openSupplierDetail(s)}
                          title="Detail Produk & Total Pembelian"
                          aria-label={`Detail ${s.Nama}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-200 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-50 dark:border-cyan-800 dark:text-cyan-400 dark:hover:bg-cyan-950/40"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Detail</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSupModal({...s})}
                          title="Edit Supplier"
                          aria-label={`Edit ${s.Nama}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleSimpleStatus('supplier', s.ID, s.Nama, s.Status)}
                          title={s.Status === 'NONAKTIF' ? 'Aktifkan Supplier' : 'Nonaktifkan Supplier'}
                          aria-label={`Ubah status ${s.Nama}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TableRowActionSheet
          data={actionSupplier}
          onClose={() => setActionSupplier(null)}
          eyebrow="Detail Supplier"
          title={(s) => s.Nama}
          subtitle={(s) => `Kode: ${s.IDSupplier || s.ID}`}
          metrics={(s) => {
            const isInactive = String(s.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
            return [
              {
                label: 'Status',
                value: s.Status || 'AKTIF',
                toneClass: isInactive
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400',
              },
              {
                label: 'Kontak Person',
                value: s.Kontak || '-',
                align: 'right',
              },
              {
                label: 'Telepon',
                value: s.Telepon || '-',
                mono: true,
              },
              {
                label: 'Email',
                value: s.Email ? <span className="break-all">{s.Email}</span> : '-',
                align: 'right',
              },
            ];
          }}
          note={(s) =>
            s.Alamat ? (
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Alamat
                </div>
                <div className="mt-0.5 text-slate-700 dark:text-slate-300">{s.Alamat}</div>
              </div>
            ) : null
          }
          actions={(s) => {
            const isInactive = String(s.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
            return [
              {
                key: 'detail-sup',
                label: 'Produk & Riwayat Pembelian',
                icon: <Eye className="h-4 w-4" />,
                variant: 'primary',
                onClick: () => {
                  setActionSupplier(null);
                  openSupplierDetail(s);
                },
              },
              {
                key: 'edit-sup',
                label: 'Edit Supplier',
                icon: <Edit3 className="h-4 w-4" />,
                variant: 'secondary',
                onClick: () => {
                  setActionSupplier(null);
                  setSupModal({...s});
                },
              },
              {
                key: 'toggle-sup',
                label: isInactive ? 'Aktifkan Supplier' : 'Nonaktifkan Supplier',
                icon: <Power className="h-4 w-4" />,
                variant: isInactive ? 'secondary' : 'danger',
                onClick: () => {
                  setActionSupplier(null);
                  void toggleSimpleStatus('supplier', s.ID, s.Nama, s.Status);
                },
              },
            ];
          }}
        />

        <AnimatedDataSheet data={supModal}>
          {(supModal, anim) => (
          <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4`}>
            <form
              onSubmit={handleSaveSupplier}
              className={`${anim.panelClass} max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {supModal.ID ? 'Edit Supplier' : 'Tambah Supplier Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setSupModal(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <label className="block font-semibold">Kode / ID Supplier</label>
                  <input
                    value={supModal.IDSupplier || ''}
                    onChange={(e) => setSupModal({...supModal, IDSupplier: e.target.value})}
                    placeholder="Otomatis jika kosong"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nama Supplier *</label>
                  <input
                    required
                    value={supModal.Nama || ''}
                    onChange={(e) => setSupModal({...supModal, Nama: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nama Kontak / Sales</label>
                  <input
                    value={supModal.Kontak || ''}
                    onChange={(e) => setSupModal({...supModal, Kontak: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nomor Telepon</label>
                  <input
                    value={supModal.Telepon || ''}
                    onChange={(e) => setSupModal({...supModal, Telepon: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Email</label>
                  <input
                    type="email"
                    value={supModal.Email || ''}
                    onChange={(e) => setSupModal({...supModal, Email: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Status</label>
                  <select
                    value={supModal.Status || 'AKTIF'}
                    onChange={(e) => setSupModal({...supModal, Status: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="AKTIF">AKTIF</option>
                    <option value="NONAKTIF">NONAKTIF</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold">Alamat Lengkap</label>
                  <textarea
                    rows={2}
                    value={supModal.Alamat || ''}
                    onChange={(e) => setSupModal({...supModal, Alamat: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="mt-5 flex gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setSupModal(null)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Supplier'}
                </button>
              </div>
            </form>
          </div>
          )}
        </AnimatedDataSheet>

        <AnimatedDataSheet data={supDetailModal}>
          {(supDetailModal, anim) => (
          <div
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            role="dialog"
            aria-modal="true"
            aria-label={`Detail Supplier ${supDetailModal.Nama}`}
          >
            <div className={`${anim.panelClass} flex h-[96dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}>
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                      {supDetailModal.IDSupplier || supDetailModal.ID}
                    </span>
                    <span>·</span>
                    <span>{supDetailModal.Status || 'AKTIF'}</span>
                  </div>
                  <h3 className="mt-0.5 truncate text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                    Detail Supplier · {supDetailModal.Nama}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {[
                      supDetailModal.Kontak ? `Kontak: ${supDetailModal.Kontak}` : '',
                      supDetailModal.Telepon || '',
                      supDetailModal.Email || '',
                      supDetailModal.Alamat || '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Data kontak belum dilengkapi'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void loadSupplierPurchaseHistory(true)}
                    disabled={supDetailLoading}
                    title="Muat ulang data pembelian"
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-4 w-4 ${supDetailLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupDetailModal(null)}
                    aria-label="Tutup detail supplier"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 space-y-3 overflow-y-auto p-3.5 sm:space-y-4 sm:p-6">
                {/* Filter Periode */}
                <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3 sm:p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="min-w-0 space-y-1.5">
                    <div className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      Periode Pembelian
                    </div>
                    <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto sm:w-auto sm:flex-wrap sm:gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSupDetailFrom('');
                          setSupDetailTo('');
                        }}
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition sm:px-2.5 sm:text-xs ${
                          !supDetailFrom && !supDetailTo
                            ? 'border-cyan-700 bg-cyan-700 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const today = todayInputDate();
                          setSupDetailFrom(`${today.slice(0, 7)}-01`);
                          setSupDetailTo(today);
                        }}
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition sm:px-2.5 sm:text-xs ${
                          supDetailFrom === `${todayInputDate().slice(0, 7)}-01` &&
                          supDetailTo === todayInputDate()
                            ? 'border-cyan-700 bg-cyan-700 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        Bulan Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const today = todayInputDate();
                          setSupDetailFrom(addDaysInputDate(-29));
                          setSupDetailTo(today);
                        }}
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition sm:px-2.5 sm:text-xs ${
                          supDetailFrom === addDaysInputDate(-29) &&
                          supDetailTo === todayInputDate()
                            ? 'border-cyan-700 bg-cyan-700 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        30 Hari
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const today = todayInputDate();
                          setSupDetailFrom(`${today.slice(0, 4)}-01-01`);
                          setSupDetailTo(today);
                        }}
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition sm:px-2.5 sm:text-xs ${
                          supDetailFrom === `${todayInputDate().slice(0, 4)}-01-01` &&
                          supDetailTo === todayInputDate()
                            ? 'border-cyan-700 bg-cyan-700 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        Tahun Ini
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Dari Tanggal
                      </label>
                      <input
                        type="date"
                        value={supDetailFrom}
                        max={supDetailTo || undefined}
                        onChange={(e) => setSupDetailFrom(e.target.value)}
                        className="mt-0.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Sampai Tanggal
                      </label>
                      <input
                        type="date"
                        value={supDetailTo}
                        min={supDetailFrom || undefined}
                        onChange={(e) => setSupDetailTo(e.target.value)}
                        className="mt-0.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  </div>
                </div>

                {/* Summary Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-3.5 dark:border-cyan-900/60 dark:bg-cyan-950/25">
                    <div className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-300">
                      Total Pembelian (
                      {supDetailFrom || supDetailTo
                        ? `${supDetailFrom ? formatDateID(supDetailFrom) : '...'} – ${
                            supDetailTo ? formatDateID(supDetailTo) : '...'
                          }`
                        : 'Semua Periode'}
                      )
                    </div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-cyan-900 tabular-nums dark:text-cyan-200">
                      {formatRupiah(supDetailComputed.totalPurchase)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Jumlah Faktur Pembelian
                    </div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
                      {supDetailComputed.invoiceCount.toLocaleString('id-ID')} faktur
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Produk &amp; Total Unit Dibeli
                    </div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
                      {supDetailComputed.productRows.length} jenis ·{' '}
                      {supDetailComputed.totalQty.toLocaleString('id-ID')} unit
                    </div>
                  </div>
                </div>

                {/* Tab & Product Search */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="no-scrollbar flex w-full max-w-full flex-nowrap gap-0.5 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] sm:inline-flex sm:w-auto sm:gap-1 sm:text-xs dark:border-slate-700 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setSupDetailTab('products')}
                      className={`shrink-0 rounded-lg px-2.5 py-1.5 font-semibold whitespace-nowrap transition sm:px-3 ${
                        supDetailTab === 'products'
                          ? 'bg-cyan-700 text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      Produk &amp; Harga Beli ({supDetailComputed.productRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSupDetailTab('invoices')}
                      className={`shrink-0 rounded-lg px-2.5 py-1.5 font-semibold whitespace-nowrap transition sm:px-3 ${
                        supDetailTab === 'invoices'
                          ? 'bg-cyan-700 text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      Riwayat Faktur ({supDetailComputed.invoiceRows.length})
                    </button>
                  </div>

                  {supDetailTab === 'products' && (
                    <div className="relative w-full sm:w-60">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={supDetailProdSearch}
                        onChange={(e) => setSupDetailProdSearch(e.target.value)}
                        placeholder="Cari produk atau faktur..."
                        className="w-full rounded-xl border border-slate-300 py-1.5 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  )}
                </div>

                {supDetailError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                    {supDetailError}
                  </div>
                )}

                {supDetailLoading ? (
                  <div className="rounded-xl border border-slate-200 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
                    Memuat data produk dan pembelian supplier...
                  </div>
                ) : supDetailTab === 'products' ? (
                  <>
                    {/* Mobile Cards (< md) */}
                    <div className="space-y-2.5 md:hidden">
                      {supDetailComputed.productRows.length === 0 ? (
                        <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                          Belum ada transaksi pembelian untuk supplier ini pada periode terpilih.
                        </div>
                      ) : (
                        supDetailComputed.productRows.map((item) => (
                          <div
                            key={item.key}
                            className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {item.nama}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  {item.kode} · {item.txCount} faktur
                                </div>
                              </div>
                              <div className="text-right font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
                                {formatRupiah(item.totalSpend)}
                              </div>
                            </div>
                            <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                              <div>
                                <div className="text-[11px] text-slate-500">Harga Beli Terakhir</div>
                                <div className="font-mono font-semibold tabular-nums">
                                  {formatRupiah(item.lastPrice)}
                                </div>
                                {item.minPrice > 0 && item.minPrice !== item.maxPrice && (
                                  <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                                    Rentang: {formatRupiah(item.minPrice)} –{' '}
                                    {formatRupiah(item.maxPrice)}
                                  </div>
                                )}
                              </div>
                              <div className="text-right">
                                <div className="text-[11px] text-slate-500">Total Qty Dibeli</div>
                                <div className="font-mono font-semibold tabular-nums">
                                  {item.totalQty.toLocaleString('id-ID')} {item.satuan}
                                </div>
                                <div className="font-mono text-[10px] text-slate-400">
                                  Terakhir: {formatDateID(item.lastDate)}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Desktop Table (>= md) */}
                    <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                          <tr>
                            <th className="px-3.5 py-2.5 font-semibold">Produk</th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Harga Beli Terakhir
                            </th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">Rata-rata</th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">Qty Dibeli</th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Total Pembelian
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold">Pembelian Terakhir</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {supDetailComputed.productRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-slate-500">
                                Belum ada transaksi pembelian untuk supplier ini pada periode terpilih.
                              </td>
                            </tr>
                          ) : (
                            supDetailComputed.productRows.map((item) => (
                              <tr
                                key={item.key}
                                className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                              >
                                <td className="px-3.5 py-2.5">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {item.nama}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500">
                                    {item.kode} · {item.txCount} faktur
                                  </div>
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {formatRupiah(item.lastPrice)}
                                  </div>
                                  {item.minPrice > 0 && item.minPrice !== item.maxPrice && (
                                    <div className="text-[10px] text-slate-400">
                                      {formatRupiah(item.minPrice)} – {formatRupiah(item.maxPrice)}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                                  {formatRupiah(item.avgPrice)}
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums">
                                  {item.totalQty.toLocaleString('id-ID')} {item.satuan}
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
                                  {formatRupiah(item.totalSpend)}
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <div className="font-mono text-slate-700 dark:text-slate-300">
                                    {formatDateID(item.lastDate)}
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-400">
                                    {item.lastInvoice}
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold">Tanggal</th>
                          <th className="px-3.5 py-2.5 font-semibold">No. Faktur</th>
                          <th className="px-3.5 py-2.5 font-semibold">No. PO</th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">Item / Qty</th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">Total Faktur</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {supDetailComputed.invoiceRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-500">
                              Belum ada faktur pembelian untuk supplier ini pada periode terpilih.
                            </td>
                          </tr>
                        ) : (
                          supDetailComputed.invoiceRows.map((inv) => (
                            <tr
                              key={`${inv.noFaktur}-${inv.dateKey}`}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                              <td className="px-3.5 py-2.5 font-mono">
                                {formatDateID(inv.tanggal)}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                                {inv.noFaktur}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono text-slate-500">
                                {inv.noPesanan}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                                {inv.itemCount} item ({inv.totalQty.toLocaleString('id-ID')})
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
                                {formatRupiah(inv.total)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 dark:border-slate-800 dark:bg-slate-800/40">
                <button
                  type="button"
                  onClick={() => setSupDetailModal(null)}
                  className="min-h-[42px] w-full rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 sm:min-h-0 sm:w-auto dark:bg-cyan-700 dark:hover:bg-cyan-800"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
          )}
        </AnimatedDataSheet>
      </section>
      </div>
    );
  }

  // Kategori, Satuan, Rak
  const simpleList = data?.master?.[mode] || [];
  const isRakMode = mode === 'rak';
  return (
    <div className="min-w-0 max-w-full space-y-3 sm:space-y-4">
      {renderMasterTabs()}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div
        className={
          isRakMode
            ? 'flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between'
            : 'flex flex-wrap items-center justify-between gap-2'
        }
      >
        <div>
          <h2 className="text-base font-bold capitalize text-slate-900 dark:text-white">
            Master {mode}{' '}
            <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
              ({simpleList.length})
            </span>
          </h2>
          {isRakMode && (
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Cetak QR Code ID Lokasi &amp; pindai untuk menarik SKU, stok, batch, serta ED real-time.
            </p>
          )}
        </div>
        <div
          className={
            isRakMode
              ? 'grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-nowrap sm:items-center sm:gap-2'
              : 'flex flex-wrap items-center gap-1.5 sm:gap-2'
          }
        >
          {isRakMode && (
            <>
              <button
                type="button"
                onClick={() => setLocationScannerOpen(true)}
                className="inline-flex h-9 min-w-0 items-center justify-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2 text-[11px] font-bold whitespace-nowrap text-cyan-800 hover:bg-cyan-100 sm:h-auto sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200 dark:hover:bg-cyan-900/60"
              >
                <Camera className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Scan QR</span>
              </button>
              <button
                type="button"
                disabled={simpleList.length === 0}
                onClick={() => setLocationPrintModal({open: true})}
                className="inline-flex h-9 min-w-0 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-bold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-45 sm:h-auto sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <QrCode className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Cetak QR</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setSimpleModal({Nama: '', Status: 'AKTIF'})}
            className="inline-flex h-9 min-w-0 items-center justify-center gap-1 rounded-lg bg-cyan-700 px-2.5 text-[11px] font-bold whitespace-nowrap text-white hover:bg-cyan-800 sm:h-auto sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Tambah</span>
          </button>
        </div>
      </div>
      {/* Mobile cards + bottom sheet action drawer */}
      <div className="mt-3 space-y-2 md:hidden">
        {simpleList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
            Belum ada data {mode}.
          </div>
        ) : (
          simpleList.map((item) => {
            const isInactive = String(item.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
            const locCode = isRakMode ? formatLocationCode(item.Nama, item.ID) : '';
            const skuCount = isRakMode ? rackSkuCounts[String(item.ID)] || 0 : 0;
            return (
              <div
                key={`m-${String(item.ID)}`}
                onClick={() =>
                  setSimpleActionItem({
                    ID: item.ID,
                    Nama: item.Nama,
                    Status: item.Status || 'AKTIF',
                  })
                }
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/40 px-3 py-2.5 active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/30 dark:active:bg-slate-800/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                      {item.Nama}
                    </div>
                    {isRakMode && (
                      <span className="rounded border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200">
                        {locCode}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[11px] font-semibold ${
                        isInactive
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {item.Status || 'AKTIF'}
                    </span>
                    {isRakMode && (
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                        {skuCount} SKU
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Aksi untuk ${item.Nama}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSimpleActionItem({
                      ID: item.ID,
                      Nama: item.Nama,
                      Status: item.Status || 'AKTIF',
                    });
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <span>Aksi</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop table */}
      <div className="mt-3 hidden overflow-x-auto sm:mt-4 md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="py-2 pr-3 font-semibold sm:py-2.5">Nama</th>
              {isRakMode && (
                <>
                  <th className="py-2 pr-3 font-semibold sm:py-2.5">ID Lokasi</th>
                  <th className="py-2 pr-3 text-right font-semibold sm:py-2.5">SKU Aktif</th>
                </>
              )}
              <th className="py-2 pr-3 font-semibold sm:py-2.5">Status</th>
              <th className="py-2 text-right font-semibold sm:py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {simpleList.length === 0 ? (
              <tr>
                <td colSpan={isRakMode ? 5 : 3} className="py-8 text-center text-slate-500">
                  Belum ada data {mode}.
                </td>
              </tr>
            ) : (
              simpleList.map((item) => {
                const isInactive = String(item.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
                const locCode = isRakMode ? formatLocationCode(item.Nama, item.ID) : '';
                const skuCount = isRakMode ? rackSkuCounts[String(item.ID)] || 0 : 0;
                return (
                  <tr key={String(item.ID)}>
                    <td className="py-2 pr-3 font-semibold text-slate-900 sm:py-2.5 dark:text-slate-100">
                      {item.Nama}
                    </td>
                    {isRakMode && (
                      <>
                        <td className="py-2 pr-3 sm:py-2.5">
                          <span className="inline-flex rounded-md border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200">
                            {locCode}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono font-semibold text-slate-700 tabular-nums sm:py-2.5 dark:text-slate-300">
                          {skuCount}
                        </td>
                      </>
                    )}
                    <td className="py-2 pr-3 sm:py-2.5">
                      <span
                        className={`text-[11px] font-bold sm:text-xs ${
                          isInactive
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.Status || 'AKTIF'}
                      </span>
                    </td>
                    <td className="py-2 text-right sm:py-2.5">
                      <div className="inline-flex gap-1">
                        {isRakMode && (
                          <>
                            <button
                              type="button"
                              title="Lihat stok, batch & ED real-time"
                              aria-label={`Lihat stok real-time ${item.Nama}`}
                              onClick={() => setLocationDetailRack(item)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-200 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100 sm:h-auto sm:w-auto sm:p-1.5 dark:border-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-200"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Cetak label QR ID Lokasi"
                              aria-label={`Cetak QR ${item.Nama}`}
                              onClick={() =>
                                setLocationPrintModal({
                                  open: true,
                                  initialIds: [String(item.ID)],
                                })
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 sm:h-auto sm:w-auto sm:p-1.5 dark:border-slate-700 dark:text-slate-300"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          aria-label={`Edit ${item.Nama}`}
                          onClick={() =>
                            setSimpleModal({
                              ID: item.ID,
                              Nama: item.Nama,
                              Status: item.Status || 'AKTIF',
                            })
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 sm:h-auto sm:w-auto sm:p-1.5 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Ubah status ${item.Nama}`}
                          onClick={() =>
                            void toggleSimpleStatus(mode, item.ID, item.Nama, item.Status)
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 sm:h-auto sm:w-auto sm:p-1.5 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom sheet action drawer for simple master rows on mobile */}
      <AnimatedDataSheet data={simpleActionItem}>
        {(item, anim) => {
          const isInactive = String(item.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
          const locCode = isRakMode ? formatLocationCode(item.Nama, item.ID) : '';
          return (
            <div
              onClick={() => setSimpleActionItem(null)}
              className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
              role="dialog"
              aria-modal="true"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`${anim.panelClass} w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
                <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Master {mode}
                    </div>
                    <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {item.Nama}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      {isRakMode && (
                        <span className="rounded border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200">
                          {locCode}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-semibold ${
                          isInactive
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        Status: {item.Status || 'AKTIF'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSimpleActionItem(null)}
                    aria-label="Tutup aksi"
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="space-y-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  {isRakMode && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setSimpleActionItem(null);
                          setLocationDetailRack(item);
                        }}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 text-xs font-bold text-white hover:bg-cyan-800"
                      >
                        <Eye className="h-4 w-4" />
                        <span>Lihat Stok &amp; Batch Real-Time</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSimpleActionItem(null);
                          setLocationPrintModal({
                            open: true,
                            initialIds: [String(item.ID)],
                          });
                        }}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-300 bg-cyan-50 px-4 text-xs font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200"
                      >
                        <QrCode className="h-4 w-4" />
                        <span>Cetak Label QR Lokasi</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSimpleActionItem(null);
                      setSimpleModal({
                        ID: item.ID,
                        Nama: item.Nama,
                        Status: item.Status || 'AKTIF',
                      });
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold ${
                      isRakMode
                        ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                        : 'bg-cyan-700 text-white hover:bg-cyan-800'
                    }`}
                  >
                    <Edit3 className="h-4 w-4" />
                    <span>Edit {mode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimpleActionItem(null);
                      void toggleSimpleStatus(mode, item.ID, item.Nama, item.Status);
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-bold ${
                      isInactive
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    <Power className="h-4 w-4" />
                    <span>{isInactive ? 'Aktifkan' : 'Nonaktifkan'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimpleActionItem(null)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          );
        }}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={simpleModal}>
        {(simpleModal, anim) => (
        <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4`}>
          <form
            onSubmit={handleSaveSimple}
            className={`${anim.panelClass} w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
          >
            <h3 className="text-sm font-bold capitalize">
              {simpleModal.ID ? `Edit ${mode}` : `Tambah ${mode}`}
            </h3>
            <div className="mt-3 space-y-3">
              <input
                type="text"
                required
                value={simpleModal.Nama}
                onChange={(e) => setSimpleModal({...simpleModal, Nama: e.target.value})}
                placeholder={`Nama ${mode}`}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs sm:py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                value={simpleModal.Status}
                onChange={(e) => setSimpleModal({...simpleModal, Status: e.target.value})}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs sm:py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="AKTIF">AKTIF</option>
                <option value="NONAKTIF">NONAKTIF</option>
              </select>
            </div>
            <div className="mt-4 flex gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setSimpleModal(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
        )}
      </AnimatedDataSheet>

      {isRakMode && locationPrintModal.open && (
        <Suspense fallback={null}>
          <LocationQrLabelPrintModal
            open={locationPrintModal.open}
            racks={data?.master?.rak || []}
            initialSelectedIds={locationPrintModal.initialIds}
            skuCountByRackId={rackSkuCounts}
            onClose={() => setLocationPrintModal({open: false})}
          />
        </Suspense>
      )}

      {isRakMode && locationScannerOpen && (
        <Suspense fallback={null}>
          <LocationQrScannerModal
            open={locationScannerOpen}
            onDetected={handleLocationQrDetected}
            onClose={() => setLocationScannerOpen(false)}
          />
        </Suspense>
      )}

      {isRakMode && (
        <Suspense fallback={null}>
          <LocationDetailModal
            rack={locationDetailRack}
            onClose={() => setLocationDetailRack(null)}
            onPrintQr={(rack) => {
              setLocationDetailRack(null);
              setLocationPrintModal({open: true, initialIds: [String(rack.ID)]});
            }}
          />
        </Suspense>
      )}
    </section>
    </div>
  );
};
