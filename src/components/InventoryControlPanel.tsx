import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Calculator,
  CheckCircle2,
  ChevronRight,
  FileDown,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {InventoryRopSimulator} from './InventoryRopSimulator';
import {ParetoAbcChart} from './ParetoAbcChart';
import {AnimatedDataSheet} from './AnimatedSheet';
import {TableRowActionButton, TableRowActionSheet} from './TableRowActionSheet';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  exportRowsToCsv,
  formatDateID,
  formatNumberID,
  formatRupiah,
  todayInputDate,
} from '../services/security';
import type {
  InventoryControlAnalysisResponse,
  InventoryControlConfig,
  InventoryControlItem,
} from '../types/apotek';

const DEFAULT_CONFIG: InventoryControlConfig = {
  lookbackDays: 60,
  defaultLeadTimeDays: 3,
  orderCycleDays: 14,
  nearExpiryDays: 60,
  excludeNearExpiryFromAvailableStock: true,
  abcBasis: 'REVENUE',
  abcThresholdA: 80,
  abcThresholdB: 95,
  safetyDaysA: 7,
  safetyDaysB: 5,
  safetyDaysC: 3,
};

type StatusFilter = 'all' | 'reorder' | 'KRITIS' | 'PERLU_ORDER' | 'OVERSTOCK' | 'AMAN' | 'expiryRisk';
type AbcFilter = 'ALL' | 'A' | 'B' | 'C';
type SortField = 'priority' | 'abc' | 'stock' | 'usage' | 'expiry' | 'orderQty';

interface PlanDraftLine {
  ProdukID: string;
  KodeProduk: string;
  NamaProduk: string;
  Satuan: string;
  SatuanID: string;
  effectiveStock: number;
  effectiveROP: number;
  effectiveMaxStock: number;
  kelasABC: string;
  SupplierID: string;
  Qty: number;
  HargaBeli: number;
  inActivePlanQty: number;
}

interface ProductPolicyEdit {
  ProdukID: string;
  NamaProduk: string;
  KodeProduk: string;
  ModeInventory: 'OTOMATIS' | 'MANUAL';
  LeadTimeHari: number;
  StokMinimal: number;
  SafetyStock: number;
  StokMaksimal: number;
  KelasABC: 'A' | 'B' | 'C';
  recommendedROP: number;
  recommendedSafetyStock: number;
  recommendedMaxStock: number;
}

interface InventoryControlPanelProps {
  defaultStatusFilter?: StatusFilter;
  onJumpToBatches?: (searchTerm: string) => void;
  onPlansCreated?: () => void;
}

const STATUS_PRIORITY: Record<string, number> = {
  KRITIS: 0,
  PERLU_ORDER: 1,
  OVERSTOCK: 2,
  AMAN: 3,
};

