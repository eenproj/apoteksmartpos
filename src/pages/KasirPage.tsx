import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Bluetooth,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FlaskConical,
  Keyboard,
  LayoutGrid,
  ListFilter,
  Minus,
  MoreVertical,
  PauseCircle,
  Plus,
  Printer,
  RefreshCw,
  ScanBarcode,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  Usb,
  Wallet,
  X,
} from 'lucide-react';
import {
  KasirCameraModal,
  type CameraScanHistoryEntry,
} from '../components/kasir/KasirCameraModal';
import {KasirCashPaymentModal} from '../components/kasir/KasirCashPaymentModal';
import {
  DEFAULT_SIGNA_PRESETS,
  KasirEtiketPrintModal,
  inferEtiketType,
  loadRememberedDrugSigna,
} from '../components/kasir/KasirEtiketPrintModal';
import {
  KasirExpiredRecoveryModal,
  type ExpiredCartIssue,
} from '../components/kasir/KasirExpiredRecoveryModal';
import {KasirHoldCartsModal} from '../components/kasir/KasirHoldCartsModal';
import {KasirRacikanModal} from '../components/kasir/KasirRacikanModal';
import {
  KasirRecentSalesSection,
  buildRecentSaleReceipt,
  type RecentSaleGroup,
} from '../components/kasir/KasirRecentSalesSection';
import {KasirShiftModal} from '../components/kasir/KasirShiftModal';
import {KasirShortcutsHelpModal} from '../components/kasir/KasirShortcutsHelpModal';
import {ReceiptPreviewModal} from '../components/ReceiptPreviewModal';
import {AnimatedDataSheet, AnimatedSheet} from '../components/AnimatedSheet';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {isSafeNetworkOfflineError} from '../services/offlineQueue';
import {calculateCartTotals} from '../services/kasirCalculations';
import {
  createBarcodeDetector,
  detectBarcodeFromImageFile,
  listVideoInputDevices,
  openCameraMediaStream,
  type CameraDeviceOption,
  type CameraZoomRange,
  type UnifiedBarcodeDetector,
} from '../services/barcodeScanner';
import {
  buildFefoBatchMap,
  deductFefoBatchesLocally,
  loadKasirSnapshot,
  mergeProductBatchesIntoMap,
  prefetchInventoryBatches,
  prefetchTargetedProductBatches,
  saveKasirSnapshot,
  buildKasirLocalIndex,
  buildKasirRevisionToken,
  buildKasirScope,
  type KasirBatchMeta,
} from '../services/kasirSearchIndex';
import {formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {
  CartItem,
  CashierShiftRecord,
  EtiketLabelType,
  HeldKasirCart,
  Product,
  SaleReceipt,
  StockBatch,
} from '../types/apotek';

const MULTI_SCAN_STORAGE_KEY = 'apotek_kasir_multiscan_v1';
const COMPACT_MODE_STORAGE_KEY = 'apotek_kasir_compact_v1';
const AUTO_ETIKET_STORAGE_KEY = 'apotek_kasir_auto_etiket_v1';
const MULTI_SCAN_COOLDOWN_MS = 1600;

interface BarcodeLookupResult {
  ok: boolean;
  code: string;
  productName?: string;
  message: string;
}

function getCartLineKey(item: CartItem): string {
  return item.cartLineId || item.ProdukID;
}

function playScanBeep(ok: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'triangle';
    osc.frequency.value = ok ? 1320 : 320;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (ok ? 0.09 : 0.14));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (ok ? 0.1 : 0.15));
  } catch {
    // Ignore audio restrictions
  }
}

function parseExpiredCartIssue(error: unknown): ExpiredCartIssue[] | null {
  const raw = String(error instanceof Error ? error.message : error || '');
  const marker = 'EXPIRED_CART_ITEMS::';
  const at = raw.indexOf(marker);
  if (at < 0) return null;
  try {
    const parsed = JSON.parse(raw.slice(at + marker.length));
    return Array.isArray(parsed)
      ? parsed.filter((x): x is ExpiredCartIssue => Boolean(x && x.ProdukID != null))
      : null;
  } catch {
    return null;
  }
}

