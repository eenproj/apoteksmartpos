import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  FileDown,
  History,
  MapPin,
  Plus,
  PowerOff,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Tag,
  X,
} from 'lucide-react';
import type {LabelPrintSeed} from '../components/BatchLabelPrintModal';
import {AnimatedDataSheet} from '../components/AnimatedSheet';

const BatchLabelPrintModal = lazy(() =>
  import('../components/BatchLabelPrintModal').then((m) => ({default: m.BatchLabelPrintModal})),
);
const InventoryControlPanel = lazy(() =>
  import('../components/InventoryControlPanel').then((m) => ({default: m.InventoryControlPanel})),
);
const StockMutationSummaryPanel = lazy(() =>
  import('../components/StockMutationSummaryPanel').then((m) => ({
    default: m.StockMutationSummaryPanel,
  })),
);
const StockOpnameModule = lazy(() =>
  import('../components/StockOpnameModule').then((m) => ({default: m.StockOpnameModule})),
);

const PersediaanTabFallback: React.FC = () => (
  <div className="min-h-[360px] space-y-4">
    <div className="skeleton-shimmer h-20 rounded-2xl border border-slate-200 dark:border-slate-800" />
    <div className="skeleton-shimmer h-64 rounded-2xl border border-slate-200 dark:border-slate-800" />
  </div>
);
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  createOfflineIdempotencyKey,
  getOfflineTenantScope,
  isSafeNetworkOfflineError,
} from '../services/offlineQueue';
import {exportRowsToCsv, formatDateID, formatRupiah, todayInputDate} from '../services/security';
import {
  OPNAME_DISCREPANCY_REASONS,
  type InventoryControlAnalysisResponse,
  type PaginatedResult,
  type StockBatch,
} from '../types/apotek';

