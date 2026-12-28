import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Edit3,
  Eye,
  FileText,
  FolderKanban,
  PackageCheck,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {AnimatedDataSheet} from '../components/AnimatedSheet';

const InventoryControlPanel = lazy(() =>
  import('../components/InventoryControlPanel').then((m) => ({
    default: m.InventoryControlPanel,
  })),
);
const PrintDocumentModal = lazy(() =>
  import('../components/PrintDocumentModal').then((m) => ({
    default: m.PrintDocumentModal,
  })),
);
import {
  PurchaseModals,
  type EditReturnItemRow,
  type EditReturnModalState,
  type GroupedDoc,
  type GroupedPo,
  type PoOptionRow,
} from '../components/pembelian/PurchaseModals';
import {
  SupplierPriceComparisonPanel,
  type SupplierLastPriceOption,
} from '../components/pembelian/SupplierPriceComparisonPanel';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  createOfflineIdempotencyKey,
  getOfflineTenantScope,
  isSafeNetworkOfflineError,
} from '../services/offlineQueue';
import {formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {
  PaginatedResult,
  PurchaseOrderPrintData,
  PurchaseReturnPrintData,
} from '../types/apotek';

import type {PlanOptionRow} from '../components/pembelian/PurchaseModals';

interface OpenPoItem {
  ProdukID: string;
  KodeProduk: string;
  NamaProduk: string;
  SatuanID?: string | number;
  HargaBeli: number;
  orderedQty: number;
  postedQty: number;
  remainingQty: number;
}

interface OpenPoGroup {
  NoPesanan: string;
  Tanggal: string;
  SupplierID: string;
  SupplierNama: string;
  Status: string;
  items: OpenPoItem[];
  totalOrderedQty: number;
  totalPostedQty: number;
  totalRemainingQty: number;
  hasPartialPosted: boolean;
}

interface InvoiceReturnOption {
  invoiceID: string | number;
  Tanggal: string;
  NoFaktur: string;
  NoPesanan?: string;
  ProdukID: string | number;
  KodeProduk: string;
  NamaProduk: string;
  SupplierID: string | number;
  SupplierNama: string;
  SatuanID?: string | number;
  NoBatch: string;
  QtyFaktur: number;
  SisaBatch: number;
  Expired: string;
  HargaBeli: number;
}

interface PurchaseCartRow {
  ProdukID: string;
  NamaProduk: string;
  SupplierID: string;
  SupplierNama: string;
  SatuanID?: string | number;
  NoBatch: string;
  Expired: string;
  LokasiDetail: string;
  Qty: number;
  HargaBeli: number;
  NoPesanan?: string;
}

interface PurchaseReturnCartRow {
  ProdukID: string;
  NamaProduk: string;
  SupplierID: string;
  SatuanID?: string | number;
  NoBatch: string;
  Expired: string;
  Qty: number;
  SisaBatch: number;
  HargaBeli: number;
  Alasan: string;
}

function normalizePurchaseDate(value: unknown): string {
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

function parsePurchaseTimestamp(row: Record<string, unknown>): number {
  const candidates = [row.UpdatedAt, row.CreatedAt, row.Timestamp, row.Tanggal];
  for (const val of candidates) {
    const raw = String(val ?? '').trim();
    if (!raw || /^\d{4}-\d{2}-\d{2}$/.test(raw)) continue;
    const ms = new Date(raw).getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

function parseNumericPurchaseId(value: unknown): number | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function isNewerPurchaseRow(
  candidate: {dateKey: string; timestampMs: number; numericId: number | null},
  current: {dateKey: string; timestampMs: number; numericId: number | null},
): boolean {
  if (candidate.dateKey !== current.dateKey) {
    if (!current.dateKey) return true;
    if (!candidate.dateKey) return false;
    return candidate.dateKey > current.dateKey;
  }
  if (candidate.timestampMs !== current.timestampMs) {
    return candidate.timestampMs > current.timestampMs;
  }
  if (candidate.numericId !== null && current.numericId !== null) {
    return candidate.numericId > current.numericId;
  }
  return false;
}

function computeOpenPoList(
  orders: PoOptionRow[],
  purchaseRows: Array<Record<string, unknown>>,
): OpenPoGroup[] {
  const postedByPoAndProd = new Map<string, number>();
  const postedByPoAndCode = new Map<string, number>();
  const poHasPostedTx = new Set<string>();

  purchaseRows.forEach((r) => {
    const status = String(r.Status || '').toUpperCase();
    if (status === 'DIBATALKAN' || status === 'BATAL' || status === 'VOID') {
      return;
    }
    const noPo = String(r.NoPesanan || '')
      .trim()
      .toUpperCase();
    if (!noPo) return;
    poHasPostedTx.add(noPo);

    const qty = Number(r.Qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) return;

    const pid = String(r.ProdukID || '').trim();
    if (pid) {
      const k = `${noPo}|${pid}`;
      postedByPoAndProd.set(k, (postedByPoAndProd.get(k) || 0) + qty);
    } else {
      const code = String(r.KodeProduk || '')
        .trim()
        .toLowerCase();
      if (code) {
        const ck = `${noPo}|${code}`;
        postedByPoAndCode.set(ck, (postedByPoAndCode.get(ck) || 0) + qty);
      }
    }
  });

  const poMap = new Map<
    string,
    {
      NoPesanan: string;
      Tanggal: string;
      SupplierID: string;
      SupplierNama: string;
      Status: string;
      itemMap: Map<
        string,
        {
          ProdukID: string;
          KodeProduk: string;
          NamaProduk: string;
          SatuanID?: string | number;
          HargaBeli: number;
          orderedQty: number;
        }
      >;
    }
  >();

  orders.forEach((r) => {
    const rawNo = String(r.NoPesanan || '').trim();
    if (!rawNo) return;
    const status = String(r.Status || '').trim().toUpperCase();
    const isEligibleStatus =
      status === 'SELESAI' ||
      status === 'PARSIAL' ||
      status === 'POSTED' ||
      status === 'TERFAKTUR' ||
      status === 'POSTED (MASUK STOK)';
    if (!isEligibleStatus) return;

    const noUpper = rawNo.toUpperCase();
    if (!poMap.has(noUpper)) {
      poMap.set(noUpper, {
        NoPesanan: rawNo,
        Tanggal: String(r.Tanggal || ''),
        SupplierID: String(r.SupplierID || ''),
        SupplierNama: String(r.SupplierNama || r.SupplierID || '-'),
        Status: status,
        itemMap: new Map(),
      });
    }
    const group = poMap.get(noUpper)!;
    const pid = String(r.ProdukID || '').trim();
    if (!pid) return;

    const existing = group.itemMap.get(pid);
    const orderedQty = Number(r.Qty || 0);
    if (!existing) {
      group.itemMap.set(pid, {
        ProdukID: pid,
        KodeProduk: String(r.KodeProduk || ''),
        NamaProduk: String(r.NamaProduk || pid),
        SatuanID: r.SatuanID,
        HargaBeli: Number(r.HargaBeli || 0),
        orderedQty,
      });
    } else {
      existing.orderedQty += orderedQty;
    }
  });

  const result: OpenPoGroup[] = [];
  poMap.forEach((group, noUpper) => {
    const isReadyStatus = group.Status === 'SELESAI' || group.Status === 'PARSIAL';
    const hasPostedLink = poHasPostedTx.has(noUpper);
    if (!isReadyStatus && !hasPostedLink) return;

    const unpostedItems: OpenPoItem[] = [];
    let totalOrderedQty = 0;
    let totalPostedQty = 0;
    let totalRemainingQty = 0;

    group.itemMap.forEach((it) => {
      const codeLower = it.KodeProduk.trim().toLowerCase();
      const postedQty =
        (postedByPoAndProd.get(`${noUpper}|${it.ProdukID}`) || 0) +
        (codeLower ? postedByPoAndCode.get(`${noUpper}|${codeLower}`) || 0 : 0);
      const remainingQty = Math.max(0, it.orderedQty - postedQty);

      totalOrderedQty += it.orderedQty;
      totalPostedQty += postedQty;
      totalRemainingQty += remainingQty;

      if (remainingQty > 0) {
        unpostedItems.push({
          ProdukID: it.ProdukID,
          KodeProduk: it.KodeProduk,
          NamaProduk: it.NamaProduk,
          SatuanID: it.SatuanID,
          HargaBeli: it.HargaBeli,
          orderedQty: it.orderedQty,
          postedQty,
          remainingQty,
        });
      }
    });

    if (unpostedItems.length === 0) return;

    result.push({
      NoPesanan: group.NoPesanan,
      Tanggal: group.Tanggal,
      SupplierID: group.SupplierID,
      SupplierNama: group.SupplierNama,
      Status: group.Status,
      items: unpostedItems,
      totalOrderedQty,
      totalPostedQty,
      totalRemainingQty,
      hasPartialPosted: totalPostedQty > 0,
    });
  });

  return result;
}

export const PembelianPage: React.FC<{
  mode: 'rencana' | 'pesanan' | 'pembelian' | 'returBeli';
}> = ({mode}) => {
  const {
    data,
    openStockWithPreset,
    purchaseReturnPresetInvoice,
    clearPurchaseReturnPreset,
    openPurchaseReturnFromInvoice,
    showToast,
    askConfirm,
    refreshBootstrap,
    refreshSidebarCounts,
    hasFeature,
    pendingOrdersCount,
    setActivePage,
    user,
    enqueueOfflineMutation,
  } = useApotek();

  const [loading, setLoading] = useState(false);

  // Rencana Pembelian state
  const [planDate, setPlanDate] = useState(todayInputDate());
  const [planProdId, setPlanProdId] = useState('');
  const [planCurrentStock, setPlanCurrentStock] = useState<number | null>(null);
  const [planSupplierId, setPlanSupplierId] = useState('');
  const [planQty, setPlanQty] = useState('1');
  const [planPrice, setPlanPrice] = useState('0');
  const [planBusy, setPlanBusy] = useState(false);
  const [planRows, setPlanRows] = useState<PlanOptionRow[]>([]);
  const [planStatusFilter, setPlanStatusFilter] = useState<'ALL' | 'RENCANA' | 'DIPESAN'>('ALL');
  const [planSearch, setPlanSearch] = useState('');
  const [editPlanModal, setEditPlanModal] = useState<{id: string; nama: string; qty: string} | null>(
    null,
  );
  const [detailPlan, setDetailPlan] = useState<PlanOptionRow | null>(null);
  const [purchaseHistoryRows, setPurchaseHistoryRows] = useState<Array<Record<string, unknown>>>(
    [],
  );
  const [purchaseHistoryLoading, setPurchaseHistoryLoading] = useState(false);
  const [purchaseHistoryLoaded, setPurchaseHistoryLoaded] = useState(false);
  const [purchaseHistoryError, setPurchaseHistoryError] = useState('');
  const [showRopSuggestions, setShowRopSuggestions] = useState(false);

  // Pesanan Pembelian (PO) state
  const [poTab, setPoTab] = useState<'create' | 'history'>('create');
  const [openPlanOptions, setOpenPlanOptions] = useState<PlanOptionRow[]>([]);
  const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>([]);
  const [customPoNo, setCustomPoNo] = useState('');
  const [poCreateBusy, setPoCreateBusy] = useState(false);
  const planSearchRef = useRef<HTMLInputElement>(null);
  const poSearchRef = useRef<HTMLInputElement>(null);
  const [poRows, setPoRows] = useState<PoOptionRow[]>([]);
  const [poStatusFilter, setPoStatusFilter] = useState('ALL');
  const [poSearch, setPoSearch] = useState('');
  const [detailPo, setDetailPo] = useState<GroupedPo | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        if (mode === 'rencana' && !showRopSuggestions) {
          e.preventDefault();
          planSearchRef.current?.focus();
          planSearchRef.current?.select();
        } else if (mode === 'pesanan' && poTab === 'history') {
          e.preventDefault();
          poSearchRef.current?.focus();
          poSearchRef.current?.select();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, poTab, showRopSuggestions]);

  // Faktur Pembelian state
  const [invDate, setInvDate] = useState(todayInputDate());
  const [invNo, setInvNo] = useState('');
  const [invNoPesanan, setInvNoPesanan] = useState('');
  const [invSupplierId, setInvSupplierId] = useState('');
  const [invLineProdId, setInvLineProdId] = useState('');
  const [invLineBatch, setInvLineBatch] = useState('');
  const [invLineExp, setInvLineExp] = useState('');
  const [invLineLoc, setInvLineLoc] = useState('');
  const [invLineQty, setInvLineQty] = useState('1');
  const [invLinePrice, setInvLinePrice] = useState('0');
  const [invCart, setInvCart] = useState<PurchaseCartRow[]>([]);
  const [invBusy, setInvBusy] = useState(false);
  const [invOverLimitWarning, setInvOverLimitWarning] = useState('');
  const [selesaiPoList, setSelesaiPoList] = useState<OpenPoGroup[]>([]);
  const [pendingInvPoNo, setPendingInvPoNo] = useState('');
  const [txRows, setTxRows] = useState<Array<Record<string, unknown>>>([]);
  const [returnHistoryRows, setReturnHistoryRows] = useState<Array<Record<string, unknown>>>([]);
  const [detailDoc, setDetailDoc] = useState<GroupedDoc | null>(null);

  // Filter state: Riwayat Faktur Pembelian
  const [invHistSearch, setInvHistSearch] = useState('');
  const [invHistFrom, setInvHistFrom] = useState('');
  const [invHistTo, setInvHistTo] = useState('');

  // Retur Pembelian state
  const [retDate, setRetDate] = useState(todayInputDate());
  const [retNo, setRetNo] = useState('');
  const [retInvoiceNo, setRetInvoiceNo] = useState('');
  const [invoiceReturnOptions, setInvoiceReturnOptions] = useState<InvoiceReturnOption[]>([]);
  const [selectedInvOptionIdx, setSelectedInvOptionIdx] = useState('');
  const [retQty, setRetQty] = useState('1');
  const [retPrice, setRetPrice] = useState('0');
  const [retAlasan, setRetAlasan] = useState('');
  const [retCart, setRetCart] = useState<PurchaseReturnCartRow[]>([]);
  const [retCartActionIdx, setRetCartActionIdx] = useState<number | null>(null);
  const [retBusy, setRetBusy] = useState(false);
  const [editReturnModal, setEditReturnModal] = useState<EditReturnModalState | null>(null);
  const [editReturnBusy, setEditReturnBusy] = useState(false);
  const [editReturnError, setEditReturnError] = useState('');

  // Filter state: Riwayat Retur Pembelian
  const [retHistSearch, setRetHistSearch] = useState('');
  const [retHistFrom, setRetHistFrom] = useState('');
  const [retHistTo, setRetHistTo] = useState('');

  // Print preview modal
  const [poPrintData, setPoPrintData] = useState<PurchaseOrderPrintData | null>(null);
  const [retPrintData, setRetPrintData] = useState<PurchaseReturnPrintData | null>(null);

  const productById = useMemo(
    () => new Map((data?.master?.produk || []).map((p) => [String(p.ID), p])),
    [data],
  );
  const supplierById = useMemo(
    () => new Map((data?.master?.supplier || []).map((s) => [String(s.ID), s])),
    [data],
  );

  // Consume preset invoice when jumping from Pembelian Faktur detail
  useEffect(() => {
    if (mode === 'returBeli' && purchaseReturnPresetInvoice) {
      setRetInvoiceNo(purchaseReturnPresetInvoice);
      clearPurchaseReturnPreset();
    }
  }, [mode, purchaseReturnPresetInvoice, clearPurchaseReturnPreset]);

  const fetchAllPurchaseTransactions = useCallback(
    async (forceFresh = false): Promise<Array<Record<string, unknown>>> => {
      const invoke = <T,>(method: string, ...args: unknown[]) =>
        forceFresh ? apotekApi.callFresh<T>(method, ...args) : apotekApi.call<T>(method, ...args);
      try {
        const raw = await invoke<unknown>('getTransactions', 'purchase');
        if (Array.isArray(raw)) {
          return raw as Array<Record<string, unknown>>;
        }
        if (raw && Array.isArray((raw as {rows?: unknown[]}).rows)) {
          return (raw as {rows: Array<Record<string, unknown>>}).rows;
        }
      } catch {
        // Fallback to paginated calls below
      }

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
      return collected;
    },
    [],
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'rencana') {
        const res = await apotekApi.call<PlanOptionRow[]>('getPurchaseInvoicePlanOptions');
        setPlanRows(Array.isArray(res) ? res : []);
      } else if (mode === 'pesanan') {
        const [plans, orders] = await Promise.all([
          apotekApi.call<PlanOptionRow[]>('getPurchasePlanOptions'),
          apotekApi.call<PoOptionRow[]>('getPurchaseOrderOptions'),
        ]);
        setOpenPlanOptions(Array.isArray(plans) ? plans : []);
        setPoRows(Array.isArray(orders) ? orders : []);
      } else if (mode === 'pembelian') {
        const [orders, allPurchases] = await Promise.all([
          apotekApi.call<PoOptionRow[]>('getPurchaseOrderOptions'),
          fetchAllPurchaseTransactions(),
        ]);
        const safeOrders = Array.isArray(orders) ? orders : [];
        setSelesaiPoList(computeOpenPoList(safeOrders, allPurchases));
        // Derive 30 newest invoice groups directly from allPurchases (eliminates duplicate getTransactionsPage call)
        const recentGroups = new Set<string>();
        const recentTxRows: Array<Record<string, unknown>> = [];
        for (const row of allPurchases) {
          const docNo = String(row.NoFaktur || row.ID || '-');
          if (!recentGroups.has(docNo)) {
            if (recentGroups.size >= 30) continue;
            recentGroups.add(docNo);
          }
          recentTxRows.push(row);
        }
        setTxRows(recentTxRows);
        setPurchaseHistoryRows(allPurchases);
        setPurchaseHistoryLoaded(true);
      } else if (mode === 'returBeli') {
        const fetchAllReturns = async (): Promise<Array<Record<string, unknown>>> => {
          try {
            const raw = await apotekApi.call<unknown>('getTransactions', 'purchaseReturn');
            if (Array.isArray(raw)) {
              return raw as Array<Record<string, unknown>>;
            }
            if (raw && Array.isArray((raw as {rows?: unknown[]}).rows)) {
              return (raw as {rows: Array<Record<string, unknown>>}).rows;
            }
          } catch {
            // Fallback to paginated calls below
          }
          const collected: Array<Record<string, unknown>> = [];
          for (let pg = 1; pg <= 20; pg += 1) {
            const res = await apotekApi.call<PaginatedResult<Record<string, unknown>>>(
              'getTransactionsPage',
              'purchaseReturn',
              pg,
              100,
              {},
            );
            const chunk = Array.isArray(res?.rows) ? res.rows : [];
            collected.push(...chunk);
            const maxPages = Math.max(1, Number(res?.totalPages || 1));
            if (pg >= maxPages || chunk.length === 0) break;
          }
          return collected;
        };

        const [opts, allReturns] = await Promise.all([
          apotekApi.call<InvoiceReturnOption[]>('getPurchaseInvoiceOptions'),
          fetchAllReturns(),
        ]);
        setInvoiceReturnOptions(Array.isArray(opts) ? opts : []);
        setReturnHistoryRows(allReturns);
        const recentGroups = new Set<string>();
        const recentTxRows: Array<Record<string, unknown>> = [];
        for (const row of allReturns) {
          const docNo = String(row.NoRetur || row.ID || '-');
          if (!recentGroups.has(docNo)) {
            if (recentGroups.size >= 30) continue;
            recentGroups.add(docNo);
          }
          recentTxRows.push(row);
        }
        setTxRows(recentTxRows);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data pembelian.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fetchAllPurchaseTransactions, mode, showToast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadPurchaseHistory = useCallback(
    async (forceFresh = false) => {
      setPurchaseHistoryLoading(true);
      setPurchaseHistoryError('');
      try {
        try {
          const summary = forceFresh
            ? await apotekApi.callFresh<unknown>('getPurchasePriceSummary')
            : await apotekApi.call<unknown>('getPurchasePriceSummary');
          if (Array.isArray(summary)) {
            setPurchaseHistoryRows(summary as Array<Record<string, unknown>>);
            setPurchaseHistoryLoaded(true);
            return;
          }
        } catch {
          // Fallback to full purchase transaction fetch on older GAS deployments
        }
        const rows = await fetchAllPurchaseTransactions(forceFresh);
        setPurchaseHistoryRows(rows);
        setPurchaseHistoryLoaded(true);
      } catch (err) {
        setPurchaseHistoryError(
          err instanceof Error ? err.message : 'Gagal memuat riwayat harga beli supplier.',
        );
      } finally {
        setPurchaseHistoryLoading(false);
      }
    },
    [fetchAllPurchaseTransactions],
  );

  useEffect(() => {
    if (mode === 'rencana' && !purchaseHistoryLoaded && !purchaseHistoryLoading) {
      void loadPurchaseHistory(false);
    }
  }, [mode, purchaseHistoryLoaded, purchaseHistoryLoading, loadPurchaseHistory]);

  const selectedPlanProduct = useMemo(
    () => (planProdId ? productById.get(planProdId) || null : null),
    [planProdId, productById],
  );

  const supplierPriceOptions = useMemo<SupplierLastPriceOption[]>(() => {
    if (!planProdId || !selectedPlanProduct) return [];

    const suppliers = data?.master?.supplier || [];
    const supById = new Map(suppliers.map((s) => [String(s.ID || '').trim(), s]));
    const supByCode = new Map(
      suppliers
        .filter((s) => String(s.IDSupplier || '').trim())
        .map((s) => [String(s.IDSupplier || '').trim().toLowerCase(), s]),
    );
    const supByName = new Map(
      suppliers
        .filter((s) => String(s.Nama || '').trim())
        .map((s) => [String(s.Nama || '').trim().toLowerCase(), s]),
    );
    const unitLookup = new Map(
      (data?.master?.satuan || []).map((u) => [String(u.ID), u.Nama]),
    );

    const targetPid = String(selectedPlanProduct.ID || '').trim();
    const targetCode = String(selectedPlanProduct.KodeProduk || '')
      .trim()
      .toLowerCase();
    const targetName = String(selectedPlanProduct.NamaProduk || '')
      .trim()
      .toLowerCase();
    const defaultSatuan = String(
      selectedPlanProduct.Satuan ||
        (selectedPlanProduct.SatuanID
          ? unitLookup.get(String(selectedPlanProduct.SatuanID))
          : '') ||
        'unit',
    );

    const grouped = new Map<
      string,
      SupplierLastPriceOption & {
        lastTimestampMs: number;
        lastNumericId: number | null;
      }
    >();

    purchaseHistoryRows.forEach((r, idx) => {
      const status = String(r.Status || '').toUpperCase();
      if (status === 'DIBATALKAN' || status === 'BATAL' || status === 'VOID') {
        return;
      }

      const rowPid = String(r.ProdukID || '').trim();
      const rowCode = String(r.KodeProduk || '')
        .trim()
        .toLowerCase();
      const rowName = String(r.NamaProduk || '')
        .trim()
        .toLowerCase();

      const isProductMatch =
        (targetPid && rowPid === targetPid) ||
        (targetCode && rowCode === targetCode) ||
        (!rowPid && targetName && rowName === targetName);
      if (!isProductMatch) return;

      const rowSupId = String(r.SupplierID || '').trim();
      const rowSupName = String(r.SupplierNama || '').trim();
      if (!rowSupId && !rowSupName) return;

      const matchedSup =
        (rowSupId ? supById.get(rowSupId) : undefined) ||
        (rowSupId ? supByCode.get(rowSupId.toLowerCase()) : undefined) ||
        (rowSupName ? supByName.get(rowSupName.toLowerCase()) : undefined);

      const masterSupplierId = matchedSup ? String(matchedSup.ID) : '';
      const key = masterSupplierId
        ? `id:${masterSupplierId}`
        : `raw:${(rowSupId || rowSupName).toLowerCase()}`;
      const supplierName = String(
        matchedSup?.Nama || rowSupName || rowSupId || 'Supplier',
      );
      const supplierCode = String(matchedSup?.IDSupplier || '');
      const contactInfo = String(matchedSup?.Telepon || matchedSup?.Kontak || '');
      const isActive =
        !matchedSup || String(matchedSup.Status || 'AKTIF').toUpperCase() === 'AKTIF';

      const isAggregated = Boolean(r.isAggregatedSummary);
      const hargaBeli = Number(r.lastPrice ?? r.HargaBeli ?? 0);
      const rowMinPrice = isAggregated ? Number(r.minPrice ?? hargaBeli) : hargaBeli;
      const rowMaxPrice = isAggregated ? Number(r.maxPrice ?? hargaBeli) : hargaBeli;
      const rowTxCount = isAggregated ? Math.max(1, Number(r.txCount ?? 1)) : 1;
      const qty = Number(r.Qty || 0);
      const dateRaw = String(r.Tanggal || '');
      const dateKey = normalizePurchaseDate(dateRaw);
      const timestampMs = parsePurchaseTimestamp(r);
      const numericId = parseNumericPurchaseId(r.ID);
      const noFaktur = String(r.NoFaktur || r.ID || `FAK-${idx + 1}`);
      const satuan = String(r.Satuan || defaultSatuan);

      if (!grouped.has(key)) {
        grouped.set(key, {
          key,
          masterSupplierId,
          supplierCode,
          supplierName,
          contactInfo,
          isActive,
          lastPrice: hargaBeli,
          minPrice: rowMinPrice,
          maxPrice: rowMaxPrice,
          lastDate: dateRaw,
          lastDateKey: dateKey,
          lastTimestampMs: timestampMs,
          lastNumericId: numericId,
          lastNoFaktur: noFaktur,
          lastQty: qty,
          satuan,
          txCount: rowTxCount,
          isBestPrice: false,
        });
        return;
      }

      const entry = grouped.get(key)!;
      entry.txCount += rowTxCount;
      if (rowMinPrice > 0) {
        entry.minPrice = entry.minPrice === 0 ? rowMinPrice : Math.min(entry.minPrice, rowMinPrice);
      }
      if (rowMaxPrice > 0) {
        entry.maxPrice = Math.max(entry.maxPrice, rowMaxPrice);
      }
      if (
        isNewerPurchaseRow(
          {dateKey, timestampMs, numericId},
          {
            dateKey: entry.lastDateKey,
            timestampMs: entry.lastTimestampMs,
            numericId: entry.lastNumericId,
          },
        )
      ) {
        entry.lastDateKey = dateKey;
        entry.lastTimestampMs = timestampMs;
        entry.lastNumericId = numericId;
        entry.lastDate = dateRaw;
        entry.lastPrice = hargaBeli;
        entry.lastNoFaktur = noFaktur;
        entry.lastQty = qty;
        entry.satuan = satuan;
      }
    });

    const list = Array.from(grouped.values()).map(
      ({lastTimestampMs: _ts, lastNumericId: _nid, ...rest}) => rest,
    );

    const activePositivePrices = list
      .filter((item) => item.isActive && item.lastPrice > 0)
      .map((item) => item.lastPrice);
    const fallbackPositivePrices = list
      .filter((item) => item.lastPrice > 0)
      .map((item) => item.lastPrice);
    const bestPriceThreshold = activePositivePrices.length
      ? Math.min(...activePositivePrices)
      : fallbackPositivePrices.length
        ? Math.min(...fallbackPositivePrices)
        : null;

    list.forEach((item) => {
      item.isBestPrice =
        bestPriceThreshold !== null && item.isActive && item.lastPrice === bestPriceThreshold;
    });

    return list.sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      const aPositive = a.lastPrice > 0;
      const bPositive = b.lastPrice > 0;
      if (aPositive !== bPositive) return aPositive ? -1 : 1;
      if (a.lastPrice !== b.lastPrice) return a.lastPrice - b.lastPrice;
      if (b.lastDateKey !== a.lastDateKey) return b.lastDateKey.localeCompare(a.lastDateKey);
      return a.supplierName.localeCompare(b.supplierName, 'id-ID');
    });
  }, [planProdId, selectedPlanProduct, data, purchaseHistoryRows]);

  const supplierPriceByMasterId = useMemo(() => {
    const map = new Map<string, SupplierLastPriceOption>();
    supplierPriceOptions.forEach((opt) => {
      if (opt.masterSupplierId) {
        map.set(opt.masterSupplierId, opt);
      }
    });
    return map;
  }, [supplierPriceOptions]);

  const handlePlanProductChange = async (pid: string) => {
    setPlanProdId(pid);
    const prod = productById.get(pid);
    if (prod) {
      let resolvedPrice = Number(prod.HargaBeli || 0);
      if (planSupplierId) {
        const targetSup = supplierById.get(planSupplierId);
        const targetSupCode = String(targetSup?.IDSupplier || '')
          .trim()
          .toLowerCase();
        const targetSupName = String(targetSup?.Nama || '')
          .trim()
          .toLowerCase();
        const targetCode = String(prod.KodeProduk || '')
          .trim()
          .toLowerCase();
        const targetName = String(prod.NamaProduk || '')
          .trim()
          .toLowerCase();

        let latestMatch: {
          dateKey: string;
          timestampMs: number;
          numericId: number | null;
          price: number;
        } | null = null;

        purchaseHistoryRows.forEach((r) => {
          const st = String(r.Status || '').toUpperCase();
          if (st === 'DIBATALKAN' || st === 'BATAL' || st === 'VOID') return;
          const rPid = String(r.ProdukID || '').trim();
          const rCode = String(r.KodeProduk || '')
            .trim()
            .toLowerCase();
          const rName = String(r.NamaProduk || '')
            .trim()
            .toLowerCase();
          const prodMatch =
            rPid === String(prod.ID).trim() ||
            (targetCode && rCode === targetCode) ||
            (!rPid && targetName && rName === targetName);
          if (!prodMatch) return;

          const rSid = String(r.SupplierID || '').trim();
          const rSname = String(r.SupplierNama || '')
            .trim()
            .toLowerCase();
          const supMatch =
            rSid === planSupplierId ||
            (targetSupCode && rSid.toLowerCase() === targetSupCode) ||
            (targetSupName && rSname === targetSupName);
          if (!supMatch) return;

          const cand = {
            dateKey: normalizePurchaseDate(r.Tanggal),
            timestampMs: parsePurchaseTimestamp(r),
            numericId: parseNumericPurchaseId(r.ID),
            price: Number(r.lastPrice ?? r.HargaBeli ?? 0),
          };
          if (!latestMatch || isNewerPurchaseRow(cand, latestMatch)) {
            latestMatch = cand;
          }
        });

        if (latestMatch) {
          resolvedPrice = (latestMatch as {price: number}).price;
        }
      }

      setPlanPrice(String(resolvedPrice));
      setPlanCurrentStock(prod.Stok ?? null);
    } else {
      setPlanPrice('0');
      setPlanCurrentStock(null);
    }
    if (pid) {
      try {
        const detail = await apotekApi.call<{Stok?: number}>('getProductDetail', pid);
        if (detail && detail.Stok !== undefined) {
          setPlanCurrentStock(Number(detail.Stok));
        }
      } catch {
        // Keep cached value
      }
    }
  };

  const handlePlanSupplierChange = (sid: string) => {
    setPlanSupplierId(sid);
    if (!sid) {
      if (selectedPlanProduct) {
        setPlanPrice(String(selectedPlanProduct.HargaBeli || 0));
      }
      return;
    }
    const hist = supplierPriceByMasterId.get(sid);
    if (hist) {
      setPlanPrice(String(hist.lastPrice));
    } else if (selectedPlanProduct) {
      setPlanPrice(String(selectedPlanProduct.HargaBeli || 0));
    }
  };

  const handleSelectSupplierFromComparison = (opt: SupplierLastPriceOption) => {
    if (!opt.masterSupplierId || !opt.isActive) return;
    setPlanSupplierId(opt.masterSupplierId);
    setPlanPrice(String(opt.lastPrice));
  };

  const submitPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planProdId || !planSupplierId) {
      showToast('Produk dan Supplier wajib dipilih.', 'warning');
      return;
    }
    setPlanBusy(true);
    try {
      await apotekApi.call('savePurchasePlan', {
        Tanggal: planDate,
        ProdukID: planProdId,
        SupplierID: planSupplierId,
        Qty: Number(planQty || 1),
        HargaBeli: Number(planPrice || 0),
      });
      showToast('Rencana pembelian berhasil disimpan.');
      setPlanProdId('');
      setPlanSupplierId('');
      setPlanCurrentStock(null);
      setPlanQty('1');
      setPlanPrice('0');
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan rencana.', 'error');
    } finally {
      setPlanBusy(false);
    }
  };

  const saveEditedPlanQty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPlanModal) return;
    const qty = Number(editPlanModal.qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      showToast('Kuantitas harus lebih dari nol.', 'warning');
      return;
    }
    try {
      await apotekApi.call('updatePurchasePlanQty', editPlanModal.id, qty);
      showToast('Qty rencana diperbarui.');
      setEditPlanModal(null);
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah qty rencana.', 'error');
    }
  };

  const handleDeletePlan = async (planId: string | number, nama: string) => {
    const ok = await askConfirm({
      title: 'Hapus Rencana Pembelian',
      message: `Hapus rencana pembelian untuk ${nama}?`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('deletePurchasePlan', String(planId));
      showToast('Rencana pembelian dihapus.');
      setSelectedPlanIds((prev) => prev.filter((id) => id !== String(planId)));
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus rencana.', 'error');
    }
  };

  const filteredPlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return planRows.filter((r) => {
      const st = String(r.Status || 'RENCANA').toUpperCase();
      if (planStatusFilter !== 'ALL' && st !== planStatusFilter) return false;
      if (!q) return true;
      return [r.NamaProduk, r.KodeProduk, r.SupplierNama].some((v) =>
        String(v || '').toLowerCase().includes(q),
      );
    });
  }, [planRows, planStatusFilter, planSearch]);

  const groupedPos = useMemo<GroupedPo[]>(() => {
    const map = new Map<string, GroupedPo>();
    poRows.forEach((r) => {
      const key = String(r.NoPesanan || '-');
      if (!map.has(key)) {
        map.set(key, {
          NoPesanan: key,
          Tanggal: String(r.Tanggal || ''),
          SupplierID: String(r.SupplierID || ''),
          SupplierNama: String(r.SupplierNama || r.SupplierID || '-'),
          Status: String(r.Status || 'DIPESAN').toUpperCase(),
          Total: 0,
          items: [],
        });
      }
      const g = map.get(key)!;
      g.Total += Number(r.Qty || 0) * Number(r.HargaBeli || 0);
      g.items.push(r);
    });
    const q = poSearch.trim().toLowerCase();
    return Array.from(map.values()).filter((g) => {
      if (poStatusFilter !== 'ALL' && g.Status !== poStatusFilter) return false;
      if (!q) return true;
      return (
        g.NoPesanan.toLowerCase().includes(q) ||
        g.SupplierNama.toLowerCase().includes(q) ||
        g.items.some((it) => String(it.NamaProduk || '').toLowerCase().includes(q))
      );
    });
  }, [poRows, poStatusFilter, poSearch]);

  const openPlansBySupplier = useMemo(() => {
    const map = new Map<
      string,
      {supplierId: string; supplierName: string; planIds: string[]; totalEst: number}
    >();
    openPlanOptions.forEach((p) => {
      const sid = String(p.SupplierID || '-');
      const existing = map.get(sid);
      const est = Number(p.QtyRencana || 0) * Number(p.HargaBeli || 0);
      if (existing) {
        existing.planIds.push(String(p.planID));
        existing.totalEst += est;
      } else {
        map.set(sid, {
          supplierId: sid,
          supplierName: String(p.SupplierNama || p.SupplierID || 'Supplier'),
          planIds: [String(p.planID)],
          totalEst: est,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.supplierName.localeCompare(b.supplierName, 'id-ID'),
    );
  }, [openPlanOptions]);

  const selectedPoSupplierCount = useMemo(() => {
    if (selectedPlanIds.length === 0) return 0;
    const selectedSet = new Set(selectedPlanIds);
    const supSet = new Set<string>();
    openPlanOptions.forEach((p) => {
      if (selectedSet.has(String(p.planID))) {
        supSet.add(String(p.SupplierID || ''));
      }
    });
    return supSet.size;
  }, [openPlanOptions, selectedPlanIds]);

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlanIds.length) {
      showToast('Pilih minimal satu item rencana pembelian.', 'warning');
      return;
    }
    setPoCreateBusy(true);
    try {
      await apotekApi.call('createPurchaseOrders', selectedPlanIds, customPoNo.trim());
      showToast('Surat Pesanan Pembelian (PO) berhasil dibuat.');
      setSelectedPlanIds([]);
      setCustomPoNo('');
      setPoTab('history');
      void refreshSidebarCounts();
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat pesanan pembelian.', 'error');
    } finally {
      setPoCreateBusy(false);
    }
  };

  const handlePrintPo = async (noPesanan: string, currentStatus: string) => {
    try {
      const d = await apotekApi.call<PurchaseOrderPrintData>('getPurchaseOrderPrintData', noPesanan);
      if (currentStatus === 'DIPESAN') {
        await apotekApi.call('setPurchaseOrderStatus', noPesanan, 'SELESAI');
        void refreshSidebarCounts();
        void loadList();
      }
      setPoPrintData(d);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyiapkan surat pesanan.', 'error');
    }
  };

  const handleCancelPo = async (noPesanan: string) => {
    const ok = await askConfirm({
      title: 'Batalkan Pesanan Pembelian',
      message: `Batalkan PO ${noPesanan}? Item rencana akan dikembalikan ke antrean RENCANA.`,
      confirmText: 'Ya, Batalkan',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('setPurchaseOrderStatus', noPesanan, 'DIBATALKAN');
      showToast(`PO ${noPesanan} dibatalkan.`);
      void refreshSidebarCounts();
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membatalkan PO.', 'error');
    }
  };

  // Purchase Invoice helpers
  const selectedSelesaiPo = useMemo(
    () => selesaiPoList.find((po) => po.NoPesanan === invNoPesanan) || null,
    [selesaiPoList, invNoPesanan],
  );

  const invCartQtyByProd = useMemo(() => {
    const map = new Map<string, number>();
    invCart.forEach((row) => {
      const pid = String(row.ProdukID || '').trim();
      if (!pid) return;
      map.set(pid, (map.get(pid) || 0) + Number(row.Qty || 0));
    });
    return map;
  }, [invCart]);

  const validateCartAgainstPo = useCallback(
    (cartItems: PurchaseCartRow[], noPo: string, poList: OpenPoGroup[]): string | null => {
      if (!noPo) return null;
      const po = poList.find(
        (x) => x.NoPesanan.trim().toUpperCase() === noPo.trim().toUpperCase(),
      );
      if (!po) {
        return `Surat Pesanan ${noPo} sudah seluruhnya diposting atau tidak tersedia. Harap tinjau kembali referensi dan jumlah yang diposting.`;
      }

      const poItemMap = new Map(po.items.map((it) => [it.ProdukID, it]));
      const summedCart = new Map<string, {qty: number; nama: string}>();
      cartItems.forEach((row) => {
        const pid = String(row.ProdukID || '').trim();
        if (!pid) return;
        const prev = summedCart.get(pid);
        summedCart.set(pid, {
          qty: (prev?.qty || 0) + Number(row.Qty || 0),
          nama: prev?.nama || row.NamaProduk || pid,
        });
      });

      for (const [pid, entry] of summedCart.entries()) {
        const poItem = poItemMap.get(pid);
        if (!poItem) {
          return `Produk "${entry.nama}" tidak termasuk dalam sisa pesanan PO ${po.NoPesanan} yang belum diposting. Harap tinjau kembali daftar faktur Anda.`;
        }
        if (entry.qty > poItem.remainingQty) {
          return `Jumlah "${poItem.NamaProduk}" yang akan diposting (${entry.qty} unit dari total semua batch) melebihi sisa jumlah pesanan PO ${po.NoPesanan} (sisa belum diposting: ${poItem.remainingQty} dari total pesanan ${poItem.orderedQty}). Harap tinjau kembali jumlah yang diposting.`;
        }
      }

      return null;
    },
    [],
  );

  const onSelectInvPo = useCallback(
    (noPo: string) => {
      setInvNoPesanan(noPo);
      setInvOverLimitWarning('');
      const po = selesaiPoList.find((x) => x.NoPesanan === noPo);
      if (po) {
        setInvSupplierId(po.SupplierID);
        if (po.items.length) {
          const first = po.items[0];
          const staged = invCartQtyByProd.get(first.ProdukID) || 0;
          const remAfterCart = Math.max(0, first.remainingQty - staged);
          setInvLineProdId(first.ProdukID);
          setInvLineQty(String(remAfterCart > 0 ? remAfterCart : first.remainingQty));
          setInvLinePrice(String(first.HargaBeli));
        } else {
          setInvLineProdId('');
          setInvLineQty('1');
        }
      } else {
        setInvLineProdId('');
        setInvLineQty('1');
      }
    },
    [invCartQtyByProd, selesaiPoList],
  );

  useEffect(() => {
    if (mode !== 'pembelian' || !pendingInvPoNo || loading) return;
    const match = selesaiPoList.find((x) => x.NoPesanan === pendingInvPoNo);
    if (match) {
      onSelectInvPo(pendingInvPoNo);
      setPendingInvPoNo('');
    }
  }, [mode, pendingInvPoNo, loading, selesaiPoList, onSelectInvPo]);

  const jumpToPurchaseFromPo = useCallback(
    (noPo: string) => {
      setPendingInvPoNo(noPo);
      setActivePage('pembelian');
    },
    [setActivePage],
  );

  const getExpiryBadge = (raw: string): {label: string; className: string} | null => {
    const clean = String(raw || '').trim();
    if (!clean) return null;
    const d = new Date(clean.includes('T') ? clean : `${clean}T00:00:00`);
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
        label: `${diffDays} hr lagi`,
        className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      };
    }
    return {
      label: 'ED Aman',
      className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
    };
  };

  const addInvoiceItemToCart = () => {
    setInvOverLimitWarning('');
    if (!invSupplierId || !invLineProdId) {
      showToast('Supplier dan Produk wajib dipilih.', 'warning');
      return;
    }
    if (!invLineBatch.trim() || !invLineExp || !invLineLoc.trim()) {
      showToast('No. Batch, Tanggal Kadaluarsa, dan Lokasi Penyimpanan wajib diisi.', 'warning');
      return;
    }
    const qty = Number(invLineQty || 0);
    const harga = Number(invLinePrice || 0);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(harga) || harga < 0) {
      showToast('Qty harus > 0 dan Harga Beli tidak valid.', 'warning');
      return;
    }

    if (selectedSelesaiPo) {
      const poItem = selectedSelesaiPo.items.find((it) => it.ProdukID === invLineProdId);
      if (!poItem) {
        const prodName = productById.get(invLineProdId)?.NamaProduk || invLineProdId;
        const msg = `Produk "${prodName}" tidak ada pada sisa pesanan PO ${selectedSelesaiPo.NoPesanan} yang belum diposting. Harap tinjau kembali pilihan produk.`;
        setInvOverLimitWarning(msg);
        showToast(msg, 'warning');
        return;
      }
      const existingCartQty = invCartQtyByProd.get(invLineProdId) || 0;
      const projectedTotal = existingCartQty + qty;
      if (projectedTotal > poItem.remainingQty) {
        const msg = `Jumlah "${poItem.NamaProduk}" yang akan diposting (${projectedTotal} unit${
          existingCartQty > 0 ? ` = ${existingCartQty} di daftar + ${qty} batch ini` : ''
        }) melebihi sisa jumlah pesanan PO ${selectedSelesaiPo.NoPesanan} (${poItem.remainingQty} unit dari pesanan ${poItem.orderedQty}). Harap tinjau kembali jumlah yang diposting.`;
        setInvOverLimitWarning(msg);
        showToast(msg, 'warning');
        return;
      }
    }

    const prod = productById.get(invLineProdId);
    const sup = supplierById.get(invSupplierId);
    setInvCart((prev) => [
      ...prev,
      {
        ProdukID: invLineProdId,
        NamaProduk: prod?.NamaProduk || invLineProdId,
        SupplierID: invSupplierId,
        SupplierNama: sup?.Nama || invSupplierId,
        SatuanID: prod?.SatuanID,
        NoBatch: invLineBatch.trim(),
        Expired: invLineExp,
        LokasiDetail: invLineLoc.trim(),
        Qty: qty,
        HargaBeli: harga,
        NoPesanan: invNoPesanan,
      },
    ]);
    setInvLineProdId('');
    setInvLineBatch('');
    setInvLineExp('');
    setInvLineLoc('');
    setInvLineQty('1');
  };

  const submitPurchaseInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvOverLimitWarning('');
    if (!invNo.trim() || !invCart.length) {
      showToast('Isi Nomor Faktur dan tambahkan minimal 1 item batch ke daftar.', 'warning');
      return;
    }

    if (invNoPesanan) {
      const localErr = validateCartAgainstPo(invCart, invNoPesanan, selesaiPoList);
      if (localErr) {
        setInvOverLimitWarning(localErr);
        showToast(localErr, 'warning');
        return;
      }
    }

    setInvBusy(true);
    const cleanInvNo = invNo.trim();
    const idempotencyKey = createOfflineIdempotencyKey('PB', cleanInvNo);
    const payload: Record<string, unknown> = {
      tanggal: invDate,
      noFaktur: cleanInvNo,
      noPesanan: invNoPesanan,
      idempotencyKey,
      items: invCart.map((x) => ({
        ProdukID: x.ProdukID,
        SupplierID: x.SupplierID,
        SatuanID: x.SatuanID,
        NoBatch: x.NoBatch,
        Expired: x.Expired,
        LokasiDetail: x.LokasiDetail,
        Qty: x.Qty,
        HargaBeli: x.HargaBeli,
        NoPesanan: x.NoPesanan || invNoPesanan,
      })),
    };
    const clearInvoiceForm = () => {
      setInvNo('');
      setInvNoPesanan('');
      setInvSupplierId('');
      setInvLineProdId('');
      setInvLineQty('1');
      setInvLinePrice('0');
      setInvCart([]);
      setInvOverLimitWarning('');
    };
    const queueInvoice = () => {
      const saved = enqueueOfflineMutation({
        id: idempotencyKey,
        kind: 'purchase',
        method: 'savePurchase',
        label: 'Faktur Pembelian',
        summary: `${cleanInvNo} · ${invCart.length} item`,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        tenantScope: getOfflineTenantScope(user) || undefined,
        payload,
      });
      if (saved) {
        showToast(
          `Faktur ${cleanInvNo} disimpan ke antrean offline dan akan dikirim saat sinyal stabil.`,
          'warning',
        );
        clearInvoiceForm();
      } else {
        showToast('Gagal menyimpan faktur pembelian ke antrean offline.', 'error');
      }
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueInvoice();
      setInvBusy(false);
      return;
    }

    try {
      if (invNoPesanan) {
        try {
          const [freshOrders, freshPurchases] = await Promise.all([
            apotekApi.call<PoOptionRow[]>('getPurchaseOrderOptions'),
            fetchAllPurchaseTransactions(),
          ]);
          const freshPoList = computeOpenPoList(
            Array.isArray(freshOrders) ? freshOrders : [],
            freshPurchases,
          );
          setSelesaiPoList(freshPoList);
          const serverCheckErr = validateCartAgainstPo(invCart, invNoPesanan, freshPoList);
          if (serverCheckErr) {
            setInvOverLimitWarning(serverCheckErr);
            showToast(serverCheckErr, 'warning');
            setInvBusy(false);
            return;
          }
        } catch (checkErr) {
          if (isSafeNetworkOfflineError(checkErr)) {
            queueInvoice();
            setInvBusy(false);
            return;
          }
          throw checkErr;
        }
      }

      await apotekApi.call('savePurchase', payload);
      showToast('Faktur pembelian berhasil diposting dan stok bertambah.');
      clearInvoiceForm();
      setPurchaseHistoryLoaded(false);
      await refreshBootstrap();
      void refreshSidebarCounts();
      void loadList();
    } catch (err) {
      if (isSafeNetworkOfflineError(err)) {
        queueInvoice();
      } else {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan faktur.', 'error');
      }
    } finally {
      setInvBusy(false);
    }
  };

  const groupTxRows = useCallback(
    (rows: Array<Record<string, unknown>>, docMode: 'pembelian' | 'returBeli'): GroupedDoc[] => {
      const map = new Map<string, GroupedDoc>();
      rows.forEach((r) => {
        const docNo = String(
          docMode === 'pembelian' ? r.NoFaktur || r.ID || '-' : r.NoRetur || r.ID || '-',
        );
        if (!map.has(docNo)) {
          const sup = supplierById.get(String(r.SupplierID || ''));
          map.set(docNo, {
            docNo,
            refNo: String(docMode === 'pembelian' ? r.NoPesanan || '-' : r.NoFaktur || '-'),
            tanggal: String(r.Tanggal || ''),
            supplier: String(r.SupplierNama || sup?.Nama || r.SupplierID || '-'),
            status: String(r.Status || 'POSTED').toUpperCase(),
            total: 0,
            items: [],
          });
        }
        const g = map.get(docNo)!;
        const prod = productById.get(String(r.ProdukID || ''));
        g.total += Number(r.Total ?? Number(r.Qty || 0) * Number(r.HargaBeli || 0));
        g.items.push({
          ...r,
          NamaProduk: prod?.NamaProduk || r.NamaProduk || r.ProdukID || 'Produk',
        });
      });
      return Array.from(map.values());
    },
    [productById, supplierById],
  );

  const filterGroupedDocs = useCallback(
    (docs: GroupedDoc[], query: string, fromDate: string, toDate: string): GroupedDoc[] => {
      const q = query.trim().toLowerCase();
      return docs.filter((doc) => {
        const dateKey = normalizePurchaseDate(doc.tanggal);
        if (fromDate && (!dateKey || dateKey < fromDate)) return false;
        if (toDate && (!dateKey || dateKey > toDate)) return false;
        if (!q) return true;
        if (
          doc.docNo.toLowerCase().includes(q) ||
          doc.refNo.toLowerCase().includes(q) ||
          doc.supplier.toLowerCase().includes(q) ||
          doc.status.toLowerCase().includes(q)
        ) {
          return true;
        }
        return doc.items.some((it) => {
          const nama = String(it.NamaProduk || '').toLowerCase();
          const batch = String(it.NoBatch || '').toLowerCase();
          const alasan = String(it.Alasan || it.Keterangan || '').toLowerCase();
          return nama.includes(q) || batch.includes(q) || alasan.includes(q);
        });
      });
    },
    [],
  );

  const invHistHasFilter = Boolean(invHistSearch.trim() || invHistFrom || invHistTo);
  const retHistHasFilter = Boolean(retHistSearch.trim() || retHistFrom || retHistTo);

  const groupedTxDocs = useMemo<GroupedDoc[]>(() => {
    if (mode !== 'pembelian' && mode !== 'returBeli') return [];
    return groupTxRows(txRows, mode);
  }, [mode, txRows, groupTxRows]);

  const allInvoiceDocs = useMemo<GroupedDoc[]>(() => {
    if (mode !== 'pembelian') return [];
    const source = purchaseHistoryRows.length > 0 ? purchaseHistoryRows : txRows;
    return groupTxRows(source, 'pembelian');
  }, [mode, purchaseHistoryRows, txRows, groupTxRows]);

  const filteredInvoiceDocs = useMemo<GroupedDoc[]>(() => {
    if (mode !== 'pembelian') return [];
    if (!invHistHasFilter) return groupedTxDocs;
    return filterGroupedDocs(allInvoiceDocs, invHistSearch, invHistFrom, invHistTo);
  }, [
    mode,
    invHistHasFilter,
    groupedTxDocs,
    allInvoiceDocs,
    invHistSearch,
    invHistFrom,
    invHistTo,
    filterGroupedDocs,
  ]);

  const allReturnDocs = useMemo<GroupedDoc[]>(() => {
    if (mode !== 'returBeli') return [];
    const source = returnHistoryRows.length > 0 ? returnHistoryRows : txRows;
    return groupTxRows(source, 'returBeli');
  }, [mode, returnHistoryRows, txRows, groupTxRows]);

  const filteredReturnDocs = useMemo<GroupedDoc[]>(() => {
    if (mode !== 'returBeli') return [];
    if (!retHistHasFilter) return groupedTxDocs;
    return filterGroupedDocs(allReturnDocs, retHistSearch, retHistFrom, retHistTo);
  }, [
    mode,
    retHistHasFilter,
    groupedTxDocs,
    allReturnDocs,
    retHistSearch,
    retHistFrom,
    retHistTo,
    filterGroupedDocs,
  ]);

  const applyHistoryPreset = (
    target: 'pembelian' | 'returBeli',
    preset: 'all' | 'today' | '7d' | 'month',
  ) => {
    const today = todayInputDate();
    let from = '';
    let to = '';
    if (preset === 'today') {
      from = today;
      to = today;
    } else if (preset === '7d') {
      const d = new Date(`${today}T00:00:00`);
      d.setDate(d.getDate() - 6);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      from = `${y}-${m}-${day}`;
      to = today;
    } else if (preset === 'month') {
      from = `${today.slice(0, 7)}-01`;
      to = today;
    }
    if (target === 'pembelian') {
      setInvHistFrom(from);
      setInvHistTo(to);
    } else {
      setRetHistFrom(from);
      setRetHistTo(to);
    }
  };

  const renderHistoryFilterBar = (target: 'pembelian' | 'returBeli') => {
    const isInv = target === 'pembelian';
    const searchVal = isInv ? invHistSearch : retHistSearch;
    const setSearchVal = isInv ? setInvHistSearch : setRetHistSearch;
    const fromVal = isInv ? invHistFrom : retHistFrom;
    const setFromVal = isInv ? setInvHistFrom : setRetHistFrom;
    const toVal = isInv ? invHistTo : retHistTo;
    const setToVal = isInv ? setInvHistTo : setRetHistTo;
    const hasFilter = isInv ? invHistHasFilter : retHistHasFilter;
    const filteredCount = isInv ? filteredInvoiceDocs.length : filteredReturnDocs.length;
    const totalCount = isInv ? allInvoiceDocs.length : allReturnDocs.length;
    const today = todayInputDate();
    const monthStart = `${today.slice(0, 7)}-01`;
    const d7 = new Date(`${today}T00:00:00`);
    d7.setDate(d7.getDate() - 6);
    const sevenDaysAgo = `${d7.getFullYear()}-${String(d7.getMonth() + 1).padStart(2, '0')}-${String(
      d7.getDate(),
    ).padStart(2, '0')}`;

    const activePreset: 'all' | 'today' | '7d' | 'month' | null =
      !fromVal && !toVal
        ? 'all'
        : fromVal === today && toVal === today
          ? 'today'
          : fromVal === sevenDaysAgo && toVal === today
            ? '7d'
            : fromVal === monthStart && toVal === today
              ? 'month'
              : null;

    const resetAll = () => {
      setSearchVal('');
      setFromVal('');
      setToVal('');
    };

    return (
      <div className="mt-3 space-y-2.5">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              placeholder={
                isInv
                  ? 'Cari no. faktur, no. PO, supplier, produk, batch...'
                  : 'Cari no. retur, no. faktur, supplier, produk, batch...'
              }
              aria-label={isInv ? 'Cari riwayat faktur pembelian' : 'Cari riwayat retur pembelian'}
              className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white py-2 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {searchVal && (
              <button
                type="button"
                onClick={() => setSearchVal('')}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <label className="flex min-w-0 flex-col gap-0.5 text-[10px] font-semibold text-slate-500 sm:flex-row sm:items-center sm:gap-1.5 sm:text-[11px] dark:text-slate-400">
              <span>Dari</span>
              <input
                type="date"
                value={fromVal}
                max={toVal || undefined}
                onChange={(e) => setFromVal(e.target.value)}
                aria-label={isInv ? 'Tanggal mulai faktur' : 'Tanggal mulai retur'}
                className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-normal text-slate-900 focus:border-cyan-600 focus:outline-none sm:min-h-0 sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
            <label className="flex min-w-0 flex-col gap-0.5 text-[10px] font-semibold text-slate-500 sm:flex-row sm:items-center sm:gap-1.5 sm:text-[11px] dark:text-slate-400">
              <span>Sampai</span>
              <input
                type="date"
                value={toVal}
                min={fromVal || undefined}
                onChange={(e) => setToVal(e.target.value)}
                aria-label={isInv ? 'Tanggal akhir faktur' : 'Tanggal akhir retur'}
                className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-normal text-slate-900 focus:border-cyan-600 focus:outline-none sm:min-h-0 sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
            {hasFilter && (
              <button
                type="button"
                onClick={resetAll}
                className="col-span-2 inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 sm:min-h-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                {key: 'all', label: 'Semua'},
                {key: 'today', label: 'Hari Ini'},
                {key: '7d', label: '7 Hari'},
                {key: 'month', label: 'Bulan Ini'},
              ] as const
            ).map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => applyHistoryPreset(target, p.key)}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  activePreset === p.key
                    ? 'border-cyan-700 bg-cyan-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {hasFilter
              ? `Menampilkan ${filteredCount} dari ${totalCount} dokumen`
              : `${filteredCount} terbaru${totalCount > filteredCount ? ` dari ${totalCount} total` : ''}`}
          </span>
        </div>
      </div>
    );
  };

  // Purchase Return helpers
  const uniqueInvoiceNumbers = useMemo(() => {
    const map = new Map<string, {noFaktur: string; supplier: string; tanggal: string}>();
    invoiceReturnOptions.forEach((opt) => {
      if (!map.has(opt.NoFaktur)) {
        map.set(opt.NoFaktur, {
          noFaktur: opt.NoFaktur,
          supplier: opt.SupplierNama,
          tanggal: opt.Tanggal,
        });
      }
    });
    return Array.from(map.values());
  }, [invoiceReturnOptions]);

  const batchesForSelectedInvoice = useMemo(
    () => invoiceReturnOptions.filter((opt) => opt.NoFaktur === retInvoiceNo),
    [invoiceReturnOptions, retInvoiceNo],
  );

  const addPurchaseReturnToCart = () => {
    const opt = batchesForSelectedInvoice[Number(selectedInvOptionIdx)];
    if (!opt) {
      showToast('Pilih produk & batch dari faktur terlebih dahulu.', 'warning');
      return;
    }
    const qty = Number(retQty || 0);
    const harga = Number(retPrice || 0);
    if (!Number.isFinite(qty) || qty <= 0 || qty > opt.SisaBatch) {
      showToast(`Qty retur harus antara 1 dan ${opt.SisaBatch}.`, 'warning');
      return;
    }
    setRetCart((prev) => [
      ...prev,
      {
        ProdukID: String(opt.ProdukID),
        NamaProduk: opt.NamaProduk,
        SupplierID: String(opt.SupplierID),
        SatuanID: opt.SatuanID,
        NoBatch: opt.NoBatch,
        Expired: opt.Expired,
        Qty: qty,
        SisaBatch: opt.SisaBatch,
        HargaBeli: harga,
        Alasan: retAlasan.trim() || 'Retur pembelian ke supplier',
      },
    ]);
    setSelectedInvOptionIdx('');
    setRetQty('1');
    setRetAlasan('');
  };

  const submitPurchaseReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retInvoiceNo || !retCart.length) {
      showToast('Pilih Nomor Faktur dan tambahkan minimal 1 item retur.', 'warning');
      return;
    }
    setRetBusy(true);
    const idempotencyKey = createOfflineIdempotencyKey('RB', retInvoiceNo);
    const payload: Record<string, unknown> = {
      tanggal: retDate,
      noRetur: retNo.trim(),
      noFaktur: retInvoiceNo,
      idempotencyKey,
      items: retCart.map((x) => ({
        ProdukID: x.ProdukID,
        SupplierID: x.SupplierID,
        SatuanID: x.SatuanID,
        NoBatch: x.NoBatch,
        Expired: x.Expired,
        Qty: x.Qty,
        HargaBeli: x.HargaBeli,
        Alasan: x.Alasan,
      })),
    };
    const clearReturnForm = () => {
      setRetNo('');
      setRetInvoiceNo('');
      setRetCart([]);
    };
    const queuePurchaseReturn = () => {
      const saved = enqueueOfflineMutation({
        id: idempotencyKey,
        kind: 'purchaseReturn',
        method: 'savePurchaseReturn',
        label: 'Retur Pembelian',
        summary: `${retNo.trim() || retInvoiceNo} · ${retCart.length} item`,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        tenantScope: getOfflineTenantScope(user) || undefined,
        payload,
      });
      if (saved) {
        showToast(
          `Retur pembelian ${retInvoiceNo} disimpan ke antrean offline dan akan dikirim saat sinyal stabil.`,
          'warning',
        );
        clearReturnForm();
      } else {
        showToast('Gagal menyimpan retur pembelian ke antrean offline.', 'error');
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queuePurchaseReturn();
      setRetBusy(false);
      return;
    }
    try {
      await apotekApi.call('savePurchaseReturn', payload);
      showToast('Retur pembelian berhasil diposting dan stok batch berkurang.');
      clearReturnForm();
      await refreshBootstrap();
      void loadList();
    } catch (err) {
      if (isSafeNetworkOfflineError(err)) {
        queuePurchaseReturn();
      } else {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan retur pembelian.', 'error');
      }
    } finally {
      setRetBusy(false);
    }
  };

  const handlePrintPurchaseReturn = async (noRetur: string) => {
    try {
      const d = await apotekApi.call<PurchaseReturnPrintData>('getPurchaseReturnPrintData', noRetur);
      setRetPrintData(d);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat blanko retur.', 'error');
    }
  };

  const openEditReturnModal = (doc: GroupedDoc) => {
    setEditReturnError('');
    const items: EditReturnItemRow[] = doc.items.map((it) => {
      const produkId = String(it.ProdukID || '');
      const noBatch = String(it.NoBatch || '');
      const oldQty = Number(it.Qty || 0);
      const opt = invoiceReturnOptions.find(
        (o) =>
          String(o.NoFaktur || '') === String(doc.refNo || '') &&
          String(o.ProdukID || '') === produkId &&
          String(o.NoBatch || '') === noBatch,
      );
      let maxQty: number | null = null;
      if (opt) {
        const byRemaining = oldQty + Math.max(0, Number(opt.SisaBatch || 0));
        const byInvoice = Number(opt.QtyFaktur || 0);
        maxQty = byInvoice > 0 ? Math.min(byInvoice, byRemaining) : byRemaining;
      }
      return {
        id: String(it.ID || it.id || ''),
        produkId,
        namaProduk: String(it.NamaProduk || produkId || 'Produk'),
        noBatch: noBatch || '-',
        oldQty,
        qty: String(oldQty),
        maxQty,
        hargaBeli: Number(it.HargaBeli || 0),
      };
    });
    setEditReturnModal({
      docNo: doc.docNo,
      refNo: doc.refNo,
      tanggal: doc.tanggal,
      supplier: doc.supplier,
      items,
    });
  };

  const saveEditedPurchaseReturnQty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editReturnModal) return;
    setEditReturnError('');

    for (const item of editReturnModal.items) {
      const nextQty = Number(item.qty || 0);
      if (!Number.isFinite(nextQty) || nextQty <= 0 || !Number.isInteger(nextQty)) {
        const msg = `Qty retur "${item.namaProduk}" harus berupa bilangan bulat lebih dari 0.`;
        setEditReturnError(msg);
        showToast(msg, 'warning');
        return;
      }
      if (item.maxQty !== null && nextQty > item.maxQty) {
        const msg = `Qty retur "${item.namaProduk}" (Batch ${item.noBatch}) melebihi batas maksimal yang dapat diretur (${item.maxQty}).`;
        setEditReturnError(msg);
        showToast(msg, 'warning');
        return;
      }
    }

    const changedItems = editReturnModal.items.filter(
      (item) => Number(item.qty || 0) !== item.oldQty,
    );
    if (!changedItems.length) {
      showToast('Belum ada perubahan Qty retur.', 'warning');
      return;
    }

    setEditReturnBusy(true);
    try {
      await apotekApi.call('updatePurchaseReturnQty', {
        noRetur: editReturnModal.docNo,
        noFaktur: editReturnModal.refNo,
        idempotencyKey: `EDIT_RB_${editReturnModal.docNo}_${Date.now()}`,
        items: changedItems.map((item) => ({
          id: item.id,
          ProdukID: item.produkId,
          NoBatch: item.noBatch === '-' ? '' : item.noBatch,
          oldQty: item.oldQty,
          qty: Number(item.qty),
        })),
      });
      showToast(`Qty retur ${editReturnModal.docNo} berhasil diperbarui.`);
      setEditReturnModal(null);
      await refreshBootstrap();
      void loadList();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Gagal mengubah Qty retur pembelian.';
      const isMissingMethod =
        /tidak ditemukan|tidak dikenal|tidak diizinkan|unknown|not found|not a function/i.test(
          rawMsg,
        );
      const msg = isMissingMethod
        ? 'Endpoint backend updatePurchaseReturnQty belum tersedia atau belum di-deploy ulang pada Google Apps Script. Salin perubahan Code.gs terbaru ke deployment Apps Script.'
        : rawMsg;
      setEditReturnError(msg);
      showToast(msg, 'error');
    } finally {
      setEditReturnBusy(false);
    }
  };

  const pembelianNavTabs = [
    {id: 'rencana' as const, label: 'Rencana Pembelian', mobileLabel: 'Rencana', icon: FolderKanban},
    {id: 'pesanan' as const, label: 'Pesanan (PO)', mobileLabel: 'Pesanan', icon: ShoppingBag, badge: pendingOrdersCount},
    {id: 'pembelian' as const, label: 'Faktur Pembelian', mobileLabel: 'Faktur Beli', icon: PackageCheck},
    {id: 'returBeli' as const, label: 'Retur Pembelian', mobileLabel: 'Retur Beli', icon: RotateCcw},
  ].filter((t) => hasFeature(t.id));

  return (
    <div className="space-y-4 sm:space-y-6">
      {pembelianNavTabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Navigasi menu pembelian"
          className="no-scrollbar max-w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 sm:p-2 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex w-max min-w-full gap-1 sm:gap-1.5">
            {pembelianNavTabs.map((t) => {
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
                  <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                  <span className="sm:hidden">{t.mobileLabel}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                  {t.badge && t.badge > 0 ? (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {t.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mode === 'rencana' && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Tambah Rencana Pembelian
              </h2>
              <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowRopSuggestions((v) => !v)}
                  className={`inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:w-auto sm:py-1.5 ${
                    showRopSuggestions
                      ? 'border-cyan-700 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-300'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">
                    {showRopSuggestions ? 'Tutup Saran Order' : 'Saran Order (ABC/ROP)'}
                  </span>
                  <span className="hidden sm:inline">
                    {showRopSuggestions
                      ? 'Tutup Saran Order (ABC & ROP)'
                      : 'Ambil Saran Order (ABC & ROP)'}
                  </span>
                </button>
              </div>
            </div>
            <form
              onSubmit={submitPlan}
              className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Tanggal Rencana
                </label>
                <input
                  type="date"
                  value={planDate}
                  onChange={(e) => setPlanDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Produk
                </label>
                <select
                  value={planProdId}
                  onChange={(e) => void handlePlanProductChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Pilih Produk...</option>
                  {(data?.master?.produk || []).map((p) => (
                    <option key={String(p.ID)} value={String(p.ID)}>
                      {p.NamaProduk} ({p.KodeProduk})
                    </option>
                  ))}
                </select>
                {planProdId && (
                  <div className="mt-1 text-[11px] font-semibold text-cyan-700 tabular-nums dark:text-cyan-400">
                    Sisa Stok Saat Ini: {planCurrentStock ?? 0} {selectedPlanProduct?.Satuan || 'unit'}
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Supplier
                </label>
                <select
                  value={planSupplierId}
                  onChange={(e) => handlePlanSupplierChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Pilih Supplier...</option>
                  {(data?.master?.supplier || []).map((s) => {
                    const sid = String(s.ID);
                    const lastInfo = planProdId ? supplierPriceByMasterId.get(sid) : undefined;
                    return (
                      <option key={sid} value={sid}>
                        {s.Nama}
                        {lastInfo ? ` — Terakhir ${formatRupiah(lastInfo.lastPrice)}` : ''}
                      </option>
                    );
                  })}
                </select>
                {planProdId && planSupplierId && (
                  <div className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {supplierPriceByMasterId.has(planSupplierId)
                      ? `Harga beli terakhir: ${formatRupiah(supplierPriceByMasterId.get(planSupplierId)?.lastPrice || 0)}`
                      : 'Belum ada riwayat pembelian dari supplier ini'}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Qty
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={planQty}
                    onChange={(e) => setPlanQty(e.target.value)}
                    placeholder="Qty"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Harga Beli
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={planPrice}
                    onChange={(e) => setPlanPrice(e.target.value)}
                    placeholder="Harga"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={planBusy}
                  className="w-full rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-cyan-800 disabled:opacity-50 lg:w-auto"
                >
                  {planBusy ? 'Menyimpan...' : 'Simpan Rencana'}
                </button>
              </div>
            </form>

            {planProdId && selectedPlanProduct && (
              <SupplierPriceComparisonPanel
                product={selectedPlanProduct}
                planSupplierId={planSupplierId}
                options={supplierPriceOptions}
                loading={purchaseHistoryLoading}
                loaded={purchaseHistoryLoaded}
                error={purchaseHistoryError}
                onReload={() => void loadPurchaseHistory(true)}
                onSelectSupplier={handleSelectSupplierFromComparison}
              />
            )}
          </section>

          {showRopSuggestions && (
            <Suspense
              fallback={
                <div className="skeleton-shimmer min-h-[340px] rounded-2xl border border-slate-200 dark:border-slate-800" />
              }
            >
              <InventoryControlPanel
                defaultStatusFilter="reorder"
                onPlansCreated={() => void loadList()}
                onJumpToBatches={(q) => openStockWithPreset({search: q, tab: 'batches'})}
              />
            </Suspense>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Daftar Rencana Pembelian ({filteredPlans.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Estimasi nilai:{' '}
                  <strong className="font-mono text-cyan-700 dark:text-cyan-400">
                    {formatRupiah(
                      filteredPlans.reduce(
                        (n, r) => n + Number(r.QtyRencana || 0) * Number(r.HargaBeli || 0),
                        0,
                      ),
                    )}
                  </strong>
                </p>
              </div>
              <div className="flex w-full flex-nowrap items-center gap-2 sm:w-auto sm:flex-wrap">
                <div className="relative min-w-0 flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={planSearchRef}
                    type="search"
                    value={planSearch}
                    onChange={(e) => setPlanSearch(e.target.value)}
                    placeholder="Cari produk/supplier... (F3)"
                    className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs sm:w-56 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <select
                  value={planStatusFilter}
                  onChange={(e) =>
                    setPlanStatusFilter(e.target.value as 'ALL' | 'RENCANA' | 'DIPESAN')
                  }
                  className="shrink-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="ALL">Semua</option>
                  <option value="RENCANA">RENCANA</option>
                  <option value="DIPESAN">DIPESAN</option>
                </select>
              </div>
            </div>

            {/* Mobile Cards */}
            <div className="mt-3 space-y-2.5 md:hidden">
              {loading ? (
                <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                  Memuat rencana pembelian...
                </div>
              ) : filteredPlans.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                  Tidak ada rencana pembelian.
                </div>
              ) : (
                filteredPlans.map((r) => {
                  const st = String(r.Status || 'RENCANA').toUpperCase();
                  const subtotal = Number(r.QtyRencana || 0) * Number(r.HargaBeli || 0);
                  return (
                    <div
                      key={`m-plan-${String(r.planID)}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => setDetailPlan(r)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailPlan(r);
                        }
                      }}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs transition active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900 dark:text-white">
                            {r.NamaProduk}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {r.SupplierNama || '-'} · {formatDateID(r.Tanggal)}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            st === 'DIPESAN'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300'
                          }`}
                        >
                          {st}
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                        <div className="min-w-0">
                          <div className="text-[10px] text-slate-500">Sisa Stok</div>
                          <div className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {r.SisaStok}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] text-slate-500">Qty</div>
                          <div className="font-mono font-bold tabular-nums text-cyan-700 dark:text-cyan-400">
                            {r.QtyRencana}
                          </div>
                        </div>
                        <div className="min-w-0 text-right">
                          <div className="text-[10px] text-slate-500">Subtotal</div>
                          <div className="truncate font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatRupiah(subtotal)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                        {st === 'RENCANA' ? (
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() =>
                                setEditPlanModal({
                                  id: String(r.planID),
                                  nama: r.NamaProduk,
                                  qty: String(r.QtyRencana),
                                })
                              }
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <Edit3 className="h-3.5 w-3.5" width={14} height={14} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeletePlan(r.planID, r.NamaProduk)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" width={14} height={14} />
                              <span>Hapus</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Sudah dibuat SP</span>
                        )}
                        <span className="shrink-0 text-[11px] font-semibold text-cyan-700 dark:text-cyan-400">
                          Detail ›
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                    <th className="py-2.5 pr-3 font-semibold">Produk</th>
                    <th className="py-2.5 pr-3 font-semibold">Supplier</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">Sisa Stok</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">Qty Rencana</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">Est. Subtotal</th>
                    <th className="py-2.5 pr-3 font-semibold">Status</th>
                    <th className="py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        Memuat rencana pembelian...
                      </td>
                    </tr>
                  ) : filteredPlans.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        Tidak ada rencana pembelian.
                      </td>
                    </tr>
                  ) : (
                    filteredPlans.map((r) => {
                      const st = String(r.Status || 'RENCANA').toUpperCase();
                      return (
                        <tr key={String(r.planID)}>
                          <td className="py-2.5 pr-3 font-mono">{formatDateID(r.Tanggal)}</td>
                          <td className="py-2.5 pr-3 font-semibold">{r.NamaProduk}</td>
                          <td className="py-2.5 pr-3">{r.SupplierNama}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {r.SisaStok}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                            {r.QtyRencana}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {formatRupiah(Number(r.QtyRencana) * Number(r.HargaBeli))}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-cyan-700 dark:text-cyan-400">
                            {st}
                          </td>
                          <td className="py-2.5 text-right">
                            {st === 'RENCANA' && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditPlanModal({
                                      id: String(r.planID),
                                      nama: r.NamaProduk,
                                      qty: String(r.QtyRencana),
                                    })
                                  }
                                  title="Edit Qty"
                                  className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700"
                                >
                                  <Edit3 className="h-3.5 w-3.5" width={14} height={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePlan(r.planID, r.NamaProduk)}
                                  title="Hapus Rencana"
                                  className="rounded-lg border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                                >
                                  <Trash2 className="h-3.5 w-3.5" width={14} height={14} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {mode === 'pesanan' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="no-scrollbar flex w-full flex-nowrap gap-2 overflow-x-auto sm:w-auto sm:flex-wrap">
              <button
                type="button"
                onClick={() => setPoTab('create')}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap sm:px-4 ${
                  poTab === 'create'
                    ? 'bg-cyan-700 text-white'
                    : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <span className="sm:hidden">Buat SP ({openPlanOptions.length})</span>
                <span className="hidden sm:inline">Buat Pesanan dari Rencana ({openPlanOptions.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setPoTab('history')}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap sm:px-4 ${
                  poTab === 'history'
                    ? 'bg-cyan-700 text-white'
                    : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <span className="sm:hidden">Riwayat SP ({groupedPos.length})</span>
                <span className="hidden sm:inline">Riwayat Surat Pesanan ({groupedPos.length})</span>
              </button>
            </div>
          </div>

          {poTab === 'create' ? (
            <form onSubmit={handleCreatePo} className="mt-4 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="w-full max-w-xs">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    No. Surat Pesanan (Opsional, otomatis jika kosong)
                  </label>
                  <input
                    type="text"
                    value={customPoNo}
                    onChange={(e) => setCustomPoNo(e.target.value)}
                    placeholder="Contoh: SP-2026-001"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!selectedPlanIds.length || poCreateBusy}
                  className="rounded-xl bg-cyan-700 px-5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  {poCreateBusy
                    ? 'Membuat Pesanan...'
                    : `Buat Surat Pesanan (${selectedPlanIds.length} dipilih)`}
                </button>
              </div>

              {openPlansBySupplier.length > 0 && (
                <div className="no-scrollbar flex w-full flex-nowrap items-center gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs sm:flex-wrap dark:border-slate-800 dark:bg-slate-800/40">
                  <span className="shrink-0 font-semibold whitespace-nowrap text-slate-600 dark:text-slate-300">
                    1-Klik Supplier:
                  </span>
                  {openPlansBySupplier.map((grp) => {
                    const isExactGroup =
                      selectedPlanIds.length === grp.planIds.length &&
                      grp.planIds.every((id) => selectedPlanIds.includes(id));
                    return (
                      <button
                        key={grp.supplierId}
                        type="button"
                        onClick={() => setSelectedPlanIds(isExactGroup ? [] : grp.planIds)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                          isExactGroup
                            ? 'border-cyan-700 bg-cyan-700 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{grp.supplierName}</span>
                        <span className="font-mono opacity-80">
                          ({grp.planIds.length} · {formatRupiah(grp.totalEst)})
                        </span>
                      </button>
                    );
                  })}
                  {selectedPlanIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedPlanIds([])}
                      className="ml-auto text-[11px] font-semibold text-slate-500 underline hover:text-slate-800 dark:text-slate-400"
                    >
                      Bersihkan pilihan
                    </button>
                  )}
                </div>
              )}

              {selectedPoSupplierCount > 1 && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    Anda memilih item dari <strong>{selectedPoSupplierCount} supplier berbeda</strong>. Disarankan membuat 1 Surat Pesanan per supplier agar faktur pembelian tidak tercampur.
                  </span>
                </div>
              )}

              {/* Mobile Cards: Daftar Rencana Siap Dipesan */}
              <div className="space-y-2 md:hidden">
                {openPlanOptions.length > 0 && (
                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
                    <span className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={
                          openPlanOptions.length > 0 &&
                          selectedPlanIds.length === openPlanOptions.length
                        }
                        onChange={(e) =>
                          setSelectedPlanIds(
                            e.target.checked
                              ? openPlanOptions.map((p) => String(p.planID))
                              : [],
                          )
                        }
                      />
                      <span>Pilih Semua Rencana ({openPlanOptions.length})</span>
                    </span>
                    <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-400">
                      {selectedPlanIds.length} dipilih
                    </span>
                  </label>
                )}
                {openPlanOptions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                    Tidak ada Rencana Pembelian berstatus RENCANA yang siap dipesan.
                  </div>
                ) : (
                  openPlanOptions.map((p) => {
                    const id = String(p.planID);
                    const checked = selectedPlanIds.includes(id);
                    return (
                      <div
                        key={`m-po-plan-${id}`}
                        onClick={() =>
                          setSelectedPlanIds((prev) =>
                            checked ? prev.filter((x) => x !== id) : [...prev, id],
                          )
                        }
                        className={`cursor-pointer rounded-xl border p-3 text-xs transition-colors active:scale-[0.99] ${
                          checked
                            ? 'border-cyan-500 bg-cyan-50/50 dark:border-cyan-600 dark:bg-cyan-950/30'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setSelectedPlanIds((prev) =>
                                e.target.checked
                                  ? [...prev, id]
                                  : prev.filter((x) => x !== id),
                              )
                            }
                            className="mt-0.5 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {p.NamaProduk}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {p.SupplierNama} · <span className="font-mono">{formatDateID(p.Tanggal)}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditPlanModal({
                                id,
                                nama: p.NamaProduk,
                                qty: String(p.QtyRencana),
                              });
                            }}
                            aria-label={`Edit qty rencana ${p.NamaProduk}`}
                            className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 font-mono text-[11px] tabular-nums dark:border-slate-700/70">
                          <span className="text-slate-500 dark:text-slate-400">
                            Qty: <strong className="text-slate-900 dark:text-white">{p.QtyRencana}</strong>
                          </span>
                          <span className="font-bold text-cyan-700 dark:text-cyan-400">
                            {formatRupiah(Number(p.QtyRencana) * Number(p.HargaBeli))}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={
                            openPlanOptions.length > 0 &&
                            selectedPlanIds.length === openPlanOptions.length
                          }
                          onChange={(e) =>
                            setSelectedPlanIds(
                              e.target.checked
                                ? openPlanOptions.map((p) => String(p.planID))
                                : [],
                            )
                          }
                        />
                      </th>
                      <th className="px-3 py-2.5 font-semibold">Tanggal</th>
                      <th className="px-3 py-2.5 font-semibold">Produk</th>
                      <th className="px-3 py-2.5 font-semibold">Supplier</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Subtotal</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {openPlanOptions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Tidak ada Rencana Pembelian berstatus RENCANA yang siap dipesan.
                        </td>
                      </tr>
                    ) : (
                      openPlanOptions.map((p) => {
                        const id = String(p.planID);
                        const checked = selectedPlanIds.includes(id);
                        return (
                          <tr key={id}>
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedPlanIds((prev) =>
                                    e.target.checked
                                      ? [...prev, id]
                                      : prev.filter((x) => x !== id),
                                  )
                                }
                              />
                            </td>
                            <td className="px-3 py-2 font-mono">{formatDateID(p.Tanggal)}</td>
                            <td className="px-3 py-2 font-semibold">{p.NamaProduk}</td>
                            <td className="px-3 py-2">{p.SupplierNama}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              {p.QtyRencana}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatRupiah(Number(p.QtyRencana) * Number(p.HargaBeli))}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditPlanModal({
                                    id,
                                    nama: p.NamaProduk,
                                    qty: String(p.QtyRencana),
                                  })
                                }
                                className="rounded-lg border border-slate-200 p-1 text-slate-600 dark:border-slate-700"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </form>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex w-full flex-nowrap items-center gap-2">
                <input
                  ref={poSearchRef}
                  type="search"
                  value={poSearch}
                  onChange={(e) => setPoSearch(e.target.value)}
                  placeholder="Cari No. PO, supplier, atau obat... (F3)"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
                <select
                  value={poStatusFilter}
                  onChange={(e) => setPoStatusFilter(e.target.value)}
                  className="shrink-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="ALL">Semua</option>
                  <option value="DIPESAN">DIPESAN</option>
                  <option value="SELESAI">SELESAI</option>
                  <option value="POSTED">POSTED</option>
                  <option value="DIBATALKAN">DIBATALKAN</option>
                </select>
              </div>

              <div className="space-y-2.5 md:hidden">
                {loading ? (
                  <div className="rounded-xl border border-slate-200 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                    Memuat daftar PO...
                  </div>
                ) : groupedPos.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                    Belum ada pesanan pembelian.
                  </div>
                ) : (
                  groupedPos.map((po) => (
                    <div
                      key={po.NoPesanan}
                      onClick={() => setDetailPo(po)}
                      className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                            {po.NoPesanan}
                          </div>
                          <div className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {po.SupplierNama}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            po.Status === 'DIBATALKAN'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : po.Status === 'DIPESAN'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {po.Status}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <span className="font-mono">{formatDateID(po.Tanggal)}</span>
                        <span>{po.items.length} item</span>
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {formatRupiah(po.Total)}
                        </span>
                      </div>
                      <div
                        className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setDetailPo(po)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Detail</span>
                        </button>
                        {po.Status === 'SELESAI' && (
                          <button
                            type="button"
                            onClick={() => jumpToPurchaseFromPo(po.NoPesanan)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white"
                          >
                            <PackageCheck className="h-3 w-3" />
                            <span>Terima & Batch</span>
                          </button>
                        )}
                        {po.Status !== 'DIBATALKAN' && (
                          <button
                            type="button"
                            onClick={() => void handlePrintPo(po.NoPesanan, po.Status)}
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Cetak SP</span>
                          </button>
                        )}
                        {po.Status === 'DIPESAN' && (
                          <button
                            type="button"
                            onClick={() => void handleCancelPo(po.NoPesanan)}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1.5 text-[11px] font-semibold text-rose-600 dark:border-rose-900"
                          >
                            <Ban className="h-3 w-3" />
                            <span>Batal</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 pr-3 font-semibold">No. Pesanan</th>
                      <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                      <th className="py-2.5 pr-3 font-semibold">Supplier</th>
                      <th className="py-2.5 pr-3 text-right font-semibold">Item</th>
                      <th className="py-2.5 pr-3 text-right font-semibold">Total Estimasi</th>
                      <th className="py-2.5 pr-3 font-semibold">Status</th>
                      <th className="py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Memuat daftar PO...
                        </td>
                      </tr>
                    ) : groupedPos.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Belum ada pesanan pembelian.
                        </td>
                      </tr>
                    ) : (
                      groupedPos.map((po) => (
                        <tr key={po.NoPesanan}>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                            {po.NoPesanan}
                          </td>
                          <td className="py-2.5 pr-3 font-mono">{formatDateID(po.Tanggal)}</td>
                          <td className="py-2.5 pr-3">{po.SupplierNama}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {po.items.length}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                            {formatRupiah(po.Total)}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`font-semibold ${
                                po.Status === 'DIBATALKAN'
                                  ? 'text-rose-600'
                                  : po.Status === 'DIPESAN'
                                    ? 'text-amber-600'
                                    : 'text-emerald-600'
                              }`}
                            >
                              {po.Status}
                            </span>
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setDetailPo(po)}
                                title="Detail PO"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              {po.Status === 'SELESAI' && (
                                <button
                                  type="button"
                                  onClick={() => jumpToPurchaseFromPo(po.NoPesanan)}
                                  title="Terima Barang & Input Batch"
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  <PackageCheck className="h-3 w-3" />
                                  <span>Terima & Batch</span>
                                </button>
                              )}
                              {po.Status !== 'DIBATALKAN' && (
                                <button
                                  type="button"
                                  onClick={() => void handlePrintPo(po.NoPesanan, po.Status)}
                                  title="Cetak Surat Pesanan"
                                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  <Printer className="h-3 w-3" />
                                  <span>Cetak SP</span>
                                </button>
                              )}
                              {po.Status === 'DIPESAN' && (
                                <button
                                  type="button"
                                  onClick={() => void handleCancelPo(po.NoPesanan)}
                                  title="Batalkan PO"
                                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {mode === 'pembelian' && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Input Faktur Pembelian Masuk
            </h2>
            <form onSubmit={submitPurchaseInvoice} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Tanggal Faktur
                  </label>
                  <input
                    type="date"
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Nomor Faktur Supplier
                  </label>
                  <input
                    type="text"
                    required
                    value={invNo}
                    onChange={(e) => setInvNo(e.target.value)}
                    placeholder="Contoh: INV-2026-01"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Referensi Surat Pesanan (PO)
                  </label>
                  <select
                    value={invNoPesanan}
                    onChange={(e) => onSelectInvPo(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pembelian Langsung (Tanpa PO)</option>
                    {selesaiPoList.map((po) => (
                      <option key={po.NoPesanan} value={po.NoPesanan}>
                        {po.NoPesanan} — {po.SupplierNama} ({po.items.length} produk · sisa{' '}
                        {po.totalRemainingQty} unit{po.hasPartialPosted ? ' · Parsial' : ''})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Supplier
                  </label>
                  <select
                    required
                    value={invSupplierId}
                    onChange={(e) => setInvSupplierId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih Supplier...</option>
                    {(data?.master?.supplier || []).map((s) => (
                      <option key={String(s.ID)} value={String(s.ID)}>
                        {s.Nama}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedSelesaiPo && (
                <div className="rounded-xl border border-cyan-200 bg-cyan-50/40 p-3.5 text-xs dark:border-cyan-900 dark:bg-cyan-950/20">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      Item Belum Diposting pada PO {selectedSelesaiPo.NoPesanan} (klik untuk muat ke
                      formulir batch):
                    </div>
                    <div className="text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                      {selectedSelesaiPo.items.length} jenis produk · Sisa belum diposting:{' '}
                      <strong className="font-mono text-cyan-800 dark:text-cyan-300">
                        {selectedSelesaiPo.totalRemainingQty} unit
                      </strong>
                      {selectedSelesaiPo.hasPartialPosted && (
                        <span>
                          {' '}
                          · Sudah diposting sebelumnya: {selectedSelesaiPo.totalPostedQty} dari{' '}
                          {selectedSelesaiPo.totalOrderedQty} unit
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {selectedSelesaiPo.items.map((it) => {
                      const stagedQty = invCartQtyByProd.get(it.ProdukID) || 0;
                      const remainingToStage = Math.max(0, it.remainingQty - stagedQty);
                      const isActive = invLineProdId === it.ProdukID;
                      const isFulfilledInDraft = remainingToStage === 0;
                      return (
                        <button
                          key={it.ProdukID}
                          type="button"
                          onClick={() => {
                            setInvOverLimitWarning('');
                            setInvLineProdId(it.ProdukID);
                            setInvLineQty(
                              String(remainingToStage > 0 ? remainingToStage : it.remainingQty),
                            );
                            setInvLinePrice(String(it.HargaBeli));
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors tabular-nums ${
                            isActive
                              ? 'border-cyan-700 bg-cyan-700 text-white'
                              : isFulfilledInDraft
                                ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                                : 'border-cyan-300 bg-white text-cyan-800 hover:bg-cyan-50 dark:border-cyan-800 dark:bg-slate-900 dark:text-cyan-300'
                          }`}
                        >
                          {isFulfilledInDraft && <Check className="h-3 w-3 shrink-0" />}
                          <span>
                            {it.NamaProduk} (Sisa {it.remainingQty}
                            {it.postedQty > 0 ? `/${it.orderedQty}` : ''}
                            {stagedQty > 0 ? ` · Di daftar ${stagedQty}` : ''})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {invOverLimitWarning && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="flex-1 leading-relaxed">{invOverLimitWarning}</div>
                  <button
                    type="button"
                    onClick={() => setInvOverLimitWarning('')}
                    aria-label="Tutup peringatan"
                    className="shrink-0 text-amber-700 hover:text-amber-900 dark:text-amber-300"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-800/20">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Input Item Obat, Nomor Batch & Tanggal Expired
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                  <div className="lg:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Produk Obat *
                    </label>
                    <select
                      value={invLineProdId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setInvOverLimitWarning('');
                        setInvLineProdId(pid);
                        if (selectedSelesaiPo) {
                          const poItem = selectedSelesaiPo.items.find((it) => it.ProdukID === pid);
                          if (poItem) {
                            const staged = invCartQtyByProd.get(pid) || 0;
                            const remAfterCart = Math.max(0, poItem.remainingQty - staged);
                            setInvLineQty(String(remAfterCart > 0 ? remAfterCart : poItem.remainingQty));
                            setInvLinePrice(String(poItem.HargaBeli || 0));
                            return;
                          }
                        }
                        const p = productById.get(pid);
                        if (p) setInvLinePrice(String(p.HargaBeli || 0));
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="">
                        {selectedSelesaiPo
                          ? 'Pilih Produk Belum Diposting dari PO...'
                          : 'Pilih Produk...'}
                      </option>
                      {selectedSelesaiPo
                        ? selectedSelesaiPo.items.map((it) => (
                            <option key={it.ProdukID} value={it.ProdukID}>
                              {it.NamaProduk} ({it.KodeProduk}) — Sisa belum diposting:{' '}
                              {it.remainingQty}
                            </option>
                          ))
                        : (data?.master?.produk || []).map((p) => (
                            <option key={String(p.ID)} value={String(p.ID)}>
                              {p.NamaProduk} ({p.KodeProduk})
                            </option>
                          ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      No. Batch *
                    </label>
                    <input
                      type="text"
                      value={invLineBatch}
                      onChange={(e) => setInvLineBatch(e.target.value)}
                      placeholder="Contoh: B2604A"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Tgl. Expired *
                      </label>
                      {(() => {
                        const badge = getExpiryBadge(invLineExp);
                        if (!badge) return null;
                        return (
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${badge.className}`}>
                            {badge.label}
                          </span>
                        );
                      })()}
                    </div>
                    <input
                      type="date"
                      value={invLineExp}
                      onChange={(e) => setInvLineExp(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Lokasi Rak / Kotak *
                    </label>
                    <input
                      type="text"
                      value={invLineLoc}
                      onChange={(e) => setInvLineLoc(e.target.value)}
                      placeholder="Contoh: Rak A-1"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:flex">
                    <div className="sm:w-20">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Qty *
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={invLineQty}
                        onChange={(e) => {
                          setInvOverLimitWarning('');
                          setInvLineQty(e.target.value);
                        }}
                        placeholder="Qty"
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div className="min-w-0 sm:flex-1">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Harga Beli
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={invLinePrice}
                        onChange={(e) => setInvLinePrice(e.target.value)}
                        placeholder="Harga"
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                </div>
                {selectedSelesaiPo && invLineProdId && (() => {
                  const poItem = selectedSelesaiPo.items.find(
                    (it) => it.ProdukID === invLineProdId,
                  );
                  if (!poItem) return null;
                  const staged = invCartQtyByProd.get(invLineProdId) || 0;
                  const inputQty = Number(invLineQty || 0);
                  const projected = staged + (Number.isFinite(inputQty) ? inputQty : 0);
                  const isOver = projected > poItem.remainingQty;
                  return (
                    <div
                      className={`mt-2 text-[11px] tabular-nums ${
                        isOver
                          ? 'font-semibold text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Sisa pesanan PO: <strong className="font-mono">{poItem.remainingQty}</strong>{' '}
                      unit
                      {staged > 0 && (
                        <>
                          {' · '}Sudah di daftar faktur (semua batch):{' '}
                          <strong className="font-mono">{staged}</strong> unit
                        </>
                      )}
                      {isOver && (
                        <>
                          {' · '}Total akan menjadi{' '}
                          <strong className="font-mono">{projected}</strong> unit (melebihi sisa PO)
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={addInvoiceItemToCart}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-700 px-4 py-2.5 text-xs font-bold text-cyan-700 hover:bg-cyan-50 sm:w-auto sm:py-2 dark:border-cyan-500 dark:text-cyan-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambahkan ke Daftar Faktur</span>
                </button>
                <button
                  type="submit"
                  disabled={!invCart.length || invBusy}
                  className="w-full rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:w-auto sm:py-2"
                >
                  {invBusy
                    ? 'Memposting...'
                    : `Posting Faktur (${invCart.length} item · ${formatRupiah(
                        invCart.reduce((n, x) => n + x.Qty * x.HargaBeli, 0),
                      )})`}
                </button>
              </div>

              {invCart.length > 0 && (
                <>
                  <div className="space-y-2 md:hidden">
                    {invCart.map((it, idx) => {
                      const badge = getExpiryBadge(it.Expired);
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/30"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                {it.NamaProduk}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                                <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-slate-700">
                                  Batch: {it.NoBatch}
                                </span>
                                <span>ED: {formatDateID(it.Expired)}</span>
                                {badge && (
                                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${badge.className}`}>
                                    {badge.label}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setInvOverLimitWarning('');
                                setInvCart((prev) => prev.filter((_, i) => i !== idx));
                              }}
                              aria-label="Hapus item"
                              className="shrink-0 rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            <span>Rak: {it.LokasiDetail}</span>
                            <span className="font-mono">
                              {it.Qty} × {formatRupiah(it.HargaBeli)}
                            </span>
                            <span className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                              {formatRupiah(it.Qty * it.HargaBeli)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Produk</th>
                          <th className="px-3 py-2 font-semibold">Batch / Exp</th>
                          <th className="px-3 py-2 font-semibold">Lokasi</th>
                          <th className="px-3 py-2 text-right font-semibold">Qty</th>
                          <th className="px-3 py-2 text-right font-semibold">Harga Beli</th>
                          <th className="px-3 py-2 text-right font-semibold">Subtotal</th>
                          <th className="px-3 py-2 text-right font-semibold">Hapus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {invCart.map((it, idx) => {
                          const badge = getExpiryBadge(it.Expired);
                          return (
                            <tr key={idx}>
                              <td className="px-3 py-2 font-semibold">{it.NamaProduk}</td>
                              <td className="px-3 py-2 font-mono">
                                <span>
                                  {it.NoBatch} · {formatDateID(it.Expired)}
                                </span>
                                {badge && (
                                  <span className={`ml-1.5 inline-block rounded px-1.5 py-0.5 font-sans text-[10px] font-bold ${badge.className}`}>
                                    {badge.label}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2">{it.LokasiDetail}</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">{it.Qty}</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {formatRupiah(it.HargaBeli)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                                {formatRupiah(it.Qty * it.HargaBeli)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInvOverLimitWarning('');
                                    setInvCart((prev) => prev.filter((_, i) => i !== idx));
                                  }}
                                  className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Riwayat Faktur Pembelian
            </h3>
            {renderHistoryFilterBar('pembelian')}

            <div className="mt-3 space-y-2.5 md:hidden">
              {loading ? (
                <div className="rounded-xl border border-slate-200 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                  Memuat riwayat faktur...
                </div>
              ) : filteredInvoiceDocs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                  {invHistHasFilter
                    ? 'Tidak ada faktur pembelian yang sesuai filter.'
                    : 'Belum ada faktur pembelian.'}
                </div>
              ) : (
                filteredInvoiceDocs.map((doc) => (
                  <div
                    key={doc.docNo}
                    onClick={() => setDetailDoc(doc)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                          {doc.docNo}
                        </div>
                        <div className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {doc.supplier}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatRupiah(doc.total)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      <span className="font-mono">{formatDateID(doc.tanggal)}</span>
                      <span className="font-mono">PO: {doc.refNo}</span>
                      <span>{doc.items.length} batch/item</span>
                    </div>
                    <div
                      className="mt-2.5 flex items-center gap-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setDetailDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Detail & Batch</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openPurchaseReturnFromInvoice(doc.docNo)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Retur</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                    <th className="py-2.5 pr-3 font-semibold">No. Faktur</th>
                    <th className="py-2.5 pr-3 font-semibold">No. PO</th>
                    <th className="py-2.5 pr-3 font-semibold">Supplier</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">Item</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">Total</th>
                    <th className="py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        Memuat riwayat faktur...
                      </td>
                    </tr>
                  ) : filteredInvoiceDocs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        {invHistHasFilter
                          ? 'Tidak ada faktur pembelian yang sesuai filter.'
                          : 'Belum ada faktur pembelian.'}
                      </td>
                    </tr>
                  ) : (
                    filteredInvoiceDocs.map((doc) => (
                      <tr key={doc.docNo}>
                        <td className="py-2.5 pr-3 font-mono">{formatDateID(doc.tanggal)}</td>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                          {doc.docNo}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-500">{doc.refNo}</td>
                        <td className="py-2.5 pr-3">{doc.supplier}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {doc.items.length}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(doc.total)}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailDoc(doc)}
                              title="Detail Faktur"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openPurchaseReturnFromInvoice(doc.docNo)}
                              title="Buat Retur Pembelian"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-2.5 py-1 text-[11px] font-semibold text-amber-700"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Retur</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {mode === 'returBeli' && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Input Retur Pembelian Multi-Item
            </h2>
            <form onSubmit={submitPurchaseReturn} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Tanggal Retur
                  </label>
                  <input
                    type="date"
                    value={retDate}
                    onChange={(e) => setRetDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Nomor Retur (Opsional)
                  </label>
                  <input
                    type="text"
                    value={retNo}
                    onChange={(e) => setRetNo(e.target.value)}
                    placeholder="Otomatis jika dikosongkan"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Nomor Faktur Pembelian
                  </label>
                  <select
                    required
                    value={retInvoiceNo}
                    onChange={(e) => {
                      setRetInvoiceNo(e.target.value);
                      setSelectedInvOptionIdx('');
                      setRetCart([]);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih Faktur...</option>
                    {uniqueInvoiceNumbers.map((inv) => (
                      <option key={inv.noFaktur} value={inv.noFaktur}>
                        {inv.noFaktur} — {inv.supplier} ({formatDateID(inv.tanggal)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {retInvoiceNo && (
                <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800">
                  <select
                    value={selectedInvOptionIdx}
                    onChange={(e) => {
                      const idxStr = e.target.value;
                      setSelectedInvOptionIdx(idxStr);
                      const opt = batchesForSelectedInvoice[Number(idxStr)];
                      if (opt) {
                        setRetPrice(String(opt.HargaBeli));
                        setRetQty(String(Math.min(1, opt.SisaBatch)));
                      }
                    }}
                    className="lg:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih Produk &amp; Batch dari Faktur...</option>
                    {batchesForSelectedInvoice.map((b, i) => (
                      <option key={`${b.invoiceID}_${b.NoBatch}`} value={String(i)}>
                        {b.NamaProduk} · Batch {b.NoBatch} (Sisa {b.SisaBatch})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    placeholder="Qty Retur"
                    className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="number"
                    min={0}
                    value={retPrice}
                    onChange={(e) => setRetPrice(e.target.value)}
                    placeholder="Harga Retur"
                    className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={retAlasan}
                    onChange={(e) => setRetAlasan(e.target.value)}
                    placeholder="Alasan retur..."
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={!retInvoiceNo}
                  onClick={addPurchaseReturnToCart}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-700 px-4 py-2.5 text-xs font-bold text-cyan-700 disabled:opacity-40 sm:w-auto sm:py-2 dark:border-cyan-500 dark:text-cyan-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah ke Daftar Retur</span>
                </button>
                <button
                  type="submit"
                  disabled={!retCart.length || retBusy}
                  className="w-full rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:w-auto sm:py-2"
                >
                  {retBusy
                    ? 'Memposting...'
                    : `Posting Retur Pembelian (${retCart.length} item)`}
                </button>
              </div>

              {retCart.length > 0 && (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-2 md:hidden">
                    {retCart.map((it, idx) => (
                      <div
                        key={`m-rc-${idx}`}
                        onClick={() => setRetCartActionIdx(idx)}
                        className="flex cursor-pointer items-start justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/30"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-slate-900 dark:text-white">
                            {it.NamaProduk}
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            <span>Batch {it.NoBatch}</span>
                            <span>· Qty {it.Qty}/{it.SisaBatch}</span>
                            <span>· {formatRupiah(it.HargaBeli)}</span>
                          </div>
                          {it.Alasan && (
                            <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              Alasan: {it.Alasan}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Aksi untuk ${it.NamaProduk}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setRetCartActionIdx(idx);
                          }}
                          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          Aksi
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Produk</th>
                          <th className="px-3 py-2 font-semibold">Batch</th>
                          <th className="px-3 py-2 text-right font-semibold">Qty</th>
                          <th className="px-3 py-2 text-right font-semibold">Harga</th>
                          <th className="px-3 py-2 font-semibold">Alasan</th>
                          <th className="px-3 py-2 text-right font-semibold">Hapus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {retCart.map((it, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-semibold">{it.NamaProduk}</td>
                            <td className="px-3 py-2 font-mono">{it.NoBatch}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {it.Qty} / {it.SisaBatch}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatRupiah(it.HargaBeli)}
                            </td>
                            <td className="px-3 py-2 text-slate-500">{it.Alasan}</td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => setRetCart((prev) => prev.filter((_, i) => i !== idx))}
                                className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Riwayat Retur Pembelian
            </h3>
            {renderHistoryFilterBar('returBeli')}
            {/* Mobile Cards: Riwayat Retur Pembelian */}
            <div className="mt-3 space-y-2.5 md:hidden">
              {loading ? (
                <div className="rounded-xl border border-slate-200 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                  Memuat riwayat retur pembelian...
                </div>
              ) : filteredReturnDocs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                  {retHistHasFilter
                    ? 'Tidak ada retur pembelian yang sesuai filter.'
                    : 'Belum ada retur pembelian.'}
                </div>
              ) : (
                filteredReturnDocs.map((doc) => {
                  const isCancelled =
                    doc.status === 'DIBATALKAN' || doc.status === 'BATAL' || doc.status === 'VOID';
                  return (
                    <div
                      key={`m-ret-${doc.docNo}`}
                      onClick={() => setDetailDoc(doc)}
                      className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                            {doc.docNo}
                          </div>
                          <div className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {doc.supplier}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            isCancelled
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {doc.status || 'POSTED'}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <span className="font-mono">{formatDateID(doc.tanggal)}</span>
                        <span className="truncate font-mono">Faktur: {doc.refNo}</span>
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {formatRupiah(doc.total)}
                        </span>
                      </div>
                      <div
                        className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setDetailDoc(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Detail</span>
                        </button>
                        {!isCancelled && (
                          <button
                            type="button"
                            onClick={() => openEditReturnModal(doc)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit Qty</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handlePrintPurchaseReturn(doc.docNo)}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                        >
                          <FileText className="h-3 w-3" />
                          <span>Blanko</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                    <th className="py-2.5 pr-3 font-semibold">No. Retur</th>
                    <th className="py-2.5 pr-3 font-semibold">No. Faktur</th>
                    <th className="py-2.5 pr-3 font-semibold">Supplier</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">Total</th>
                    <th className="py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Memuat riwayat retur pembelian...
                      </td>
                    </tr>
                  ) : filteredReturnDocs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        {retHistHasFilter
                          ? 'Tidak ada retur pembelian yang sesuai filter.'
                          : 'Belum ada retur pembelian.'}
                      </td>
                    </tr>
                  ) : (
                    filteredReturnDocs.map((doc) => (
                      <tr key={doc.docNo}>
                        <td className="py-2.5 pr-3 font-mono">{formatDateID(doc.tanggal)}</td>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                          {doc.docNo}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">{doc.refNo}</td>
                        <td className="py-2.5 pr-3">{doc.supplier}</td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(doc.total)}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailDoc(doc)}
                              title="Detail Retur"
                              aria-label={`Detail Retur ${doc.docNo}`}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {doc.status !== 'DIBATALKAN' &&
                              doc.status !== 'BATAL' &&
                              doc.status !== 'VOID' && (
                                <button
                                  type="button"
                                  onClick={() => openEditReturnModal(doc)}
                                  title="Edit Qty Retur"
                                  aria-label={`Edit Qty Retur ${doc.docNo}`}
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => void handlePrintPurchaseReturn(doc.docNo)}
                              className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-800"
                            >
                              <FileText className="h-3 w-3" />
                              <span>Blanko</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <PurchaseModals
        mode={mode}
        editPlanModal={editPlanModal}
        setEditPlanModal={setEditPlanModal}
        onSaveEditedPlanQty={saveEditedPlanQty}
        editReturnModal={editReturnModal}
        setEditReturnModal={setEditReturnModal}
        editReturnBusy={editReturnBusy}
        editReturnError={editReturnError}
        setEditReturnError={setEditReturnError}
        onSaveEditedPurchaseReturnQty={saveEditedPurchaseReturnQty}
        detailPo={detailPo}
        setDetailPo={setDetailPo}
        detailDoc={detailDoc}
        setDetailDoc={setDetailDoc}
        detailPlan={detailPlan}
        setDetailPlan={setDetailPlan}
        onEditPlan={(plan) =>
          setEditPlanModal({
            id: String(plan.planID),
            nama: plan.NamaProduk,
            qty: String(plan.QtyRencana),
          })
        }
        onDeletePlan={(planId, namaProduk) => void handleDeletePlan(planId, namaProduk)}
        onReceivePo={jumpToPurchaseFromPo}
        onPrintPo={(noPo, status) => void handlePrintPo(noPo, status)}
        onCancelPo={(noPo) => void handleCancelPo(noPo)}
        onEditReturn={openEditReturnModal}
        onPrintReturn={(docNo) => void handlePrintPurchaseReturn(docNo)}
      />

      <AnimatedDataSheet
        data={
          retCartActionIdx !== null && retCart[retCartActionIdx]
            ? {idx: retCartActionIdx, item: retCart[retCartActionIdx]}
            : null
        }
      >
        {({idx, item}, anim) => (
          <div
            onClick={() => setRetCartActionIdx(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {item.NamaProduk}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Batch {item.NoBatch} · Qty {item.Qty}/{item.SisaBatch} · {formatRupiah(item.HargaBeli)}
                </div>
              </div>
              <div className="space-y-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={() => {
                    setRetCart((prev) => prev.filter((_, i) => i !== idx));
                    setRetCartActionIdx(null);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Hapus dari Daftar Retur</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRetCartActionIdx(null)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      {Boolean(poPrintData || retPrintData) && (
        <Suspense fallback={null}>
          <PrintDocumentModal
            poData={poPrintData}
            returnData={retPrintData}
            onClose={() => {
              setPoPrintData(null);
              setRetPrintData(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