export const KasirPage: React.FC = () => {
  const {
    user,
    data,
    profile,
    cart,
    setCart,
    isOnline,
    hasFeature,
    showToast,
    askConfirm,
    enqueueOfflineSale,
    refreshBootstrap,
    applyLocalSaleUpdate,
    receiptPrefs,
    saveReceiptPrefs,
    printerState,
    connectThermalPrinter,
    disconnectThermalPrinter,
    printReceiptThermal,
    setActivePage,
  } = useApotek();

  const role = String(user?.role || '').toUpperCase();
  const isOwner = Boolean(user?.isLicenseOwner);
  const isGudangViewOnly = role !== 'ADMIN' && !hasFeature('kasir');
  const canShowRecentActions = isOwner || hasFeature('kasirRecentActions');
  const canEditDiscountTax = isOwner || hasFeature('kasirDiskonManual');
  const canRacikan = isOwner || hasFeature('kasirRacikan');
  const canHoldCart = isOwner || hasFeature('kasirHoldCart');
  const canShift = isOwner || hasFeature('kasirShift');
  const canEtiket = isOwner || hasFeature('kasirEtiket');

  const draftKey = useMemo(
    () =>
      `apotek_kasir_draft_v1_${String(user?.tenantCode || 'DEFAULT')}_${String(
        user?.username || user?.email || 'GUEST',
      )}`,
    [user],
  );
  const heldKey = useMemo(
    () =>
      `apotek_kasir_held_v1_${String(user?.tenantCode || 'DEFAULT')}_${String(
        user?.username || user?.email || 'GUEST',
      )}`,
    [user],
  );
  const shiftLocalKey = useMemo(
    () =>
      `apotek_kasir_shift_active_v1_${String(user?.tenantCode || 'DEFAULT')}_${String(
        user?.username || user?.email || 'GUEST',
      )}`,
    [user],
  );

  const [compactMode, setCompactMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(COMPACT_MODE_STORAGE_KEY);
      if (saved !== null) return saved === 'true';
      return typeof window !== 'undefined' && window.innerWidth >= 640 && window.innerWidth < 1280;
    } catch {
      return false;
    }
  });
  const [autoEtiket, setAutoEtiket] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_ETIKET_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [catPickerQuery, setCatPickerQuery] = useState('');
  const catChipRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [searchCursor, setSearchCursor] = useState(0);
  const [lookupBusy, setLookupBusy] = useState(false);

  const selectCategory = useCallback((key: string, scrollChip = false) => {
    setSelectedCategory(key);
    setSearchCursor(0);
    setCatPickerOpen(false);
    setCatPickerQuery('');
    if (scrollChip) {
      window.requestAnimationFrame(() => {
        const chipEl = catChipRefs.current.get(key);
        chipEl?.scrollIntoView({inline: 'center', block: 'nearest', behavior: 'smooth'});
      });
    }
  }, []);

  const [tanggal, setTanggal] = useState(todayInputDate());
  const [noStruk, setNoStruk] = useState('');
  const [customer, setCustomer] = useState('Umum');
  const [jenisTransaksi, setJenisTransaksi] = useState<'Tanpa Resep' | 'Resep'>('Tanpa Resep');
  const [noResep, setNoResep] = useState('');
  const [metodePembayaran, setMetodePembayaran] = useState<'Cash' | 'QRIS' | 'Transfer' | 'Debit'>(
    'Cash',
  );
  const [discountPercent, setDiscountPercent] = useState<number>(
    Number(data?.settings?.defaultDiscount || 0),
  );
  const [taxPercent, setTaxPercent] = useState<number>(
    Number(data?.settings?.taxPercent || 0),
  );
  const [draftRestored, setDraftRestored] = useState(false);

  const [heldCarts, setHeldCarts] = useState<HeldKasirCart[]>([]);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [racikanOpen, setRacikanOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toolbarMenuOpen, setToolbarMenuOpen] = useState(false);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [activeShift, setActiveShift] = useState<CashierShiftRecord | null>(() => {
    try {
      const raw = localStorage.getItem(shiftLocalKey);
      return raw ? (JSON.parse(raw) as CashierShiftRecord) : null;
    } catch {
      return null;
    }
  });

  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashReceived, setCashReceived] = useState<string>('');
  const [postingSale, setPostingSale] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<SaleReceipt | null>(null);
  const [etiketReceipt, setEtiketReceipt] = useState<SaleReceipt | null>(null);
  const [etiketAutoTriggered, setEtiketAutoTriggered] = useState(false);
  const [lastCompletedReceipt, setLastCompletedReceipt] = useState<SaleReceipt | null>(null);
  const [editingSignaLineId, setEditingSignaLineId] = useState<string | null>(null);

  const [recentGroups, setRecentGroups] = useState<RecentSaleGroup[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentExpanded, setRecentExpanded] = useState(false);
  const [detailGroup, setDetailGroup] = useState<RecentSaleGroup | null>(null);
  const [expiredIssues, setExpiredIssues] = useState<ExpiredCartIssue[]>([]);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [multiScanMode, setMultiScanMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(MULTI_SCAN_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [scanPaused, setScanPaused] = useState(false);
  const [detectorSupported, setDetectorSupported] = useState(true);
  const [scannerEngine, setScannerEngine] = useState<'native' | 'wasm' | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [cameraDevices, setCameraDevices] = useState<CameraDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [zoomRange, setZoomRange] = useState<CameraZoomRange | null>(null);
  const [zoomValue, setZoomValue] = useState(1);
  const [photoScanning, setPhotoScanning] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [modalBarcodeInput, setModalBarcodeInput] = useState('');
  const [scanHistory, setScanHistory] = useState<CameraScanHistoryEntry[]>([]);
  const [lastScanFeedback, setLastScanFeedback] = useState<CameraScanHistoryEntry | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<UnifiedBarcodeDetector | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const toolbarMenuRef = useRef<HTMLDivElement | null>(null);
  const noResepRef = useRef<HTMLInputElement | null>(null);
  const cartSectionRef = useRef<HTMLElement | null>(null);
  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;

  const cameraOpenRef = useRef(cameraOpen);
  cameraOpenRef.current = cameraOpen;
  const multiScanRef = useRef(multiScanMode);
  multiScanRef.current = multiScanMode;
  const scanPausedRef = useRef(scanPaused);
  scanPausedRef.current = scanPaused;
  const scanBusyRef = useRef(false);
  const scanRafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{code: string; at: number}>({code: '', at: 0});

  useEffect(() => {
    try {
      localStorage.setItem(MULTI_SCAN_STORAGE_KEY, String(multiScanMode));
    } catch {
      // Ignore storage errors
    }
  }, [multiScanMode]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPACT_MODE_STORAGE_KEY, String(compactMode));
    } catch {
      // Ignore storage errors
    }
  }, [compactMode]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_ETIKET_STORAGE_KEY, String(autoEtiket));
    } catch {
      // Ignore storage errors
    }
  }, [autoEtiket]);

  const persistActiveShift = useCallback(
    (shift: CashierShiftRecord | null) => {
      setActiveShift(shift);
      try {
        if (shift) localStorage.setItem(shiftLocalKey, JSON.stringify(shift));
        else localStorage.removeItem(shiftLocalKey);
      } catch {
        // Ignore storage errors
      }
    },
    [shiftLocalKey],
  );

  const refreshActiveShift = useCallback(
    async (silent = true) => {
      if (isGudangViewOnly || !canShift || !isOnline) return;
      try {
        const res = await apotekApi.callFresh<{ok?: boolean; shift?: CashierShiftRecord | null}>(
          'getActiveCashierShift',
        );
        persistActiveShift(res?.shift || null);
      } catch {
        if (!silent) showToast('Gagal memuat status shift kasir.', 'warning');
      }
    },
    [isGudangViewOnly, canShift, isOnline, persistActiveShift, showToast],
  );

  useEffect(() => {
    void refreshActiveShift(true);
  }, [refreshActiveShift]);

  useEffect(() => {
    if (!canHoldCart || isGudangViewOnly) {
      setHeldCarts([]);
      return;
    }
    try {
      const raw = localStorage.getItem(heldKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setHeldCarts(Array.isArray(parsed) ? parsed : []);
    } catch {
      setHeldCarts([]);
    }
  }, [canHoldCart, heldKey, isGudangViewOnly]);

  const persistHeldCarts = useCallback(
    (next: HeldKasirCart[]) => {
      setHeldCarts(next);
      try {
        localStorage.setItem(heldKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
    },
    [heldKey],
  );

  // Restore saved Kasir draft once per session/user
  useEffect(() => {
    if (isGudangViewOnly || draftRestored) return;
    setDraftRestored(true);
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        cart?: CartItem[];
        tanggal?: string;
        noStruk?: string;
        customer?: string;
        jenisTransaksi?: 'Tanpa Resep' | 'Resep';
        noResep?: string;
        metodePembayaran?: 'Cash' | 'QRIS' | 'Transfer' | 'Debit';
        discountPercent?: number;
        taxPercent?: number;
      };
      if (Array.isArray(parsed.cart) && parsed.cart.length > 0 && cart.length === 0) {
        setCart(parsed.cart);
      }
      if (parsed.tanggal) setTanggal(parsed.tanggal);
      if (parsed.noStruk) setNoStruk(parsed.noStruk);
      if (parsed.customer) setCustomer(parsed.customer);
      if (parsed.jenisTransaksi) setJenisTransaksi(parsed.jenisTransaksi);
      if (parsed.noResep) setNoResep(parsed.noResep);
      if (parsed.metodePembayaran) setMetodePembayaran(parsed.metodePembayaran);
      if (canEditDiscountTax && typeof parsed.discountPercent === 'number') {
        setDiscountPercent(parsed.discountPercent);
      }
      if (canEditDiscountTax && typeof parsed.taxPercent === 'number') {
        setTaxPercent(parsed.taxPercent);
      }
    } catch {
      // Ignore corrupt draft
    }
  }, [draftKey, draftRestored, isGudangViewOnly, canEditDiscountTax, cart.length, setCart]);

  useEffect(() => {
    if (canEditDiscountTax) return;
    setDiscountPercent(Number(data?.settings?.defaultDiscount || 0));
    setTaxPercent(Number(data?.settings?.taxPercent || 0));
  }, [canEditDiscountTax, data?.settings?.defaultDiscount, data?.settings?.taxPercent]);

  // Persist Kasir draft
  useEffect(() => {
    if (isGudangViewOnly || !draftRestored) return;
    const timer = window.setTimeout(() => {
      try {
        if (!cart.length && !noResep && customer === 'Umum' && !noStruk) {
          localStorage.removeItem(draftKey);
          return;
        }
        localStorage.setItem(
          draftKey,
          JSON.stringify({
            cart,
            tanggal,
            noStruk,
            customer,
            jenisTransaksi,
            noResep,
            metodePembayaran,
            discountPercent,
            taxPercent,
          }),
        );
      } catch {
        // Ignore storage quota issues
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    isGudangViewOnly,
    draftRestored,
    draftKey,
    cart,
    tanggal,
    noStruk,
    customer,
    jenisTransaksi,
    noResep,
    metodePembayaran,
    discountPercent,
    taxPercent,
  ]);

  const kasirScope = useMemo(() => buildKasirScope(user || data?.user), [user, data?.user]);
  const kasirRevToken = useMemo(
    () => buildKasirRevisionToken(data?.dataRevision),
    [data?.dataRevision],
  );
  const initialSnapshot = useMemo(() => loadKasirSnapshot(kasirScope), [kasirScope]);

  const rawProducts = useMemo(() => {
    const live = data?.master?.produk;
    if (Array.isArray(live) && live.length > 0) return live;
    return initialSnapshot?.products || [];
  }, [data?.master?.produk, initialSnapshot?.products]);

  const activeProducts = useMemo(
    () =>
      rawProducts
        .filter((p) => String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF')
        .sort((a, b) =>
          String(a.NamaProduk || '').localeCompare(String(b.NamaProduk || ''), 'id', {
            sensitivity: 'base',
            numeric: true,
          }),
        ),
    [rawProducts],
  );

  const [fefoBatches, setFefoBatches] = useState<StockBatch[]>(() => initialSnapshot?.batches || []);
  const [fefoBatchMap, setFefoBatchMap] = useState<Map<string, KasirBatchMeta>>(() =>
    initialSnapshot?.batches?.length ? buildFefoBatchMap(initialSnapshot.batches) : new Map(),
  );
  const [inventoryPrefetched, setInventoryPrefetched] = useState(false);

  const fefoBatchMapRef = useRef(fefoBatchMap);
  fefoBatchMapRef.current = fefoBatchMap;

  // Background batch pre-fetching (full active FEFO inventory) so search & checkout stay < 3s
  useEffect(() => {
    if (isGudangViewOnly || !isOnline || !kasirScope) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void prefetchInventoryBatches(kasirScope, kasirRevToken)
        .then((batches) => {
          if (cancelled) return;
          setFefoBatches(batches);
          setFefoBatchMap(buildFefoBatchMap(batches));
          setInventoryPrefetched(true);
        })
        .catch(() => {
          // Keep existing snapshot/targeted batch cache on transient failure
        });
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isGudangViewOnly, isOnline, kasirScope, kasirRevToken]);

  // Persist lightweight local product + batch snapshot for 0ms index hydration on next visit
  useEffect(() => {
    if (isGudangViewOnly || !kasirScope || !activeProducts.length) return;
    const timer = window.setTimeout(() => {
      saveKasirSnapshot(kasirScope, {
        products: activeProducts,
        batches: fefoBatches,
        dataRevision: data?.dataRevision,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [isGudangViewOnly, kasirScope, activeProducts, fefoBatches, data?.dataRevision]);

  const kategoriNameById = useMemo(() => {
    const map = new Map<string, string>();
    const list = data?.master?.kategori || [];
    for (const item of list) {
      if (item && item.ID != null && item.Nama) {
        map.set(String(item.ID).trim(), String(item.Nama).trim());
      }
    }
    return map;
  }, [data?.master?.kategori]);

  const getProductCategoryLabel = useCallback(
    (p: Product): string => {
      const fromName = String(p.KategoriNama || '').trim();
      if (fromName) return fromName;
      if (p.KategoriID != null && String(p.KategoriID).trim()) {
        return kategoriNameById.get(String(p.KategoriID).trim()) || '';
      }
      return '';
    },
    [kategoriNameById],
  );

  const categoryTabs = useMemo(() => {
    const bucket = new Map<string, {key: string; label: string; count: number}>();
    for (const p of activeProducts) {
      const label = getProductCategoryLabel(p);
      if (!label) continue;
      const key = label.toLowerCase();
      const existing = bucket.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        bucket.set(key, {key, label, count: 1});
      }
    }
    const sorted = Array.from(bucket.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'id', {sensitivity: 'base', numeric: true}),
    );
    return [{key: 'ALL', label: 'Semua', count: activeProducts.length}, ...sorted];
  }, [activeProducts, getProductCategoryLabel]);

  useEffect(() => {
    if (
      selectedCategory !== 'ALL' &&
      !categoryTabs.some((tab) => tab.key === selectedCategory)
    ) {
      setSelectedCategory('ALL');
    }
  }, [categoryTabs, selectedCategory]);

  const categoryProducts = useMemo(() => {
    if (selectedCategory === 'ALL') return activeProducts;
    return activeProducts.filter(
      (p) => getProductCategoryLabel(p).toLowerCase() === selectedCategory,
    );
  }, [activeProducts, getProductCategoryLabel, selectedCategory]);

  const localIndex = useMemo(
    () => buildKasirLocalIndex(activeProducts, fefoBatchMap),
    [activeProducts, fefoBatchMap],
  );

  const catalogIndex = useMemo(
    () =>
      selectedCategory === 'ALL'
        ? localIndex
        : buildKasirLocalIndex(categoryProducts, fefoBatchMap),
    [selectedCategory, localIndex, categoryProducts, fefoBatchMap],
  );

  const filteredCatalog = useMemo(
    () => catalogIndex.search(searchTerm, 40),
    [catalogIndex, searchTerm],
  );

  // Targeted micro batch pre-fetch for visible search items before full inventory arrives
  useEffect(() => {
    if (isGudangViewOnly || !isOnline || inventoryPrefetched || !filteredCatalog.length) return;
    const missingIds = filteredCatalog
      .slice(0, 6)
      .map((p) => String(p.ID))
      .filter((pid) => !fefoBatchMapRef.current.has(pid));
    if (!missingIds.length) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void prefetchTargetedProductBatches(missingIds, kasirRevToken).then((updates) => {
        if (cancelled || !updates.length) return;
        setFefoBatchMap((prev) => mergeProductBatchesIntoMap(prev, updates));
      });
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isGudangViewOnly, isOnline, inventoryPrefetched, filteredCatalog, kasirRevToken]);

  useEffect(() => {
    setSearchCursor(0);
  }, [searchTerm, filteredCatalog.length]);

  const cartQtyById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.ProdukID, (map.get(item.ProdukID) || 0) + Number(item.Qty || 0));
    }
    return map;
  }, [cart]);

  const totals = useMemo(() => {
    const calc = calculateCartTotals(cart, discountPercent, taxPercent);
    return {
      subtotal: calc.subtotal,
      biayaRacikTotal: calc.biayaRacikTotal,
      discount: calc.discount,
      tax: calc.tax,
      total: calc.total,
    };
  }, [cart, discountPercent, taxPercent]);

  const allProductsMapRef = useRef<Map<string, Product>>(new Map());
  useEffect(() => {
    allProductsMapRef.current = new Map(rawProducts.map((p) => [String(p.ID), p]));
  }, [rawProducts]);

  const loadRecent = useCallback(
    async (forceFresh = false) => {
      if (!isOnline) return;
      setRecentLoading(true);
      try {
        const rows = forceFresh
          ? await apotekApi.callFresh<Array<Record<string, unknown>>>(
              'getKasirRecentTransactions',
              10,
            )
          : await apotekApi.call<Array<Record<string, unknown>>>(
              'getKasirRecentTransactions',
              10,
            );
        const groups = new Map<string, RecentSaleGroup>();
        const allProducts = allProductsMapRef.current;
        (Array.isArray(rows) ? rows : [])
          .filter((x) => String(x.Status || 'POSTED').toUpperCase() === 'POSTED')
          .forEach((x) => {
            const key = String(x.NoStruk || x.ID || '');
            if (!key) return;
            if (!groups.has(key)) {
              groups.set(key, {
                NoStruk: String(x.NoStruk || key),
                Tanggal: String(x.Tanggal || ''),
                Customer: String(x.Customer || 'Umum'),
                MetodePembayaran: String(x.MetodePembayaran || 'Cash'),
                JenisTransaksi: String(x.JenisTransaksi || 'Tanpa Resep'),
                NoResep: String(x.NoResep || ''),
                items: [],
              });
            }
            const prod = allProducts.get(String(x.ProdukID || ''));
            groups.get(key)!.items.push({
              ...x,
              NamaProduk: prod?.NamaProduk || x.NamaProduk || x.ProdukID || 'Produk',
            });
          });
        setRecentGroups(Array.from(groups.values()).slice(0, 10));
      } catch {
        // Non-blocking recent list
      } finally {
        setRecentLoading(false);
      }
    },
    [isOnline],
  );

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const addProductToCart = useCallback(
    async (rawProduct: Product): Promise<{added: boolean; message: string}> => {
      let prod = rawProduct;
      const initialPid = String(prod.ID);
      let batchMeta = fefoBatchMapRef.current.get(initialPid);

      if ((prod.Stok === undefined || prod.Stok === null) && !batchMeta && isOnline) {
        try {
          const detail = await apotekApi.call<Product>('getProductDetail', initialPid);
          if (detail) prod = {...prod, ...detail};
        } catch {
          // Keep cached product info
        }
      }

      const pid = String(prod.ID);
      batchMeta = fefoBatchMapRef.current.get(pid);

      // Fire non-blocking targeted batch pre-fetch for this product if not yet in FEFO map
      if (!batchMeta && isOnline) {
        void prefetchTargetedProductBatches([pid], kasirRevToken).then((updates) => {
          if (updates.length) {
            setFefoBatchMap((prev) => mergeProductBatchesIntoMap(prev, updates));
          }
        });
      }

      if (batchMeta && batchMeta.usableQty <= 0 && batchMeta.expiredQty > 0) {
        const msg = `${prod.NamaProduk} hanya memiliki ${batchMeta.expiredQty} unit pada batch kedaluwarsa dan tidak dapat dijual.`;
        showToast(msg, 'warning');
        return {added: false, message: msg};
      }

      const stok = batchMeta ? batchMeta.usableQty : Number(prod.Stok ?? 0);
      const jenisObat = String(prod.JenisObat || 'Bebas');
      const totalAlreadyQty = cartRef.current
        .filter((item) => item.ProdukID === pid)
        .reduce((n, item) => n + Number(item.Qty || 0), 0);
      const requestedQty = totalAlreadyQty + 1;

      if (isOnline && stok > 0 && requestedQty > stok) {
        const msg = `Stok layak jual ${prod.NamaProduk} hanya tersedia ${stok} unit.`;
        showToast(msg, 'warning');
        return {added: false, message: msg};
      }

      if (jenisObat.toLowerCase() === 'keras' && jenisTransaksi !== 'Resep') {
        setJenisTransaksi('Resep');
        showToast(
          `${prod.NamaProduk} termasuk Obat Keras. Jenis transaksi otomatis diubah menjadi Resep Dokter — lengkapi Nomor Resep.`,
          'warning',
        );
        if (!cameraOpenRef.current) {
          window.setTimeout(() => noResepRef.current?.focus(), 60);
        }
      }

      let blockedByStock = false;
      setCart((prev) => {
        const idx = prev.findIndex((item) => !item.racikanGroupId && item.ProdukID === pid);
        const totalInCart = prev
          .filter((item) => item.ProdukID === pid)
          .reduce((n, item) => n + Number(item.Qty || 0), 0);
        if (isOnline && stok > 0 && totalInCart + 1 > stok) {
          blockedByStock = true;
          return prev;
        }
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = {...next[idx], Qty: next[idx].Qty + 1, StokTersedia: stok};
          return next;
        }
        const remembered = loadRememberedDrugSigna()[prod.NamaProduk.trim().toLowerCase()];
        const defaultLabelType: EtiketLabelType = inferEtiketType(
          prod.NamaProduk,
          remembered?.labelType,
        );
        const entry: CartItem = {
          cartLineId: pid,
          ProdukID: pid,
          kode: prod.KodeProduk,
          barcode: prod.Barcode,
          nama: prod.NamaProduk,
          satuan: prod.Satuan,
          SatuanID: prod.SatuanID,
          JenisObat: jenisObat,
          HargaJual: Number(prod.HargaJual || 0),
          SifatHarga: prod.SifatHarga,
          Qty: 1,
          StokTersedia: stok,
          _serverPriceAtAdd: Number(prod.HargaJual || 0),
          signa: remembered?.signa || '',
          labelType: defaultLabelType,
        };
        return [...prev, entry];
      });

      if (blockedByStock) {
        const msg = `Stok layak jual ${prod.NamaProduk} hanya tersedia ${stok} unit.`;
        showToast(msg, 'warning');
        return {added: false, message: msg};
      }
      return {added: true, message: `${prod.NamaProduk} ditambahkan ke keranjang.`};
    },
    [isOnline, jenisTransaksi, kasirRevToken, setCart, showToast],
  );

  const handleBarcodeLookup = useCallback(
    async (
      rawCode: string,
      options?: {skipFocusInput?: boolean},
    ): Promise<BarcodeLookupResult> => {
      const code = rawCode.trim();
      if (!code) {
        return {ok: false, code: '', message: 'Barcode kosong.'};
      }
      // O(1) lookup against prebuilt local barcode & code index
      const localHit = localIndex.findByBarcodeOrCode(code);
      if (localHit) {
        const addRes = await addProductToCart(localHit.product);
        if (addRes.added) {
          showToast(addRes.message);
        }
        if (!options?.skipFocusInput && !cameraOpenRef.current) {
          searchRef.current?.focus();
        }
        return {
          ok: addRes.added,
          code,
          productName: localHit.product.NamaProduk,
          message: addRes.message,
        };
      }

      if (!isOnline) {
        const msg = `Barcode "${code}" tidak ditemukan di indeks lokal.`;
        showToast(msg, 'warning');
        return {ok: false, code, message: msg};
      }

      const rawParts = code.includes('|') ? code.split('|').map((s) => s.trim()) : null;
      const lookupCode = rawParts && rawParts[0] ? rawParts[0] : code;

      setLookupBusy(true);
      try {
        const res = await apotekApi.call<{ok?: boolean; found?: boolean; product?: Product}>(
          'getBarcodeProductFast',
          lookupCode,
        );
        if (res?.found && res.product) {
          const addRes = await addProductToCart(res.product);
          if (addRes.added) {
            showToast(addRes.message);
          }
          return {
            ok: addRes.added,
            code,
            productName: res.product.NamaProduk,
            message: addRes.message,
          };
        }
        const notFoundMsg = `Produk dengan barcode "${code}" tidak ditemukan.`;
        showToast(notFoundMsg, 'warning');
        return {ok: false, code, message: notFoundMsg};
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Gagal mencari barcode.';
        showToast(errMsg, 'error');
        return {ok: false, code, message: errMsg};
      } finally {
        setLookupBusy(false);
        if (!options?.skipFocusInput && !cameraOpenRef.current) {
          searchRef.current?.focus();
        }
      }
    },
    [addProductToCart, isOnline, localIndex, showToast],
  );

  const handleBarcodeLookupRef = useRef(handleBarcodeLookup);
  handleBarcodeLookupRef.current = handleBarcodeLookup;

  const stopCameraStreamOnly = useCallback(() => {
    if (scanRafRef.current !== null) {
      window.cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
    setZoomRange(null);
    setZoomValue(1);
  }, []);

  const stopCamera = useCallback(() => {
    stopCameraStreamOnly();
    scanBusyRef.current = false;
    setScanPaused(false);
    setCameraError('');
    setScannerEngine(null);
    setPhotoScanning(false);
    setCameraOpen(false);
  }, [stopCameraStreamOnly]);

  const recordScannerFeedback = useCallback((res: BarcodeLookupResult) => {
    const entry: CameraScanHistoryEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: res.code,
      name: res.productName || res.code,
      ok: res.ok,
      message: res.message,
      time: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    };
    setLastScanFeedback(entry);
    setScanHistory((prev) => [entry, ...prev].slice(0, 8));
    playScanBeep(res.ok);
    try {
      navigator.vibrate?.(res.ok ? 40 : [40, 40, 40]);
    } catch {
      // Ignore vibration errors
    }
  }, []);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      showToast('Lampu flash kamera tidak didukung di perangkat ini.', 'warning');
      setTorchSupported(false);
    }
  }, [showToast, torchOn]);

  const handleZoomChange = useCallback(async (nextZoom: number) => {
    const track = streamRef.current?.getVideoTracks()[0];
    setZoomValue(nextZoom);
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{zoom: nextZoom} as MediaTrackConstraintSet],
      });
    } catch {
      // Ignore unsupported zoom constraints on specific drivers
    }
  }, []);

  const startCameraScanner = useCallback(
    async (options?: {deviceId?: string; keepHistory?: boolean}) => {
      if (!options?.keepHistory) {
        setScanHistory([]);
        setLastScanFeedback(null);
        setModalBarcodeInput('');
        lastScannedRef.current = {code: '', at: 0};
      }
      setScanPaused(false);
      setCameraError('');
      setTorchOn(false);
      setDetectorSupported(true);
      scanBusyRef.current = false;
      stopCameraStreamOnly();
      setCameraOpen(true);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Scan Foto atau input barcode manual / scanner USB.',
        );
        return;
      }

      try {
        const stream = await openCameraMediaStream({deviceId: options?.deviceId});
        if (!cameraOpenRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        const activeDeviceId = track?.getSettings?.().deviceId || options?.deviceId || '';
        if (activeDeviceId) setSelectedCameraId(activeDeviceId);

        void listVideoInputDevices().then((devices) => {
          if (cameraOpenRef.current) {
            setCameraDevices(devices);
            if (!activeDeviceId && devices.length > 0) {
              setSelectedCameraId(devices[0].deviceId);
            }
          }
        });

        try {
          const caps = track?.getCapabilities?.() as
            | {torch?: boolean; zoom?: {min?: number; max?: number; step?: number}}
            | undefined;
          setTorchSupported(Boolean(caps?.torch));
          if (
            caps?.zoom &&
            typeof caps.zoom.min === 'number' &&
            typeof caps.zoom.max === 'number' &&
            caps.zoom.max > caps.zoom.min
          ) {
            const zRange: CameraZoomRange = {
              min: caps.zoom.min,
              max: caps.zoom.max,
              step: typeof caps.zoom.step === 'number' && caps.zoom.step > 0 ? caps.zoom.step : 0.1,
            };
            const curZoom = Number((track?.getSettings?.() as {zoom?: number})?.zoom || zRange.min);
            setZoomRange(zRange);
            setZoomValue(Math.min(zRange.max, Math.max(zRange.min, curZoom)));
          } else {
            setZoomRange(null);
            setZoomValue(1);
          }
        } catch {
          setTorchSupported(false);
          setZoomRange(null);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        let detectorBundle: Awaited<ReturnType<typeof createBarcodeDetector>>;
        try {
          detectorBundle = await createBarcodeDetector([
            'ean_13',
            'ean_8',
            'code_128',
            'code_39',
            'qr_code',
            'upc_a',
            'upc_e',
            'itf',
          ]);
        } catch {
          if (!streamRef.current) return;
          setDetectorSupported(false);
          setScannerEngine(null);
          showToast(
            'Kamera aktif, tetapi pemindai otomatis gagal dimuat. Gunakan Scan Foto, input manual, atau scanner USB.',
            'warning',
          );
          return;
        }

        if (!streamRef.current || !cameraOpenRef.current) return;

        const {detector, engine} = detectorBundle;
        detectorRef.current = detector;
        setScannerEngine(engine);
        const detectIntervalMs = engine === 'wasm' ? 140 : 60;
        let lastDetectAttemptAt = 0;

        const scanFrame = async () => {
          if (!streamRef.current || !videoRef.current) return;
          const video = videoRef.current;
          const nowTick = Date.now();
          if (
            !scanPausedRef.current &&
            !scanBusyRef.current &&
            video.readyState >= 2 &&
            video.videoWidth > 0 &&
            nowTick - lastDetectAttemptAt >= detectIntervalMs
          ) {
            lastDetectAttemptAt = nowTick;
            try {
              const hits = await detector.detect(video);
              if (hits.length && hits[0].rawValue) {
                const code = hits[0].rawValue.trim();
                const now = Date.now();
                const isSameWithinCooldown =
                  code.toLowerCase() === lastScannedRef.current.code.toLowerCase() &&
                  now - lastScannedRef.current.at < MULTI_SCAN_COOLDOWN_MS;
                const isAnyTooFast = now - lastScannedRef.current.at < 450;

                if (code && !isSameWithinCooldown && !isAnyTooFast) {
                  scanBusyRef.current = true;
                  lastScannedRef.current = {code, at: now};
                  try {
                    if (!multiScanRef.current) {
                      stopCamera();
                      await handleBarcodeLookupRef.current(code);
                      return;
                    }
                    const res = await handleBarcodeLookupRef.current(code, {skipFocusInput: true});
                    recordScannerFeedback(res);
                  } finally {
                    scanBusyRef.current = false;
                  }
                }
              }
            } catch {
              // Continue scanning frames
            }
          }
          if (streamRef.current) {
            scanRafRef.current = window.requestAnimationFrame(() => void scanFrame());
          }
        };
        scanRafRef.current = window.requestAnimationFrame(() => void scanFrame());
      } catch (err) {
        stopCameraStreamOnly();
        const message =
          err instanceof Error
            ? err.message
            : 'Izin kamera ditolak. Izinkan akses kamera di browser atau gunakan Scan Foto.';
        setCameraError(message);
        showToast(message, 'error');
      }
    },
    [recordScannerFeedback, showToast, stopCamera, stopCameraStreamOnly],
  );

  const handleScanPhotoFile = useCallback(
    async (file: File) => {
      setPhotoScanning(true);
      try {
        const code = await detectBarcodeFromImageFile(file, detectorRef.current);
        if (!code) {
          const msg = 'Barcode tidak terbaca pada foto. Pastikan foto terang dan tidak blur.';
          showToast(msg, 'warning');
          recordScannerFeedback({ok: false, code: 'FOTO', message: msg});
          return;
        }
        if (!multiScanRef.current) {
          stopCamera();
          await handleBarcodeLookupRef.current(code);
          return;
        }
        const res = await handleBarcodeLookupRef.current(code, {skipFocusInput: true});
        recordScannerFeedback(res);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membaca barcode dari foto.';
        showToast(msg, 'error');
      } finally {
        setPhotoScanning(false);
      }
    },
    [recordScannerFeedback, showToast, stopCamera],
  );

  const handleModalManualScanSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const code = modalBarcodeInput.trim();
      if (!code || scanBusyRef.current) return;
      setModalBarcodeInput('');
      scanBusyRef.current = true;
      try {
        if (!multiScanMode) {
          stopCamera();
          await handleBarcodeLookupRef.current(code);
          return;
        }
        const res = await handleBarcodeLookupRef.current(code, {skipFocusInput: true});
        recordScannerFeedback(res);
      } finally {
        scanBusyRef.current = false;
      }
    },
    [modalBarcodeInput, multiScanMode, recordScannerFeedback, stopCamera],
  );

  const updateQty = (lineId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((x) => getCartLineKey(x) !== lineId));
      return;
    }
    setCart((prev) => {
      const target = prev.find((x) => getCartLineKey(x) === lineId);
      if (!target) return prev;
      const otherSameProdQty = prev
        .filter((x) => x.ProdukID === target.ProdukID && getCartLineKey(x) !== lineId)
        .reduce((n, x) => n + Number(x.Qty || 0), 0);
      const maxAllowed = Math.max(0, target.StokTersedia - otherSameProdQty);
      return prev.map((x) => {
        if (getCartLineKey(x) !== lineId) return x;
        if (isOnline && target.StokTersedia > 0 && nextQty > maxAllowed) {
          showToast(`Stok ${x.nama} tersisa maksimal ${maxAllowed}.`, 'warning');
          return {...x, Qty: Math.max(1, maxAllowed)};
        }
        return {...x, Qty: nextQty};
      });
    });
  };

  const updatePrice = (lineId: string, nextPrice: number) => {
    setCart((prev) =>
      prev.map((x) =>
        getCartLineKey(x) === lineId ? {...x, HargaJual: Math.max(0, nextPrice)} : x,
      ),
    );
  };

  const updateCartSigna = (lineId: string, signa: string, labelType?: EtiketLabelType) => {
    setCart((prev) =>
      prev.map((x) =>
        getCartLineKey(x) === lineId
          ? {
              ...x,
              signa,
              labelType: labelType ?? x.labelType ?? inferEtiketType(x.nama),
            }
          : x,
      ),
    );
  };

  const parkCurrentCart = useCallback(
    (label: string) => {
      if (!canHoldCart || !cartRef.current.length) return;
      const entry: HeldKasirCart = {
        id: `HOLD_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        createdAt: new Date().toISOString(),
        label: label.trim() || `${customer.trim() || 'Umum'} (${cartRef.current.length} item)`,
        customer: customer.trim() || 'Umum',
        jenisTransaksi,
        noResep,
        metodePembayaran,
        discountPercent,
        taxPercent,
        cart: cartRef.current,
      };
      persistHeldCarts([entry, ...heldCarts].slice(0, 15));
      setCart([]);
      setCustomer('Umum');
      setNoResep('');
      setJenisTransaksi('Tanpa Resep');
      setHoldModalOpen(false);
      showToast(`Keranjang "${entry.label}" ditahan sementara.`);
      window.setTimeout(() => searchRef.current?.focus(), 40);
    },
    [
      canHoldCart,
      customer,
      discountPercent,
      heldCarts,
      jenisTransaksi,
      metodePembayaran,
      noResep,
      persistHeldCarts,
      setCart,
      showToast,
      taxPercent,
    ],
  );

  const recallHeldCart = useCallback(
    async (id: string) => {
      const target = heldCarts.find((h) => h.id === id);
      if (!target) return;
      if (cartRef.current.length > 0) {
        const ok = await askConfirm({
          title: 'Panggil Keranjang Tertahan',
          message:
            'Keranjang saat ini masih berisi item. Tahan/timpa transaksi aktif dengan keranjang yang dipilih?',
          confirmText: 'Panggil Keranjang',
        });
        if (!ok) return;
      }
      setCart(target.cart);
      setCustomer(target.customer || 'Umum');
      setJenisTransaksi(target.jenisTransaksi || 'Tanpa Resep');
      setNoResep(target.noResep || '');
      setMetodePembayaran(target.metodePembayaran || 'Cash');
      if (canEditDiscountTax) {
        setDiscountPercent(Number(target.discountPercent || 0));
        setTaxPercent(Number(target.taxPercent || 0));
      }
      persistHeldCarts(heldCarts.filter((h) => h.id !== id));
      setHoldModalOpen(false);
      showToast(`Keranjang "${target.label}" dipanggil kembali.`);
    },
    [askConfirm, canEditDiscountTax, heldCarts, persistHeldCarts, setCart, showToast],
  );

  const deleteHeldCart = useCallback(
    (id: string) => {
      persistHeldCarts(heldCarts.filter((h) => h.id !== id));
      showToast('Keranjang tertahan dihapus.', 'info');
    },
    [heldCarts, persistHeldCarts, showToast],
  );

  const handleAddRacikan = useCallback(
    (payload: {
      racikanNama: string;
      bungkus: number;
      biayaRacik: number;
      noResep: string;
      items: CartItem[];
      containsKeras: boolean;
    }) => {
      if (payload.containsKeras || payload.noResep) {
        setJenisTransaksi('Resep');
        if (payload.noResep && !noResep.trim()) {
          setNoResep(payload.noResep);
        }
      }
      setCart((prev) => [...prev, ...payload.items]);
      setRacikanOpen(false);
      showToast(`Racikan "${payload.racikanNama}" (${payload.items.length} bahan) ditambahkan.`);
    },
    [noResep, setCart, showToast],
  );

  const removeExpiredProduct = (productId: string | number) => {
    const pid = String(productId);
    setCart((prev) => prev.filter((x) => x.ProdukID !== pid));
    setExpiredIssues((prev) => {
      const next = prev.filter((x) => String(x.ProdukID) !== pid);
      if (!next.length) {
        showToast('Item kedaluwarsa telah dihapus. Silakan posting ulang transaksi.');
      } else {
        showToast('Produk bermasalah dihapus dari keranjang.', 'info');
      }
      return next;
    });
  };

  const removeAllExpiredProducts = () => {
    const ids = new Set(expiredIssues.map((x) => String(x.ProdukID)));
    setCart((prev) => prev.filter((x) => !ids.has(x.ProdukID)));
    setExpiredIssues([]);
    showToast('Semua item bermasalah dihapus dari keranjang.', 'info');
  };

  const handleCheckout = async (method: string, receivedCash?: number) => {
    if (!cart.length) {
      showToast('Keranjang belanja masih kosong.', 'warning');
      return;
    }

    const hasKeras = cart.some((x) => String(x.JenisObat || '').toLowerCase() === 'keras');
    if (hasKeras && jenisTransaksi !== 'Resep') {
      setJenisTransaksi('Resep');
      showToast(
        'Keranjang berisi Obat Keras. Jenis transaksi wajib Resep Dokter dan Nomor Resep harus diisi.',
        'warning',
      );
      window.setTimeout(() => noResepRef.current?.focus(), 60);
      return;
    }

    if (jenisTransaksi === 'Resep' && !noResep.trim()) {
      showToast('Nomor resep wajib diisi untuk transaksi dengan resep.', 'warning');
      noResepRef.current?.focus();
      return;
    }

    const specialZero = cart.find((x) => x.SifatHarga === 'KHUSUS' && Number(x.HargaJual) <= 0);
    if (specialZero) {
      showToast(`Harga khusus untuk ${specialZero.nama} wajib diisi lebih dari 0.`, 'warning');
      return;
    }

    const clientNoStruk = noStruk.trim();
    const fallbackNo = clientNoStruk || `OFF-${Date.now().toString(36).toUpperCase()}`;

    const receiptBase: SaleReceipt = {
      noStruk: fallbackNo,
      tanggal,
      customer: customer.trim() || 'Umum',
      metodePembayaran: method,
      jenisTransaksi,
      noResep: noResep.trim(),
      items: cart.map((x) => ({
        ProdukID: x.ProdukID,
        nama: x.nama,
        satuan: x.satuan,
        qty: x.Qty,
        harga: x.HargaJual,
        subtotal: x.Qty * x.HargaJual + Number(x.biayaRacik || 0),
        racikanNama: x.racikanNama,
        biayaRacik: x.biayaRacik,
        signa: x.signa || '',
        labelType: x.labelType || inferEtiketType(x.nama),
      })),
      gross: totals.subtotal,
      discount: totals.discount,
      tax: totals.tax,
      total: totals.total,
      uangDiterima: receivedCash ?? null,
      kembalian: receivedCash != null ? Math.max(0, receivedCash - totals.total) : null,
      kasir: user?.nama || user?.username || '',
    };

    const payload = {
      tanggal,
      noStruk: clientNoStruk,
      customer: customer.trim() || 'Umum',
      discountPercent,
      taxPercent,
      metodePembayaran: method,
      jenisTransaksi,
      noResep: noResep.trim(),
      idempotencyKey: `SALE_${tanggal}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      items: cart.map((x) => {
        const srvProd = localIndex.findById(x.ProdukID);
        return {
          ProdukID: x.ProdukID,
          Qty: Number(x.Qty),
          HargaJual: Number(x.HargaJual),
          SatuanID: x.SatuanID || srvProd?.SatuanID || '',
          RacikanNama: x.racikanNama || '',
          RacikanQty: x.racikanQty || 0,
          BiayaRacik: Number(x.biayaRacik || 0),
          Signa: x.signa || '',
          TipeEtiket: x.labelType || inferEtiketType(x.nama),
        };
      }),
      serverPriceSnapshot: cart.map((x) => ({
        ProdukID: x.ProdukID,
        HargaJual: Number(
          localIndex.findById(x.ProdukID)?.HargaJual ?? x._serverPriceAtAdd ?? x.HargaJual,
        ),
      })),
    };

    const applyShiftLocalBump = (saleTotal: number, paymentMethod: string) => {
      if (!activeShift) return;
      const lower = paymentMethod.toLowerCase();
      const isCash = lower === 'cash';
      const isQris = lower === 'qris';
      const isTransfer = lower === 'transfer';
      const isDebit = lower === 'debit';
      const nextCash = activeShift.totalCash + (isCash ? saleTotal : 0);
      const nextNonCash = activeShift.totalNonCash + (isCash ? 0 : saleTotal);
      persistActiveShift({
        ...activeShift,
        totalPenjualan: activeShift.totalPenjualan + saleTotal,
        totalCash: nextCash,
        totalNonCash: nextNonCash,
        jumlahTransaksi: activeShift.jumlahTransaksi + 1,
        kasSeharusnya:
          activeShift.modalAwal +
          nextCash +
          activeShift.kasMasukLain -
          activeShift.kasKeluarLain -
          activeShift.totalReturCash,
        paymentBreakdown: {
          cash: (activeShift.paymentBreakdown?.cash || 0) + (isCash ? saleTotal : 0),
          qris: (activeShift.paymentBreakdown?.qris || 0) + (isQris ? saleTotal : 0),
          transfer: (activeShift.paymentBreakdown?.transfer || 0) + (isTransfer ? saleTotal : 0),
          debit: (activeShift.paymentBreakdown?.debit || 0) + (isDebit ? saleTotal : 0),
        },
      });
    };

    const openPostCheckoutFlow = (completedReceipt: SaleReceipt) => {
      setLastCompletedReceipt(completedReceipt);
      if (canEtiket && autoEtiket) {
        setActiveReceipt(null);
        setEtiketAutoTriggered(true);
        setEtiketReceipt(completedReceipt);
      } else {
        setEtiketReceipt(null);
        setEtiketAutoTriggered(false);
        setActiveReceipt(completedReceipt);
      }
    };

    const saveSaleToOfflineQueue = (): boolean => {
      const offlinePayload = {
        ...payload,
        // Keep stable noStruk alongside idempotencyKey for double-layer backend dedupe
        noStruk: clientNoStruk || fallbackNo,
      };
      const saved = enqueueOfflineSale({
        id: fallbackNo,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        payload: offlinePayload,
        receipt: {...receiptBase, noStruk: offlinePayload.noStruk, offlinePending: true},
      });
      if (!saved) return false;
      setCashModalOpen(false);
      setCart([]);
      setNoStruk('');
      setNoResep('');
      setEditingSignaLineId(null);
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
      const offlineReceipt: SaleReceipt = {
        ...receiptBase,
        noStruk: offlinePayload.noStruk,
        offlinePending: true,
      };
      applyShiftLocalBump(offlineReceipt.total, method);
      openPostCheckoutFlow(offlineReceipt);
      if (receiptPrefs.autoPrintThermal && printerState.connected) {
        void printReceiptThermal(offlineReceipt);
      }
      return true;
    };

    if (!isOnline) {
      saveSaleToOfflineQueue();
      return;
    }

    // Validate local stock & pre-fetched FEFO batches before posting (0ms guard, aggregated by ProdukID)
    const precheckExpiredIssues: ExpiredCartIssue[] = [];
    const seenPidPrecheck = new Set<string>();
    for (const item of cart) {
      if (seenPidPrecheck.has(item.ProdukID)) continue;
      seenPidPrecheck.add(item.ProdukID);
      const totalRequestedForPid = cartQtyById.get(item.ProdukID) || item.Qty;
      const srvProd = localIndex.findById(item.ProdukID);
      if (srvProd && String(srvProd.Status || 'AKTIF').toUpperCase() !== 'AKTIF') {
        showToast(`${item.nama} sudah tidak aktif di master produk.`, 'error');
        return;
      }
      const batchMeta = fefoBatchMapRef.current.get(item.ProdukID);
      if (batchMeta && totalRequestedForPid > batchMeta.usableQty && batchMeta.expiredQty > 0) {
        precheckExpiredIssues.push({
          ProdukID: item.ProdukID,
          NamaProduk: item.nama,
          Batches: batchMeta.expiredBatches.map((b) => ({
            NoBatch: b.NoBatch,
            Expired: b.Expired,
            Qty: b.Qty,
          })),
        });
        continue;
      }
      const available = batchMeta
        ? batchMeta.usableQty
        : Number(srvProd?.Stok ?? item.StokTersedia ?? 0);
      if (totalRequestedForPid > available) {
        showToast(
          `${item.nama}: total diminta ${totalRequestedForPid}, stok layak tersedia ${available}.`,
          'error',
        );
        return;
      }
    }
    if (precheckExpiredIssues.length > 0) {
      setCashModalOpen(false);
      setExpiredIssues(precheckExpiredIssues);
      return;
    }

    setPostingSale(true);
    try {
      const result = await apotekApi.call<SaleReceipt & {NoStruk?: string}>('saveSale', payload);

      setCashModalOpen(false);
      setCart([]);
      setNoStruk('');
      setNoResep('');
      setEditingSignaLineId(null);
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
      const mergedItems = (result?.items || receiptBase.items).map((it, idx) => ({
        ...receiptBase.items[idx],
        ...it,
        signa: it.signa || receiptBase.items[idx]?.signa || '',
        labelType: it.labelType || receiptBase.items[idx]?.labelType || inferEtiketType(it.nama),
      }));
      const finalReceipt: SaleReceipt = {
        ...receiptBase,
        ...result,
        items: mergedItems,
        noStruk: result?.noStruk || result?.NoStruk || receiptBase.noStruk,
        uangDiterima: receivedCash ?? null,
        kembalian:
          receivedCash != null
            ? Math.max(0, receivedCash - Number(result?.total ?? receiptBase.total))
            : null,
      };
      applyShiftLocalBump(finalReceipt.total, method);
      openPostCheckoutFlow(finalReceipt);
      if (receiptPrefs.autoPrintThermal && printerState.connected) {
        void printReceiptThermal(finalReceipt);
      }
      showToast(
        canEtiket && autoEtiket
          ? 'Transaksi disimpan · Label etiket siap dicetak.'
          : 'Transaksi penjualan berhasil disimpan.',
      );
      applyLocalSaleUpdate({
        stockChanges: result?.stockChanges,
        total: finalReceipt.total,
        dataRevision: result?.dataRevision,
      });
      setFefoBatchMap((prev) => deductFefoBatchesLocally(prev, result?.stockChanges));
      const optimisticGroup: RecentSaleGroup = {
        NoStruk: finalReceipt.noStruk,
        Tanggal: finalReceipt.tanggal,
        Customer: finalReceipt.customer,
        MetodePembayaran: finalReceipt.metodePembayaran,
        JenisTransaksi: finalReceipt.jenisTransaksi,
        NoResep: finalReceipt.noResep || '',
        items: (finalReceipt.items || []).map((it) => ({
          NoStruk: finalReceipt.noStruk,
          Tanggal: finalReceipt.tanggal,
          Customer: finalReceipt.customer,
          MetodePembayaran: finalReceipt.metodePembayaran,
          JenisTransaksi: finalReceipt.jenisTransaksi,
          NoResep: finalReceipt.noResep || '',
          ProdukID: it.ProdukID ?? '',
          NamaProduk: it.nama,
          Qty: it.qty,
          HargaJual: it.harga,
          Subtotal: it.subtotal,
          NoBatch: it.batch || '',
          Expired: it.expired || '',
          LokasiDetail: it.lokasi || '',
          RacikanNama: it.racikanNama || '',
          BiayaRacik: it.biayaRacik || 0,
          Signa: it.signa || '',
          TipeEtiket: it.labelType || 'DALAM',
          Status: 'POSTED',
        })),
      };
      setRecentGroups((prev) =>
        [optimisticGroup, ...prev.filter((g) => g.NoStruk !== optimisticGroup.NoStruk)].slice(0, 10),
      );
      window.setTimeout(() => {
        void refreshBootstrap({silent: true, skipStatic: true});
        void refreshActiveShift(true);
      }, 1500);
    } catch (err) {
      const issues = parseExpiredCartIssue(err);
      if (issues && issues.length) {
        setCashModalOpen(false);
        setExpiredIssues(issues);
        return;
      }
      if (isSafeNetworkOfflineError(err)) {
        if (saveSaleToOfflineQueue()) {
          return;
        }
      }
      showToast(err instanceof Error ? err.message : 'Gagal memproses penjualan.', 'error');
    } finally {
      setPostingSale(false);
    }
  };

  const onPayClick = () => {
    if (!cart.length) {
      showToast('Tambahkan minimal satu produk ke keranjang.', 'warning');
      return;
    }
    if (metodePembayaran === 'Cash') {
      setCashReceived(String(totals.total));
      setCashModalOpen(true);
      return;
    }
    void handleCheckout(metodePembayaran);
  };

  const clearCart = useCallback(async () => {
    if (!cartRef.current.length) return;
    const ok = await askConfirm({
      title: 'Kosongkan Keranjang',
      message: 'Hapus seluruh item dari keranjang kasir saat ini?',
      confirmText: 'Kosongkan',
      danger: true,
    });
    if (ok) {
      setCart([]);
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
    }
  }, [askConfirm, draftKey, setCart]);

  const handlePayCashShortcut = useCallback(() => {
    if (!cartRef.current.length) {
      showToast('Tambahkan minimal satu produk ke keranjang.', 'warning');
      return;
    }
    setMetodePembayaran('Cash');
    setCashReceived(String(totals.total));
    setCashModalOpen(true);
  }, [showToast, totals.total]);

  const handleCheckoutRef = useRef(handleCheckout);
  handleCheckoutRef.current = handleCheckout;

  useEffect(() => () => stopCamera(), [stopCamera]);

  useEffect(() => {
    if (!toolbarMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (toolbarMenuRef.current && !toolbarMenuRef.current.contains(e.target as Node)) {
        setToolbarMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [toolbarMenuOpen]);

  useEffect(() => {
    if (!catPickerOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCatPickerOpen(false);
        setCatPickerQuery('');
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [catPickerOpen]);

  // Full keyboard shortcut suite + HID USB barcode buffer listener
  useEffect(() => {
    if (isGudangViewOnly) return;
    let buffer = '';
    let lastTick = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.key === 'F2') {
        e.preventDefault();
        if (cameraOpen) stopCamera();
        else void startCameraScanner();
        return;
      }

      if (e.key === 'F3') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }

      if (e.key === 'F4') {
        e.preventDefault();
        if (!canHoldCart) {
          showToast('Fitur tahan keranjang belum diaktifkan untuk akun Anda.', 'warning');
          return;
        }
        if (e.shiftKey || !cartRef.current.length) {
          setHoldModalOpen(true);
        } else {
          parkCurrentCart(`${customer.trim() || 'Umum'} (${cartRef.current.length} item)`);
        }
        return;
      }

      if (e.key === 'F6') {
        e.preventDefault();
        if (!canRacikan) {
          showToast('Fitur Obat Racikan belum diaktifkan untuk akun Anda.', 'warning');
          return;
        }
        setRacikanOpen((v) => !v);
        return;
      }

      if (e.key === 'F7') {
        e.preventDefault();
        setCompactMode((v) => !v);
        return;
      }

      if (e.key === 'F8') {
        e.preventDefault();
        handlePayCashShortcut();
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        if (!cartRef.current.length) {
          showToast('Tambahkan minimal satu produk ke keranjang.', 'warning');
          return;
        }
        const nextMethod = metodePembayaran === 'Cash' ? 'QRIS' : metodePembayaran;
        if (metodePembayaran === 'Cash') setMetodePembayaran('QRIS');
        void handleCheckoutRef.current(nextMethod);
        return;
      }

      if (e.key === 'F10') {
        e.preventDefault();
        setJenisTransaksi((prev) => (prev === 'Resep' ? 'Tanpa Resep' : 'Resep'));
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!canShift) {
          showToast('Fitur Shift Kasir belum diaktifkan untuk akun Anda.', 'warning');
          return;
        }
        setShiftModalOpen((v) => !v);
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (!canEtiket) {
          showToast('Fitur Cetak Etiket Obat belum diaktifkan untuk akun Anda.', 'warning');
          return;
        }
        const targetReceipt =
          activeReceipt ||
          lastCompletedReceipt ||
          (recentGroups[0] ? buildRecentSaleReceipt(recentGroups[0]) : null);
        if (!targetReceipt) {
          showToast('Belum ada transaksi untuk dicetak etiketnya.', 'info');
          return;
        }
        setActiveReceipt(null);
        setEtiketAutoTriggered(false);
        setEtiketReceipt(targetReceipt);
        return;
      }

      if (e.altKey && e.key === 'Backspace') {
        e.preventDefault();
        void clearCart();
        return;
      }

      if (e.key === 'Escape') {
        if (toolbarMenuOpen) {
          e.preventDefault();
          setToolbarMenuOpen(false);
          return;
        }
        if (etiketReceipt) {
          e.preventDefault();
          setEtiketReceipt(null);
          return;
        }
        if (activeReceipt) {
          e.preventDefault();
          setActiveReceipt(null);
          return;
        }
        if (shiftModalOpen) {
          e.preventDefault();
          setShiftModalOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (racikanOpen) {
          e.preventDefault();
          setRacikanOpen(false);
          return;
        }
        if (holdModalOpen) {
          e.preventDefault();
          setHoldModalOpen(false);
          return;
        }
        if (cashModalOpen) {
          e.preventDefault();
          setCashModalOpen(false);
          return;
        }
        if (cameraOpen) {
          e.preventDefault();
          stopCamera();
          return;
        }
        if (detailGroup) {
          e.preventDefault();
          setDetailGroup(null);
          return;
        }
      }

      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isFocusedInput =
        activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (isFocusedInput) return;

      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }

      const now = Date.now();
      if (now - lastTick > 100) buffer = '';
      lastTick = now;

      if (e.key === 'Enter' && buffer.length >= 4) {
        e.preventDefault();
        const scanned = buffer;
        buffer = '';
        void handleBarcodeLookup(scanned);
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isGudangViewOnly,
    cameraOpen,
    shortcutsOpen,
    toolbarMenuOpen,
    racikanOpen,
    holdModalOpen,
    cashModalOpen,
    shiftModalOpen,
    etiketReceipt,
    activeReceipt,
    lastCompletedReceipt,
    recentGroups,
    detailGroup,
    canHoldCart,
    canRacikan,
    canShift,
    canEtiket,
    customer,
    metodePembayaran,
    stopCamera,
    startCameraScanner,
    handleBarcodeLookup,
    handlePayCashShortcut,
    parkCurrentCart,
    clearCart,
    showToast,
  ]);

  if (isGudangViewOnly) {
    if (!hasFeature('kasirRecent')) {
      return (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Akses transaksi kasir terbaru belum diaktifkan untuk role Gudang.
        </section>
      );
    }
    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Pantauan Transaksi Kasir Terbaru
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mode Gudang — menampilkan alokasi batch dan lokasi penyimpanan untuk penyiapan obat.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadRecent(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${recentLoading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {recentLoading && recentGroups.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Memuat transaksi terbaru...
              </div>
            ) : recentGroups.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Belum ada transaksi penjualan yang tercatat.
              </div>
            ) : (
              recentGroups.map((g) => {
                const groupTotal = g.items.reduce(
                  (n, x) =>
                    n +
                    Number(
                      x.GrandTotal ??
                        Number(x.Subtotal || 0) - Number(x.Discount || 0) + Number(x.Tax || 0),
                    ),
                  0,
                );
                const groupQty = g.items.reduce((n, x) => n + Number(x.Qty || 0), 0);
                return (
                  <div
                    key={g.NoStruk}
                    className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-extrabold text-cyan-700 dark:text-cyan-400">
                          {g.NoStruk}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatDateID(g.Tanggal)} · {g.Customer} · {g.MetodePembayaran}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-sm font-extrabold text-emerald-600 tabular-nums">
                          {formatRupiah(groupTotal)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {g.items.length} alokasi batch · {groupQty} unit
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 divide-y divide-dashed divide-slate-200 text-xs dark:divide-slate-800">
                      {g.items.map((x, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-2 gap-2 py-2 sm:grid-cols-4"
                        >
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {String(x.NamaProduk)}
                          </span>
                          <span className="font-mono tabular-nums">{Number(x.Qty || 0)} unit</span>
                          <div>
                            <span className="font-semibold">Batch:</span>{' '}
                            <span className="font-mono">{String(x.NoBatch || '-')}</span>
                            <div className="text-[11px] text-slate-500">
                              Exp: {formatDateID(x.Expired)}
                            </div>
                          </div>
                          <div>
                            <span className="font-semibold">Lokasi:</span>{' '}
                            {String(x.LokasiDetail || '-')}
                          </div>
                        </div>
                      ))}
                    </div>
                    {canShowRecentActions && (
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailGroup(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Detail Transaksi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveReceipt(buildRecentSaleReceipt(g))}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Cetak Ulang Struk</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        <AnimatedDataSheet data={detailGroup} variant="table-action" durationMs={220}>
          {(detailGroup, anim) => (
          <div
            onClick={() => setDetailGroup(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Detail Transaksi · {detailGroup.NoStruk}
                </h3>
                <button
                  type="button"
                  onClick={() => setDetailGroup(null)}
                  className="rounded-lg p-1 text-slate-400"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 text-xs text-slate-500">
                Tanggal: <strong>{formatDateID(detailGroup.Tanggal)}</strong> · Pelanggan:{' '}
                <strong>{detailGroup.Customer}</strong> · Pembayaran:{' '}
                <strong>{detailGroup.MetodePembayaran}</strong>
              </div>
              {/* Mobile item cards */}
              <div className="mt-3 max-h-72 space-y-2 overflow-y-auto md:hidden">
                {detailGroup.items.map((x, idx) => (
                  <div
                    key={`m-dg-${idx}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {String(x.NamaProduk)}
                      </span>
                      <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                        {formatRupiah(x.Subtotal || 0)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      <span>Qty: {Number(x.Qty || 0)}</span>
                      <span>· Batch: {String(x.NoBatch || '-')}</span>
                      <span>· Exp: {formatDateID(x.Expired)}</span>
                      <span>· {String(x.LokasiDetail || '-')}</span>
                    </div>
                  </div>
                ))}
              </div>
              {/* Desktop table */}
              <div className="mt-3 hidden max-h-72 overflow-y-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Produk</th>
                      <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                      <th className="py-2 pr-2 font-semibold">Batch</th>
                      <th className="py-2 pr-2 font-semibold">Exp</th>
                      <th className="py-2 pr-2 font-semibold">Lokasi</th>
                      <th className="py-2 text-right font-semibold">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detailGroup.items.map((x, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2 font-medium">{String(x.NamaProduk)}</td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">
                          {Number(x.Qty || 0)}
                        </td>
                        <td className="py-2 pr-2 font-mono">{String(x.NoBatch || '-')}</td>
                        <td className="py-2 pr-2 font-mono">{formatDateID(x.Expired)}</td>
                        <td className="py-2 pr-2">{String(x.LokasiDetail || '-')}</td>
                        <td className="py-2 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(x.Subtotal || 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rec = buildRecentSaleReceipt(detailGroup);
                    setDetailGroup(null);
                    setActiveReceipt(rec);
                  }}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                >
                  Cetak Ulang Struk
                </button>
              </div>
            </div>
          </div>
          )}
        </AnimatedDataSheet>
        <ReceiptPreviewModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
      </div>
    );
  }

  return (
    <div
      className={`${compactMode ? 'space-y-3' : 'space-y-4 sm:space-y-5'} ${
        cart.length > 0 ? 'pb-16 lg:pb-0' : ''
      }`}
    >
      {/* Toolbar Mode Cepat, Shift Kasir, Auto-Etiket, Racikan, Hold Cart & Pintasan Keyboard */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 sm:px-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 flex-1 items-center gap-2 xl:flex-initial xl:flex-wrap">
          {canShift ? (
            <button
              type="button"
              onClick={() => setShiftModalOpen(true)}
              className={`inline-flex min-h-[38px] min-w-0 max-w-full items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition whitespace-nowrap xl:shrink-0 ${
                activeShift
                  ? 'border-emerald-600/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-amber-500/60 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
              }`}
            >
              <Wallet className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate tabular-nums">
                {activeShift
                  ? `Shift ${activeShift.noShift} · Laci ${formatRupiah(activeShift.kasSeharusnya)}`
                  : 'Shift Kasir'}
              </span>
            </button>
          ) : (
            <span className="truncate text-xs font-bold text-slate-700 xl:hidden dark:text-slate-200">
              Menu Kasir
            </span>
          )}

          {/* Desktop Toolbar Buttons */}
          <button
            type="button"
            onClick={() => setCompactMode((v) => !v)}
            className={`hidden min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 xl:inline-flex ${
              compactMode
                ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-200'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>{compactMode ? 'Mode Tablet: Aktif' : 'Mode Tablet'}</span>
          </button>

          {canEtiket && (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={autoEtiket}
                onClick={() => setAutoEtiket((v) => !v)}
                className={`hidden min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 xl:inline-flex ${
                  autoEtiket
                    ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-200'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Tag className="h-3.5 w-3.5" />
                <span>Auto-Etiket: {autoEtiket ? 'Aktif' : 'Mati'}</span>
              </button>
              {(lastCompletedReceipt || recentGroups.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    const target =
                      lastCompletedReceipt ||
                      (recentGroups[0] ? buildRecentSaleReceipt(recentGroups[0]) : null);
                    if (!target) return;
                    setActiveReceipt(null);
                    setEtiketAutoTriggered(false);
                    setEtiketReceipt(target);
                  }}
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 xl:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Etiket Terakhir (Alt+E)</span>
                </button>
              )}
            </>
          )}

          {canRacikan && (
            <button
              type="button"
              onClick={() => setRacikanOpen(true)}
              className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-600/40 bg-cyan-50/70 px-3 py-1.5 text-xs font-bold text-cyan-800 hover:bg-cyan-100 whitespace-nowrap shrink-0 xl:inline-flex dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Obat Racikan</span>
            </button>
          )}

          {canHoldCart && (
            <>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    parkCurrentCart(`${customer.trim() || 'Umum'} (${cart.length} item)`)
                  }
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 xl:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  <span>Tahan (F4)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHoldModalOpen(true)}
                className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 xl:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Tertahan ({heldCarts.length})</span>
              </button>
            </>
          )}
        </div>

        {/* Desktop Pintasan Button */}
        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 xl:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Keyboard className="h-3.5 w-3.5" />
          <span>Pintasan (F1)</span>
        </button>

        {/* Mobile & Tablet Options Menu Button */}
        <div ref={toolbarMenuRef} className="relative shrink-0 xl:hidden">
          <button
            type="button"
            onClick={() => setToolbarMenuOpen((v) => !v)}
            aria-expanded={toolbarMenuOpen}
            aria-haspopup="menu"
            aria-label="Menu Opsi Kasir"
            title="Menu Opsi Kasir"
            className={`relative inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl border transition ${
              toolbarMenuOpen
                ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/60 dark:text-cyan-200'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {toolbarMenuOpen ? <X className="h-4 w-4" /> : <MoreVertical className="h-4 w-4" />}
            {canHoldCart && heldCarts.length > 0 && !toolbarMenuOpen && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-cyan-700 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                {heldCarts.length}
              </span>
            )}
          </button>

          {toolbarMenuOpen && (
            <div
              role="menu"
              aria-label="Pilihan Menu Kasir"
              className="absolute top-full right-0 z-40 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={compactMode}
                onClick={() => {
                  setCompactMode((v) => !v);
                  setToolbarMenuOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2.5">
                  <LayoutGrid className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span>Mode Tablet</span>
                </span>
                <span
                  className={`text-[11px] font-bold ${
                    compactMode ? 'text-cyan-700 dark:text-cyan-400' : 'text-slate-400'
                  }`}
                >
                  {compactMode ? 'Aktif' : 'Mati'}
                </span>
              </button>

              {canEtiket && (
                <>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={autoEtiket}
                    onClick={() => {
                      setAutoEtiket((v) => !v);
                      setToolbarMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span className="flex items-center gap-2.5">
                      <Tag className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      <span>Auto-Etiket</span>
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        autoEtiket ? 'text-cyan-700 dark:text-cyan-400' : 'text-slate-400'
                      }`}
                    >
                      {autoEtiket ? 'Aktif' : 'Mati'}
                    </span>
                  </button>

                  {(lastCompletedReceipt || recentGroups.length > 0) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolbarMenuOpen(false);
                        const target =
                          lastCompletedReceipt ||
                          (recentGroups[0] ? buildRecentSaleReceipt(recentGroups[0]) : null);
                        if (!target) return;
                        setActiveReceipt(null);
                        setEtiketAutoTriggered(false);
                        setEtiketReceipt(target);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Printer className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      <span>Etiket Terakhir</span>
                    </button>
                  )}
                </>
              )}

              {canRacikan && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolbarMenuOpen(false);
                    setRacikanOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold text-cyan-800 hover:bg-cyan-50 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
                >
                  <FlaskConical className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
                  <span>Obat Racikan</span>
                </button>
              )}

              {canHoldCart && (
                <>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolbarMenuOpen(false);
                        parkCurrentCart(`${customer.trim() || 'Umum'} (${cart.length} item)`);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <PauseCircle className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      <span>Tahan Keranjang</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolbarMenuOpen(false);
                      setHoldModalOpen(true);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span className="flex items-center gap-2.5">
                      <Clock className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      <span>Tertahan</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-500 tabular-nums dark:text-slate-400">
                      {heldCarts.length}
                    </span>
                  </button>
                </>
              )}

              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setToolbarMenuOpen(false);
                  setShortcutsOpen(true);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2.5">
                  <Keyboard className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span>Pintasan</span>
                </span>
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  F1
                </kbd>
              </button>
            </div>
          )}
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-4 ${
          compactMode ? 'md:grid-cols-12' : 'gap-6 xl:grid-cols-12'
        }`}
      >
        <div className={compactMode ? 'space-y-3 md:col-span-7' : 'space-y-4 xl:col-span-7'}>
          <section
            className={`rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
              compactMode ? 'p-3 sm:p-3.5' : 'p-3 sm:p-5'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  <span className="sm:hidden">Katalog &amp; Scan</span>
                  <span className="hidden sm:inline">Pemindai Barcode &amp; Katalog Obat</span>
                </h2>
                {!compactMode && (
                  <p className="hidden text-[11px] text-slate-500 sm:block">
                    Scanner USB/Bluetooth, kamera multi-scan (F2), cari obat (F3 / &apos;/&apos;), dan racikan (F6).
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {(selectedCategory !== 'ALL' || searchTerm.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      selectCategory('ALL', true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-cyan-400 hover:bg-cyan-50 hover:text-cyan-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <X className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                )}
                <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                  {filteredCatalog.length}
                </span>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = searchTerm.trim();
                if (!q) return;
                const exactHit = localIndex.findByBarcodeOrCode(q);
                const target =
                  exactHit?.product ||
                  filteredCatalog[searchCursor] ||
                  (filteredCatalog.length === 1 ? filteredCatalog[0] : null);
                if (target) {
                  void addProductToCart(target).then((res) => {
                    if (res.added) {
                      showToast(res.message);
                      setSearchTerm('');
                    }
                  });
                  return;
                }
                setSearchTerm('');
                void handleBarcodeLookup(q);
              }}
              className="relative mt-2 sm:mt-3"
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 sm:left-3.5" />
              <input
                ref={searchRef}
                type="text"
                inputMode="search"
                enterKeyHint="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSearchCursor((prev) =>
                      filteredCatalog.length ? (prev + 1) % filteredCatalog.length : 0,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSearchCursor((prev) =>
                      filteredCatalog.length
                        ? (prev - 1 + filteredCatalog.length) % filteredCatalog.length
                        : 0,
                    );
                  }
                }}
                disabled={lookupBusy}
                placeholder="Cari obat, kode, rak / scan barcode (F3)..."
                className={`min-h-[46px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 text-base text-slate-900 outline-none focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/15 disabled:opacity-60 sm:min-h-[48px] sm:pl-10 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white ${
                  searchTerm ? 'pr-[5.75rem]' : 'pr-14'
                }`}
              />
              <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-1">
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      searchRef.current?.focus();
                    }}
                    aria-label="Hapus pencarian"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 active:scale-95 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void startCameraScanner()}
                  title="Pindai Barcode Kamera (F2)"
                  aria-label="Pindai Barcode Kamera"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200/80 transition hover:bg-cyan-100 active:scale-95 sm:h-9 sm:w-9 dark:bg-cyan-950/70 dark:text-cyan-300 dark:ring-cyan-800/80 dark:hover:bg-cyan-900/70"
                >
                  <ScanBarcode className="h-[18px] w-[18px]" />
                </button>
              </div>
            </form>

            {categoryTabs.length > 1 && (
              <div
                className={`flex items-center gap-1.5 ${compactMode ? 'mt-2' : 'mt-2 sm:mt-2.5'}`}
              >
                <div
                  role="tablist"
                  aria-label="Filter kategori obat"
                  className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
                >
                  {categoryTabs.map((tab) => {
                    const isActive = selectedCategory === tab.key;
                    return (
                      <button
                        key={tab.key}
                        ref={(el) => {
                          if (el) catChipRefs.current.set(tab.key, el);
                          else catChipRefs.current.delete(tab.key);
                        }}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => selectCategory(tab.key)}
                        className={`inline-flex shrink-0 items-center rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:px-3 sm:text-xs ${
                          isActive
                            ? 'border-cyan-700 bg-cyan-700 text-white dark:border-cyan-600 dark:bg-cyan-600'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-cyan-400 hover:bg-cyan-50 hover:text-cyan-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-cyan-600 dark:hover:bg-slate-700'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`ml-1 font-mono text-[10px] tabular-nums sm:ml-1.5 ${
                            isActive ? 'text-cyan-100' : 'text-slate-400 dark:text-slate-400'
                          }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {categoryTabs.length > 3 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCatPickerQuery('');
                      setCatPickerOpen(true);
                    }}
                    title="Pilih Kategori"
                    aria-label="Pilih semua kategori"
                    aria-expanded={catPickerOpen}
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition sm:hidden ${
                      selectedCategory !== 'ALL'
                        ? 'border-cyan-700 bg-cyan-700 text-white dark:border-cyan-600 dark:bg-cyan-600'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-400 hover:bg-cyan-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <ListFilter className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Mobile bottom-sheet quick category picker */}
            <AnimatedSheet open={catPickerOpen}>
              {(anim) => (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Pilih Kategori Obat"
                onClick={() => {
                  setCatPickerOpen(false);
                  setCatPickerQuery('');
                }}
                className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end bg-slate-900/45 sm:hidden`}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`${anim.panelClass} flex max-h-[72vh] w-full flex-col rounded-t-2xl border-t border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-slate-800 dark:bg-slate-900`}
                >
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Pilih Kategori ({categoryTabs.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setCatPickerOpen(false);
                        setCatPickerQuery('');
                      }}
                      aria-label="Tutup daftar kategori"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {categoryTabs.length > 6 && (
                    <div className="relative mt-2.5">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={catPickerQuery}
                        onChange={(e) => setCatPickerQuery(e.target.value)}
                        placeholder="Cari kategori..."
                        className="h-10 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-2 overflow-y-auto pr-0.5">
                    {categoryTabs
                      .filter((t) => {
                        const q = catPickerQuery.trim().toLowerCase();
                        return !q || t.label.toLowerCase().includes(q);
                      })
                      .map((tab) => {
                        const isActive = selectedCategory === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => selectCategory(tab.key, true)}
                            className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                              isActive
                                ? 'border-cyan-700 bg-cyan-700 text-white dark:border-cyan-600 dark:bg-cyan-600'
                                : 'border-slate-200 bg-slate-50 text-slate-700 active:bg-cyan-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="truncate">{tab.label}</span>
                            <span
                              className={`shrink-0 font-mono text-[10px] tabular-nums ${
                                isActive ? 'text-cyan-100' : 'text-slate-400'
                              }`}
                            >
                              {tab.count}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
              )}
            </AnimatedSheet>

            {/* Mobile & Tablet Card View (always active in compactMode, or < lg in standard mode) */}
            <div
              className={`mt-2.5 min-h-[260px] overflow-y-auto pr-0.5 sm:mt-3 ${
                compactMode ? 'max-h-[540px]' : 'max-h-[420px] lg:hidden'
              }`}
            >
              {filteredCatalog.length === 0 ? (
                <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Tidak ada produk aktif yang cocok.
                </div>
              ) : (
                <div
                  className={`grid auto-rows-fr gap-2.5 ${
                    compactMode
                      ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                      : 'grid-cols-1 sm:grid-cols-2'
                  }`}
                >
                  {filteredCatalog.map((prod, idx) => {
                    const pid = String(prod.ID);
                    const batchMeta = fefoBatchMap.get(pid);
                    const stokVal = batchMeta ? batchMeta.usableQty : Number(prod.Stok ?? 0);
                    const inCartQty = cartQtyById.get(pid) || 0;
                    const nextBatch = batchMeta?.nextBatch;
                    const isCursor = idx === searchCursor;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => void addProductToCart(prod)}
                        className={`group flex h-full w-full cursor-pointer flex-col justify-between rounded-xl border text-left transition duration-150 focus-visible:ring-2 focus-visible:ring-cyan-600 focus-visible:outline-none active:bg-cyan-100/60 ${
                          compactMode ? 'min-h-[96px] p-3' : 'min-h-[124px] p-3.5 hover:-translate-y-0.5'
                        } ${
                          isCursor
                            ? 'border-cyan-600 bg-cyan-50/70 dark:border-cyan-500 dark:bg-cyan-950/35'
                            : 'border-slate-200 bg-white hover:border-cyan-500 hover:bg-cyan-50/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-500 dark:hover:bg-cyan-950/35'
                        }`}
                      >
                        <div>
                          <div className="line-clamp-2 text-xs font-bold text-slate-900 transition-colors group-hover:text-cyan-800 sm:text-sm dark:text-slate-100 dark:group-hover:text-cyan-200">
                            {prod.NamaProduk}
                          </div>
                          <div className="mt-0.5 break-words font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {prod.KodeProduk}
                            {prod.JenisObat ? ` · ${prod.JenisObat}` : ''}
                          </div>
                          {!compactMode && nextBatch && (
                            <div className="mt-1 font-mono text-[11px] text-cyan-700 dark:text-cyan-400">
                              FEFO: {nextBatch.NoBatch || '-'}
                              {batchMeta.nearestExpired ? ` · Exp ${formatDateID(batchMeta.nearestExpired)}` : ''}
                              {batchMeta.locationHint ? ` · ${batchMeta.locationHint}` : ''}
                            </div>
                          )}
                        </div>

                        <div className="mt-2.5 flex items-end justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                          <div className="min-w-0">
                            <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                              {formatRupiah(prod.HargaJual)}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] tabular-nums">
                              <span
                                className={
                                  stokVal <= 0
                                    ? 'font-semibold text-rose-600 dark:text-rose-400'
                                    : stokVal <= Number(prod.StokMinimal || 0)
                                      ? 'font-semibold text-amber-700 dark:text-amber-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                }
                              >
                                Stok: {stokVal}
                              </span>
                              {inCartQty > 0 && (
                                <span className="font-bold text-cyan-700 dark:text-cyan-400">
                                  · Cart: {inCartQty}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white transition-colors group-hover:bg-cyan-800">
                            <Plus className="h-3.5 w-3.5 shrink-0" width={14} height={14} />
                            <span>Tambah</span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Desktop Table View (>= lg when NOT in compactMode) */}
            {!compactMode && (
              <div className="mt-4 hidden max-h-[420px] overflow-y-auto rounded-xl border border-slate-200 lg:block dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Produk</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Stok</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Harga Jual</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredCatalog.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500">
                          Tidak ada produk aktif yang cocok.
                        </td>
                      </tr>
                    ) : (
                      filteredCatalog.map((prod, idx) => {
                        const pid = String(prod.ID);
                        const batchMeta = fefoBatchMap.get(pid);
                        const stokVal = batchMeta ? batchMeta.usableQty : Number(prod.Stok ?? 0);
                        const nextBatch = batchMeta?.nextBatch;
                        const isCursor = idx === searchCursor;
                        return (
                          <tr
                            key={pid}
                            className={
                              isCursor
                                ? 'bg-cyan-50/70 dark:bg-cyan-950/30'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }
                          >
                            <td className="px-3.5 py-2.5">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {prod.NamaProduk}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {prod.KodeProduk}
                                {prod.Barcode ? ` · ${prod.Barcode}` : ''}
                                {prod.JenisObat ? ` · ${prod.JenisObat}` : ''}
                                {nextBatch
                                  ? ` · FEFO ${nextBatch.NoBatch || '-'}${
                                      batchMeta.nearestExpired
                                        ? ` (${formatDateID(batchMeta.nearestExpired)})`
                                        : ''
                                    }`
                                  : ''}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                              <span
                                className={
                                  stokVal <= 0
                                    ? 'font-semibold text-rose-600 dark:text-rose-400'
                                    : undefined
                                }
                              >
                                {stokVal}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums">
                              {formatRupiah(prod.HargaJual)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => void addProductToCart(prod)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-cyan-800"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>Tambah</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <section
          ref={cartSectionRef}
          className={`flex scroll-mt-20 flex-col justify-between rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
            compactMode ? 'p-3.5 md:col-span-5' : 'p-3.5 sm:p-5 xl:col-span-5'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2">
                <ShoppingCart className="h-4 w-4 shrink-0 text-cyan-700" />
                <h2 className="truncate text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Keranjang ({cart.reduce((n, x) => n + x.Qty, 0)} item)
                </h2>
              </div>
              {cart.length > 0 && (
                <div className="flex shrink-0 items-center gap-2.5">
                  {canHoldCart && (
                    <button
                      type="button"
                      onClick={() =>
                        parkCurrentCart(`${customer.trim() || 'Umum'} (${cart.length} item)`)
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                    >
                      <PauseCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Tahan</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void clearCart()}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Kosongkan
                  </button>
                </div>
              )}
            </div>

            <div className={`mt-2.5 grid grid-cols-2 gap-2 text-xs sm:mt-3 sm:gap-2.5`}>
              <div className={compactMode ? 'col-span-1' : 'col-span-2'}>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Pelanggan
                </label>
                <input
                  type="text"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  placeholder="Umum"
                  className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              {!compactMode && (
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  <span className="sm:hidden">Jenis</span>
                  <span className="hidden sm:inline">Jenis (F10)</span>
                </label>
                <select
                  value={jenisTransaksi}
                  onChange={(e) => setJenisTransaksi(e.target.value as 'Tanpa Resep' | 'Resep')}
                  className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="Tanpa Resep">Tanpa Resep</option>
                  <option value="Resep">Resep Dokter</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Metode Pembayaran
                </label>
                <div className="mt-1 grid grid-cols-4 gap-1 sm:gap-1.5">
                  {(['Cash', 'QRIS', 'Transfer', 'Debit'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMetodePembayaran(m)}
                      className={`min-h-[38px] rounded-lg border px-1.5 py-1.5 text-[11px] font-bold transition sm:min-h-[36px] sm:px-2 sm:text-xs ${
                        metodePembayaran === m
                          ? 'border-cyan-700 bg-cyan-700 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              {jenisTransaksi === 'Resep' && (
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-600 dark:text-slate-400">
                    Nomor Resep Dokter
                  </label>
                  <input
                    ref={noResepRef}
                    type="text"
                    value={noResep}
                    onChange={(e) => setNoResep(e.target.value)}
                    placeholder="Masukkan nomor resep..."
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-cyan-400 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-cyan-700 dark:border-cyan-700 dark:bg-slate-800"
                  />
                </div>
              )}
            </div>

            <div
              className={`mt-3 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800 ${
                compactMode ? 'max-h-[260px]' : 'max-h-72'
              }`}
            >
              {cart.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Belum ada produk di keranjang. Scan barcode atau pilih dari daftar produk.
                </div>
              ) : (
                cart.map((item) => {
                  const key = getCartLineKey(item);
                  const batchMeta = fefoBatchMap.get(item.ProdukID);
                  const liveStock = batchMeta ? batchMeta.usableQty : item.StokTersedia;
                  const nextBatch = batchMeta?.nextBatch;
                  const isEditingSigna = editingSignaLineId === key;
                  const resolvedType = item.labelType || inferEtiketType(item.nama);
                  return (
                    <div key={key} className="p-2.5 sm:p-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          {item.racikanNama && (
                            <div className="text-[10px] font-bold text-cyan-700 uppercase dark:text-cyan-400">
                              Racikan: {item.racikanNama}
                            </div>
                          )}
                          <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                            {item.nama}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            {item.SifatHarga === 'FLEKSIBEL' || item.SifatHarga === 'KHUSUS' ? (
                              <input
                                type="number"
                                min={0}
                                value={item.HargaJual}
                                onChange={(e) => updatePrice(key, Number(e.target.value))}
                                className="w-24 rounded border border-slate-300 px-1.5 py-0.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            ) : (
                              <span className="font-mono">{formatRupiah(item.HargaJual)}</span>
                            )}
                            {Number(item.biayaRacik || 0) > 0 && (
                              <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                                + Racik {formatRupiah(item.biayaRacik || 0)}
                              </span>
                            )}
                            <span>· Stok {liveStock}</span>
                            {!compactMode && nextBatch && (
                              <span className="font-mono text-cyan-700 dark:text-cyan-400">
                                · FEFO {nextBatch.NoBatch || '-'}
                                {batchMeta.nearestExpired ? ` (${formatDateID(batchMeta.nearestExpired)})` : ''}
                              </span>
                            )}
                            {String(item.JenisObat || '').toLowerCase() === 'keras' && (
                              <span className="font-semibold text-amber-600 dark:text-amber-400">
                                · Obat Keras
                              </span>
                            )}
                          </div>
                          {canEtiket && (
                            <div
                              className={`mt-1 hidden flex-wrap items-center gap-1.5 ${
                                compactMode ? 'xl:flex' : 'sm:flex'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setEditingSignaLineId(isEditingSigna ? null : key)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-cyan-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                <Tag className="h-3 w-3 shrink-0 text-cyan-700 dark:text-cyan-400" />
                                <span className="max-w-[180px] truncate">
                                  {item.signa ? item.signa : 'Atur Signa / Etiket'}
                                </span>
                                <span
                                  className={`shrink-0 font-bold ${
                                    resolvedType === 'LUAR'
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  · {resolvedType === 'LUAR' ? 'Biru' : 'Putih'}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 sm:justify-end">
                          <span className="font-mono text-xs font-bold tabular-nums text-slate-900 sm:hidden dark:text-white">
                            {formatRupiah(item.HargaJual * item.Qty + Number(item.biayaRacik || 0))}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateQty(key, item.Qty - 1)}
                              aria-label={`Kurangi qty ${item.nama}`}
                              className={`flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 ${
                                compactMode
                                  ? 'min-h-[38px] min-w-[38px]'
                                  : 'min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 sm:p-1'
                              }`}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={item.Qty}
                              onChange={(e) => updateQty(key, Math.max(1, Number(e.target.value)))}
                              className={`rounded-lg border border-slate-200 text-center font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800 ${
                                compactMode
                                  ? 'min-h-[38px] w-12'
                                  : 'min-h-[34px] w-11 sm:min-h-0 sm:w-12 sm:py-1'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => updateQty(key, item.Qty + 1)}
                              aria-label={`Tambah qty ${item.nama}`}
                              className={`flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 ${
                                compactMode
                                  ? 'min-h-[38px] min-w-[38px]'
                                  : 'min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 sm:p-1'
                              }`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateQty(key, 0)}
                              aria-label={`Hapus ${item.nama}`}
                              className={`flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 ${
                                compactMode
                                  ? 'min-h-[38px] min-w-[34px]'
                                  : 'min-h-[34px] min-w-[32px] sm:min-h-0 sm:min-w-0 sm:p-1'
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {canEtiket && (
                        <button
                          type="button"
                          onClick={() => setEditingSignaLineId(isEditingSigna ? null : key)}
                          className={`mt-2 flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-cyan-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 ${
                            compactMode ? 'xl:hidden' : 'sm:hidden'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <Tag className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
                            <span className="truncate">
                              {item.signa ? item.signa : 'Atur Signa / Etiket'}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 text-[11px] font-bold ${
                              resolvedType === 'LUAR'
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {resolvedType === 'LUAR' ? 'Biru' : 'Putih'}
                          </span>
                        </button>
                      )}

                      {canEtiket && isEditingSigna && (
                        <div className="mt-2 space-y-2 border-t border-dashed border-slate-200 pt-2 text-[11px] dark:border-slate-700">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              value={item.signa || ''}
                              onChange={(e) => updateCartSigna(key, e.target.value)}
                              placeholder="Tulis aturan pakai (mis: 3 x 1 Sesudah Makan)..."
                              className="min-w-[170px] flex-1 rounded-lg border border-cyan-400 bg-white px-2.5 py-1 text-xs outline-none focus:border-cyan-700 dark:border-cyan-700 dark:bg-slate-800"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartSigna(key, item.signa || '', 'DALAM')}
                              className={`rounded-md border px-2 py-1 font-bold ${
                                resolvedType === 'DALAM'
                                  ? 'border-slate-800 bg-slate-900 text-white dark:border-slate-200 dark:bg-slate-100 dark:text-slate-900'
                                  : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                              }`}
                            >
                              Putih
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCartSigna(key, item.signa || '', 'LUAR')}
                              className={`rounded-md border px-2 py-1 font-bold ${
                                resolvedType === 'LUAR'
                                  ? 'border-blue-700 bg-blue-700 text-white'
                                  : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                              }`}
                            >
                              Biru
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSignaLineId(null)}
                              className="rounded-md border border-slate-300 px-2 py-1 font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                            >
                              OK
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {DEFAULT_SIGNA_PRESETS.slice(0, 5).map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => updateCartSigna(key, preset)}
                                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-cyan-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5 sm:mt-4 sm:space-y-2.5 sm:pt-3 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-2 text-xs sm:gap-2.5">
              <div>
                <label className="block truncate font-semibold text-slate-600 dark:text-slate-400">
                  Diskon (%)
                  {!canEditDiscountTax && (
                    <span className="ml-1 text-[10px] font-normal text-slate-400">(Terkunci)</span>
                  )}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  disabled={!canEditDiscountTax}
                  value={discountPercent}
                  onChange={(e) => {
                    if (canEditDiscountTax) setDiscountPercent(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:disabled:bg-slate-900 dark:disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block truncate font-semibold text-slate-600 dark:text-slate-400">
                  <span className="sm:hidden">Pajak (%)</span>
                  <span className="hidden sm:inline">Pajak / PPN (%)</span>
                  {!canEditDiscountTax && (
                    <span className="ml-1 text-[10px] font-normal text-slate-400">(Terkunci)</span>
                  )}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  disabled={!canEditDiscountTax}
                  value={taxPercent}
                  onChange={(e) => {
                    if (canEditDiscountTax) setTaxPercent(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:disabled:bg-slate-900 dark:disabled:text-slate-400"
                />
              </div>
            </div>

            <div className="space-y-1 rounded-xl bg-slate-50 p-2.5 text-xs tabular-nums sm:p-3 dark:bg-slate-800/60">
              <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-400">
                <span>Subtotal ({cart.reduce((n, x) => n + x.Qty, 0)} item)</span>
                <span className="font-mono">{formatRupiah(totals.subtotal)}</span>
              </div>
              {totals.biayaRacikTotal > 0 && (
                <div className="flex justify-between gap-2 text-cyan-700 dark:text-cyan-400">
                  <span>Termasuk Biaya Racik</span>
                  <span className="font-mono">{formatRupiah(totals.biayaRacikTotal)}</span>
                </div>
              )}
              <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-400">
                <span>Diskon ({discountPercent}%)</span>
                <span className="font-mono">-{formatRupiah(totals.discount)}</span>
              </div>
              <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-400">
                <span>Pajak ({taxPercent}%)</span>
                <span className="font-mono">{formatRupiah(totals.tax)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-1.5 text-sm font-extrabold text-slate-900 sm:text-base dark:border-slate-700 dark:text-white">
                <span>Total Tagihan</span>
                <span className="font-mono text-cyan-700 dark:text-cyan-400">
                  {formatRupiah(totals.total)}
                </span>
              </div>
            </div>

            {!compactMode && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] sm:px-3 dark:border-slate-800">
                {printerState.connected ? (
                  <>
                    <div className="flex min-w-0 items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{printerState.deviceName}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                      <label className="flex items-center gap-1 text-slate-600 whitespace-nowrap dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(receiptPrefs.autoPrintThermal)}
                          onChange={(e) =>
                            saveReceiptPrefs({...receiptPrefs, autoPrintThermal: e.target.checked})
                          }
                        />
                        <span>Auto</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void disconnectThermalPrinter()}
                        className="font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        Putus
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 truncate text-slate-500 dark:text-slate-400">
                      <span className="sm:hidden">Printer: Putus</span>
                      <span className="hidden sm:inline">Printer thermal: Belum terhubung</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        disabled={printerState.connecting || !printerState.supported.bluetooth}
                        onClick={() => void connectThermalPrinter('bluetooth')}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Bluetooth className="h-3 w-3" />
                        <span>BT</span>
                      </button>
                      <button
                        type="button"
                        disabled={printerState.connecting || !printerState.supported.usb}
                        onClick={() => void connectThermalPrinter('usb')}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Usb className="h-3 w-3" />
                        <span>USB</span>
                      </button>
                      {hasFeature('printerStruk') && (
                        <button
                          type="button"
                          onClick={() => setActivePage('printerStruk')}
                          className="shrink-0 px-1.5 py-1 font-semibold whitespace-nowrap text-cyan-700 hover:underline dark:text-cyan-400"
                        >
                          Atur
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={!cart.length || postingSale}
              onClick={onPayClick}
              className={`flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 font-bold text-white transition hover:bg-cyan-800 disabled:opacity-50 sm:px-5 ${
                compactMode ? 'min-h-[48px] py-3 text-sm' : 'min-h-[46px] py-2.5 text-sm sm:min-h-0 sm:py-3'
              }`}
            >
              <CreditCard className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {postingSale
                  ? 'Memproses Transaksi...'
                  : metodePembayaran === 'Cash'
                    ? 'Bayar Tunai & Cetak (F8)'
                    : `Posting ${metodePembayaran} & Cetak (F9)`}
              </span>
            </button>
          </div>
        </section>
      </div>

      {/* Sticky Mobile Summary & Quick Pay Bar (above AppShell bottom nav) */}
      {cart.length > 0 && (
        <div className="no-print fixed right-0 bottom-[56px] left-0 z-20 flex items-center justify-between gap-2.5 border-t border-slate-200 bg-white/95 px-3.5 py-2 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95">
          <button
            type="button"
            onClick={() =>
              cartSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'})
            }
            className="min-w-0 flex-1 text-left"
          >
            <div className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
              {cart.reduce((n, x) => n + x.Qty, 0)} item · {metodePembayaran}
            </div>
            <div className="truncate font-mono text-sm font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
              {formatRupiah(totals.total)}
            </div>
          </button>
          <button
            type="button"
            disabled={postingSale}
            onClick={onPayClick}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-50"
          >
            <CreditCard className="h-3.5 w-3.5 shrink-0" />
            <span>{postingSale ? 'Proses...' : 'Bayar'}</span>
          </button>
        </div>
      )}

      <KasirRecentSalesSection
        recentGroups={recentGroups}
        recentLoading={recentLoading}
        recentExpanded={recentExpanded}
        canShowRecentActions={canShowRecentActions}
        canEtiket={canEtiket}
        detailGroup={detailGroup}
        onToggleExpanded={() => setRecentExpanded((prev) => !prev)}
        onRefresh={() => void loadRecent(true)}
        onSelectDetail={setDetailGroup}
        onPrintReceipt={(rec) => {
          setEtiketReceipt(null);
          setActiveReceipt(rec);
        }}
        onPrintEtiket={(rec) => {
          setActiveReceipt(null);
          setEtiketAutoTriggered(false);
          setEtiketReceipt(rec);
        }}
      />

      <KasirExpiredRecoveryModal
        issues={expiredIssues}
        cart={cart}
        onRemoveProduct={removeExpiredProduct}
        onRemoveAll={removeAllExpiredProducts}
        onClose={() => setExpiredIssues([])}
      />

      <KasirCameraModal
        open={cameraOpen}
        videoRef={videoRef}
        cartCount={cart.reduce((n, x) => n + x.Qty, 0)}
        cartTotal={totals.total}
        multiScanMode={multiScanMode}
        scanPaused={scanPaused}
        detectorSupported={detectorSupported}
        scannerEngine={scannerEngine}
        cameraError={cameraError}
        cameraDevices={cameraDevices}
        selectedCameraId={selectedCameraId}
        zoomRange={zoomRange}
        zoomValue={zoomValue}
        photoScanning={photoScanning}
        torchSupported={torchSupported}
        torchOn={torchOn}
        lookupBusy={lookupBusy}
        modalBarcodeInput={modalBarcodeInput}
        lastScanFeedback={lastScanFeedback}
        scanHistory={scanHistory}
        onToggleMultiScan={() => setMultiScanMode((v) => !v)}
        onTogglePause={() => setScanPaused((p) => !p)}
        onToggleTorch={() => void toggleTorch()}
        onSelectCamera={(deviceId) => {
          setSelectedCameraId(deviceId);
          void startCameraScanner({deviceId, keepHistory: true});
        }}
        onChangeZoom={(zoom) => void handleZoomChange(zoom)}
        onRetryCamera={() => void startCameraScanner({deviceId: selectedCameraId || undefined, keepHistory: true})}
        onScanPhotoFile={(file) => void handleScanPhotoFile(file)}
        onResetCooldown={() => {
          lastScannedRef.current = {code: '', at: 0};
          showToast('Jeda duplikat direset, siap pindai ulang item yang sama.', 'info');
        }}
        onChangeModalBarcode={setModalBarcodeInput}
        onSubmitManualScan={(e) => void handleModalManualScanSubmit(e)}
        onClose={stopCamera}
      />

      <KasirCashPaymentModal
        open={cashModalOpen}
        total={totals.total}
        cashReceived={cashReceived}
        postingSale={postingSale}
        onChangeCashReceived={setCashReceived}
        onClose={() => setCashModalOpen(false)}
        onConfirm={(receivedNum) => void handleCheckout('Cash', receivedNum)}
      />

      <KasirRacikanModal
        open={racikanOpen}
        localIndex={localIndex}
        fefoBatchMap={fefoBatchMap}
        cartQtyById={cartQtyById}
        isOnline={isOnline}
        defaultNoResep={noResep}
        onClose={() => setRacikanOpen(false)}
        onAddRacikan={handleAddRacikan}
      />

      <KasirHoldCartsModal
        open={holdModalOpen}
        heldCarts={heldCarts}
        hasActiveCart={cart.length > 0}
        defaultLabel={`${customer.trim() || 'Umum'} (${cart.length} item)`}
        onClose={() => setHoldModalOpen(false)}
        onParkCurrent={parkCurrentCart}
        onRecall={(id) => void recallHeldCart(id)}
        onDelete={deleteHeldCart}
      />

      <KasirShiftModal
        open={shiftModalOpen}
        activeShift={activeShift}
        isOnline={isOnline}
        cashierName={user?.nama || user?.username || ''}
        username={user?.username || user?.email || ''}
        profile={profile}
        suppressPrintPortal={Boolean(activeReceipt || etiketReceipt)}
        onShiftUpdated={persistActiveShift}
        onClose={() => setShiftModalOpen(false)}
        showToast={showToast}
      />

      <KasirShortcutsHelpModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <ReceiptPreviewModal
        receipt={activeReceipt}
        onClose={() => setActiveReceipt(null)}
        onOpenEtiket={
          canEtiket && activeReceipt
            ? () => {
                const target = activeReceipt;
                setActiveReceipt(null);
                setEtiketAutoTriggered(false);
                setEtiketReceipt(target);
              }
            : undefined
        }
      />

      <KasirEtiketPrintModal
        open={Boolean(etiketReceipt)}
        receipt={etiketReceipt}
        profile={profile}
        autoTriggered={etiketAutoTriggered}
        onClose={() => {
          setEtiketReceipt(null);
          setEtiketAutoTriggered(false);
        }}
        onOpenReceipt={
          etiketReceipt
            ? () => {
                const target = etiketReceipt;
                setEtiketReceipt(null);
                setEtiketAutoTriggered(false);
                setActiveReceipt(target);
              }
            : undefined
        }
        showToast={showToast}
      />
    </div>
  );
};