export const PersediaanPage: React.FC<{mode: 'stok' | 'opname' | 'kartuStok'}> = ({mode}) => {
  const {hasFeature, setActivePage} = useApotek();

  const persediaanNavTabs = useMemo(
    () =>
      (
        [
          {id: 'stok', label: 'Stok & Batch', icon: Boxes},
          {id: 'opname', label: 'Stok Opname', icon: ClipboardList},
          {id: 'kartuStok', label: 'Kartu Stok', icon: History},
        ] as const
      ).filter((t) => hasFeature(t.id)),
    [hasFeature],
  );

  return (
    <div className="min-w-0 max-w-full space-y-4">
      {persediaanNavTabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Navigasi Persediaan dan Stok"
          className="no-scrollbar max-w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 sm:p-2 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex w-max min-w-full gap-1 sm:gap-1.5">
            {persediaanNavTabs.map((t) => {
              const Icon = t.icon;
              const active = mode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActivePage(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition sm:gap-2 sm:px-3.5 ${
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
      )}
      {mode === 'opname' ? (
        <Suspense fallback={<PersediaanTabFallback />}>
          <StockOpnameModule />
        </Suspense>
      ) : (
        <PersediaanWorkspace mode={mode} />
      )}
    </div>
  );
};

interface QuickFilterItem {
  name: string;
  count: number;
}

const HorizontalFilterStrip: React.FC<{
  label: string;
  ariaLabel: string;
  icon: React.ReactNode;
  items: QuickFilterItem[];
  totalCount: number;
  activeValue: string;
  onSelect: (value: string) => void;
}> = ({label, ariaLabel, icon, items, totalCount, activeValue, onSelect}) => {
  const railRef = useRef<HTMLDivElement>(null);
  const activeBtnRef = useRef<HTMLButtonElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({active: false, startX: 0, startScrollLeft: 0, moved: false});
  const suppressClickRef = useRef(false);
  const hasMountedRef = useRef(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollEdges = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    updateScrollEdges();
    const el = railRef.current;
    if (!el) return;
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollEdges) : null;
    observer?.observe(el);
    window.addEventListener('resize', updateScrollEdges);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollEdges);
    };
  }, [items, updateScrollEdges]);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    activeBtnRef.current?.scrollIntoView({behavior: 'smooth', inline: 'nearest', block: 'nearest'});
  }, [activeValue]);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = railRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;

    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state.active || !railRef.current) return;
      const dx = ev.clientX - state.startX;
      if (!state.moved && Math.abs(dx) > 5) {
        state.moved = true;
      }
      if (state.moved) {
        railRef.current.scrollLeft = state.startScrollLeft - dx;
      }
    };

    const handleUp = () => {
      if (dragStateRef.current.moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      dragStateRef.current.active = false;
      dragStateRef.current.moved = false;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  }, []);

  const handleClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickRef.current = false;
    }
  }, []);

  const isAll = activeValue === 'all';
  const hasOverflow = canScrollLeft || canScrollRight;

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="inline-flex w-[70px] shrink-0 items-center gap-1.5 text-[11px] font-semibold text-slate-500 sm:w-[74px] dark:text-slate-400">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <div className="relative min-w-0 flex-1">
        {canScrollLeft && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-white to-transparent dark:from-slate-900"
          />
        )}
        <div
          ref={railRef}
          role="group"
          aria-label={ariaLabel}
          onScroll={updateScrollEdges}
          onPointerDown={handlePointerDown}
          onClickCapture={handleClickCapture}
          className={`no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain py-0.5 select-none touch-pan-x snap-x snap-proximity ${
            hasOverflow ? 'pr-2 md:cursor-grab md:active:cursor-grabbing' : ''
          }`}
        >
          <button
            ref={isAll ? activeBtnRef : undefined}
            type="button"
            onClick={() => onSelect('all')}
            aria-pressed={isAll}
            className={`inline-flex min-h-[36px] shrink-0 snap-start items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors sm:min-h-[32px] ${
              isAll
                ? 'border-cyan-700 bg-cyan-700 text-white dark:border-cyan-500 dark:bg-cyan-600'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-cyan-700 dark:hover:bg-cyan-950/40'
            }`}
          >
            <span>Semua</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold tabular-nums ${
                isAll
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700/80 dark:text-slate-300'
              }`}
            >
              {totalCount}
            </span>
          </button>
          {items.map(({name, count}) => {
            const active = activeValue.toLowerCase() === name.toLowerCase();
            return (
              <button
                key={name}
                ref={active ? activeBtnRef : undefined}
                type="button"
                onClick={() => onSelect(active ? 'all' : name)}
                aria-pressed={active}
                className={`inline-flex min-h-[36px] shrink-0 snap-start items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors sm:min-h-[32px] ${
                  active
                    ? 'border-cyan-700 bg-cyan-700 text-white dark:border-cyan-500 dark:bg-cyan-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-cyan-700 dark:hover:bg-cyan-950/40'
                }`}
              >
                <span>{name}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold tabular-nums ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-700/80 dark:text-slate-300'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        {canScrollRight && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-white to-transparent dark:from-slate-900"
          />
        )}
      </div>
    </div>
  );
};

const PersediaanWorkspace: React.FC<{mode: 'stok' | 'kartuStok'}> = ({mode}) => {
  const {
    user,
    data,
    hasFeature,
    stockPreset,
    clearStockPreset,
    setActivePage,
    showToast,
    askConfirm,
    refreshBootstrap,
    refreshSidebarCounts,
    enqueueOfflineMutation,
  } = useApotek();

  const isOwner = Boolean(user?.isLicenseOwner);
  const canBatchActions = isOwner || hasFeature('stokKebabAction');
  const canKartuActions = isOwner || hasFeature('kartuStokKebabAction');
  const canControlTab = isOwner || hasFeature('stokKontrolPersediaan') || hasFeature('rencana');
  const canMutationsTab = isOwner || hasFeature('stokMutasiRingkas');
  const canQuickReorder = isOwner || (hasFeature('stokQuickReorder') && hasFeature('rencana'));

  // Stok & Batch state
  const stockSearchRef = useRef<HTMLInputElement>(null);
  const ksSearchRef = useRef<HTMLInputElement>(null);
  const [stokTab, setStokTab] = useState<'batches' | 'control' | 'mutations'>('batches');
  const [controlStatusFilter, setControlStatusFilter] = useState<
    'all' | 'reorder' | 'KRITIS' | 'PERLU_ORDER' | 'OVERSTOCK' | 'AMAN' | 'expiryRisk'
  >('all');
  const [quickReorderBusy, setQuickReorderBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [expiryFilter, setExpiryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [showConditionSummary, setShowConditionSummary] = useState(true);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StockBatch[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);
  const [locModal, setLocModal] = useState<{batchId: string; detail: string} | null>(null);
  const [locSaving, setLocSaving] = useState(false);
  const [selectedBatches, setSelectedBatches] = useState<Record<string, StockBatch>>({});
  const [labelModalSeeds, setLabelModalSeeds] = useState<LabelPrintSeed[] | null>(null);
  const [detailBatch, setDetailBatch] = useState<StockBatch | null>(null);

  // Quick Opname from Stock modal
  const [quickOpModal, setQuickOpModal] = useState<{
    ProdukID: string;
    NamaProduk: string;
    NoBatch: string;
    QtySistem: number;
    QtyFisik: string;
    Expired: string;
    AlasanSelisih?: string;
    Catatan: string;
  } | null>(null);
  const [quickOpSaving, setQuickOpSaving] = useState(false);

  // Kartu Stok state
  const [kartuTab, setKartuTab] = useState<'summary' | 'history'>('summary');
  const [ksProdSearch, setKsProdSearch] = useState('');
  const [ksQuery, setKsQuery] = useState('');
  const [ksProdId, setKsProdId] = useState('');
  const [ksFrom, setKsFrom] = useState('');
  const [ksTo, setKsTo] = useState('');
  const [ksRows, setKsRows] = useState<Array<Record<string, unknown>>>([]);
  const [ksLoading, setKsLoading] = useState(false);
  const [ksPage, setKsPage] = useState(1);
  const [ksServerTotal, setKsServerTotal] = useState(0);
  const [ksServerTotalPages, setKsServerTotalPages] = useState(1);
  const [ksPagedMode, setKsPagedMode] = useState(false);
  const [ksExporting, setKsExporting] = useState(false);
  const [detailMutation, setDetailMutation] = useState<Record<string, unknown> | null>(null);
  const ksPageSize = 50;

  useEffect(() => {
    const trimmed = ksProdSearch.trim();
    if (!trimmed) {
      setKsQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setKsQuery(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [ksProdSearch]);

  const getExpiryBadge = (raw: unknown): {label: string; className: string} | null => {
    const clean = String(raw || '').trim();
    if (!clean) return null;
    const d = new Date(clean.includes('T') ? clean : `${clean.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((d.getTime() - today.getTime()) / 86400000);
    if (diffDays < 0) {
      return {
        label: 'ED Lewat',
        className: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
      };
    }
    if (diffDays <= 90) {
      return {
        label: `${diffDays} hr`,
        className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      };
    }
    return null;
  };

  useEffect(() => {
    if (stokTab === 'control' && !canControlTab) {
      setStokTab('batches');
    } else if (stokTab === 'mutations' && !canMutationsTab) {
      setStokTab('batches');
    }
  }, [stokTab, canControlTab, canMutationsTab]);

  useEffect(() => {
    if (mode === 'stok' && stockPreset) {
      if (stockPreset.tab) {
        if (
          (stockPreset.tab === 'control' && !canControlTab) ||
          (stockPreset.tab === 'mutations' && !canMutationsTab)
        ) {
          setStokTab('batches');
        } else {
          setStokTab(stockPreset.tab);
        }
      }
      if (stockPreset.controlStatusFilter !== undefined) {
        setControlStatusFilter(stockPreset.controlStatusFilter);
      }
      if (stockPreset.search !== undefined) setSearch(stockPreset.search);
      if (stockPreset.expiry !== undefined) setExpiryFilter(stockPreset.expiry);
      if (stockPreset.status !== undefined) setStatusFilter(stockPreset.status);
      if (stockPreset.lowStock !== undefined) setLowStockOnly(stockPreset.lowStock);
      clearStockPreset();
    }
  }, [mode, stockPreset, clearStockPreset, canControlTab, canMutationsTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        if (mode === 'stok' && stokTab === 'control') return;
        e.preventDefault();
        const target = mode === 'kartuStok' ? ksSearchRef.current : stockSearchRef.current;
        target?.focus();
        target?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, stokTab]);

  const criticalLowProducts = useMemo(() => {
    return (data?.master?.produk || []).filter((p) => {
      if (String(p.Status || 'AKTIF').toUpperCase() === 'NONAKTIF') return false;
      const stok = Number(p.Stok ?? 0);
      const min = Number(p.StokMinimal || 0);
      return stok <= 0 || (min > 0 && stok <= min);
    });
  }, [data?.master?.produk]);

  const handleQuickReorderCritical = async () => {
    if (!canQuickReorder || quickReorderBusy) return;
    const activeSuppliers = (data?.master?.supplier || []).filter(
      (s) => String(s.Status || 'AKTIF').toUpperCase() !== 'NONAKTIF',
    );
    if (activeSuppliers.length === 0) {
      showToast('Belum ada Supplier aktif di Master Data.', 'warning');
      return;
    }
    const fallbackSupId = String(activeSuppliers[0].ID);
    setQuickReorderBusy(true);
    try {
      let draftItems: Array<{
        ProdukID: string;
        SupplierID: string;
        Qty: number;
        SatuanID?: string | number;
        HargaBeli: number;
      }> = [];

      try {
        const analysis = await apotekApi.call<InventoryControlAnalysisResponse>(
          'getInventoryControlAnalysis',
          {},
        );
        const needOrder = (analysis?.items || []).filter(
          (it) =>
            (it.stockStatus === 'KRITIS' || it.stockStatus === 'PERLU_ORDER') &&
            it.suggestedOrderQty > 0 &&
            it.inActivePlanQty <= 0,
        );
        draftItems = needOrder.map((it) => ({
          ProdukID: String(it.ProdukID),
          SupplierID: String(it.lastSupplierId || fallbackSupId),
          Qty: Math.max(1, Math.ceil(Number(it.suggestedOrderQty))),
          SatuanID: it.SatuanID || '',
          HargaBeli: Math.max(0, Number(it.lastBuyPrice || it.HargaBeli || 0)),
        }));
      } catch {
        draftItems = [];
      }

      if (draftItems.length === 0) {
        draftItems = criticalLowProducts.map((p) => {
          const stok = Math.max(0, Number(p.Stok ?? 0));
          const targetMax = Number(p.StokMaksimal || 0) || Math.max(Number(p.StokMinimal || 0) * 2, 10);
          return {
            ProdukID: String(p.ID),
            SupplierID: fallbackSupId,
            Qty: Math.max(1, Math.ceil(targetMax - stok)),
            SatuanID: p.SatuanID || '',
            HargaBeli: Math.max(0, Number(p.HargaBeli || 0)),
          };
        });
      }

      if (draftItems.length === 0) {
        showToast('Semua produk stok kritis sudah aman atau berada di antrean rencana aktif.', 'info');
        return;
      }

      const ok = await askConfirm({
        title: 'Buat Rencana Pembelian Stok Kritis (1-Klik)',
        message: `Masukkan ${draftItems.length} produk yang membutuhkan order segera ke daftar Rencana Pembelian? (Produk yang sudah ada di antrean aktif akan otomatis dilewati)`,
        confirmText: `Buat ${draftItems.length} Rencana`,
      });
      if (!ok) return;

      const res = await apotekApi.call<{
        ok: boolean;
        createdCount: number;
        skippedCount: number;
      }>('createPurchasePlansFromRecommendations', draftItems, {fromQuickReorder: true});

      const created = Number(res?.createdCount || 0);
      const skipped = Number(res?.skippedCount || 0);
      if (created > 0) {
        showToast(
          `${created} produk stok kritis ditambahkan ke Rencana Pembelian${
            skipped > 0 ? ` (${skipped} sudah ada di antrean)` : ''
          }.`,
        );
        void refreshSidebarCounts();
      } else {
        showToast(
          skipped > 0
            ? `Semua produk (${skipped}) sudah berada di antrean Rencana Pembelian aktif.`
            : 'Tidak ada rencana pembelian baru yang dibuat.',
          'warning',
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membuat rencana stok kritis otomatis.',
        'error',
      );
    } finally {
      setQuickReorderBusy(false);
    }
  };

  const conditionStats = useMemo(() => {
    const prods = data?.master?.produk || [];
    let sellable = 0;
    let inactive = 0;
    let potentialLoss = 0;
    let negativeStock = 0;
    prods.forEach((p) => {
      const st = String(p.Status || 'AKTIF').toUpperCase();
      const stok = Number(p.Stok ?? 0);
      if (st !== 'AKTIF') inactive += 1;
      else if (stok > 0) sellable += 1;
      if (Number(p.HargaJual || 0) < Number(p.HargaBeli || 0)) potentialLoss += 1;
      if (stok < 0) negativeStock += 1;
    });
    return {sellable, inactive, potentialLoss, negativeStock};
  }, [data]);

  const opProductsById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data>['master']['produk'][number]>();
    (data?.master?.produk || []).forEach((p) => {
      map.set(String(p.ID), p);
    });
    return map;
  }, [data?.master?.produk]);

  const quickCategoryStats = useMemo(() => {
    const categoryNames = new Map<string, string>();
    const categoryNameById = new Map<string, string>();
    (data?.master?.kategori || []).forEach((item) => {
      const name = String(item.Nama || '').trim();
      if (name) categoryNameById.set(String(item.ID), name);
      if (String(item.Status || 'AKTIF').toUpperCase() === 'NONAKTIF') return;
      if (!name) return;
      const key = name.toLowerCase();
      if (!categoryNames.has(key)) categoryNames.set(key, name);
    });

    const productsByCat = new Map<string, Set<string>>();
    const allProductIds = new Set<string>();
    const register = (produkId: string, catNameRaw: string) => {
      const pid = produkId.trim();
      if (pid) allProductIds.add(pid);
      const catName = catNameRaw.trim();
      if (!catName) return;
      const key = catName.toLowerCase();
      if (!categoryNames.has(key)) categoryNames.set(key, catName);
      if (!pid) return;
      let bucket = productsByCat.get(key);
      if (!bucket) {
        bucket = new Set<string>();
        productsByCat.set(key, bucket);
      }
      bucket.add(pid);
    };

    (data?.master?.produk || []).forEach((p) => {
      if (String(p.Status || 'AKTIF').toUpperCase() === 'NONAKTIF') return;
      const catName =
        String(p.KategoriNama || '').trim() ||
        categoryNameById.get(String(p.KategoriID ?? '')) ||
        '';
      register(String(p.ID ?? ''), catName);
    });

    rows.forEach((r) => {
      const catName = String(r.Kategori || '').trim();
      if (!catName) return;
      const pid = String(r.ProdukID ?? '').trim();
      if (pid && !allProductIds.has(pid)) {
        register(pid, catName);
      } else {
        const key = catName.toLowerCase();
        if (!categoryNames.has(key)) categoryNames.set(key, catName);
      }
    });

    const items = Array.from(categoryNames.entries())
      .map(([key, name]) => ({
        name,
        count: productsByCat.get(key)?.size || 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));

    return {
      totalCount: allProductIds.size,
      items,
    };
  }, [data?.master?.kategori, data?.master?.produk, rows]);

  const quickLocationStats = useMemo(() => {
    const locationNames = new Map<string, string>();
    const locationNameById = new Map<string, string>();
    (data?.master?.rak || []).forEach((item) => {
      const name = String(item.Nama || '').trim();
      if (name) locationNameById.set(String(item.ID), name);
      if (String(item.Status || 'AKTIF').toUpperCase() === 'NONAKTIF') return;
      if (!name) return;
      const key = name.toLowerCase();
      if (!locationNames.has(key)) locationNames.set(key, name);
    });

    const productsByLoc = new Map<string, Set<string>>();
    const allProductIds = new Set<string>();
    const register = (produkId: string, locNameRaw: string) => {
      const pid = produkId.trim();
      if (pid) allProductIds.add(pid);
      const locName = locNameRaw.trim();
      if (!locName) return;
      const key = locName.toLowerCase();
      if (!locationNames.has(key)) locationNames.set(key, locName);
      if (!pid) return;
      let bucket = productsByLoc.get(key);
      if (!bucket) {
        bucket = new Set<string>();
        productsByLoc.set(key, bucket);
      }
      bucket.add(pid);
    };

    (data?.master?.produk || []).forEach((p) => {
      if (String(p.Status || 'AKTIF').toUpperCase() === 'NONAKTIF') return;
      const locName =
        String(p.RakNama || '').trim() ||
        locationNameById.get(String(p.RakID ?? '')) ||
        '';
      register(String(p.ID ?? ''), locName);
    });

    rows.forEach((r) => {
      const locName = String(r.LokasiRak || '').trim();
      if (!locName) return;
      const pid = String(r.ProdukID ?? '').trim();
      if (pid && !allProductIds.has(pid)) {
        register(pid, locName);
      } else {
        const key = locName.toLowerCase();
        if (!locationNames.has(key)) locationNames.set(key, locName);
      }
    });

    const items = Array.from(locationNames.entries())
      .map(([key, name]) => ({
        name,
        count: productsByLoc.get(key)?.size || 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));

    return {
      totalCount: allProductIds.size,
      items,
    };
  }, [data?.master?.rak, data?.master?.produk, rows]);

  const displayedRows = useMemo(() => {
    const catTarget = categoryFilter !== 'all' ? categoryFilter.trim().toLowerCase() : '';
    const locTarget = locationFilter !== 'all' ? locationFilter.trim().toLowerCase() : '';
    if (!catTarget && !locTarget) return rows;
    return rows.filter((r) => {
      if (catTarget && String(r.Kategori || '').trim().toLowerCase() !== catTarget) return false;
      if (
        locTarget &&
        String(r.LokasiRak || '').trim().toLowerCase() !== locTarget &&
        String(r.LokasiDetail || '').trim().toLowerCase() !== locTarget
      ) {
        return false;
      }
      return true;
    });
  }, [rows, categoryFilter, locationFilter]);

  const loadInventory = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'stok') return;
      setLoading(true);
      try {
        const fallbackQuery =
          search ||
          (categoryFilter !== 'all'
            ? categoryFilter
            : locationFilter !== 'all'
              ? locationFilter
              : '');
        const res = await apotekApi.call<PaginatedResult<StockBatch>>(
          'getInventoryPage',
          targetPage,
          25,
          {
            q: fallbackQuery,
            category: categoryFilter,
            location: locationFilter,
            expiry: expiryFilter,
            status: statusFilter,
            lowStock: lowStockOnly,
          },
        );
        setRows(Array.isArray(res?.rows) ? res.rows : []);
        setPage(Number(res?.page || targetPage));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
        setTotalRecords(Number(res?.totalRecords || 0));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat stok batch.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, search, categoryFilter, locationFilter, expiryFilter, statusFilter, lowStockOnly, showToast],
  );

  useEffect(() => {
    if (mode === 'stok') void loadInventory(1);
  }, [mode, loadInventory]);



  const loadStockCard = useCallback(
    async (targetPage = 1, forceFresh = false, queryOverride?: string) => {
      if (mode !== 'kartuStok') return;
      const effectiveQuery = (queryOverride !== undefined ? queryOverride : ksQuery).trim();
      setKsLoading(true);
      setKsPage(targetPage);
      const invoke = <T,>(method: string, ...args: unknown[]) =>
        forceFresh ? apotekApi.callFresh<T>(method, ...args) : apotekApi.call<T>(method, ...args);
      try {
        try {
          const paged = await invoke<{
            rows?: Array<Record<string, unknown>>;
            page?: number;
            total?: number;
            totalRecords?: number;
            totalPages?: number;
          }>('getStockCardPage', ksProdId, ksFrom, ksTo, targetPage, ksPageSize, effectiveQuery);
          if (paged && Array.isArray(paged.rows)) {
            setKsRows(paged.rows);
            setKsPage(Math.max(1, Number(paged.page || targetPage)));
            setKsServerTotal(Number(paged.total ?? paged.totalRecords ?? paged.rows.length));
            setKsServerTotalPages(Math.max(1, Number(paged.totalPages || 1)));
            setKsPagedMode(true);
            return;
          }
        } catch {
          // Fallback to full getStockCard for older GAS deployments
        }
        const res = await invoke<Array<Record<string, unknown>>>(
          'getStockCard',
          ksProdId,
          ksFrom,
          ksTo,
          effectiveQuery,
        );
        setKsRows(Array.isArray(res) ? res : []);
        setKsPage(1);
        setKsPagedMode(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat kartu stok.', 'error');
      } finally {
        setKsLoading(false);
      }
    },
    [mode, ksProdId, ksFrom, ksTo, ksQuery, showToast],
  );

  useEffect(() => {
    if (mode === 'kartuStok') void loadStockCard(1, false);
  }, [mode, loadStockCard]);

  const saveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locModal) return;
    setLocSaving(true);
    try {
      await apotekApi.call('updateBatchLocation', locModal.batchId, locModal.detail.trim());
      showToast('Lokasi penyimpanan batch diperbarui.');
      setLocModal(null);
      void loadInventory(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui lokasi.', 'error');
    } finally {
      setLocSaving(false);
    }
  };

  const submitQuickOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickOpModal) return;
    setQuickOpSaving(true);
    const idempotencyKey = createOfflineIdempotencyKey('OPN', quickOpModal.NoBatch);
    const payload: Record<string, unknown> = {
      tanggal: todayInputDate(),
      ProdukID: quickOpModal.ProdukID,
      NoBatch: quickOpModal.NoBatch,
      QtyFisik: Number(quickOpModal.QtyFisik),
      Expired: quickOpModal.Expired,
      AlasanSelisih: quickOpModal.AlasanSelisih || '',
      Catatan: quickOpModal.Catatan.trim() || 'Opname cepat dari tabel stok',
      idempotencyKey,
    };
    const queueQuickOpname = () => {
      const saved = enqueueOfflineMutation({
        id: idempotencyKey,
        kind: 'stockOpname',
        method: 'saveStockOpname',
        label: 'Stok Opname',
        summary: `${quickOpModal.NoBatch} · Qty ${Number(quickOpModal.QtyFisik)}`,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        tenantScope: getOfflineTenantScope(user) || undefined,
        payload,
      });
      if (saved) {
        showToast(
          `Opname batch ${quickOpModal.NoBatch} disimpan ke antrean offline dan akan dikirim saat sinyal stabil.`,
          'warning',
        );
        setQuickOpModal(null);
      } else {
        showToast('Gagal menyimpan opname ke antrean offline.', 'error');
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueQuickOpname();
      setQuickOpSaving(false);
      return;
    }
    try {
      await apotekApi.call('saveStockOpname', payload);
      showToast(`Opname batch ${quickOpModal.NoBatch} berhasil disimpan.`);
      setQuickOpModal(null);
      await refreshBootstrap();
      void loadInventory(page);
    } catch (err) {
      if (isSafeNetworkOfflineError(err)) {
        queueQuickOpname();
      } else {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan opname cepat.', 'error');
      }
    } finally {
      setQuickOpSaving(false);
    }
  };

  const handleDeactivateProduct = async (batch: StockBatch) => {
    const ok = await askConfirm({
      title: 'Nonaktifkan Produk',
      message: `Nonaktifkan produk "${batch.NamaProduk}" dari katalog penjualan aktif?`,
      confirmText: 'Nonaktifkan',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteMaster', 'produk', batch.ProdukID);
      showToast(`${batch.NamaProduk} dinonaktifkan.`);
      await refreshBootstrap();
      void loadInventory(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menonaktifkan produk.', 'error');
    }
  };



  const filteredKsProducts = useMemo(() => {
    const q = ksProdSearch.trim().toLowerCase();
    const list = data?.master?.produk || [];
    if (!q) return list;
    return list.filter((p) =>
      [p.NamaProduk, p.KodeProduk, p.Barcode].some((v) => String(v || '').toLowerCase().includes(q)),
    );
  }, [data, ksProdSearch]);

  const matchesStockCardQuery = useCallback(
    (r: Record<string, unknown>, rawQuery: string): boolean => {
      const q = rawQuery.trim().toLowerCase();
      if (!q) return true;
      const prod = opProductsById.get(String(r.ProdukID || ''));
      return [
        r.NoBatch,
        r.NamaProduk,
        prod?.NamaProduk,
        prod?.KodeProduk,
        prod?.Barcode,
        r.Ref,
        r.Jenis,
        r.Keterangan,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    },
    [opProductsById],
  );

  const filteredKsRows = useMemo(() => {
    const q = ksProdSearch.trim();
    if (!q) return ksRows;
    return ksRows.filter((r) => matchesStockCardQuery(r, q));
  }, [ksRows, ksProdSearch, matchesStockCardQuery]);

  const ksClientFilteredOnPaged =
    ksPagedMode && ksProdSearch.trim().length > 0 && filteredKsRows.length !== ksRows.length;
  const ksTotalCount =
    ksPagedMode && !ksClientFilteredOnPaged ? ksServerTotal : filteredKsRows.length;
  const ksTotalPages =
    ksPagedMode && !ksClientFilteredOnPaged
      ? Math.max(1, ksServerTotalPages)
      : Math.max(1, Math.ceil(filteredKsRows.length / ksPageSize));
  const ksSlice = useMemo(
    () =>
      ksPagedMode && !ksClientFilteredOnPaged
        ? filteredKsRows
        : filteredKsRows.slice((ksPage - 1) * ksPageSize, ksPage * ksPageSize),
    [ksPagedMode, ksClientFilteredOnPaged, filteredKsRows, ksPage],
  );

  const handleExportStockCardCsv = async () => {
    setKsExporting(true);
    const activeQ = ksProdSearch.trim();
    try {
      let exportRows = filteredKsRows;
      if (ksPagedMode && ksTotalCount > filteredKsRows.length) {
        try {
          const allRows = await apotekApi.call<Array<Record<string, unknown>>>(
            'getStockCard',
            ksProdId,
            ksFrom,
            ksTo,
            activeQ,
          );
          if (Array.isArray(allRows) && allRows.length > 0) {
            exportRows = activeQ
              ? allRows.filter((r) => matchesStockCardQuery(r, activeQ))
              : allRows;
          }
        } catch {
          // Fall back to visible page rows if full fetch fails
        }
      }
      exportRowsToCsv(
        `kartu_stok_${todayInputDate()}.csv`,
        ['Tanggal', 'Produk', 'Jenis Mutasi', 'Ref', 'Batch', 'Masuk', 'Keluar', 'Saldo'],
        exportRows.map((r) => [
          formatDateID(r.Tanggal),
          r.NamaProduk || '-',
          r.Jenis || r.Keterangan || '-',
          r.Ref || '-',
          r.NoBatch || '-',
          Number(r.QtyMasuk ?? r.Masuk ?? 0),
          Number(r.QtyKeluar ?? r.Keluar ?? 0),
          Number(r.Saldo || 0),
        ]),
      );
    } finally {
      setKsExporting(false);
    }
  };



  if (mode === 'kartuStok') {
    return (
      <div className="min-w-0 max-w-full space-y-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setKartuTab('summary')}
              className={`shrink-0 flex-1 rounded-lg px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-3.5 ${
                kartuTab === 'summary'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Ringkasan Mutasi
            </button>
            <button
              type="button"
              onClick={() => setKartuTab('history')}
              className={`shrink-0 flex-1 rounded-lg px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-3.5 ${
                kartuTab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Riwayat Mutasi
            </button>
          </div>
        </div>

        {kartuTab === 'summary' ? (
          <Suspense fallback={<PersediaanTabFallback />}>
            <StockMutationSummaryPanel
              selectedProductId={ksProdId}
              onSelectProductForCard={(pid, from, to) => {
                setKsProdId(pid);
                setKsFrom(from);
                setKsTo(to);
                setKartuTab('history');
              }}
            />
          </Suspense>
        ) : (
          <section className="min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5">
          <div className="relative col-span-2 sm:col-span-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              ref={ksSearchRef}
              type="search"
              value={ksProdSearch}
              onChange={(e) => setKsProdSearch(e.target.value)}
              placeholder="Cari produk, kode, barcode, no. batch... (F3)"
              aria-label="Cari produk, kode, barcode, atau nomor batch pada riwayat mutasi"
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={ksProdId}
            onChange={(e) => setKsProdId(e.target.value)}
            className="col-span-2 min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">Semua Produk ({filteredKsProducts.length})</option>
            {filteredKsProducts.map((p) => (
              <option key={String(p.ID)} value={String(p.ID)}>
                {p.NamaProduk} ({p.KodeProduk})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={ksFrom}
            onChange={(e) => setKsFrom(e.target.value)}
            className="min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:px-3 dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="date"
            value={ksTo}
            onChange={(e) => setKsTo(e.target.value)}
            className="min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:px-3 dark:border-slate-700 dark:bg-slate-800"
          />
          <div className="col-span-2 flex gap-2 lg:col-span-1">
            <button
              type="button"
              onClick={() => {
                const immediate = ksProdSearch.trim();
                setKsQuery(immediate);
                void loadStockCard(1, true, immediate);
              }}
              className="flex-1 rounded-xl bg-cyan-700 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-800"
            >
              Muat
            </button>
            {canKartuActions && (
              <button
                type="button"
                disabled={!filteredKsRows.length || ksExporting}
                onClick={() => void handleExportStockCardCsv()}
                title="Ekspor CSV"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>{ksExporting ? '...' : 'CSV'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-2.5 md:hidden">
          {ksLoading ? (
            <div className="rounded-xl border border-slate-200 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
              Memuat mutasi stok...
            </div>
          ) : ksSlice.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
              Tidak ada riwayat mutasi untuk filter ini.
            </div>
          ) : (
            ksSlice.map((row, idx) => {
              const masuk = Number(row.QtyMasuk ?? row.Masuk ?? 0);
              const keluar = Number(row.QtyKeluar ?? row.Keluar ?? 0);
              const saldo = Number(row.Saldo || 0);
              return (
                <div
                  key={idx}
                  onClick={() => setDetailMutation(row)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {String(row.NamaProduk || '-')}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{formatDateID(row.Tanggal)}</span>
                        <span>·</span>
                        <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                          {String(row.Jenis || row.Keterangan || '-')}
                        </span>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-slate-900 dark:bg-slate-700 dark:text-white">
                      Saldo {saldo}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[11px] tabular-nums dark:border-slate-700/70">
                    <span className="truncate font-mono text-slate-500 dark:text-slate-400">
                      Batch: {String(row.NoBatch || '-')}
                    </span>
                    <div className="flex shrink-0 items-center gap-2 font-mono font-bold">
                      {masuk > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">+{masuk}</span>
                      )}
                      {keluar > 0 && (
                        <span className="text-rose-600 dark:text-rose-400">-{keluar}</span>
                      )}
                      {masuk === 0 && keluar === 0 && <span className="text-slate-400">0</span>}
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
                <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                <th className="py-2.5 pr-3 font-semibold">Produk</th>
                <th className="py-2.5 pr-3 font-semibold">Jenis Mutasi</th>
                <th className="py-2.5 pr-3 font-semibold">Batch</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Masuk</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Keluar</th>
                <th className="py-2.5 text-right font-semibold">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ksLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Memuat mutasi stok...
                  </td>
                </tr>
              ) : ksSlice.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Tidak ada riwayat mutasi untuk filter ini.
                  </td>
                </tr>
              ) : (
                ksSlice.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-3 font-mono">{formatDateID(row.Tanggal)}</td>
                    <td className="py-2.5 pr-3 font-medium">{String(row.NamaProduk || '-')}</td>
                    <td className="py-2.5 pr-3">
                      {String(row.Jenis || row.Keterangan || '-')}
                      {row.Ref ? (
                        <span className="ml-1 font-mono text-[10px] text-slate-400">
                          ({String(row.Ref)})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{String(row.NoBatch || '-')}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-emerald-600 tabular-nums">
                      {Number(row.QtyMasuk ?? row.Masuk ?? 0)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-rose-600 tabular-nums">
                      {Number(row.QtyKeluar ?? row.Keluar ?? 0)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums">
                      {Number(row.Saldo || 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>
            Total {ksTotalCount} mutasi · Halaman {ksPage} / {ksTotalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={ksPage <= 1 || ksLoading}
              onClick={() => {
                const prevPage = Math.max(1, ksPage - 1);
                if (ksPagedMode) void loadStockCard(prevPage, false);
                else setKsPage(prevPage);
              }}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={ksPage >= ksTotalPages || ksLoading}
              onClick={() => {
                const nextPage = Math.min(ksTotalPages, ksPage + 1);
                if (ksPagedMode) void loadStockCard(nextPage, false);
                else setKsPage(nextPage);
              }}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>
        )}

        <AnimatedDataSheet data={detailMutation}>
          {(mut, anim) => {
            const masuk = Number(mut.QtyMasuk ?? mut.Masuk ?? 0);
            const keluar = Number(mut.QtyKeluar ?? mut.Keluar ?? 0);
            const saldo = Number(mut.Saldo || 0);
            return (
              <div
                onClick={() => setDetailMutation(null)}
                className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`${anim.panelClass} flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
                >
                  <div className="flex justify-center pt-2 sm:hidden">
                    <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                    <div className="min-w-0 pr-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Detail Mutasi Kartu Stok
                      </h3>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                        {formatDateID(mut.Tanggal)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailMutation(null)}
                      aria-label="Tutup detail mutasi"
                      className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="sheet-scroll-body space-y-3 overflow-y-auto p-5 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[11px] text-slate-500">Produk Obat</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                        {String(mut.NamaProduk || '-')}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/30">
                        <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Masuk
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
                          +{masuk}
                        </div>
                      </div>
                      <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 dark:border-rose-900 dark:bg-rose-950/30">
                        <div className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                          Keluar
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-extrabold text-rose-700 tabular-nums dark:text-rose-300">
                          -{keluar}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                        <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Saldo Akhir
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                          {saldo}
                        </div>
                      </div>
                    </div>
                    <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      <div className="flex justify-between gap-3 px-3 py-2.5">
                        <dt className="text-slate-500">Jenis Mutasi</dt>
                        <dd className="text-right font-semibold text-slate-900 dark:text-white">
                          {String(mut.Jenis || mut.Keterangan || '-')}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3 px-3 py-2.5">
                        <dt className="text-slate-500">No. Batch</dt>
                        <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                          {String(mut.NoBatch || '-')}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3 px-3 py-2.5">
                        <dt className="text-slate-500">Referensi</dt>
                        <dd className="font-mono text-slate-900 dark:text-white">
                          {String(mut.Ref || '-')}
                        </dd>
                      </div>
                      {mut.Keterangan && mut.Jenis && String(mut.Keterangan) !== String(mut.Jenis) ? (
                        <div className="px-3 py-2.5">
                          <dt className="text-slate-500">Keterangan</dt>
                          <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                            {String(mut.Keterangan)}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                  <div className="border-t border-slate-200 px-5 py-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setDetailMutation(null)}
                      className="min-h-[42px] w-full rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            );
          }}
        </AnimatedDataSheet>
      </div>
    );
  }

  const selectedBatchList = Object.values(selectedBatches);
  const selectedBatchCount = selectedBatchList.length;

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (locationFilter !== 'all' ? 1 : 0) +
    (expiryFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (lowStockOnly ? 1 : 0);

  const resetAllStockFilters = () => {
    setSearch('');
    setCategoryFilter('all');
    setLocationFilter('all');
    setExpiryFilter('all');
    setStatusFilter('all');
    setLowStockOnly(false);
  };

  const buildBatchLabelSeed = (b: StockBatch, idx: number): LabelPrintSeed => {
    const master = opProductsById.get(String(b.ProdukID));
    const batchNo = String(b.NoBatch || 'DEFAULT').trim();
    return {
      key: `${String(b.ProdukID)}|${batchNo.toUpperCase()}_${String(b.ID || idx)}`,
      ProdukID: String(b.ProdukID),
      KodeProduk: b.KodeProduk || master?.KodeProduk || '',
      Barcode: master?.Barcode || '',
      NamaProduk: b.NamaProduk || master?.NamaProduk || '',
      Satuan: b.Satuan || master?.Satuan || '',
      NoBatch: batchNo,
      Expired: b.Expired ? String(b.Expired).slice(0, 10) : '',
      QtyStok: Number(b.Qty ?? 0),
      HargaJual: Number(master?.HargaJual || 0),
      LokasiRak: b.LokasiRak || master?.RakNama || '',
      LokasiDetail: b.LokasiDetail || '',
      copies: 1,
      source: 'batch',
    };
  };

  const openBulkLabelPrint = () => {
    const chosen = selectedBatchCount > 0 ? selectedBatchList : displayedRows;
    if (chosen.length === 0) {
      showToast('Tidak ada batch persediaan untuk dicetak.', 'warning');
      return;
    }
    setLabelModalSeeds(chosen.map((b, idx) => buildBatchLabelSeed(b, idx)));
  };

  const getStatusPillClass = (status: string) => {
    if (status === 'NEGATIF') {
      return 'bg-rose-100 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70';
    }
    if (status === 'KOSONG') {
      return 'bg-amber-100 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70';
    }
    if (status === 'NORMAL') {
      return 'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200/80 dark:bg-cyan-950/60 dark:text-cyan-300 dark:ring-cyan-800/70';
    }
    return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70';
  };

  return (
    <div className="min-w-0 max-w-full space-y-3.5 sm:space-y-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setStokTab('batches')}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-3.5 ${
              stokTab === 'batches'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Stok &amp; Batch (FEFO)
          </button>
          {canControlTab && (
            <button
              type="button"
              onClick={() => setStokTab('control')}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-3.5 ${
                stokTab === 'control'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Kontrol Persediaan
            </button>
          )}
          {canMutationsTab && (
            <button
              type="button"
              onClick={() => setStokTab('mutations')}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-3.5 ${
                stokTab === 'mutations'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Ringkasan Mutasi
            </button>
          )}
        </div>

        {stokTab === 'batches' && (
          <div className="flex w-full flex-nowrap items-center gap-2 sm:w-auto sm:flex-wrap">
            {selectedBatchCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedBatches({})}
                className="min-h-[38px] shrink-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-600 hover:bg-slate-50 sm:min-h-[34px] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <span className="sm:hidden">Batal ({selectedBatchCount})</span>
                <span className="hidden sm:inline">Batal Pilih ({selectedBatchCount})</span>
              </button>
            )}
            <button
              type="button"
              disabled={displayedRows.length === 0 && selectedBatchCount === 0}
              onClick={openBulkLabelPrint}
              className="inline-flex min-h-[38px] min-w-0 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-white shadow-xs transition-colors hover:bg-cyan-800 disabled:opacity-40 sm:min-h-[34px] sm:flex-none sm:py-1.5"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate sm:hidden">
                {selectedBatchCount > 0
                  ? `Cetak Label (${selectedBatchCount})`
                  : 'Cetak Label FEFO'}
              </span>
              <span className="hidden sm:inline">
                {selectedBatchCount > 0
                  ? `Cetak Label FEFO (${selectedBatchCount})`
                  : 'Cetak Label QR/Barcode FEFO'}
              </span>
            </button>
          </div>
        )}
      </div>

      {stokTab === 'control' && canControlTab ? (
        <Suspense fallback={<PersediaanTabFallback />}>
          <InventoryControlPanel
            defaultStatusFilter={controlStatusFilter}
            onJumpToBatches={(q) => {
              setSearch(q);
              setExpiryFilter('all');
              setStatusFilter('all');
              setLowStockOnly(false);
              setStokTab('batches');
            }}
          />
        </Suspense>
      ) : stokTab === 'mutations' && canMutationsTab ? (
        <Suspense fallback={<PersediaanTabFallback />}>
          <StockMutationSummaryPanel
            onSelectProductForCard={(pid, from, to) => {
              setKsProdId(pid);
              setKsFrom(from);
              setKsTo(to);
              setKartuTab('history');
              setActivePage('kartuStok');
            }}
          />
        </Suspense>
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
              Ringkasan Kondisi Persediaan
            </h3>
            {!showConditionSummary && (
              <span className="hidden truncate font-mono text-[11px] text-slate-500 sm:inline">
                {conditionStats.sellable} dijual · {conditionStats.negativeStock} negatif
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowConditionSummary((v) => !v)}
            className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <span>{showConditionSummary ? 'Sembunyikan' : 'Tampilkan'}</span>
            {showConditionSummary ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
        {showConditionSummary && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => setStatusFilter((prev) => (prev === 'POSITIF' ? 'all' : 'POSITIF'))}
                aria-pressed={statusFilter === 'POSITIF'}
                className={`group rounded-xl border p-3 text-left transition-colors ${
                  statusFilter === 'POSITIF'
                    ? 'border-emerald-400 bg-emerald-50 ring-1 ring-emerald-300 dark:border-emerald-700 dark:bg-emerald-950/50 dark:ring-emerald-800'
                    : 'border-slate-200/80 bg-slate-50/70 hover:border-emerald-300 hover:bg-emerald-50/50 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-emerald-800/70'
                }`}
              >
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Produk Dijual
                </div>
                <div className="mt-1 flex items-baseline gap-1 font-mono text-base font-extrabold text-emerald-600 tabular-nums sm:text-lg dark:text-emerald-400">
                  <span>{conditionStats.sellable}</span>
                  <span className="font-sans text-[10px] font-semibold text-slate-500">produk</span>
                </div>
              </button>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Produk Nonaktif
                </div>
                <div className="mt-1 flex items-baseline gap-1 font-mono text-base font-extrabold text-slate-700 tabular-nums sm:text-lg dark:text-slate-200">
                  <span>{conditionStats.inactive}</span>
                  <span className="font-sans text-[10px] font-semibold text-slate-500">produk</span>
                </div>
              </div>
              <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                <div className="text-[11px] font-medium text-amber-800/80 dark:text-amber-300/90">
                  Potensi Rugi (HJ &lt; HB)
                </div>
                <div className="mt-1 flex items-baseline gap-1 font-mono text-base font-extrabold text-amber-600 tabular-nums sm:text-lg dark:text-amber-400">
                  <span>{conditionStats.potentialLoss}</span>
                  <span className="font-sans text-[10px] font-semibold text-amber-700/70 dark:text-amber-300/70">
                    produk
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatusFilter((prev) => (prev === 'NEGATIF' ? 'all' : 'NEGATIF'))}
                aria-pressed={statusFilter === 'NEGATIF'}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  statusFilter === 'NEGATIF'
                    ? 'border-rose-400 bg-rose-50 ring-1 ring-rose-300 dark:border-rose-700 dark:bg-rose-950/50 dark:ring-rose-800'
                    : 'border-rose-200/70 bg-rose-50/40 hover:border-rose-300 hover:bg-rose-50/80 dark:border-rose-900/50 dark:bg-rose-950/20 dark:hover:border-rose-800/70'
                }`}
              >
                <div className="text-[11px] font-medium text-rose-800/80 dark:text-rose-300/90">
                  Stok Negatif
                </div>
                <div className="mt-1 flex items-baseline gap-1 font-mono text-base font-extrabold text-rose-600 tabular-nums sm:text-lg dark:text-rose-400">
                  <span>{conditionStats.negativeStock}</span>
                  <span className="font-sans text-[10px] font-semibold text-rose-700/70 dark:text-rose-300/70">
                    produk
                  </span>
                </div>
              </button>
            </div>
            {criticalLowProducts.length > 0 && (
              <div className="mt-3 flex flex-col justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center dark:border-amber-900/60 dark:bg-amber-950/30">
                <div className="flex items-start gap-2 text-amber-900 sm:items-center dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 sm:mt-0 dark:text-amber-400" />
                  <span>
                    <strong className="font-mono">{criticalLowProducts.length}</strong> produk berada pada atau di bawah stok minimal.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLowStockOnly((v) => !v)}
                    className={`min-h-[34px] flex-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors sm:min-h-[30px] sm:flex-none ${
                      lowStockOnly
                        ? 'border-amber-700 bg-amber-700 text-white'
                        : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300'
                    }`}
                  >
                    {lowStockOnly ? 'Tampilkan Semua' : 'Filter Stok Menipis'}
                  </button>
                  {canQuickReorder && (
                    <button
                      type="button"
                      disabled={quickReorderBusy}
                      onClick={() => void handleQuickReorderCritical()}
                      className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-[30px] sm:flex-none"
                    >
                      <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {quickReorderBusy
                          ? 'Menyiapkan...'
                          : `Rencana Stok Kritis (${criticalLowProducts.length})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        {/* Filter Toolbar */}
        <div className="grid grid-cols-2 gap-2 sm:gap-2.5 md:grid-cols-4 xl:grid-cols-12">
          <div className="relative col-span-2 md:col-span-2 xl:col-span-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={stockSearchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari obat, kode, barcode, no. batch, rak... (F3)"
              aria-label="Cari obat, kode, barcode, nomor batch, atau rak"
              className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs outline-none transition-colors focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={expiryFilter}
            onChange={(e) => setExpiryFilter(e.target.value)}
            aria-label="Filter masa berlaku"
            className="min-h-[38px] min-w-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-cyan-700 sm:px-3 xl:col-span-2 dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">Semua Masa Berlaku</option>
            <option value="expired">Sudah Kadaluarsa</option>
            <option value="90d">Expired &lt; 90 Hari</option>
            <option value="3m">Expired &lt; 3 Bulan</option>
            <option value="6m">Expired &lt; 6 Bulan</option>
            <option value="1y">Expired &lt; 1 Tahun</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status stok"
            className="min-h-[38px] min-w-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-cyan-700 sm:px-3 xl:col-span-2 dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">Semua Status Stok</option>
            <option value="POSITIF">Positif</option>
            <option value="NORMAL">Normal</option>
            <option value="KOSONG">Kosong</option>
            <option value="NEGATIF">Negatif</option>
          </select>
          <label
            className={`flex min-h-[38px] min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:justify-start sm:px-3 xl:col-span-2 ${
              lowStockOnly
                ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/70'
            }`}
          >
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-600"
            />
            <span className="truncate">Stok Menipis</span>
          </label>
          <div className="flex min-w-0 items-center gap-1.5 xl:col-span-2">
            <button
              type="button"
              onClick={resetAllStockFilters}
              disabled={activeFilterCount === 0}
              className="inline-flex min-h-[38px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Reset</span>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-cyan-700 px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-white tabular-nums">
                  {activeFilterCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void loadInventory(page)}
              disabled={loading}
              aria-label="Muat ulang data stok"
              title="Muat ulang data stok"
              className="inline-flex min-h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-slate-300 text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Quick Category & Location Filter Strips (always horizontal scroll without visible scrollbar) */}
        {(quickCategoryStats.items.length > 0 || quickLocationStats.items.length > 0) && (
          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            {quickCategoryStats.items.length > 0 && (
              <HorizontalFilterStrip
                label="Kategori"
                ariaLabel="Filter kategori cepat"
                icon={<Tag className="h-3.5 w-3.5 shrink-0" />}
                items={quickCategoryStats.items}
                totalCount={quickCategoryStats.totalCount}
                activeValue={categoryFilter}
                onSelect={setCategoryFilter}
              />
            )}
            {quickLocationStats.items.length > 0 && (
              <HorizontalFilterStrip
                label="Lokasi"
                ariaLabel="Filter lokasi cepat"
                icon={<MapPin className="h-3.5 w-3.5 shrink-0" />}
                items={quickLocationStats.items}
                totalCount={quickLocationStats.totalCount}
                activeValue={locationFilter}
                onSelect={setLocationFilter}
              />
            )}
          </div>
        )}

        {/* Contextual Bulk Selection or Active Filter Strip */}
        {selectedBatchCount > 0 ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-200 bg-cyan-50/80 px-3 py-2 text-xs dark:border-cyan-800/70 dark:bg-cyan-950/40">
            <span className="font-semibold text-cyan-900 dark:text-cyan-200">
              <strong className="font-mono">{selectedBatchCount}</strong> batch dipilih
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedBatches({})}
                className="min-h-[30px] rounded-lg border border-cyan-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-700 dark:bg-slate-900 dark:text-cyan-200"
              >
                Batal Pilih
              </button>
              <button
                type="button"
                onClick={openBulkLabelPrint}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-cyan-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-cyan-800"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Cetak Label ({selectedBatchCount})</span>
              </button>
            </div>
          </div>
        ) : activeFilterCount > 0 ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            <span>
              Menampilkan <strong className="font-mono text-slate-900 dark:text-white">{displayedRows.length}</strong> batch di halaman ini ({activeFilterCount} filter aktif)
            </span>
            <button
              type="button"
              onClick={resetAllStockFilters}
              className="font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
            >
              Hapus semua filter
            </button>
          </div>
        ) : null}

        {/* Smartphone Cards (< md) */}
        <div className="mt-3.5 space-y-2.5 md:hidden">
          {loading ? (
            Array.from({length: 4}).map((_, idx) => (
              <div
                key={`sk-mob-${idx}`}
                className="skeleton-shimmer h-[108px] rounded-xl border border-slate-200 dark:border-slate-800"
              />
            ))
          ) : displayedRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-3 py-10 text-center text-xs text-slate-500 dark:border-slate-700">
              Tidak ada batch persediaan yang cocok.
            </div>
          ) : (
            displayedRows.map((row, idx) => {
              const rowSelectKey = String(row.ID || `${row.ProdukID}|${row.NoBatch || idx}`);
              const isRowSelected = Boolean(selectedBatches[rowSelectKey]);
              const expBadge = getExpiryBadge(row.Expired);
              const isDanger = row.StatusStok === 'NEGATIF' || expBadge?.label === 'Expired';
              const isWarning = !isDanger && (row.StatusStok === 'KOSONG' || Boolean(expBadge));
              const accentClass = isRowSelected
                ? 'border-cyan-400 border-l-cyan-600 bg-cyan-50/50 dark:border-cyan-700 dark:border-l-cyan-400 dark:bg-cyan-950/30'
                : isDanger
                  ? 'border-slate-200 border-l-rose-500 bg-white dark:border-slate-800 dark:border-l-rose-500 dark:bg-slate-800/35'
                  : isWarning
                    ? 'border-slate-200 border-l-amber-500 bg-white dark:border-slate-800 dark:border-l-amber-500 dark:bg-slate-800/35'
                    : 'border-slate-200 border-l-emerald-500/80 bg-white dark:border-slate-800 dark:border-l-emerald-500/80 dark:bg-slate-800/35';

              return (
                <div
                  key={rowSelectKey}
                  onClick={() => setDetailBatch(row)}
                  className={`cursor-pointer rounded-xl border border-l-4 p-3 shadow-2xs transition-colors active:scale-[0.995] ${accentClass}`}
                >
                  <div className="flex items-start gap-2">
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="-m-1 flex shrink-0 cursor-pointer items-center justify-center p-1"
                    >
                      <input
                        type="checkbox"
                        aria-label={`Pilih batch ${row.NamaProduk} ${row.NoBatch || ''}`}
                        checked={isRowSelected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSelectedBatches((prev) => {
                            const next = {...prev};
                            if (checked) next[rowSelectKey] = row;
                            else delete next[rowSelectKey];
                            return next;
                          });
                        }}
                        className="h-4 w-4 rounded accent-cyan-700"
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="line-clamp-2 text-xs leading-snug font-bold text-slate-900 dark:text-white">
                            {row.NamaProduk}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {row.KodeProduk} · {row.Kategori || '-'}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${getStatusPillClass(row.StatusStok)}`}
                          >
                            {row.StatusStok}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLabelModalSeeds([buildBatchLabelSeed(row, idx)]);
                            }}
                            aria-label={`Cetak label ${row.NamaProduk}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-cyan-700 active:bg-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-300"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-700/80 dark:text-slate-200">
                          Batch: {row.NoBatch || '-'}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          ED: {formatDateID(row.Expired)}
                        </span>
                        {expBadge && (
                          <span className={`rounded px-1.5 py-0.5 font-sans text-[10px] font-bold ${expBadge.className}`}>
                            {expBadge.label}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] tabular-nums dark:border-slate-700/70">
                        <span className="inline-flex min-w-0 items-center gap-1 truncate text-slate-500 dark:text-slate-400">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            {[row.LokasiRak, row.LokasiDetail].filter(Boolean).join(', ') || 'Belum diatur'}
                          </span>
                        </span>
                        <div className="flex shrink-0 items-center gap-2 font-mono">
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            {row.Qty} {row.Satuan || ''}
                          </span>
                          <span className="font-semibold text-cyan-700 dark:text-cyan-400">
                            {formatRupiah(Number(row.Qty || 0) * Number(row.HargaBeli || 0))}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Tablet & Desktop Table (md+) */}
        <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
          <table className="w-full min-w-[840px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
              <tr>
                <th className="w-9 py-2.5 pl-3 pr-2">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua batch di halaman ini"
                    checked={
                      displayedRows.length > 0 &&
                      displayedRows.every((r, idx) =>
                        Boolean(
                          selectedBatches[
                            String(r.ID || `${r.ProdukID}|${r.NoBatch || idx}`)
                          ],
                        ),
                      )
                    }
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelectedBatches((prev) => {
                        const next = {...prev};
                        displayedRows.forEach((r, idx) => {
                          const rowKey = String(r.ID || `${r.ProdukID}|${r.NoBatch || idx}`);
                          if (checked) next[rowKey] = r;
                          else delete next[rowKey];
                        });
                        return next;
                      });
                    }}
                    className="h-3.5 w-3.5 accent-cyan-700"
                  />
                </th>
                <th className="px-2.5 py-2.5 font-semibold">Produk</th>
                <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">Batch</th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">Qty</th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">Nilai Batch</th>
                <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">Status</th>
                <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">Kadaluarsa</th>
                <th className="px-2.5 py-2.5 font-semibold">Lokasi Rak</th>
                <th className="py-2.5 pl-2 pr-3 text-right font-semibold whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                Array.from({length: 5}).map((_, idx) => (
                  <tr key={`sk-desk-${idx}`}>
                    <td colSpan={9} className="px-3 py-2.5">
                      <div className="skeleton-shimmer h-6 rounded-md" />
                    </td>
                  </tr>
                ))
              ) : displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Tidak ada batch persediaan yang cocok.
                  </td>
                </tr>
              ) : (
                displayedRows.map((row, idx) => {
                  const rowSelectKey = String(row.ID || `${row.ProdukID}|${row.NoBatch || idx}`);
                  const isRowSelected = Boolean(selectedBatches[rowSelectKey]);
                  const expBadge = getExpiryBadge(row.Expired);
                  return (
                    <tr
                      key={rowSelectKey}
                      onClick={() => setDetailBatch(row)}
                      className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        isRowSelected ? 'bg-cyan-50/60 dark:bg-cyan-950/25' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-3 pr-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Pilih batch ${row.NamaProduk} ${row.NoBatch || ''}`}
                          checked={isRowSelected}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSelectedBatches((prev) => {
                              const next = {...prev};
                              if (checked) next[rowSelectKey] = row;
                              else delete next[rowSelectKey];
                              return next;
                            });
                          }}
                          className="h-3.5 w-3.5 accent-cyan-700"
                        />
                      </td>
                      <td className="max-w-[240px] px-2.5 py-2.5">
                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {row.NamaProduk}
                        </div>
                        <div className="truncate font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                          {row.KodeProduk} · {row.Kategori || '-'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-[11px] whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {row.NoBatch || '-'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono font-bold whitespace-nowrap tabular-nums text-slate-900 dark:text-white">
                        {row.Qty}{' '}
                        <span className="font-sans text-[10px] font-medium text-slate-500">
                          {row.Satuan || ''}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono whitespace-nowrap tabular-nums text-cyan-800 dark:text-cyan-400">
                        {formatRupiah(Number(row.Qty || 0) * Number(row.HargaBeli || 0))}
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-bold ${getStatusPillClass(row.StatusStok)}`}
                        >
                          {row.StatusStok}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <div className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
                          {formatDateID(row.Expired)}
                        </div>
                        {expBadge && (
                          <span
                            className={`mt-0.5 inline-flex rounded px-1.5 py-0.5 text-[9.5px] font-bold ${expBadge.className}`}
                          >
                            {expBadge.label}
                          </span>
                        )}
                      </td>
                      <td className="max-w-[160px] px-2.5 py-2.5 text-slate-600 dark:text-slate-300">
                        <div className="truncate">
                          {[row.LokasiRak, row.LokasiDetail].filter(Boolean).join(', ') || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setLabelModalSeeds([buildBatchLabelSeed(row, idx)])}
                            title="Cetak Label QR Code & Barcode FEFO"
                            className="rounded-lg border border-slate-200 p-1.5 text-cyan-700 hover:bg-cyan-50 dark:border-slate-700 dark:text-cyan-400 dark:hover:bg-cyan-950/40"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                          </button>
                          {canBatchActions && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setLocModal({
                                    batchId: String(row.ID),
                                    detail: row.LokasiDetail || '',
                                  })
                                }
                                title="Atur lokasi rak batch"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                <MapPin className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickOpModal({
                                    ProdukID: String(row.ProdukID),
                                    NamaProduk: row.NamaProduk,
                                    NoBatch: row.NoBatch || 'DEFAULT',
                                    QtySistem: Number(row.Qty ?? 0),
                                    QtyFisik: String(row.Qty ?? 0),
                                    Expired: row.Expired ? String(row.Expired).slice(0, 10) : '',
                                    Catatan: '',
                                  })
                                }
                                title="Stok Opname Cepat"
                                className="rounded-lg border border-slate-200 p-1.5 text-cyan-700 hover:bg-cyan-50 dark:border-slate-700 dark:text-cyan-400"
                              >
                                <ClipboardList className="h-3.5 w-3.5" />
                              </button>
                              {hasFeature('rencana') && (
                                <button
                                  type="button"
                                  onClick={() => setActivePage('rencana')}
                                  title="Buat Rencana Pembelian"
                                  className="rounded-lg border border-slate-200 p-1.5 text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:text-emerald-400"
                                >
                                  <ShoppingBag className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeactivateProduct(row)}
                                title="Nonaktifkan Produk"
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                              >
                                <PowerOff className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800">
          <span className="tabular-nums">
            Total <strong className="font-mono text-slate-700 dark:text-slate-200">{totalRecords}</strong> batch · Hal.{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">{page}</strong> / {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void loadInventory(page - 1)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 sm:min-h-[32px] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void loadInventory(page + 1)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 sm:min-h-[32px] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
        </>
      )}

      <AnimatedDataSheet data={locModal}>
        {(locModal, anim) => (
        <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}>
          <form
            onSubmit={saveLocation}
            className={`${anim.panelClass} w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Atur Lokasi Batch</h3>
              <button
                type="button"
                onClick={() => setLocModal(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={120}
              value={locModal.detail}
              onChange={(e) => setLocModal({...locModal, detail: e.target.value})}
              placeholder="Contoh: Baris 2, Kotak B"
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm sm:py-2 dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-4 flex gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setLocModal(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={locSaving}
                className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
              >
                {locSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={quickOpModal}>
        {(quickOpModal, anim) => (
        <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}>
          <form
            onSubmit={submitQuickOpname}
            className={`${anim.panelClass} max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold">Opname Cepat · {quickOpModal.NamaProduk}</h3>
              <button
                type="button"
                onClick={() => setQuickOpModal(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                <div>
                  <span className="text-slate-500">No. Batch:</span>{' '}
                  <strong className="font-mono">{quickOpModal.NoBatch}</strong>
                </div>
                <div className="font-mono tabular-nums">
                  <span className="text-slate-500">Stok Sistem:</span>{' '}
                  <strong>{quickOpModal.QtySistem}</strong>
                  {quickOpModal.QtyFisik !== '' && Number.isFinite(Number(quickOpModal.QtyFisik)) && (
                    <span
                      className={`ml-2 font-bold ${
                        Number(quickOpModal.QtyFisik) - quickOpModal.QtySistem === 0
                          ? 'text-emerald-600'
                          : Number(quickOpModal.QtyFisik) - quickOpModal.QtySistem > 0
                            ? 'text-cyan-700 dark:text-cyan-400'
                            : 'text-rose-600'
                      }`}
                    >
                      (Selisih:{' '}
                      {Number(quickOpModal.QtyFisik) - quickOpModal.QtySistem > 0
                        ? `+${Number(quickOpModal.QtyFisik) - quickOpModal.QtySistem}`
                        : Number(quickOpModal.QtyFisik) - quickOpModal.QtySistem}
                      )
                    </span>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300">
                  Kuantitas Fisik Sebenarnya
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={quickOpModal.QtyFisik}
                  onChange={(e) => setQuickOpModal({...quickOpModal, QtyFisik: e.target.value})}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300">
                  Tanggal Kedaluwarsa
                </label>
                <input
                  type="date"
                  value={quickOpModal.Expired}
                  onChange={(e) => setQuickOpModal({...quickOpModal, Expired: e.target.value})}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300">
                  Alasan Selisih
                </label>
                <select
                  value={quickOpModal.AlasanSelisih || ''}
                  onChange={(e) =>
                    setQuickOpModal({...quickOpModal, AlasanSelisih: e.target.value})
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Otomatis sesuai selisih...</option>
                  {OPNAME_DISCREPANCY_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300">
                  Catatan
                </label>
                <input
                  type="text"
                  value={quickOpModal.Catatan}
                  onChange={(e) => setQuickOpModal({...quickOpModal, Catatan: e.target.value})}
                  placeholder="Alasan penyesuaian..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="mt-4 flex gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setQuickOpModal(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={quickOpSaving}
                className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0 sm:flex-none"
              >
                {quickOpSaving ? 'Menyimpan...' : 'Simpan Penyesuaian'}
              </button>
            </div>
          </form>
        </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={detailBatch}>
        {(batch, anim) => {
          const expBadge = getExpiryBadge(batch.Expired);
          const batchValue = Number(batch.Qty || 0) * Number(batch.HargaBeli || 0);
          return (
            <div
              onClick={() => setDetailBatch(null)}
              className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="flex justify-center pt-2 sm:hidden">
                  <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                  <div className="min-w-0 pr-2">
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {batch.NamaProduk}
                    </h3>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {batch.KodeProduk} · {batch.Kategori || '-'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailBatch(null)}
                    aria-label="Tutup detail batch"
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="sheet-scroll-body space-y-3 overflow-y-auto p-5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[10px] font-semibold text-slate-500">Sisa Stok Batch</div>
                      <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900 tabular-nums dark:text-white">
                        {batch.Qty} {batch.Satuan || ''}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[10px] font-semibold text-slate-500">Nilai Batch</div>
                      <div className="mt-0.5 font-mono text-base font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
                        {formatRupiah(batchValue)}
                      </div>
                    </div>
                  </div>
                  <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">No. Batch</dt>
                      <dd className="font-mono font-bold text-slate-900 dark:text-white">
                        {batch.NoBatch || '-'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">Kedaluwarsa</dt>
                      <dd className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-white">
                        <span>{formatDateID(batch.Expired)}</span>
                        {expBadge && (
                          <span className={`rounded px-1.5 py-0.5 font-sans text-[10px] font-bold ${expBadge.className}`}>
                            {expBadge.label}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">Status Stok</dt>
                      <dd className="font-bold">{batch.StatusStok}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">Lokasi Rak</dt>
                      <dd className="text-right text-slate-800 dark:text-slate-200">
                        {[batch.LokasiRak, batch.LokasiDetail].filter(Boolean).join(', ') || '-'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <dt className="text-slate-500">Harga Beli</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatRupiah(Number(batch.HargaBeli || 0))}
                      </dd>
                    </div>
                  </dl>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const master = opProductsById.get(String(batch.ProdukID));
                        const batchNo = String(batch.NoBatch || 'DEFAULT').trim();
                        setDetailBatch(null);
                        setLabelModalSeeds([
                          {
                            key: `${String(batch.ProdukID)}|${batchNo.toUpperCase()}_${String(batch.ID || 0)}`,
                            ProdukID: String(batch.ProdukID),
                            KodeProduk: batch.KodeProduk || master?.KodeProduk || '',
                            Barcode: master?.Barcode || '',
                            NamaProduk: batch.NamaProduk || master?.NamaProduk || '',
                            Satuan: batch.Satuan || master?.Satuan || '',
                            NoBatch: batchNo,
                            Expired: batch.Expired ? String(batch.Expired).slice(0, 10) : '',
                            QtyStok: Number(batch.Qty ?? 0),
                            HargaJual: Number(master?.HargaJual || 0),
                            LokasiRak: batch.LokasiRak || master?.RakNama || '',
                            LokasiDetail: batch.LokasiDetail || '',
                            copies: 1,
                            source: 'batch',
                          },
                        ]);
                      }}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-cyan-600/40 bg-cyan-50/70 px-3 py-2 text-xs font-bold text-cyan-800 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>Cetak Label</span>
                    </button>
                    {canBatchActions && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setDetailBatch(null);
                            setLocModal({
                              batchId: String(batch.ID),
                              detail: batch.LokasiDetail || '',
                            });
                          }}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          <span>Atur Lokasi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDetailBatch(null);
                            setQuickOpModal({
                              ProdukID: String(batch.ProdukID),
                              NamaProduk: batch.NamaProduk,
                              NoBatch: batch.NoBatch || 'DEFAULT',
                              QtySistem: Number(batch.Qty ?? 0),
                              QtyFisik: String(batch.Qty ?? 0),
                              Expired: batch.Expired ? String(batch.Expired).slice(0, 10) : '',
                              Catatan: '',
                            });
                          }}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-3 py-2 text-xs font-bold text-white"
                        >
                          <ClipboardList className="h-3.5 w-3.5" />
                          <span>Opname Cepat</span>
                        </button>
                        {hasFeature('rencana') && (
                          <button
                            type="button"
                            onClick={() => {
                              setDetailBatch(null);
                              setActivePage('rencana');
                            }}
                            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
                          >
                            <ShoppingBag className="h-3.5 w-3.5" />
                            <span>Buat Rencana</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setDetailBatch(null);
                            void handleDeactivateProduct(batch);
                          }}
                          className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 dark:border-rose-900 dark:text-rose-400"
                        >
                          <PowerOff className="h-3.5 w-3.5" />
                          <span>Nonaktifkan Produk</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        }}
      </AnimatedDataSheet>

      {Boolean(labelModalSeeds) && (
        <Suspense fallback={null}>
          <BatchLabelPrintModal
            open
            initialItems={labelModalSeeds || []}
            title="Cetak Label QR Code & Barcode Batch FEFO"
            onClose={() => setLabelModalSeeds(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