export const InventoryControlPanel: React.FC<InventoryControlPanelProps> = ({
  defaultStatusFilter = 'all',
  onJumpToBatches,
  onPlansCreated,
}) => {
  const {data, user, hasFeature, setActivePage, showToast, askConfirm, refreshBootstrap} =
    useApotek();

  const isOwner = Boolean(user?.isLicenseOwner);
  const canApplyMaster = isOwner || hasFeature('produk');
  const canCreatePlan = isOwner || hasFeature('rencana');
  const canConfigure = isOwner || hasFeature('rencana') || hasFeature('produk');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [analysis, setAnalysis] = useState<InventoryControlAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSimulated, setIsSimulated] = useState(false);

  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showQuickSimulator, setShowQuickSimulator] = useState(false);
  const [draftConfig, setDraftConfig] = useState<InventoryControlConfig>(DEFAULT_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(defaultStatusFilter);
  const [abcFilter, setAbcFilter] = useState<AbcFilter>('ALL');
  const [sortField, setSortField] = useState<SortField>('priority');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => {
    setStatusFilter(defaultStatusFilter);
  }, [defaultStatusFilter]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [applyingMaster, setApplyingMaster] = useState(false);

  const [planDraftModal, setPlanDraftModal] = useState<PlanDraftLine[] | null>(null);
  const [draftActionIdx, setDraftActionIdx] = useState<number | null>(null);
  const [postingPlans, setPostingPlans] = useState(false);

  const [policyModal, setPolicyModal] = useState<ProductPolicyEdit | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [actionItem, setActionItem] = useState<InventoryControlItem | null>(null);

  const loadAnalysis = useCallback(
    async (opts?: {forceRefresh?: boolean; configOverride?: InventoryControlConfig}) => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await apotekApi.call<InventoryControlAnalysisResponse>(
          'getInventoryControlAnalysis',
          opts || {},
        );
        setAnalysis(res);
        if (res?.config && !opts?.configOverride) {
          setDraftConfig(res.config);
          setIsSimulated(false);
        } else if (opts?.configOverride) {
          setIsSimulated(true);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memuat analisis FEFO, ABC, dan Min-Max.';
        setErrorMsg(msg);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadAnalysis();
  }, [loadAnalysis]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, abcFilter, sortField]);

  const activeSuppliers = useMemo(
    () =>
      (data?.master?.supplier || []).filter(
        (s) => String(s.Status || 'AKTIF').toUpperCase() !== 'NONAKTIF',
      ),
    [data?.master?.supplier],
  );

  const filteredItems = useMemo(() => {
    const items = analysis?.items || [];
    const q = search.trim().toLowerCase();
    const out = items.filter((item) => {
      if (abcFilter !== 'ALL' && item.kelasABC !== abcFilter) return false;
      if (statusFilter === 'reorder') {
        if (item.stockStatus !== 'KRITIS' && item.stockStatus !== 'PERLU_ORDER') return false;
      } else if (statusFilter === 'expiryRisk') {
        if (item.expiryRiskStatus === 'AMAN') return false;
      } else if (statusFilter !== 'all' && item.stockStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = [
          item.NamaProduk,
          item.KodeProduk,
          item.Barcode,
          item.Kategori,
          item.nearestBatch,
          item.lastSupplierName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    out.sort((a, b) => {
      if (sortField === 'abc') {
        return (
          a.kelasABC.localeCompare(b.kelasABC) ||
          b.salesRevenue - a.salesRevenue ||
          a.NamaProduk.localeCompare(b.NamaProduk)
        );
      }
      if (sortField === 'stock') {
        return a.effectiveStock - b.effectiveStock || a.NamaProduk.localeCompare(b.NamaProduk);
      }
      if (sortField === 'usage') {
        return b.avgDailyUsage - a.avgDailyUsage || b.salesRevenue - a.salesRevenue;
      }
      if (sortField === 'expiry') {
        const ea = a.nearestExpiry || '9999-12-31';
        const eb = b.nearestExpiry || '9999-12-31';
        return ea.localeCompare(eb) || a.NamaProduk.localeCompare(b.NamaProduk);
      }
      if (sortField === 'orderQty') {
        return b.suggestedOrderQty - a.suggestedOrderQty || b.estimatedOrderCost - a.estimatedOrderCost;
      }
      // default: priority (KRITIS -> PERLU_ORDER -> OVERSTOCK -> AMAN, then Class A -> B -> C)
      return (
        (STATUS_PRIORITY[a.stockStatus] ?? 9) - (STATUS_PRIORITY[b.stockStatus] ?? 9) ||
        a.kelasABC.localeCompare(b.kelasABC) ||
        b.suggestedOrderQty - a.suggestedOrderQty ||
        a.NamaProduk.localeCompare(b.NamaProduk)
      );
    });

    return out;
  }, [analysis?.items, search, statusFilter, abcFilter, sortField]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filteredItems.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredItems, safePage],
  );

  const selectedItems = useMemo(
    () => (analysis?.items || []).filter((it) => selectedIds[it.ProdukID]),
    [analysis?.items, selectedIds],
  );

  const toggleSelectAllFiltered = () => {
    const allSelected =
      pagedItems.length > 0 && pagedItems.every((it) => Boolean(selectedIds[it.ProdukID]));
    setSelectedIds((prev) => {
      const next = {...prev};
      pagedItems.forEach((it) => {
        if (allSelected) delete next[it.ProdukID];
        else next[it.ProdukID] = true;
      });
      return next;
    });
  };

  const selectAllReorderNeeded = () => {
    const reorderTargets = filteredItems.filter((it) => it.suggestedOrderQty > 0);
    if (reorderTargets.length === 0) {
      showToast('Tidak ada produk pada filter saat ini yang membutuhkan order.', 'info');
      return;
    }
    const next: Record<string, boolean> = {};
    reorderTargets.forEach((it) => {
      next[it.ProdukID] = true;
    });
    setSelectedIds(next);
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await apotekApi.call<{ok: boolean; config: InventoryControlConfig}>(
        'saveInventoryControlConfig',
        draftConfig,
      );
      if (res?.config) setDraftConfig(res.config);
      setIsSimulated(false);
      showToast('Parameter FEFO, Pareto ABC, dan Min-Max berhasil disimpan.');
      await loadAnalysis({forceRefresh: true});
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan parameter.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApplyToMaster = async (targetItems?: InventoryControlItem[]) => {
    const source =
      targetItems && targetItems.length > 0
        ? targetItems
        : selectedItems.length > 0
          ? selectedItems
          : (analysis?.items || []).filter((x) => x.ModeInventory !== 'MANUAL');

    const eligible = source.filter((x) => x.ModeInventory !== 'MANUAL');
    if (eligible.length === 0) {
      showToast(
        'Tidak ada produk mode Otomatis yang dapat diperbarui (produk mode Manual dipertahankan).',
        'warning',
      );
      return;
    }

    const ok = await askConfirm({
      title: 'Terapkan ROP, Safety Stock & Kelas ABC ke Master',
      message: `Perbarui Stok Minimal (= ROP), Safety Stock, Stok Maksimal, dan Kelas ABC untuk ${eligible.length} produk mode Otomatis di Master Produk?`,
      confirmText: `Terapkan (${eligible.length} Produk)`,
    });
    if (!ok) return;

    setApplyingMaster(true);
    try {
      const payload = eligible.map((x) => ({
        ProdukID: x.ProdukID,
        StokMinimal: x.recommendedROP,
        SafetyStock: x.recommendedSafetyStock,
        StokMaksimal: x.recommendedMaxStock,
        LeadTimeHari: x.LeadTimeHari,
        KelasABC: x.kelasABC,
        ModeInventory: x.ModeInventory,
      }));
      const res = await apotekApi.call<{ok: boolean; updatedCount: number}>(
        'applyInventoryControlRecommendations',
        payload,
      );
      showToast(
        `Parameter Min-Max/ROP & ABC berhasil diterapkan pada ${res?.updatedCount ?? eligible.length} produk.`,
      );
      setSelectedIds({});
      await Promise.all([refreshBootstrap(), loadAnalysis({forceRefresh: true})]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menerapkan parameter ke master.', 'error');
    } finally {
      setApplyingMaster(false);
    }
  };

  const openPlanDraftForItems = (candidates: InventoryControlItem[]) => {
    const orderables = candidates.filter((x) => x.suggestedOrderQty > 0);
    if (orderables.length === 0) {
      showToast('Tidak ada produk terpilih yang membutuhkan order saat ini.', 'warning');
      return;
    }
    const defaultSupplierId = activeSuppliers[0] ? String(activeSuppliers[0].ID) : '';
    const drafts: PlanDraftLine[] = orderables.map((x) => ({
      ProdukID: x.ProdukID,
      KodeProduk: x.KodeProduk,
      NamaProduk: x.NamaProduk,
      Satuan: x.Satuan || 'unit',
      SatuanID: x.SatuanID || '',
      effectiveStock: x.effectiveStock,
      effectiveROP: x.effectiveROP,
      effectiveMaxStock: x.effectiveMaxStock,
      kelasABC: x.kelasABC,
      SupplierID: x.lastSupplierId || defaultSupplierId,
      Qty: x.suggestedOrderQty,
      HargaBeli: x.lastBuyPrice || x.HargaBeli || 0,
      inActivePlanQty: x.inActivePlanQty,
    }));
    setPlanDraftModal(drafts);
  };

  const submitPlanDrafts = async () => {
    if (!planDraftModal || planDraftModal.length === 0) return;
    const valid = planDraftModal.filter((d) => d.SupplierID && Number(d.Qty) > 0);
    if (valid.length === 0) {
      showToast('Pastikan minimal satu item memiliki supplier dan Qty lebih dari 0.', 'warning');
      return;
    }
    setPostingPlans(true);
    try {
      const res = await apotekApi.call<{
        ok: boolean;
        createdCount: number;
        skippedCount: number;
        skippedNames?: string[];
      }>(
        'createPurchasePlansFromRecommendations',
        valid.map((d) => ({
          ProdukID: d.ProdukID,
          SupplierID: d.SupplierID,
          Qty: Math.ceil(Number(d.Qty)),
          SatuanID: d.SatuanID,
          HargaBeli: Number(d.HargaBeli || 0),
        })),
      );
      const created = Number(res?.createdCount || 0);
      const skipped = Number(res?.skippedCount || 0);
      if (created > 0) {
        showToast(
          `${created} produk ditambahkan ke Rencana Pembelian${skipped > 0 ? ` (${skipped} dilewati karena sudah ada di antrean aktif)` : ''}.`,
        );
      } else {
        showToast(
          skipped > 0
            ? `Semua produk (${skipped}) sudah berada di antrean Rencana Pembelian aktif.`
            : 'Tidak ada rencana pembelian baru yang dibuat.',
          'warning',
        );
      }
      setPlanDraftModal(null);
      setSelectedIds({});
      await loadAnalysis({forceRefresh: true});
      if (onPlansCreated) onPlansCreated();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengirim saran order ke Rencana Pembelian.',
        'error',
      );
    } finally {
      setPostingPlans(false);
    }
  };

  const saveSingleProductPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyModal) return;
    setSavingPolicy(true);
    try {
      await apotekApi.call('applyInventoryControlRecommendations', [
        {
          ProdukID: policyModal.ProdukID,
          ModeInventory: policyModal.ModeInventory,
          LeadTimeHari: Math.max(1, Math.floor(Number(policyModal.LeadTimeHari) || 1)),
          StokMinimal: Math.max(0, Math.round(Number(policyModal.StokMinimal) || 0)),
          SafetyStock: Math.max(0, Math.round(Number(policyModal.SafetyStock) || 0)),
          StokMaksimal: Math.max(0, Math.round(Number(policyModal.StokMaksimal) || 0)),
          KelasABC: policyModal.KelasABC,
        },
      ]);
      showToast(`Kebijakan stok ${policyModal.NamaProduk} berhasil diperbarui.`);
      setPolicyModal(null);
      await Promise.all([refreshBootstrap(), loadAnalysis({forceRefresh: true})]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan kebijakan produk.', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredItems.length === 0) {
      showToast('Tidak ada data untuk diekspor.', 'warning');
      return;
    }
    exportRowsToCsv(
      `kontrol_persediaan_abc_rop_${todayInputDate()}.csv`,
      [
        'Kode',
        'Nama Produk',
        'Kategori',
        'Kelas ABC',
        'Kontribusi (%)',
        'Mode',
        'Total Stok',
        'Expired',
        'Dekat ED',
        'Stok Efektif',
        'Batch FEFO #1',
        'ED Terdekat',
        'Pemakaian/Hari',
        'Lead Time (Hari)',
        'Safety Stock',
        'ROP (Min)',
        'Max Stok',
        'Status',
        'Hari Cukup',
        'Saran Order',
        'Estimasi Biaya Order',
        'Supplier Terakhir',
      ],
      filteredItems.map((x) => [
        x.KodeProduk,
        x.NamaProduk,
        x.Kategori || '-',
        x.kelasABC,
        x.revenueSharePct,
        x.ModeInventory,
        x.totalStok,
        x.expiredQty,
        x.nearExpiryQty,
        x.effectiveStock,
        x.nearestBatch || '-',
        x.nearestExpiry || '-',
        x.avgDailyUsage,
        x.LeadTimeHari,
        x.effectiveSafetyStock,
        x.effectiveROP,
        x.effectiveMaxStock,
        x.stockStatus,
        x.daysOfCover === null ? '-' : x.daysOfCover,
        x.suggestedOrderQty,
        x.estimatedOrderCost,
        x.lastSupplierName || '-',
      ]),
    );
    showToast('Laporan kontrol persediaan berhasil diunduh.');
  };

  const summary = analysis?.summary;
  const cfg = analysis?.config || draftConfig;
  const totalAbcProducts = Math.max(1, summary?.totalActiveProducts || 1);
  const pctCountA = Math.round(((summary?.classACount || 0) / totalAbcProducts) * 100);
  const pctCountB = Math.round(((summary?.classBCount || 0) / totalAbcProducts) * 100);
  const pctCountC = Math.max(0, 100 - pctCountA - pctCountB);

  return (
    <div className="space-y-4">
      {/* 1. Ringkasan 4 KPI Utama */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Kontrol Persediaan (FEFO · Min-Max/ROP · Pareto ABC)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Periode analisis {cfg.lookbackDays} hari · Lead time default {cfg.defaultLeadTimeDays} hari · Siklus order {cfg.orderCycleDays} hari · Ambang dekat ED {cfg.nearExpiryDays} hari
              {isSimulated ? ' · Mode Simulasi Aktif' : ''}
            </p>
          </div>
          <div className="no-scrollbar flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setShowQuickSimulator((v) => !v);
                setShowConfigPanel(false);
              }}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors sm:h-auto sm:px-3 sm:py-2 ${
                showQuickSimulator
                  ? 'border-cyan-700 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-300'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Calculator className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">ROP</span>
              <span className="hidden sm:inline">Kalkulator ROP</span>
            </button>
            {canConfigure && (
              <button
                type="button"
                onClick={() => {
                  setShowConfigPanel((v) => !v);
                  setShowQuickSimulator(false);
                }}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors sm:h-auto sm:px-3 sm:py-2 ${
                  showConfigPanel
                    ? 'border-cyan-700 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-300'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">Parameter</span>
                <span className="hidden sm:inline">Parameter &amp; Simulasi</span>
              </button>
            )}
            <button
              type="button"
              title="Ekspor CSV"
              aria-label="Ekspor CSV"
              onClick={handleExportCsv}
              disabled={loading || filteredItems.length === 0}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-xs font-semibold whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3 sm:py-2 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileDown className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Ekspor CSV</span>
            </button>
            <button
              type="button"
              title="Hitung Ulang"
              aria-label="Hitung Ulang"
              onClick={() => void loadAnalysis({forceRefresh: true})}
              disabled={loading}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-xs font-semibold whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3 sm:py-2 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Hitung Ulang</span>
            </button>
          </div>
        </div>

        {/* 4-column metric strip without card-in-card clutter */}
        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 xl:grid-cols-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setStatusFilter('reorder')}
            className="text-left transition-opacity hover:opacity-80"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Perlu Segera Dipesan (≤ ROP)
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-xl font-extrabold text-rose-600 dark:text-rose-400">
                {loading ? '—' : formatNumberID((summary?.criticalCount || 0) + (summary?.reorderCount || 0))}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                produk ({summary?.criticalCount || 0} kritis)
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Est. order: {loading ? '—' : formatRupiah(summary?.totalEstimatedOrderValue || 0)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('expiryRisk')}
            className="text-left transition-opacity hover:opacity-80"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Risiko Batch FEFO (ED / Dekat ED)
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-xl font-extrabold text-amber-600 dark:text-amber-400">
                {loading ? '—' : formatNumberID((summary?.expiredProductCount || 0) + (summary?.nearExpiryProductCount || 0))}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                produk ({summary?.expiredProductCount || 0} sudah ED)
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {cfg.excludeNearExpiryFromAvailableStock
                ? 'Stok ED & dekat ED dikeluarkan dari stok efektif'
                : 'Hanya stok lewat ED dikeluarkan dari stok efektif'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setAbcFilter((prev) => (prev === 'A' ? 'ALL' : 'A'))}
            className="text-left transition-opacity hover:opacity-80"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Klasifikasi Pareto ABC ({cfg.abcBasis === 'QTY' ? 'Volume' : 'Omzet'})
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono text-xs tabular-nums">
              <span className="font-bold text-cyan-700 dark:text-cyan-400">
                A: {summary?.classACount || 0} ({summary?.classARevenuePct || 0}%)
              </span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                B: {summary?.classBCount || 0}
              </span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="text-slate-500 dark:text-slate-400">
                C: {summary?.classCCount || 0}
              </span>
            </div>
            <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div style={{width: `${pctCountA}%`}} className="bg-cyan-700 dark:bg-cyan-500" />
              <div style={{width: `${pctCountB}%`}} className="bg-slate-400 dark:bg-slate-500" />
              <div style={{width: `${pctCountC}%`}} className="bg-slate-200 dark:bg-slate-700" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'OVERSTOCK' ? 'all' : 'OVERSTOCK'))}
            className="text-left transition-opacity hover:opacity-80"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Keseimbangan Stok (Min-Max)
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {loading ? '—' : formatNumberID(summary?.safeCount || 0)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                aman · {summary?.overstockCount || 0} overstock
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Total omzet periode: {loading ? '—' : formatRupiah(summary?.totalSalesRevenue || 0)}
            </div>
          </button>
        </div>

        {/* Collapsible Parameter & Simulation Controls */}
        {showConfigPanel && canConfigure && (
          <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Parameter Perhitungan Pareto ABC, ROP &amp; Safety Stock
              </h3>
              <button
                type="button"
                onClick={() => setDraftConfig(DEFAULT_CONFIG)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Reset ke Bawaan
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Periode Histori (Hari)
                </label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={draftConfig.lookbackDays}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, lookbackDays: Number(e.target.value) || 60})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Lead Time Default (Hari)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={draftConfig.defaultLeadTimeDays}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      defaultLeadTimeDays: Number(e.target.value) || 3,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Siklus Belanja Max (Hari)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={draftConfig.orderCycleDays}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, orderCycleDays: Number(e.target.value) || 14})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Ambang Dekat ED (Hari)
                </label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={draftConfig.nearExpiryDays}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, nearExpiryDays: Number(e.target.value) || 60})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Basis Pareto ABC
                </label>
                <select
                  value={draftConfig.abcBasis}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      abcBasis: e.target.value === 'QTY' ? 'QTY' : 'REVENUE',
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="REVENUE">Nilai Omzet (Rp)</option>
                  <option value="QTY">Volume Keluar (Qty)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Batas Kumulatif Kelas A (%)
                </label>
                <input
                  type="number"
                  min={50}
                  max={95}
                  value={draftConfig.abcThresholdA}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, abcThresholdA: Number(e.target.value) || 80})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Batas Kumulatif Kelas A+B (%)
                </label>
                <input
                  type="number"
                  min={60}
                  max={99}
                  value={draftConfig.abcThresholdB}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, abcThresholdB: Number(e.target.value) || 95})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Safety Stock Kelas A (Hari)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={draftConfig.safetyDaysA}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, safetyDaysA: Number(e.target.value) || 0})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Safety Stock Kelas B (Hari)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={draftConfig.safetyDaysB}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, safetyDaysB: Number(e.target.value) || 0})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Safety Stock Kelas C (Hari)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={draftConfig.safetyDaysC}
                  onChange={(e) =>
                    setDraftConfig({...draftConfig, safetyDaysC: Number(e.target.value) || 0})
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draftConfig.excludeNearExpiryFromAvailableStock}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      excludeNearExpiryFromAvailableStock: e.target.checked,
                    })
                  }
                />
                <span>
                  Keluarkan batch dekat ED (&le; {draftConfig.nearExpiryDays} hari) dari perhitungan stok efektif pemicu order
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadAnalysis({configOverride: draftConfig})}
                  className="shrink-0 rounded-xl border border-slate-300 px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Simulasikan Hasil
                </button>
                <button
                  type="button"
                  disabled={savingConfig || loading}
                  onClick={() => void handleSaveConfig()}
                  className="shrink-0 rounded-xl bg-cyan-700 px-4 py-1.5 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  {savingConfig ? 'Menyimpan...' : 'Simpan Parameter'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Instant Local ROP & Safety Stock Simulator */}
        {showQuickSimulator && (
          <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <InventoryRopSimulator
              products={analysis?.items}
              defaultCycleDays={cfg.orderCycleDays}
              defaultLeadTimeDays={cfg.defaultLeadTimeDays}
              safetyDaysByClass={{
                A: cfg.safetyDaysA,
                B: cfg.safetyDaysB,
                C: cfg.safetyDaysC,
              }}
              title="Kalkulator Simulasi Cepat (ROP · Safety Stock · FEFO)"
              subtitle="Uji skenario perubahan pemakaian, lead time, atau stok kedaluwarsa secara instan tanpa mengubah data apotek."
            />
          </div>
        )}
      </section>

      {/* 1b. Visualisasi Distribusi Pareto ABC (Diagram Batang & Pie Chart Interaktif) */}
      <ParetoAbcChart
        items={analysis?.items || []}
        summary={summary}
        abcBasis={cfg.abcBasis}
        activeFilter={abcFilter}
        onSelectClass={setAbcFilter}
        loading={loading}
      />

      {/* 2. Tabel Analisis & Aksi Massal */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            {/* Segmented ABC Filter */}
            <div className="no-scrollbar flex w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:w-auto dark:bg-slate-800">
              {(['ALL', 'A', 'B', 'C'] as AbcFilter[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAbcFilter(k)}
                  className={`shrink-0 flex-1 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none ${
                    abcFilter === k
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {k === 'ALL' ? 'Semua Kelas' : `Kelas ${k}`}
                </button>
              ))}
            </div>

            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">Semua Status Stok</option>
                <option value="reorder">Perlu Beli (Kritis &amp; ROP)</option>
                <option value="KRITIS">Hanya Kritis</option>
                <option value="PERLU_ORDER">Hanya Perlu Order</option>
                <option value="expiryRisk">Risiko FEFO (ED / Dekat ED)</option>
                <option value="OVERSTOCK">Overstock (&gt; Max)</option>
                <option value="AMAN">Stok Aman</option>
              </select>

              <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:py-1.5 dark:border-slate-700 dark:bg-slate-800">
                <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <select
                  value={sortField}
                  onChange={(e) => setSortField(e.target.value as SortField)}
                  className="min-w-0 flex-1 bg-transparent text-xs outline-none dark:bg-slate-800"
                >
                  <option value="priority">Urutkan: Prioritas Order</option>
                  <option value="abc">Urutkan: Kelas ABC &amp; Omzet</option>
                  <option value="orderQty">Urutkan: Saran Qty Terbesar</option>
                  <option value="usage">Urutkan: Pemakaian/Hari</option>
                  <option value="expiry">Urutkan: ED Terdekat (FEFO)</option>
                  <option value="stock">Urutkan: Stok Efektif Terendah</option>
                </select>
              </div>
            </div>
          </div>

          <div className="relative w-full min-w-0 flex-1 sm:min-w-[240px] sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari obat, kode, batch, supplier... (F3)"
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs outline-none focus:border-cyan-700 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 py-2.5 text-xs dark:border-slate-800">
          <div className="text-slate-500 tabular-nums dark:text-slate-400">
            Menampilkan <strong className="text-slate-900 dark:text-white">{filteredItems.length}</strong> produk
            {selectedItems.length > 0 && (
              <>
                {' · '}
                <strong className="text-cyan-700 dark:text-cyan-400">
                  {selectedItems.length} dipilih
                </strong>
                <button
                  type="button"
                  onClick={() => setSelectedIds({})}
                  className="ml-2 text-slate-400 underline hover:text-slate-700 dark:hover:text-slate-200"
                >
                  Batal pilih
                </button>
              </>
            )}
          </div>
          <div className="no-scrollbar flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap sm:gap-2">
            {canCreatePlan && filteredItems.some((x) => x.suggestedOrderQty > 0) && (
              <button
                type="button"
                disabled={loading}
                onClick={selectAllReorderNeeded}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-40 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50"
              >
                <span>
                  Pilih Perlu Order ({filteredItems.filter((x) => x.suggestedOrderQty > 0).length})
                </span>
              </button>
            )}
            {canApplyMaster && (
              <button
                type="button"
                disabled={loading || applyingMaster || filteredItems.length === 0}
                onClick={() => void handleApplyToMaster()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  {applyingMaster
                    ? 'Menerapkan...'
                    : selectedItems.length > 0
                      ? `Terapkan ROP & ABC (${selectedItems.length})`
                      : 'Terapkan Semua ROP & ABC ke Master'}
                </span>
              </button>
            )}
            {canCreatePlan && (
              <button
                type="button"
                disabled={loading || filteredItems.length === 0}
                onClick={() =>
                  openPlanDraftForItems(selectedItems.length > 0 ? selectedItems : filteredItems)
                }
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-1.5 text-xs font-bold whitespace-nowrap text-white transition-colors hover:bg-cyan-800 disabled:opacity-40"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>
                  {selectedItems.length > 0
                    ? `Buat Rencana Beli (${selectedItems.filter((x) => x.suggestedOrderQty > 0).length})`
                    : `Buat Rencana Beli (${filteredItems.filter((x) => x.suggestedOrderQty > 0).length} Perlu Order)`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Error / Loading / Data Grid */}
        {errorMsg ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadAnalysis({forceRefresh: true})}
              className="shrink-0 font-bold underline underline-offset-2"
            >
              Coba Lagi
            </button>
          </div>
        ) : (
          <>
          {/* Mobile cards + bottom sheet action drawer */}
          <div className="mt-3 space-y-2.5 md:hidden">
            {loading ? (
              Array.from({length: 4}).map((_, idx) => (
                <div
                  key={`m-skel-${idx}`}
                  className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
                />
              ))
            ) : pagedItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <p>Tidak ada produk yang sesuai dengan filter saat ini.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setAbcFilter('ALL');
                  }}
                  className="mt-2 font-semibold text-cyan-700 underline underline-offset-2 dark:text-cyan-400"
                >
                  Reset Semua Filter
                </button>
              </div>
            ) : (
              pagedItems.map((item) => {
                const abcTone =
                  item.kelasABC === 'A'
                    ? 'text-cyan-700 dark:text-cyan-400'
                    : item.kelasABC === 'B'
                      ? 'text-slate-700 dark:text-slate-300'
                      : 'text-slate-500 dark:text-slate-400';
                const statusTone =
                  item.stockStatus === 'KRITIS'
                    ? 'text-rose-600 dark:text-rose-400'
                    : item.stockStatus === 'PERLU_ORDER'
                      ? 'text-amber-600 dark:text-amber-400'
                      : item.stockStatus === 'OVERSTOCK'
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-emerald-600 dark:text-emerald-400';
                const statusLabel =
                  item.stockStatus === 'KRITIS'
                    ? 'Kritis'
                    : item.stockStatus === 'PERLU_ORDER'
                      ? 'Perlu Order'
                      : item.stockStatus === 'OVERSTOCK'
                        ? 'Overstock'
                        : 'Aman';
                return (
                  <div
                    key={`m-inv-${item.ProdukID}`}
                    onClick={() => setActionItem(item)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/30 dark:active:bg-slate-800/60"
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${item.NamaProduk}`}
                        checked={Boolean(selectedIds[item.ProdukID])}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setSelectedIds((prev) => ({
                            ...prev,
                            [item.ProdukID]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 h-4 w-4 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                              {item.NamaProduk}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-mono">{item.KodeProduk}</span>
                              <span>·</span>
                              <span className={`font-bold ${abcTone}`}>ABC {item.kelasABC}</span>
                              <span>·</span>
                              <span className={`font-bold ${statusTone}`}>{statusLabel}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Aksi untuk ${item.NamaProduk}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActionItem(item);
                            }}
                            className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <span>Aksi</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-2 text-[11px] tabular-nums dark:border-slate-700/70">
                          <div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Stok Efektif
                            </div>
                            <div className="font-mono font-bold text-slate-900 dark:text-white">
                              {formatNumberID(item.effectiveStock)} {item.Satuan || ''}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Saran Order
                            </div>
                            <div className="font-mono font-bold text-cyan-700 dark:text-cyan-400">
                              {item.suggestedOrderQty > 0
                                ? `+${formatNumberID(item.suggestedOrderQty)} ${item.Satuan || ''}`
                                : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              ROP · Safety · Max
                            </div>
                            <div className="font-mono text-slate-700 dark:text-slate-300">
                              {formatNumberID(item.effectiveROP)} · {formatNumberID(item.effectiveSafetyStock)} · {formatNumberID(item.effectiveMaxStock)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Cover / Pakai
                            </div>
                            <div className="font-mono text-slate-700 dark:text-slate-300">
                              {item.daysOfCover !== null ? `±${item.daysOfCover} hr` : '-'} · {item.avgDailyUsage.toFixed(1)}/hr
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="w-8 py-2.5 pr-2">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua pada halaman ini"
                      checked={
                        pagedItems.length > 0 &&
                        pagedItems.every((it) => Boolean(selectedIds[it.ProdukID]))
                      }
                      onChange={toggleSelectAllFiltered}
                    />
                  </th>
                  <th className="py-2.5 pr-3 font-semibold">Produk &amp; Pareto ABC</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Stok Efektif</th>
                  <th className="py-2.5 pr-3 font-semibold">FEFO Batch Terdekat</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Pemakaian/Hr</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Safety · ROP · Max</th>
                  <th className="py-2.5 pr-3 font-semibold">Status &amp; Cover</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Saran Order</th>
                  <th className="py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  Array.from({length: 6}).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={9} className="py-3">
                        <div className="h-8 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                      </td>
                    </tr>
                  ))
                ) : pagedItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      <p>Tidak ada produk yang sesuai dengan filter saat ini.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setStatusFilter('all');
                          setAbcFilter('ALL');
                        }}
                        className="mt-2 font-semibold text-cyan-700 underline underline-offset-2 dark:text-cyan-400"
                      >
                        Reset Semua Filter
                      </button>
                    </td>
                  </tr>
                ) : (
                  pagedItems.map((item) => {
                    const abcTone =
                      item.kelasABC === 'A'
                        ? 'text-cyan-700 dark:text-cyan-400'
                        : item.kelasABC === 'B'
                          ? 'text-slate-700 dark:text-slate-300'
                          : 'text-slate-500 dark:text-slate-400';

                    const statusTone =
                      item.stockStatus === 'KRITIS'
                        ? 'text-rose-600 dark:text-rose-400'
                        : item.stockStatus === 'PERLU_ORDER'
                          ? 'text-amber-600 dark:text-amber-400'
                          : item.stockStatus === 'OVERSTOCK'
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-emerald-600 dark:text-emerald-400';

                    const statusLabel =
                      item.stockStatus === 'KRITIS'
                        ? 'Kritis'
                        : item.stockStatus === 'PERLU_ORDER'
                          ? 'Perlu Order'
                          : item.stockStatus === 'OVERSTOCK'
                            ? 'Overstock'
                            : 'Aman';

                    const thresholdChanged =
                      item.ModeInventory !== 'MANUAL' &&
                      (item.currentStokMinimal !== item.recommendedROP ||
                        item.currentSafetyStock !== item.recommendedSafetyStock ||
                        item.currentStokMaksimal !== item.recommendedMaxStock);

                    return (
                      <tr
                        key={item.ProdukID}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 pr-2 align-top">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedIds[item.ProdukID])}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [item.ProdukID]: e.target.checked,
                              }))
                            }
                          />
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.NamaProduk}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{item.KodeProduk}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-bold ${abcTone}`}>
                              Kelas {item.kelasABC}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {item.revenueSharePct}% kontribusi
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.ModeInventory === 'MANUAL' ? 'Manual' : 'Otomatis'}</span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right align-top font-mono tabular-nums">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {formatNumberID(item.effectiveStock)} {item.Satuan || ''}
                          </div>
                          {(item.expiredQty > 0 || item.nearExpiryQty > 0) && (
                            <div className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                              Total {formatNumberID(item.totalStok)}
                              {item.expiredQty > 0 ? ` · ${item.expiredQty} ED` : ''}
                              {item.nearExpiryQty > 0 ? ` · ${item.nearExpiryQty} dkt ED` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          {item.nearestExpiry ? (
                            <div>
                              <div className="font-mono text-slate-800 tabular-nums dark:text-slate-200">
                                {formatDateID(item.nearestExpiry)}
                              </div>
                              <div
                                className={`mt-0.5 text-[11px] tabular-nums ${
                                  (item.nearestExpiryDays ?? 999) <= cfg.nearExpiryDays
                                    ? 'font-semibold text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                Batch {item.nearestBatch || '-'} · {item.nearestExpiryDays} hr lagi
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">
                              {item.expiredQty > 0 ? (
                                <span className="font-semibold text-rose-600 dark:text-rose-400">
                                  Hanya batch kedaluwarsa
                                </span>
                              ) : (
                                'Belum ada batch'
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right align-top font-mono tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.avgDailyUsage.toFixed(2)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {formatNumberID(item.soldQty)} terjual
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right align-top font-mono tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatNumberID(item.effectiveSafetyStock)} ·{' '}
                            <span className="text-cyan-700 dark:text-cyan-400">
                              {formatNumberID(item.effectiveROP)}
                            </span>{' '}
                            · {formatNumberID(item.effectiveMaxStock)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            LT {item.LeadTimeHari}h
                            {thresholdChanged && ' · belum diterapkan ke master'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <div className={`font-bold ${statusTone}`}>{statusLabel}</div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {item.daysOfCover !== null
                              ? `Cukup ±${item.daysOfCover} hr`
                              : 'Tanpa histori keluar'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right align-top font-mono tabular-nums">
                          {item.suggestedOrderQty > 0 ? (
                            <div>
                              <div className="font-bold text-cyan-700 dark:text-cyan-400">
                                +{formatNumberID(item.suggestedOrderQty)} {item.Satuan || ''}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {formatRupiah(item.estimatedOrderCost)}
                              </div>
                              {item.inActivePlanQty > 0 && (
                                <div className="mt-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  Sudah direncanakan: {item.inActivePlanQty}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {onJumpToBatches && (
                              <button
                                type="button"
                                onClick={() => onJumpToBatches(item.KodeProduk || item.NamaProduk)}
                                className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                Batch
                              </button>
                            )}
                            {canApplyMaster && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPolicyModal({
                                    ProdukID: item.ProdukID,
                                    NamaProduk: item.NamaProduk,
                                    KodeProduk: item.KodeProduk,
                                    ModeInventory: item.ModeInventory,
                                    LeadTimeHari: item.LeadTimeHari,
                                    StokMinimal: item.effectiveROP,
                                    SafetyStock: item.effectiveSafetyStock,
                                    StokMaksimal: item.effectiveMaxStock,
                                    KelasABC: item.kelasABC,
                                    recommendedROP: item.recommendedROP,
                                    recommendedSafetyStock: item.recommendedSafetyStock,
                                    recommendedMaxStock: item.recommendedMaxStock,
                                  })
                                }
                                className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                Atur
                              </button>
                            )}
                            {canCreatePlan && item.suggestedOrderQty > 0 && (
                              <button
                                type="button"
                                onClick={() => openPlanDraftForItems([item])}
                                className="shrink-0 rounded-lg bg-cyan-700 px-2.5 py-1 text-[11px] font-bold whitespace-nowrap text-white hover:bg-cyan-800"
                              >
                                Order
                              </button>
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
          </>
        )}

        {/* Pagination */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
          <span>
            Halaman {safePage} / {totalPages} · Total {filteredItems.length} produk
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Modal Review & Kirim ke Rencana Pembelian */}
      <AnimatedDataSheet data={planDraftModal} variant="table-action" durationMs={220}>
        {(planDraftModal, anim) => (
        <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4`}>
          <div className={`${anim.panelClass} flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white sm:max-h-[88vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}>
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Review &amp; Kirim ke Rencana Pembelian ({planDraftModal.length} Produk)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Sesuaikan jumlah order dan supplier PBF sebelum masuk ke daftar Rencana Pembelian.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlanDraftModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="sheet-scroll-body flex-1 overflow-y-auto px-4 py-3 sm:px-5">
              {activeSuppliers.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                  Belum ada data Supplier aktif. Tambahkan Supplier terlebih dahulu di Master Data.
                </div>
              ) : (
                <>
                {/* Mobile editable cards with row action menu */}
                <div className="space-y-2.5 md:hidden">
                  {planDraftModal.map((line, idx) => (
                    <div
                      key={`m-pd-${line.ProdukID}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-slate-900 dark:text-white">
                            {line.NamaProduk}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {line.KodeProduk} · Kelas {line.kelasABC} · Stok {line.effectiveStock}/ROP {line.effectiveROP}
                          </div>
                        </div>
                        <TableRowActionButton
                          label={`Aksi untuk ${line.NamaProduk}`}
                          onClick={() => setDraftActionIdx(idx)}
                        />
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <label className="col-span-2 block">
                          <span className="text-[10px] font-semibold text-slate-500">Supplier PBF</span>
                          <select
                            value={line.SupplierID}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setPlanDraftModal((prev) =>
                                prev
                                  ? prev.map((row, i) =>
                                      i === idx ? {...row, SupplierID: nextVal} : row,
                                    )
                                  : prev,
                              );
                            }}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                          >
                            {activeSuppliers.map((s) => (
                              <option key={String(s.ID)} value={String(s.ID)}>
                                {s.Nama}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-[10px] font-semibold text-slate-500">Qty Order</span>
                          <input
                            type="number"
                            min={1}
                            value={line.Qty}
                            onChange={(e) => {
                              const nextQty = Math.max(1, Number(e.target.value) || 1);
                              setPlanDraftModal((prev) =>
                                prev
                                  ? prev.map((row, i) => (i === idx ? {...row, Qty: nextQty} : row))
                                  : prev,
                              );
                            }}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] font-semibold text-slate-500">Harga Beli</span>
                          <input
                            type="number"
                            min={0}
                            value={line.HargaBeli}
                            onChange={(e) => {
                              const nextPrice = Math.max(0, Number(e.target.value) || 0);
                              setPlanDraftModal((prev) =>
                                prev
                                  ? prev.map((row, i) =>
                                      i === idx ? {...row, HargaBeli: nextPrice} : row,
                                    )
                                  : prev,
                              );
                            }}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Produk</th>
                      <th className="py-2 pr-3 text-right font-semibold">Stok / ROP / Max</th>
                      <th className="py-2 pr-3 font-semibold">Supplier PBF</th>
                      <th className="py-2 pr-3 text-right font-semibold">Qty Order</th>
                      <th className="py-2 pr-3 text-right font-semibold">Harga Beli</th>
                      <th className="py-2 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {planDraftModal.map((line, idx) => (
                      <tr key={line.ProdukID}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {line.NamaProduk}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {line.KodeProduk} · Kelas {line.kelasABC}
                            {line.inActivePlanQty > 0 && (
                              <span className="ml-1.5 font-semibold text-amber-600 dark:text-amber-400">
                                · Sudah ada rencana ({line.inActivePlanQty})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {line.effectiveStock} / {line.effectiveROP} / {line.effectiveMaxStock}
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            value={line.SupplierID}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setPlanDraftModal((prev) =>
                                prev
                                  ? prev.map((row, i) =>
                                      i === idx ? {...row, SupplierID: nextVal} : row,
                                    )
                                  : prev,
                              );
                            }}
                            className="w-full max-w-[200px] rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                          >
                            {activeSuppliers.map((s) => (
                              <option key={String(s.ID)} value={String(s.ID)}>
                                {s.Nama}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          <input
                            type="number"
                            min={1}
                            value={line.Qty}
                            onChange={(e) => {
                              const nextQty = Math.max(1, Number(e.target.value) || 1);
                              setPlanDraftModal((prev) =>
                                prev
                                  ? prev.map((row, i) => (i === idx ? {...row, Qty: nextQty} : row))
                                  : prev,
                              );
                            }}
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800"
                          />
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          <input
                            type="number"
                            min={0}
                            value={line.HargaBeli}
                            onChange={(e) => {
                              const nextPrice = Math.max(0, Number(e.target.value) || 0);
                              setPlanDraftModal((prev) =>
                                prev
                                  ? prev.map((row, i) =>
                                      i === idx ? {...row, HargaBeli: nextPrice} : row,
                                    )
                                  : prev,
                              );
                            }}
                            className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-right font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                          />
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setPlanDraftModal((prev) =>
                                prev ? prev.filter((_, i) => i !== idx) : prev,
                              )
                            }
                            className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                Estimasi total:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatRupiah(
                    planDraftModal.reduce(
                      (acc, r) => acc + Number(r.Qty || 0) * Number(r.HargaBeli || 0),
                      0,
                    ),
                  )}
                </strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlanDraftModal(null)}
                  className="min-h-[40px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={postingPlans || activeSuppliers.length === 0}
                  onClick={() => void submitPlanDrafts()}
                  className="min-h-[40px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                >
                  {postingPlans ? 'Mengirim...' : 'Posting ke Rencana Pembelian'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlanDraftModal(null);
                    setActivePage('rencana');
                  }}
                  className="min-h-[40px] w-full rounded-xl border border-cyan-700 px-3.5 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-50 sm:min-h-0 sm:w-auto dark:border-cyan-500 dark:text-cyan-400 dark:hover:bg-cyan-950/40"
                >
                  Buka Menu Rencana
                </button>
              </div>
            </div>
          </div>
        </div>
        )}
      </AnimatedDataSheet>

      {/* Modal Edit Kebijakan Stok Per Produk */}
      <AnimatedDataSheet data={policyModal}>
        {(policyModal, anim) => (
        <div className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}>
          <form
            onSubmit={saveSingleProductPolicy}
            className={`${anim.panelClass} max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Atur Kebijakan Stok Produk
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {policyModal.NamaProduk} ({policyModal.KodeProduk})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Mode Perhitungan
                  </label>
                  <select
                    value={policyModal.ModeInventory}
                    onChange={(e) =>
                      setPolicyModal({
                        ...policyModal,
                        ModeInventory: e.target.value === 'MANUAL' ? 'MANUAL' : 'OTOMATIS',
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="OTOMATIS">Otomatis (Dari Histori)</option>
                    <option value="MANUAL">Manual (Kunci Nilai)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Lead Time Supplier (Hari)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={policyModal.LeadTimeHari}
                    onChange={(e) =>
                      setPolicyModal({
                        ...policyModal,
                        LeadTimeHari: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Safety Stock
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={policyModal.SafetyStock}
                    onChange={(e) =>
                      setPolicyModal({
                        ...policyModal,
                        SafetyStock: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    ROP (Stok Minimal)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={policyModal.StokMinimal}
                    onChange={(e) =>
                      setPolicyModal({
                        ...policyModal,
                        StokMinimal: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Stok Maksimal
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={policyModal.StokMaksimal}
                    onChange={(e) =>
                      setPolicyModal({
                        ...policyModal,
                        StokMaksimal: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
                <span>
                  Saran rumus: Safety {policyModal.recommendedSafetyStock} · ROP{' '}
                  {policyModal.recommendedROP} · Max {policyModal.recommendedMaxStock}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPolicyModal({
                      ...policyModal,
                      SafetyStock: policyModal.recommendedSafetyStock,
                      StokMinimal: policyModal.recommendedROP,
                      StokMaksimal: policyModal.recommendedMaxStock,
                    })
                  }
                  className="font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                >
                  Isi Saran Rumus
                </button>
              </div>
            </div>

            <div className="mt-5 flex gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPolicy}
                className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:flex-none"
              >
                {savingPolicy ? 'Menyimpan...' : 'Simpan Kebijakan'}
              </button>
            </div>
          </form>
        </div>
        )}
      </AnimatedDataSheet>

      {/* Bottom sheet action drawer for inventory control rows on mobile */}
      <AnimatedDataSheet data={actionItem}>
        {(item, anim) => {
          const statusLabel =
            item.stockStatus === 'KRITIS'
              ? 'Kritis'
              : item.stockStatus === 'PERLU_ORDER'
                ? 'Perlu Order'
                : item.stockStatus === 'OVERSTOCK'
                  ? 'Overstock'
                  : 'Aman';
          return (
            <div
              onClick={() => setActionItem(null)}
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
                    <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {item.NamaProduk}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {item.KodeProduk} · Kelas {item.kelasABC} · {statusLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionItem(null)}
                    aria-label="Tutup aksi"
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] tabular-nums dark:border-slate-800 dark:bg-slate-800/40">
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Stok Efektif
                      </div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {formatNumberID(item.effectiveStock)} {item.Satuan || ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Saran Order
                      </div>
                      <div className="font-mono font-bold text-cyan-700 dark:text-cyan-400">
                        {item.suggestedOrderQty > 0
                          ? `+${formatNumberID(item.suggestedOrderQty)} ${item.Satuan || ''}`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        FEFO Terdekat
                      </div>
                      <div className="font-mono text-slate-800 dark:text-slate-200">
                        {item.nearestExpiry ? formatDateID(item.nearestExpiry) : '-'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Safety · ROP · Max
                      </div>
                      <div className="font-mono text-slate-800 dark:text-slate-200">
                        {formatNumberID(item.effectiveSafetyStock)} ·{' '}
                        {formatNumberID(item.effectiveROP)} ·{' '}
                        {formatNumberID(item.effectiveMaxStock)}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {canCreatePlan && item.suggestedOrderQty > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionItem(null);
                          openPlanDraftForItems([item]);
                        }}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 text-xs font-bold text-white hover:bg-cyan-800"
                      >
                        <ShoppingBag className="h-4 w-4" />
                        <span>Order (+{formatNumberID(item.suggestedOrderQty)} {item.Satuan || ''})</span>
                      </button>
                    )}
                    {canApplyMaster && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionItem(null);
                          setPolicyModal({
                            ProdukID: item.ProdukID,
                            NamaProduk: item.NamaProduk,
                            KodeProduk: item.KodeProduk,
                            ModeInventory: item.ModeInventory,
                            LeadTimeHari: item.LeadTimeHari,
                            StokMinimal: item.effectiveROP,
                            SafetyStock: item.effectiveSafetyStock,
                            StokMaksimal: item.effectiveMaxStock,
                            KelasABC: item.kelasABC,
                            recommendedROP: item.recommendedROP,
                            recommendedSafetyStock: item.recommendedSafetyStock,
                            recommendedMaxStock: item.recommendedMaxStock,
                          });
                        }}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                        <span>Atur Kebijakan Stok</span>
                      </button>
                    )}
                    {onJumpToBatches && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionItem(null);
                          onJumpToBatches(item.KodeProduk || item.NamaProduk);
                        }}
                        className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <span>Lihat Batch FEFO</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActionItem(null)}
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        }}
      </AnimatedDataSheet>
      <TableRowActionSheet
        data={
          draftActionIdx !== null && planDraftModal && planDraftModal[draftActionIdx]
            ? {idx: draftActionIdx, line: planDraftModal[draftActionIdx]}
            : null
        }
        onClose={() => setDraftActionIdx(null)}
        eyebrow="Draft Rencana Pembelian"
        title={({line}) => line.NamaProduk}
        subtitle={({line}) => `${line.KodeProduk} · Kelas ${line.kelasABC}`}
        metrics={({line}) => [
          {
            label: 'Stok / ROP / Max',
            value: `${line.effectiveStock} / ${line.effectiveROP} / ${line.effectiveMaxStock}`,
            mono: true,
          },
          {
            label: 'Estimasi Subtotal',
            value: formatRupiah(Number(line.Qty || 0) * Number(line.HargaBeli || 0)),
            align: 'right',
            mono: true,
          },
        ]}
        actions={({idx}) => [
          {
            key: 'remove-draft',
            label: 'Hapus dari Draft',
            icon: <Trash2 className="h-4 w-4" />,
            variant: 'danger',
            onClick: () => {
              setPlanDraftModal((prev) =>
                prev ? prev.filter((_, i) => i !== idx) : prev,
              );
              setDraftActionIdx(null);
            },
          },
        ]}
      />
    </div>
  );
};
