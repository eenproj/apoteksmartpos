import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  FileSpreadsheet,
  MapPin,
  Minus,
  Pause,
  Play,
  Plus,
  PowerOff,
  QrCode,
  RefreshCw,
  Repeat,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {BatchLabelPrintModal, type LabelPrintSeed} from '../components/BatchLabelPrintModal';
import {InventoryControlPanel} from '../components/InventoryControlPanel';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {createBarcodeDetector, openCameraMediaStream} from '../services/barcodeScanner';
import {exportRowsToCsv, formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {PaginatedResult, Product, StockBatch} from '../types/apotek';

const OPNAME_MULTISCAN_KEY = 'apotek_opname_multiscan_v1';
const OPNAME_SCAN_MODE_KEY = 'apotek_opname_scan_mode_v1';
const OPNAME_DRAFT_KEY = 'apotek_opname_scan_draft_v1';
const OPNAME_SCAN_COOLDOWN_MS = 1600;

type OpnameScanCountMode = 'increment' | 'inspect';

interface OpnameScanSessionRow {
  key: string;
  ProdukID: string;
  KodeProduk: string;
  Barcode: string;
  NamaProduk: string;
  Satuan: string;
  NoBatch: string;
  QtySistem: number;
  QtyFisik: number;
  Expired: string;
  Catatan: string;
  lastScannedAt: number;
}

interface OpnameCameraFeedback {
  id: string;
  ok: boolean;
  code: string;
  name: string;
  batch: string;
  qtySistem: number;
  qtyFisik: number;
  selisih: number;
  message: string;
  time: string;
}

function playOpnameScanBeep(ok: boolean) {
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

interface OpnameImportRow {
  ProdukID: string;
  KodeProduk: string;
  NamaProduk: string;
  NoBatch: string;
  QtyFisik: number;
  Expired: string;
  Catatan: string;
}

function normalizeOpHistoryDate(value: unknown): string {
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

export const PersediaanPage: React.FC<{mode: 'stok' | 'opname' | 'kartuStok'}> = ({mode}) => {
  const {
    data,
    hasFeature,
    stockPreset,
    clearStockPreset,
    setActivePage,
    showToast,
    askConfirm,
    refreshBootstrap,
  } = useApotek();

  const canBatchActions = hasFeature('stokKebabAction');
  const canKartuActions = hasFeature('kartuStokKebabAction');

  // Stok & Batch state
  const [stokTab, setStokTab] = useState<'batches' | 'control'>('batches');
  const [search, setSearch] = useState('');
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

  // Quick Opname from Stock modal
  const [quickOpModal, setQuickOpModal] = useState<{
    ProdukID: string;
    NamaProduk: string;
    NoBatch: string;
    QtySistem: number;
    QtyFisik: string;
    Expired: string;
    Catatan: string;
  } | null>(null);
  const [quickOpSaving, setQuickOpSaving] = useState(false);

  // Opname state
  const [opDate, setOpDate] = useState(todayInputDate());
  const [opProdId, setOpProdId] = useState('');
  const [opBatch, setOpBatch] = useState('');
  const [opQty, setOpQty] = useState('');
  const [opExpired, setOpExpired] = useState('');
  const [opNote, setOpNote] = useState('');
  const [opBusy, setOpBusy] = useState(false);
  const [importRows, setImportRows] = useState<OpnameImportRow[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Opname Barcode Scanner & Session Comparison State
  const [opInventory, setOpInventory] = useState<StockBatch[]>([]);
  const [opInvLoading, setOpInvLoading] = useState(false);
  const [opBarcodeInput, setOpBarcodeInput] = useState('');
  const [opLookupBusy, setOpLookupBusy] = useState(false);
  const [opScanCountMode, setOpScanCountMode] = useState<OpnameScanCountMode>(() => {
    try {
      return localStorage.getItem(OPNAME_SCAN_MODE_KEY) === 'inspect' ? 'inspect' : 'increment';
    } catch {
      return 'increment';
    }
  });
  const [opScanItems, setOpScanItems] = useState<OpnameScanSessionRow[]>(() => {
    try {
      const raw = localStorage.getItem(OPNAME_DRAFT_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [opScanFilter, setOpScanFilter] = useState<'all' | 'diff' | 'match'>('all');
  const [opScanPosting, setOpScanPosting] = useState(false);
  const [opLastScannedKey, setOpLastScannedKey] = useState('');

  // Opname Camera Modal State
  const [opCameraOpen, setOpCameraOpen] = useState(false);
  const [opMultiScan, setOpMultiScan] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(OPNAME_MULTISCAN_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [opScanPaused, setOpScanPaused] = useState(false);
  const [opDetectorSupported, setOpDetectorSupported] = useState(true);
  const [opTorchSupported, setOpTorchSupported] = useState(false);
  const [opTorchOn, setOpTorchOn] = useState(false);
  const [opModalBarcodeInput, setOpModalBarcodeInput] = useState('');
  const [opCameraFeedback, setOpCameraFeedback] = useState<OpnameCameraFeedback | null>(null);
  const [opCameraHistory, setOpCameraHistory] = useState<OpnameCameraFeedback[]>([]);

  const opBarcodeRef = useRef<HTMLInputElement | null>(null);
  const opQtyRef = useRef<HTMLInputElement | null>(null);
  const opVideoRef = useRef<HTMLVideoElement | null>(null);
  const opStreamRef = useRef<MediaStream | null>(null);
  const opScanRafRef = useRef<number | null>(null);
  const opScanBusyRef = useRef(false);
  const opLastCamReadRef = useRef<{code: string; at: number}>({code: '', at: 0});
  const opWedgeKeyTimerRef = useRef<number>(0);
  const opWedgeKeyCountRef = useRef<number>(0);

  const opCameraOpenRef = useRef(opCameraOpen);
  opCameraOpenRef.current = opCameraOpen;
  const opMultiScanRef = useRef(opMultiScan);
  opMultiScanRef.current = opMultiScan;
  const opScanPausedRef = useRef(opScanPaused);
  opScanPausedRef.current = opScanPaused;
  const opScanCountModeRef = useRef(opScanCountMode);
  opScanCountModeRef.current = opScanCountMode;
  const opScanItemsRef = useRef(opScanItems);
  opScanItemsRef.current = opScanItems;
  const opInventoryRef = useRef(opInventory);
  opInventoryRef.current = opInventory;
  const opProdIdRef = useRef(opProdId);
  opProdIdRef.current = opProdId;
  const loadedOpProductsRef = useRef<Set<string>>(new Set());

  // Opname history
  const [showOpHistory, setShowOpHistory] = useState(true);
  const [opHistory, setOpHistory] = useState<Array<Record<string, unknown>>>([]);
  const [opHistLoading, setOpHistLoading] = useState(false);
  const [opHistSearch, setOpHistSearch] = useState('');
  const [opHistFrom, setOpHistFrom] = useState('');
  const [opHistTo, setOpHistTo] = useState('');

  // Kartu Stok state
  const [ksProdSearch, setKsProdSearch] = useState('');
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
  const ksPageSize = 50;

  useEffect(() => {
    if (mode === 'stok' && stockPreset) {
      if (stockPreset.tab) setStokTab(stockPreset.tab);
      if (stockPreset.search !== undefined) setSearch(stockPreset.search);
      if (stockPreset.expiry !== undefined) setExpiryFilter(stockPreset.expiry);
      if (stockPreset.status !== undefined) setStatusFilter(stockPreset.status);
      if (stockPreset.lowStock !== undefined) setLowStockOnly(stockPreset.lowStock);
      clearStockPreset();
    }
  }, [mode, stockPreset, clearStockPreset]);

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

  const loadInventory = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'stok') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<PaginatedResult<StockBatch>>(
          'getInventoryPage',
          targetPage,
          25,
          {
            q: search,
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
    [mode, search, expiryFilter, statusFilter, lowStockOnly, showToast],
  );

  useEffect(() => {
    if (mode === 'stok') void loadInventory(1);
  }, [mode, loadInventory]);

  const loadOpnameInventory = useCallback(
    async (forceFresh = false) => {
      if (mode !== 'opname') return;
      setOpInvLoading(true);
      try {
        const res = forceFresh
          ? await apotekApi.callFresh<StockBatch[]>('getInventory')
          : await apotekApi.call<StockBatch[]>('getInventory');
        const list = Array.isArray(res) ? res : [];
        setOpInventory(list);
        const nextLoaded = new Set<string>();
        list.forEach((b) => {
          if (b.ProdukID) nextLoaded.add(String(b.ProdukID));
        });
        loadedOpProductsRef.current = nextLoaded;
      } catch {
        // Fall back to master product totals when offline or restricted
      } finally {
        setOpInvLoading(false);
      }
    },
    [mode],
  );

  const loadOpnameHistory = useCallback(
    async (forceFresh = false) => {
      if (mode !== 'opname') return;
      setOpHistLoading(true);
      try {
        const res = forceFresh
          ? await apotekApi.callFresh<Array<Record<string, unknown>>>('getStockHistory', 200)
          : await apotekApi.call<Array<Record<string, unknown>>>('getStockHistory', 200);
        setOpHistory(Array.isArray(res) ? res : []);
      } catch {
        // Optional permission (ADMIN/GUDANG)
      } finally {
        setOpHistLoading(false);
      }
    },
    [mode],
  );


  useEffect(() => {
    try {
      localStorage.setItem(OPNAME_MULTISCAN_KEY, String(opMultiScan));
    } catch {
      // Ignore storage errors
    }
  }, [opMultiScan]);

  useEffect(() => {
    try {
      localStorage.setItem(OPNAME_SCAN_MODE_KEY, opScanCountMode);
    } catch {
      // Ignore storage errors
    }
  }, [opScanCountMode]);

  useEffect(() => {
    try {
      if (opScanItems.length === 0) {
        localStorage.removeItem(OPNAME_DRAFT_KEY);
      } else {
        localStorage.setItem(OPNAME_DRAFT_KEY, JSON.stringify(opScanItems));
      }
    } catch {
      // Ignore storage errors
    }
  }, [opScanItems]);

  const opProductsById = useMemo(
    () => new Map((data?.master?.produk || []).map((p) => [String(p.ID), p])),
    [data],
  );

  const opBatchesByProduct = useMemo(() => {
    const map = new Map<string, StockBatch[]>();
    opInventory.forEach((b) => {
      const pid = String(b.ProdukID || '');
      if (!pid) return;
      const list = map.get(pid) || [];
      list.push(b);
      map.set(pid, list);
    });
    map.forEach((list) => {
      list.sort((a, b) => {
        const qa = Number(a.Qty || 0) > 0 ? 0 : 1;
        const qb = Number(b.Qty || 0) > 0 ? 0 : 1;
        if (qa !== qb) return qa - qb;
        return String(a.Expired || '9999-12-31').localeCompare(String(b.Expired || '9999-12-31'));
      });
    });
    return map;
  }, [opInventory]);

  const getBatchSystemStock = useCallback(
    (productId: string, batchNo: string): {qty: number; matchedBatch: StockBatch | null; productTotal: number} => {
      const pid = String(productId || '');
      const cleanBatch = batchNo.trim().toLowerCase();
      const batches = opBatchesByProduct.get(pid) || [];
      const matched = cleanBatch
        ? batches.find((b) => String(b.NoBatch || '').trim().toLowerCase() === cleanBatch) || null
        : null;
      const prodTotal =
        batches.length > 0
          ? batches.reduce((sum, b) => sum + Number(b.Qty || 0), 0)
          : Number(opProductsById.get(pid)?.Stok ?? 0);
      if (matched) {
        return {qty: Number(matched.Qty || 0), matchedBatch: matched, productTotal: prodTotal};
      }
      if (!cleanBatch) {
        return {qty: prodTotal, matchedBatch: null, productTotal: prodTotal};
      }
      return {
        qty: batches.length === 0 && cleanBatch === 'default' ? prodTotal : 0,
        matchedBatch: null,
        productTotal: prodTotal,
      };
    },
    [opBatchesByProduct, opProductsById],
  );

  const selectedOpProduct = useMemo(
    () => (opProdId ? opProductsById.get(String(opProdId)) || null : null),
    [opProdId, opProductsById],
  );

  const selectedOpProductBatches = useMemo(
    () => (opProdId ? opBatchesByProduct.get(String(opProdId)) || [] : []),
    [opProdId, opBatchesByProduct],
  );

  const selectedOpSystemCheck = useMemo(() => {
    if (!opProdId) return null;
    const info = getBatchSystemStock(opProdId, opBatch);
    const hasFisik = opQty !== '' && Number.isFinite(Number(opQty));
    const fisikNum = hasFisik ? Number(opQty) : 0;
    return {
      ...info,
      hasFisik,
      fisikNum,
      selisih: hasFisik ? fisikNum - info.qty : 0,
    };
  }, [opProdId, opBatch, opQty, getBatchSystemStock]);

  const ensureProductBatchesLoaded = useCallback(
    async (productId: string, forceFresh = false): Promise<StockBatch[]> => {
      const pid = String(productId || '').trim();
      if (!pid) return [];
      const existing = opInventoryRef.current.filter((b) => String(b.ProdukID || '') === pid);
      if (!forceFresh && (loadedOpProductsRef.current.has(pid) || existing.length > 0)) {
        return existing;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return existing;
      }
      try {
        const raw = forceFresh
          ? await apotekApi.callFresh<StockBatch[]>('getProductBatches', pid, true)
          : await apotekApi.call<StockBatch[]>('getProductBatches', pid, true);
        if (Array.isArray(raw)) {
          const normalized = raw.map((b) => ({
            ...b,
            ProdukID: String(b.ProdukID || pid),
            NoBatch: String(b.NoBatch || ''),
            Qty: Number(b.Qty || 0),
          }));
          loadedOpProductsRef.current.add(pid);
          setOpInventory((prev) => {
            const others = prev.filter((item) => String(item.ProdukID || '') !== pid);
            return [...others, ...normalized];
          });
          return normalized;
        }
      } catch {
        // Fall back to cached or full inventory if older GAS lacks includeAll support
      }
      if (opInventoryRef.current.length === 0) {
        try {
          const inv = forceFresh
            ? await apotekApi.callFresh<StockBatch[]>('getInventory')
            : await apotekApi.call<StockBatch[]>('getInventory');
          if (Array.isArray(inv)) {
            setOpInventory(inv);
            const nextLoaded = new Set<string>();
            inv.forEach((b) => {
              if (b.ProdukID) nextLoaded.add(String(b.ProdukID));
            });
            loadedOpProductsRef.current = nextLoaded;
            return inv.filter((b) => String(b.ProdukID || '') === pid);
          }
        } catch {
          // Non-blocking fallback
        }
      }
      return existing;
    },
    [],
  );

  useEffect(() => {
    if (mode === 'opname') {
      void loadOpnameHistory(false);
      const draftPids = Array.from(
        new Set(
          opScanItemsRef.current.map((item) => String(item.ProdukID || '')).filter(Boolean),
        ),
      ).slice(0, 10);
      draftPids.forEach((pid) => {
        void ensureProductBatchesLoaded(pid);
      });
    }
  }, [mode, loadOpnameHistory, ensureProductBatchesLoaded]);

  const handleOpProdChange = useCallback(
    (nextProdId: string) => {
      setOpProdId(nextProdId);
      if (!nextProdId) {
        setOpBatch('');
        setOpExpired('');
        return;
      }
      const batches = opBatchesByProduct.get(String(nextProdId)) || [];
      if (batches.length > 0) {
        const primary = batches[0];
        setOpBatch(primary.NoBatch || 'DEFAULT');
        setOpExpired(primary.Expired ? String(primary.Expired).slice(0, 10) : '');
        return;
      }
      setOpBatch('DEFAULT');
      setOpExpired('');
      if (!loadedOpProductsRef.current.has(String(nextProdId))) {
        void ensureProductBatchesLoaded(nextProdId).then((loaded) => {
          if (opProdIdRef.current !== nextProdId || loaded.length === 0) return;
          const sorted = [...loaded].sort((a, b) => {
            const qa = Number(a.Qty || 0) > 0 ? 0 : 1;
            const qb = Number(b.Qty || 0) > 0 ? 0 : 1;
            if (qa !== qb) return qa - qb;
            return String(a.Expired || '9999-12-31').localeCompare(
              String(b.Expired || '9999-12-31'),
            );
          });
          const primary = sorted[0];
          setOpBatch(primary.NoBatch || 'DEFAULT');
          setOpExpired(primary.Expired ? String(primary.Expired).slice(0, 10) : '');
        });
      }
    },
    [ensureProductBatchesLoaded, opBatchesByProduct],
  );

  const opScanSummary = useMemo(() => {
    let matchCount = 0;
    let surplusCount = 0;
    let shortageCount = 0;
    let surplusQty = 0;
    let shortageQty = 0;
    opScanItems.forEach((item) => {
      const diff = Number(item.QtyFisik) - Number(item.QtySistem);
      if (diff === 0) matchCount += 1;
      else if (diff > 0) {
        surplusCount += 1;
        surplusQty += diff;
      } else {
        shortageCount += 1;
        shortageQty += diff;
      }
    });
    return {
      total: opScanItems.length,
      matchCount,
      surplusCount,
      shortageCount,
      diffCount: surplusCount + shortageCount,
      surplusQty,
      shortageQty,
    };
  }, [opScanItems]);

  const filteredOpScanItems = useMemo(() => {
    if (opScanFilter === 'diff') {
      return opScanItems.filter((x) => Number(x.QtyFisik) - Number(x.QtySistem) !== 0);
    }
    if (opScanFilter === 'match') {
      return opScanItems.filter((x) => Number(x.QtyFisik) - Number(x.QtySistem) === 0);
    }
    return opScanItems;
  }, [opScanItems, opScanFilter]);

  const handleOpnameBarcodeScan = useCallback(
    async (
      rawCode: string,
      options?: {source?: 'camera' | 'hid' | 'manual'; focusQtyWhenInspect?: boolean},
    ): Promise<OpnameCameraFeedback> => {
      const code = rawCode.trim();
      const timeStr = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      if (!code) {
        return {
          id: `${Date.now()}`,
          ok: false,
          code: '',
          name: '',
          batch: '',
          qtySistem: 0,
          qtyFisik: 0,
          selisih: 0,
          message: 'Barcode kosong.',
          time: timeStr,
        };
      }
      setOpBarcodeInput('');

      // Check if code matches a batch on the currently selected product first
      if (opProdId) {
        const curBatches = opBatchesByProduct.get(String(opProdId)) || [];
        const matchedBatchOnly = curBatches.find(
          (b) => String(b.NoBatch || '').trim().toLowerCase() === code.toLowerCase(),
        );
        if (matchedBatchOnly) {
          const curProd = opProductsById.get(String(opProdId));
          if (curProd) {
            const batchName = matchedBatchOnly.NoBatch || 'DEFAULT';
            const sysQty = Number(matchedBatchOnly.Qty || 0);
            const expStr = matchedBatchOnly.Expired ? String(matchedBatchOnly.Expired).slice(0, 10) : '';
            setOpBatch(batchName);
            setOpExpired(expStr);
            const rowKey = `${String(curProd.ID)}|${batchName.toLowerCase()}`;
            const existingRow = opScanItemsRef.current.find((r) => r.key === rowKey);
            const nextFisik =
              opScanCountModeRef.current === 'increment'
                ? (existingRow ? existingRow.QtyFisik : 0) + 1
                : existingRow
                  ? existingRow.QtyFisik
                  : sysQty;
            setOpQty(String(nextFisik));
            setOpScanItems((prev) => {
              const idx = prev.findIndex((r) => r.key === rowKey);
              const nextEntry: OpnameScanSessionRow = {
                key: rowKey,
                ProdukID: String(curProd.ID),
                KodeProduk: curProd.KodeProduk,
                Barcode: curProd.Barcode || '',
                NamaProduk: curProd.NamaProduk,
                Satuan: curProd.Satuan || '',
                NoBatch: batchName,
                QtySistem: sysQty,
                QtyFisik: nextFisik,
                Expired: expStr,
                Catatan: existingRow?.Catatan || 'Opname Barcode Scanner',
                lastScannedAt: Date.now(),
              };
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = nextEntry;
                return copy;
              }
              return [nextEntry, ...prev];
            });
            setOpLastScannedKey(rowKey);
            const diff = nextFisik - sysQty;
            const msg = `Batch ${batchName} dipilih · Sistem ${sysQty}, Fisik ${nextFisik}`;
            showToast(`${curProd.NamaProduk} (${batchName}): ${msg}`);
            return {
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              ok: true,
              code,
              name: curProd.NamaProduk,
              batch: batchName,
              qtySistem: sysQty,
              qtyFisik: nextFisik,
              selisih: diff,
              message: msg,
              time: timeStr,
            };
          }
        }
      }

      const rawParts = code.includes('|') ? code.split('|').map((s) => s.trim()) : null;
      const lookupCode = rawParts && rawParts[0] ? rawParts[0] : code;
      const qrBatchHint = rawParts && rawParts[1] ? rawParts[1] : '';
      const qrExpHint = rawParts && rawParts[2] ? rawParts[2] : '';

      const allProds = data?.master?.produk || [];
      let prod: Product | undefined =
        allProds.find(
          (p) =>
            String(p.Barcode || '').trim().toLowerCase() === code.toLowerCase() ||
            String(p.KodeProduk || '').trim().toLowerCase() === code.toLowerCase() ||
            String(p.Barcode || '').trim().toLowerCase() === lookupCode.toLowerCase() ||
            String(p.KodeProduk || '').trim().toLowerCase() === lookupCode.toLowerCase(),
        ) ||
        allProds.find((p) => String(p.ID) === lookupCode);

      if (!prod && navigator.onLine) {
        setOpLookupBusy(true);
        try {
          const foundList = await apotekApi.call<Product[]>('getProductSearch', lookupCode);
          if (Array.isArray(foundList) && foundList.length > 0) {
            prod =
              foundList.find(
                (p) =>
                  String(p.Barcode || '').trim().toLowerCase() === lookupCode.toLowerCase() ||
                  String(p.KodeProduk || '').trim().toLowerCase() === lookupCode.toLowerCase(),
              ) || (foundList.length === 1 ? foundList[0] : undefined);
          }
        } catch {
          // Non-blocking fallback
        } finally {
          setOpLookupBusy(false);
        }
      }

      if (!prod) {
        const msg = `Barcode/Kode "${code}" tidak ditemukan di master produk.`;
        showToast(msg, 'warning');
        if (options?.source !== 'camera' && !opCameraOpenRef.current) {
          opBarcodeRef.current?.focus();
        }
        return {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ok: false,
          code,
          name: code,
          batch: '-',
          qtySistem: 0,
          qtyFisik: 0,
          selisih: 0,
          message: msg,
          time: timeStr,
        };
      }

      const pid = String(prod.ID);
      let prodBatches = opBatchesByProduct.get(pid) || [];
      if (
        prodBatches.length === 0 &&
        !loadedOpProductsRef.current.has(pid) &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        prodBatches = await ensureProductBatchesLoaded(pid);
      }

      const hintedBatch = qrBatchHint
        ? prodBatches.find(
            (b) => String(b.NoBatch || '').trim().toLowerCase() === qrBatchHint.toLowerCase(),
          ) || null
        : null;
      const chosenBatch = hintedBatch || (!qrBatchHint ? prodBatches[0] || null : null);
      const batchNo = chosenBatch?.NoBatch?.trim() || qrBatchHint || 'DEFAULT';
      const sysQty = chosenBatch
        ? Number(chosenBatch.Qty || 0)
        : qrBatchHint
          ? 0
          : Number(prod.Stok ?? 0);
      const expStr = chosenBatch?.Expired
        ? String(chosenBatch.Expired).slice(0, 10)
        : qrExpHint || '';
      const rowKey = `${pid}|${batchNo.toLowerCase()}`;

      const existingRow = opScanItemsRef.current.find((r) => r.key === rowKey);
      const nextFisik =
        opScanCountModeRef.current === 'increment'
          ? (existingRow ? existingRow.QtyFisik : 0) + 1
          : existingRow
            ? existingRow.QtyFisik
            : sysQty;

      setOpProdId(pid);
      setOpBatch(batchNo);
      setOpExpired(expStr);
      setOpQty(String(nextFisik));
      if (!opNote) setOpNote('Opname Barcode Scanner');

      setOpScanItems((prev) => {
        const idx = prev.findIndex((r) => r.key === rowKey);
        const nextEntry: OpnameScanSessionRow = {
          key: rowKey,
          ProdukID: pid,
          KodeProduk: prod.KodeProduk,
          Barcode: prod.Barcode || '',
          NamaProduk: prod.NamaProduk,
          Satuan: prod.Satuan || '',
          NoBatch: batchNo,
          QtySistem: sysQty,
          QtyFisik: nextFisik,
          Expired: expStr,
          Catatan: existingRow?.Catatan || 'Opname Barcode Scanner',
          lastScannedAt: Date.now(),
        };
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = nextEntry;
          return copy;
        }
        return [nextEntry, ...prev];
      });
      setOpLastScannedKey(rowKey);

      const diff = nextFisik - sysQty;
      const diffText = diff === 0 ? 'Cocok (0)' : diff > 0 ? `+${diff} Lebih` : `${diff} Kurang`;
      const msg = `Sistem: ${sysQty} · Fisik: ${nextFisik} · Selisih: ${diffText}`;
      showToast(`${prod.NamaProduk} [${batchNo}] — ${msg}`);

      if (options?.source !== 'camera' && !opCameraOpenRef.current) {
        if (options?.focusQtyWhenInspect && opScanCountModeRef.current === 'inspect') {
          window.setTimeout(() => {
            opQtyRef.current?.focus();
            opQtyRef.current?.select();
          }, 50);
        } else {
          opBarcodeRef.current?.focus();
        }
      }

      return {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ok: true,
        code,
        name: prod.NamaProduk,
        batch: batchNo,
        qtySistem: sysQty,
        qtyFisik: nextFisik,
        selisih: diff,
        message: msg,
        time: timeStr,
      };
    },
    [
      data,
      ensureProductBatchesLoaded,
      opBatchesByProduct,
      opNote,
      opProdId,
      opProductsById,
      showToast,
    ],
  );

  const handleOpnameBarcodeScanRef = useRef(handleOpnameBarcodeScan);
  handleOpnameBarcodeScanRef.current = handleOpnameBarcodeScan;

  const stopOpnameCamera = useCallback(() => {
    if (opScanRafRef.current !== null) {
      window.cancelAnimationFrame(opScanRafRef.current);
      opScanRafRef.current = null;
    }
    if (opStreamRef.current) {
      opStreamRef.current.getTracks().forEach((t) => t.stop());
      opStreamRef.current = null;
    }
    opScanBusyRef.current = false;
    setOpScanPaused(false);
    setOpTorchSupported(false);
    setOpTorchOn(false);
    setOpCameraOpen(false);
  }, []);

  const recordOpCameraFeedback = useCallback((fb: OpnameCameraFeedback) => {
    setOpCameraFeedback(fb);
    setOpCameraHistory((prev) => [fb, ...prev].slice(0, 8));
    playOpnameScanBeep(fb.ok);
    try {
      navigator.vibrate?.(fb.ok ? 40 : [40, 40, 40]);
    } catch {
      // Ignore vibration errors
    }
  }, []);

  const toggleOpTorch = useCallback(async () => {
    const track = opStreamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !opTorchOn;
    try {
      await track.applyConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setOpTorchOn(next);
    } catch {
      showToast('Lampu flash kamera tidak didukung di perangkat ini.', 'warning');
      setOpTorchSupported(false);
    }
  }, [opTorchOn, showToast]);

  const startOpnameCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Browser tidak mendukung akses kamera.', 'error');
      return;
    }
    setOpCameraFeedback(null);
    setOpCameraHistory([]);
    setOpModalBarcodeInput('');
    setOpScanPaused(false);
    setOpTorchOn(false);
    setOpDetectorSupported(true);
    opLastCamReadRef.current = {code: '', at: 0};
    opScanBusyRef.current = false;
    setOpCameraOpen(true);

    try {
      const stream = await openCameraMediaStream();
      if (!opCameraOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      opStreamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      try {
        const caps = track?.getCapabilities?.() as {torch?: boolean} | undefined;
        setOpTorchSupported(Boolean(caps?.torch));
      } catch {
        setOpTorchSupported(false);
      }

      if (opVideoRef.current) {
        opVideoRef.current.srcObject = stream;
        await opVideoRef.current.play();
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
        if (!opStreamRef.current) return;
        setOpDetectorSupported(false);
        showToast(
          'Kamera aktif, tetapi pemindai otomatis gagal dimuat. Gunakan input manual atau scanner Bluetooth/PDA.',
          'warning',
        );
        return;
      }

      if (!opStreamRef.current || !opCameraOpenRef.current) return;

      const {detector, engine} = detectorBundle;
      const detectIntervalMs = engine === 'wasm' ? 140 : 60;
      let lastDetectAttemptAt = 0;

      const scanFrame = async () => {
        if (!opStreamRef.current || !opVideoRef.current) return;
        const video = opVideoRef.current;
        const nowTick = Date.now();
        if (
          !opScanPausedRef.current &&
          !opScanBusyRef.current &&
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
                code.toLowerCase() === opLastCamReadRef.current.code.toLowerCase() &&
                now - opLastCamReadRef.current.at < OPNAME_SCAN_COOLDOWN_MS;
              const isAnyTooFast = now - opLastCamReadRef.current.at < 450;

              if (code && !isSameWithinCooldown && !isAnyTooFast) {
                opScanBusyRef.current = true;
                opLastCamReadRef.current = {code, at: now};
                try {
                  if (!opMultiScanRef.current) {
                    stopOpnameCamera();
                    const res = await handleOpnameBarcodeScanRef.current(code, {
                      source: 'camera',
                      focusQtyWhenInspect: true,
                    });
                    playOpnameScanBeep(res.ok);
                    return;
                  }
                  const res = await handleOpnameBarcodeScanRef.current(code, {source: 'camera'});
                  recordOpCameraFeedback(res);
                } finally {
                  opScanBusyRef.current = false;
                }
              }
            }
          } catch {
            // Continue scanning frames
          }
        }
        if (opStreamRef.current) {
          opScanRafRef.current = window.requestAnimationFrame(() => void scanFrame());
        }
      };
      opScanRafRef.current = window.requestAnimationFrame(() => void scanFrame());
    } catch (err) {
      stopOpnameCamera();
      showToast(err instanceof Error ? err.message : 'Izin kamera ditolak.', 'error');
    }
  }, [recordOpCameraFeedback, showToast, stopOpnameCamera]);

  const handleOpModalManualSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const code = opModalBarcodeInput.trim();
      if (!code || opScanBusyRef.current) return;
      setOpModalBarcodeInput('');
      opScanBusyRef.current = true;
      try {
        if (!opMultiScan) {
          stopOpnameCamera();
          const res = await handleOpnameBarcodeScanRef.current(code, {
            source: 'manual',
            focusQtyWhenInspect: true,
          });
          playOpnameScanBeep(res.ok);
          return;
        }
        const res = await handleOpnameBarcodeScanRef.current(code, {source: 'camera'});
        recordOpCameraFeedback(res);
      } finally {
        opScanBusyRef.current = false;
      }
    },
    [opModalBarcodeInput, opMultiScan, recordOpCameraFeedback, stopOpnameCamera],
  );

  useEffect(() => {
    if (mode !== 'opname') {
      stopOpnameCamera();
    }
  }, [mode, stopOpnameCamera]);

  useEffect(() => () => stopOpnameCamera(), [stopOpnameCamera]);

  // F2 camera toggle, Escape close, + global USB/Bluetooth/PDA keyboard wedge listener in Opname mode
  useEffect(() => {
    if (mode !== 'opname') return;
    let buffer = '';
    let lastTick = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        if (opCameraOpenRef.current) stopOpnameCamera();
        else void startOpnameCamera();
        return;
      }

      if (e.key === 'Escape' && opCameraOpenRef.current) {
        e.preventDefault();
        stopOpnameCamera();
        return;
      }

      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isFocusedInput =
        activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (isFocusedInput) return;

      const now = Date.now();
      if (now - lastTick > 100) buffer = '';
      lastTick = now;

      if ((e.key === 'Enter' || e.key === 'Tab') && buffer.length >= 3) {
        e.preventDefault();
        const scanned = buffer;
        buffer = '';
        void handleOpnameBarcodeScanRef.current(scanned, {
          source: 'hid',
          focusQtyWhenInspect: true,
        });
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, startOpnameCamera, stopOpnameCamera]);

  const updateScanRowQty = useCallback((rowKey: string, nextQty: number) => {
    const cleanQty = Math.max(0, Number.isFinite(nextQty) ? nextQty : 0);
    setOpScanItems((prev) =>
      prev.map((row) => (row.key === rowKey ? {...row, QtyFisik: cleanQty} : row)),
    );
  }, []);

  const updateScanRowBatch = useCallback(
    (rowKey: string, nextBatchNo: string) => {
      setOpScanItems((prev) => {
        const target = prev.find((r) => r.key === rowKey);
        if (!target) return prev;
        const cleanBatch = nextBatchNo.trim() || 'DEFAULT';
        const newKey = `${target.ProdukID}|${cleanBatch.toLowerCase()}`;
        if (newKey !== rowKey && prev.some((r) => r.key === newKey)) {
          showToast(
            `Batch ${cleanBatch} untuk ${target.NamaProduk} sudah ada di daftar scan.`,
            'warning',
          );
          return prev;
        }
        const info = getBatchSystemStock(target.ProdukID, cleanBatch);
        return prev.map((r) =>
          r.key === rowKey
            ? {
                ...r,
                key: newKey,
                NoBatch: cleanBatch,
                QtySistem: info.qty,
                Expired: info.matchedBatch?.Expired
                  ? String(info.matchedBatch.Expired).slice(0, 10)
                  : r.Expired,
              }
            : r,
        );
      });
    },
    [getBatchSystemStock, showToast],
  );

  const commitScanSessionBatch = async () => {
    if (!opScanItems.length) return;
    if (opScanItems.length > 200) {
      showToast('Maksimal 200 baris sekali posting batch opname.', 'warning');
      return;
    }
    const confirmed = await askConfirm({
      title: 'Simpan Hasil Scan Stok Opname',
      message: `Posting ${opScanItems.length} item (${opScanSummary.diffCount} item memiliki selisih stok) ke server dan perbarui saldo stok batch?`,
      confirmText: 'Simpan Semua Opname',
    });
    if (!confirmed) return;

    setOpScanPosting(true);
    try {
      await apotekApi.call('saveStockOpnameBatch', {
        tanggal: opDate,
        items: opScanItems.map((x) => ({
          ProdukID: x.ProdukID,
          NoBatch: x.NoBatch,
          QtyFisik: Number(x.QtyFisik),
          Expired: x.Expired,
          Catatan: x.Catatan || 'Opname Barcode Scanner',
        })),
        idempotencyKey: `OPNAME_SCAN_${opDate}_${Date.now()}`,
      });
      showToast(`${opScanItems.length} baris stok opname berhasil disimpan ke sistem.`);
      const savedPids = Array.from(new Set(opScanItems.map((x) => String(x.ProdukID))));
      savedPids.forEach((pid) => loadedOpProductsRef.current.delete(pid));
      setOpScanItems([]);
      setOpLastScannedKey('');
      await refreshBootstrap();
      if (opInventoryRef.current.length > 0 && savedPids.length <= 5) {
        await Promise.all(savedPids.map((pid) => ensureProductBatchesLoaded(pid, true)));
      } else if (opInventoryRef.current.length > 0) {
        await loadOpnameInventory(true);
      }
      void loadOpnameHistory(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan hasil scan opname.', 'error');
    } finally {
      setOpScanPosting(false);
    }
  };

  const loadStockCard = useCallback(
    async (targetPage = 1, forceFresh = false) => {
      if (mode !== 'kartuStok') return;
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
          }>('getStockCardPage', ksProdId, ksFrom, ksTo, targetPage, ksPageSize);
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
    [mode, ksProdId, ksFrom, ksTo, showToast],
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
    try {
      await apotekApi.call('saveStockOpname', {
        tanggal: todayInputDate(),
        ProdukID: quickOpModal.ProdukID,
        NoBatch: quickOpModal.NoBatch,
        QtyFisik: Number(quickOpModal.QtyFisik),
        Expired: quickOpModal.Expired,
        Catatan: quickOpModal.Catatan.trim() || 'Opname cepat dari tabel stok',
      });
      showToast(`Opname batch ${quickOpModal.NoBatch} berhasil disimpan.`);
      setQuickOpModal(null);
      await refreshBootstrap();
      void loadInventory(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan opname cepat.', 'error');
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

  const submitOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opProdId || !opBatch.trim() || opQty === '') {
      showToast('Produk, nomor batch, dan kuantitas fisik wajib diisi.', 'warning');
      return;
    }
    setOpBusy(true);
    try {
      await apotekApi.call('saveStockOpname', {
        tanggal: opDate,
        ProdukID: opProdId,
        NoBatch: opBatch.trim(),
        QtyFisik: Number(opQty),
        Expired: opExpired,
        Catatan: opNote.trim(),
      });
      showToast('Stok opname berhasil disimpan.');
      const submittedPid = String(opProdId);
      loadedOpProductsRef.current.delete(submittedPid);
      setOpBatch('');
      setOpQty('');
      setOpNote('');
      await refreshBootstrap();
      await ensureProductBatchesLoaded(submittedPid, true);
      void loadOpnameHistory(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan stok opname.', 'error');
    } finally {
      setOpBusy(false);
    }
  };

  const downloadOpnameTemplate = () => {
    const sampleRows = (data?.master?.produk || []).slice(0, 30).map((p) => ({
      ProdukID: String(p.ID),
      KodeProduk: p.KodeProduk,
      NamaProduk: p.NamaProduk,
      NoBatch: '',
      QtyFisik: p.Stok ?? 0,
      Expired: '',
      Catatan: 'Stok Awal / Opname',
    }));
    const ws = XLSX.utils.json_to_sheet(
      sampleRows.length
        ? sampleRows
        : [
            {
              ProdukID: '',
              KodeProduk: 'OBT-001',
              NamaProduk: 'Contoh Produk',
              NoBatch: 'B2026A',
              QtyFisik: 10,
              Expired: '2027-12-31',
              Catatan: 'Opname awal',
            },
          ],
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TemplateOpname');
    XLSX.writeFile(wb, `template_stok_opname_${todayInputDate()}.xlsx`);
    showToast('Template Excel stok opname berhasil diunduh.');
  };

  const handleOpnameExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, {type: 'array'});
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {defval: ''});
      const products = data?.master?.produk || [];
      const byId = new Map(products.map((p) => [String(p.ID).trim(), p]));
      const byCode = new Map(products.map((p) => [String(p.KodeProduk || '').trim().toLowerCase(), p]));

      const mapped: OpnameImportRow[] = [];
      for (const row of raw) {
        const rawPid = String(row.ProdukID || '').trim();
        const rawCode = String(row.KodeProduk || '').trim().toLowerCase();
        const prod = byId.get(rawPid) || byCode.get(rawCode);
        const batch = String(row.NoBatch || '').trim();
        const qtyVal = Number(row.QtyFisik);
        if (!prod || !batch || !Number.isFinite(qtyVal) || qtyVal < 0) continue;
        let exp = String(row.Expired || '').trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(exp)) exp = exp.slice(0, 10);
        else exp = '';
        mapped.push({
          ProdukID: String(prod.ID),
          KodeProduk: prod.KodeProduk,
          NamaProduk: prod.NamaProduk,
          NoBatch: batch,
          QtyFisik: qtyVal,
          Expired: exp,
          Catatan: String(row.Catatan || 'Impor batch opname'),
        });
      }

      if (!mapped.length) {
        showToast(
          'Tidak ada baris valid ditemukan. Pastikan ProdukID/KodeProduk, NoBatch, dan QtyFisik terisi.',
          'warning',
        );
        return;
      }
      if (mapped.length > 200) {
        showToast('Maksimal 200 baris per impor batch. Memotong 200 baris pertama.', 'warning');
      }
      setImportRows(mapped.slice(0, 200));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file Excel.', 'error');
    }
  };

  const commitOpnameBatch = async () => {
    if (!importRows.length) return;
    setImportBusy(true);
    try {
      await apotekApi.call('saveStockOpnameBatch', {
        tanggal: opDate,
        items: importRows.map((x) => ({
          ProdukID: x.ProdukID,
          NoBatch: x.NoBatch,
          QtyFisik: x.QtyFisik,
          Expired: x.Expired,
          Catatan: x.Catatan,
        })),
        idempotencyKey: `OPNAME_BATCH_${opDate}_${Date.now()}`,
      });
      showToast(`${importRows.length} baris stok opname berhasil diposting.`);
      const importedPids = Array.from(new Set(importRows.map((x) => String(x.ProdukID))));
      importedPids.forEach((pid) => loadedOpProductsRef.current.delete(pid));
      setImportRows([]);
      await refreshBootstrap();
      if (opInventoryRef.current.length > 0 && importedPids.length <= 5) {
        await Promise.all(importedPids.map((pid) => ensureProductBatchesLoaded(pid, true)));
      }
      void loadOpnameHistory(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memposting batch opname.', 'error');
    } finally {
      setImportBusy(false);
    }
  };

  const filteredOpHistory = useMemo(() => {
    const q = opHistSearch.trim().toLowerCase();
    return opHistory.filter((r) => {
      if (q) {
        const matchText = [r.NamaProduk, r.KodeProduk, r.NoBatch, r.Catatan].some((v) =>
          String(v || '').toLowerCase().includes(q),
        );
        if (!matchText) return false;
      }
      if (opHistFrom || opHistTo) {
        const rowDate = normalizeOpHistoryDate(r.Tanggal);
        if (!rowDate) return false;
        if (opHistFrom && rowDate < opHistFrom) return false;
        if (opHistTo && rowDate > opHistTo) return false;
      }
      return true;
    });
  }, [opHistory, opHistSearch, opHistFrom, opHistTo]);

  const filteredKsProducts = useMemo(() => {
    const q = ksProdSearch.trim().toLowerCase();
    const list = data?.master?.produk || [];
    if (!q) return list;
    return list.filter((p) =>
      [p.NamaProduk, p.KodeProduk, p.Barcode].some((v) => String(v || '').toLowerCase().includes(q)),
    );
  }, [data, ksProdSearch]);

  const ksTotalCount = ksPagedMode ? ksServerTotal : ksRows.length;
  const ksTotalPages = ksPagedMode
    ? Math.max(1, ksServerTotalPages)
    : Math.max(1, Math.ceil(ksRows.length / ksPageSize));
  const ksSlice = useMemo(
    () => (ksPagedMode ? ksRows : ksRows.slice((ksPage - 1) * ksPageSize, ksPage * ksPageSize)),
    [ksPagedMode, ksRows, ksPage],
  );

  const handleExportStockCardCsv = async () => {
    setKsExporting(true);
    try {
      let exportRows = ksRows;
      if (ksPagedMode && ksTotalCount > ksRows.length) {
        try {
          const allRows = await apotekApi.call<Array<Record<string, unknown>>>(
            'getStockCard',
            ksProdId,
            ksFrom,
            ksTo,
          );
          if (Array.isArray(allRows) && allRows.length > 0) {
            exportRows = allRows;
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

  if (mode === 'opname') {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Barcode className="h-4 w-4 text-cyan-700" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Pemindai Barcode Stok Opname
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Pindai via Kamera HP (F2), scanner wireless/Bluetooth, atau PDA/PDT untuk isi otomatis nama barang, stok sistem, dan deteksi selisih.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setOpScanCountMode('increment')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    opScanCountMode === 'increment'
                      ? 'bg-cyan-700 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Hitung +1 / Scan
                </button>
                <button
                  type="button"
                  onClick={() => setOpScanCountMode('inspect')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    opScanCountMode === 'inspect'
                      ? 'bg-cyan-700 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Ambil Stok Sistem
                </button>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={opMultiScan}
                onClick={() => setOpMultiScan((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  opMultiScan
                    ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-200'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
                <span>Multi-Scan: {opMultiScan ? 'Aktif' : 'Mati'}</span>
              </button>
              <button
                type="button"
                onClick={() => void startOpnameCamera()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-800"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Pindai Kamera (F2)</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleOpnameBarcodeScan(opBarcodeInput, {
                source: 'hid',
                focusQtyWhenInspect: true,
              });
            }}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Barcode className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-cyan-700" />
              <input
                ref={opBarcodeRef}
                type="text"
                value={opBarcodeInput}
                onChange={(e) => setOpBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  const now = Date.now();
                  if (now - opWedgeKeyTimerRef.current < 100) {
                    opWedgeKeyCountRef.current += 1;
                  } else {
                    opWedgeKeyCountRef.current = 1;
                  }
                  opWedgeKeyTimerRef.current = now;
                  if (e.key === 'Tab' && opWedgeKeyCountRef.current >= 3 && opBarcodeInput.trim()) {
                    e.preventDefault();
                    void handleOpnameBarcodeScan(opBarcodeInput, {
                      source: 'hid',
                      focusQtyWhenInspect: true,
                    });
                  }
                }}
                disabled={opLookupBusy}
                placeholder="Arahkan scanner Bluetooth / USB / PDA ke sini, atau ketik barcode / kode produk lalu Enter..."
                className="w-full rounded-xl border border-cyan-300 bg-cyan-50/40 py-2.5 pr-3 pl-10 font-mono text-sm text-slate-900 outline-none focus:border-cyan-700 dark:border-cyan-900 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={!opBarcodeInput.trim() || opLookupBusy}
                className="rounded-xl border border-cyan-700 px-4 py-2.5 text-xs font-bold text-cyan-700 hover:bg-cyan-50 disabled:opacity-40 dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
              >
                {opLookupBusy ? 'Mencari...' : 'Ambil Data'}
              </button>
              <button
                type="button"
                onClick={() => void loadOpnameInventory(true)}
                disabled={opInvLoading}
                title="Sinkronkan ulang stok sistem per batch"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${opInvLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Sinkron Stok</span>
              </button>
            </div>
          </form>

          {opScanItems.length > 0 && (
            <div className="mt-5 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                  <div className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                    <span className="text-slate-500">Dipindai:</span>{' '}
                    <strong className="font-mono tabular-nums">{opScanSummary.total}</strong>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                    Cocok: <strong className="font-mono tabular-nums">{opScanSummary.matchCount}</strong>
                  </div>
                  <div className="rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-1.5 text-xs text-cyan-800 dark:border-cyan-900/60 dark:bg-cyan-950/30 dark:text-cyan-300">
                    Lebih (+): <strong className="font-mono tabular-nums">{opScanSummary.surplusCount}</strong>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
                    Kurang (-): <strong className="font-mono tabular-nums">{opScanSummary.shortageCount}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
                    {(
                      [
                        {id: 'all', label: `Semua (${opScanSummary.total})`},
                        {id: 'diff', label: `Selisih (${opScanSummary.diffCount})`},
                        {id: 'match', label: `Cocok (${opScanSummary.matchCount})`},
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setOpScanFilter(tab.id)}
                        className={`rounded-md px-2.5 py-1 font-semibold ${
                          opScanFilter === tab.id
                            ? 'bg-slate-900 text-white dark:bg-cyan-700'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      exportRowsToCsv(
                        `opname_scan_${opDate}.csv`,
                        ['Kode', 'Barcode', 'Nama Barang', 'No Batch', 'Stok Sistem', 'Stok Fisik', 'Selisih', 'Expired', 'Catatan'],
                        opScanItems.map((r) => [
                          r.KodeProduk,
                          r.Barcode,
                          r.NamaProduk,
                          r.NoBatch,
                          r.QtySistem,
                          r.QtyFisik,
                          Number(r.QtyFisik) - Number(r.QtySistem),
                          r.Expired || '-',
                          r.Catatan,
                        ]),
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV Selisih</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await askConfirm({
                        title: 'Kosongkan Daftar Scan Opname',
                        message: 'Hapus seluruh baris hasil scan opname yang belum disimpan?',
                        confirmText: 'Kosongkan',
                        danger: true,
                      });
                      if (ok) {
                        setOpScanItems([]);
                        setOpLastScannedKey('');
                      }
                    }}
                    className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-900"
                  >
                    Bersihkan
                  </button>
                  <button
                    type="button"
                    disabled={opScanPosting}
                    onClick={() => void commitScanSessionBatch()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{opScanPosting ? 'Menyimpan...' : 'Simpan Semua ke Sistem'}</span>
                  </button>
                </div>
              </div>

              {/* Mobile & Tablet Card View (< lg) */}
              <div className="max-h-[34rem] space-y-3 overflow-y-auto pr-0.5 lg:hidden">
                {filteredOpScanItems.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                    Tidak ada item pada filter ini.
                  </div>
                ) : (
                  filteredOpScanItems.map((row) => {
                    const diff = Number(row.QtyFisik) - Number(row.QtySistem);
                    const prodBatches = opBatchesByProduct.get(row.ProdukID) || [];
                    const isLatest = row.key === opLastScannedKey;
                    return (
                      <div
                        key={row.key}
                        className={`rounded-xl border p-3.5 text-xs transition ${
                          isLatest
                            ? 'border-cyan-500 bg-cyan-50/50 dark:border-cyan-700 dark:bg-cyan-950/25'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {row.NamaProduk}
                            </div>
                            <div className="mt-0.5 break-all font-mono text-[11px] text-slate-500">
                              {row.KodeProduk}
                              {row.Barcode ? ` · ${row.Barcode}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setOpScanItems((prev) => prev.filter((x) => x.key !== row.key))
                            }
                            aria-label={`Hapus ${row.NamaProduk}`}
                            className="shrink-0 rounded-lg border border-rose-200 p-1.5 text-rose-500 hover:bg-rose-50 dark:border-rose-900/60 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-slate-800">
                          <div>
                            <div className="mb-1 text-[11px] font-semibold text-slate-500">
                              Batch &amp; Exp
                            </div>
                            {prodBatches.length > 0 ? (
                              <select
                                value={row.NoBatch}
                                onChange={(e) => updateScanRowBatch(row.key, e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                              >
                                {!prodBatches.some(
                                  (b) =>
                                    String(b.NoBatch || '').toLowerCase() ===
                                    row.NoBatch.toLowerCase(),
                                ) && <option value={row.NoBatch}>{row.NoBatch}</option>}
                                {prodBatches.map((b) => (
                                  <option key={String(b.ID)} value={b.NoBatch || 'DEFAULT'}>
                                    {b.NoBatch || 'DEFAULT'} (Sistem: {b.Qty})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={row.NoBatch}
                                onChange={(e) => updateScanRowBatch(row.key, e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            )}
                            <div className="mt-1 font-mono text-[10px] text-slate-400">
                              {row.Expired ? `Exp ${formatDateID(row.Expired)}` : 'Tanpa exp'}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 sm:flex-col sm:items-stretch sm:justify-center dark:bg-slate-800/60">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[11px] text-slate-500">Stok Sistem</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                {row.QtySistem} {row.Satuan}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[11px] text-slate-500">Selisih</span>
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  diff === 0
                                    ? 'text-emerald-600'
                                    : diff > 0
                                      ? 'text-cyan-700 dark:text-cyan-400'
                                      : 'text-rose-600'
                                }`}
                              >
                                {diff === 0
                                  ? 'Cocok (0)'
                                  : diff > 0
                                    ? `+${diff} Lebih`
                                    : `${diff} Kurang`}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2 sm:items-end dark:border-slate-800">
                          <div>
                            <div className="mb-1 text-[11px] font-semibold text-slate-500">
                              Stok Fisik
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateScanRowQty(row.key, row.QtyFisik - 1)}
                                aria-label="Kurangi stok fisik"
                                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={row.QtyFisik}
                                onChange={(e) =>
                                  updateScanRowQty(row.key, Number(e.target.value || 0))
                                }
                                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-center font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800"
                              />
                              <button
                                type="button"
                                onClick={() => updateScanRowQty(row.key, row.QtyFisik + 1)}
                                aria-label="Tambah stok fisik"
                                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div>
                            <div className="mb-1 text-[11px] font-semibold text-slate-500">
                              Catatan
                            </div>
                            <input
                              type="text"
                              value={row.Catatan}
                              onChange={(e) =>
                                setOpScanItems((prev) =>
                                  prev.map((x) =>
                                    x.key === row.key ? {...x, Catatan: e.target.value} : x,
                                  ),
                                )
                              }
                              placeholder="Catatan..."
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop Table View (>= lg) */}
              <div className="hidden max-h-96 overflow-x-auto rounded-xl border border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Barang &amp; Barcode</th>
                      <th className="px-3 py-2.5 font-semibold">Batch &amp; Exp</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Stok Sistem</th>
                      <th className="px-3 py-2.5 text-center font-semibold">Stok Fisik</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Selisih Otomatis</th>
                      <th className="px-3 py-2.5 font-semibold">Catatan</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Hapus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredOpScanItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-500">
                          Tidak ada item pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredOpScanItems.map((row) => {
                        const diff = Number(row.QtyFisik) - Number(row.QtySistem);
                        const prodBatches = opBatchesByProduct.get(row.ProdukID) || [];
                        const isLatest = row.key === opLastScannedKey;
                        return (
                          <tr
                            key={row.key}
                            className={
                              isLatest
                                ? 'bg-cyan-50/60 dark:bg-cyan-950/20'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }
                          >
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {row.NamaProduk}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {row.KodeProduk}
                                {row.Barcode ? ` · ${row.Barcode}` : ''}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              {prodBatches.length > 0 ? (
                                <select
                                  value={row.NoBatch}
                                  onChange={(e) => updateScanRowBatch(row.key, e.target.value)}
                                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                                >
                                  {!prodBatches.some(
                                    (b) =>
                                      String(b.NoBatch || '').toLowerCase() ===
                                      row.NoBatch.toLowerCase(),
                                  ) && <option value={row.NoBatch}>{row.NoBatch}</option>}
                                  {prodBatches.map((b) => (
                                    <option key={String(b.ID)} value={b.NoBatch || 'DEFAULT'}>
                                      {b.NoBatch || 'DEFAULT'} (Sistem: {b.Qty})
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={row.NoBatch}
                                  onChange={(e) => updateScanRowBatch(row.key, e.target.value)}
                                  className="w-28 rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                                />
                              )}
                              <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                                {row.Expired ? `Exp ${formatDateID(row.Expired)}` : 'Tanpa exp'}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                              {row.QtySistem} {row.Satuan}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateScanRowQty(row.key, row.QtyFisik - 1)}
                                  className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={row.QtyFisik}
                                  onChange={(e) =>
                                    updateScanRowQty(row.key, Number(e.target.value || 0))
                                  }
                                  className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-center font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateScanRowQty(row.key, row.QtyFisik + 1)}
                                  className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                              <span
                                className={
                                  diff === 0
                                    ? 'text-emerald-600'
                                    : diff > 0
                                      ? 'text-cyan-700 dark:text-cyan-400'
                                      : 'text-rose-600'
                                }
                              >
                                {diff === 0
                                  ? 'Cocok (0)'
                                  : diff > 0
                                    ? `+${diff} Lebih`
                                    : `${diff} Kurang`}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={row.Catatan}
                                onChange={(e) =>
                                  setOpScanItems((prev) =>
                                    prev.map((x) =>
                                      x.key === row.key ? {...x, Catatan: e.target.value} : x,
                                    ),
                                  )
                                }
                                placeholder="Catatan..."
                                className="w-36 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpScanItems((prev) => prev.filter((x) => x.key !== row.key))
                                }
                                title="Hapus baris"
                                className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-cyan-700" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Stok Opname Persediaan (Input Satuan / Excel)
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sesuaikan stok fisik per batch dengan deteksi selisih otomatis atau melalui impor file Excel.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadOpnameTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Unduh Template Excel</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => void handleOpnameExcelFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Impor Batch Opname</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={submitOpname}
            className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tanggal Opname
              </label>
              <input
                type="date"
                value={opDate}
                onChange={(e) => setOpDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Pilih Produk
              </label>
              <select
                required
                value={opProdId}
                onChange={(e) => handleOpProdChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Pilih produk...</option>
                {(data?.master?.produk || []).map((p) => (
                  <option key={String(p.ID)} value={String(p.ID)}>
                    {p.KodeProduk} — {p.NamaProduk}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nomor Batch
              </label>
              <input
                type="text"
                required
                value={opBatch}
                onChange={(e) => setOpBatch(e.target.value)}
                placeholder="Contoh: B2026A"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Kuantitas Fisik
              </label>
              <input
                ref={opQtyRef}
                type="number"
                min={0}
                step="any"
                required
                value={opQty}
                onChange={(e) => setOpQty(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tanggal Kedaluwarsa
              </label>
              <input
                type="date"
                value={opExpired}
                onChange={(e) => setOpExpired(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Catatan Penyesuaian
              </label>
              <input
                type="text"
                value={opNote}
                onChange={(e) => setOpNote(e.target.value)}
                placeholder="Alasan selisih stok (opsional)"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            {selectedOpProduct && selectedOpSystemCheck && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:col-span-2 lg:col-span-3 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {selectedOpProduct.NamaProduk}
                    </span>{' '}
                    <span className="font-mono text-slate-500">
                      ({selectedOpProduct.KodeProduk}
                      {selectedOpProduct.Barcode ? ` · ${selectedOpProduct.Barcode}` : ''})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
                    <span>
                      Stok Sistem Batch:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {selectedOpSystemCheck.qty}
                      </strong>
                      {selectedOpProductBatches.length > 1 && (
                        <span className="text-slate-500">
                          {' '}
                          (Total produk: {selectedOpSystemCheck.productTotal})
                        </span>
                      )}
                    </span>
                    {selectedOpSystemCheck.hasFisik && (
                      <span>
                        Selisih:{' '}
                        <strong
                          className={
                            selectedOpSystemCheck.selisih === 0
                              ? 'text-emerald-600'
                              : selectedOpSystemCheck.selisih > 0
                                ? 'text-cyan-700 dark:text-cyan-400'
                                : 'text-rose-600'
                          }
                        >
                          {selectedOpSystemCheck.selisih === 0
                            ? 'Sesuai (0)'
                            : selectedOpSystemCheck.selisih > 0
                              ? `+${selectedOpSystemCheck.selisih} (Lebih)`
                              : `${selectedOpSystemCheck.selisih} (Kurang)`}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                {selectedOpProductBatches.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Pilih Batch Terdaftar:
                    </span>
                    {selectedOpProductBatches.map((b) => {
                      const active =
                        String(b.NoBatch || '').trim().toLowerCase() ===
                        opBatch.trim().toLowerCase();
                      return (
                        <button
                          key={String(b.ID)}
                          type="button"
                          onClick={() => {
                            setOpBatch(b.NoBatch || 'DEFAULT');
                            setOpExpired(b.Expired ? String(b.Expired).slice(0, 10) : '');
                          }}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                            active
                              ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/60 dark:text-cyan-200'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {b.NoBatch || 'DEFAULT'} · Stok {b.Qty}
                          {b.Expired ? ` · Exp ${formatDateID(b.Expired)}` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={opBusy}
                className="rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                {opBusy ? 'Menyimpan...' : 'Simpan Stok Opname'}
              </button>
            </div>
          </form>

          {importRows.length > 0 && (
            <div className="mt-6 rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 dark:border-cyan-900 dark:bg-cyan-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Pratinjau Impor Batch Opname ({importRows.length} baris)
                </h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setImportRows([])}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => void commitOpnameBatch()}
                    className="rounded-lg bg-cyan-700 px-3.5 py-1 text-xs font-bold text-white"
                  >
                    {importBusy ? 'Memposting...' : 'Posting Semua ke Server'}
                  </button>
                </div>
              </div>
              <div className="mt-3 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Produk</th>
                      <th className="px-3 py-2 font-semibold">Batch</th>
                      <th className="px-3 py-2 text-right font-semibold">Sistem</th>
                      <th className="px-3 py-2 text-right font-semibold">Qty Fisik</th>
                      <th className="px-3 py-2 text-right font-semibold">Selisih</th>
                      <th className="px-3 py-2 font-semibold">Expired</th>
                      <th className="px-3 py-2 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importRows.map((row, i) => {
                      const sys = getBatchSystemStock(row.ProdukID, row.NoBatch).qty;
                      const diff = row.QtyFisik - sys;
                      return (
                        <tr key={i}>
                          <td className="px-3 py-1.5 font-medium">{row.NamaProduk}</td>
                          <td className="px-3 py-1.5 font-mono">{row.NoBatch}</td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums">{sys}</td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                            {row.QtyFisik}
                          </td>
                          <td
                            className={`px-3 py-1.5 text-right font-mono font-bold tabular-nums ${
                              diff === 0
                                ? 'text-emerald-600'
                                : diff > 0
                                  ? 'text-cyan-700'
                                  : 'text-rose-600'
                            }`}
                          >
                            {diff > 0 ? `+${diff}` : diff}
                          </td>
                          <td className="px-3 py-1.5 font-mono">{row.Expired || '-'}</td>
                          <td className="px-3 py-1.5 text-slate-500">{row.Catatan}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Riwayat Stok Opname
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={opHistSearch}
                onChange={(e) => setOpHistSearch(e.target.value)}
                placeholder="Cari produk atau batch..."
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:w-48 dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Tanggal mulai riwayat opname"
                  value={opHistFrom}
                  max={opHistTo || undefined}
                  onChange={(e) => setOpHistFrom(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <span className="text-xs text-slate-400">s/d</span>
                <input
                  type="date"
                  aria-label="Tanggal akhir riwayat opname"
                  value={opHistTo}
                  min={opHistFrom || undefined}
                  onChange={(e) => setOpHistTo(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                {(opHistFrom || opHistTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpHistFrom('');
                      setOpHistTo('');
                    }}
                    title="Reset filter tanggal"
                    className="rounded-xl border border-slate-300 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Reset
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowOpHistory((v) => !v)}
                aria-label={showOpHistory ? 'Sembunyikan riwayat stok opname' : 'Tampilkan riwayat stok opname'}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                {showOpHistory ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {showOpHistory && (
            <div className="mt-3 max-h-96 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Tanggal</th>
                    <th className="py-2 pr-3 font-semibold">Produk</th>
                    <th className="py-2 pr-3 font-semibold">Batch</th>
                    <th className="py-2 pr-3 text-right font-semibold">Sistem</th>
                    <th className="py-2 pr-3 text-right font-semibold">Fisik</th>
                    <th className="py-2 pr-3 text-right font-semibold">Selisih</th>
                    <th className="py-2 font-semibold">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {opHistLoading ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        Memuat riwayat opname...
                      </td>
                    </tr>
                  ) : filteredOpHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        {opHistSearch || opHistFrom || opHistTo
                          ? 'Tidak ada riwayat opname pada filter ini.'
                          : 'Belum ada riwayat stok opname.'}
                      </td>
                    </tr>
                  ) : (
                    filteredOpHistory.slice(0, 60).map((r, i) => {
                      const adj = Number(r.Penyesuaian || 0);
                      return (
                        <tr key={i}>
                          <td className="py-2 pr-3 font-mono">{formatDateID(r.Tanggal)}</td>
                          <td className="py-2 pr-3 font-medium">
                            {String(r.NamaProduk || r.ProdukID || '-')}
                          </td>
                          <td className="py-2 pr-3 font-mono">{String(r.NoBatch || '-')}</td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {Number(r.QtySistem || 0)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono font-semibold tabular-nums">
                            {Number(r.QtyFisik || 0)}
                          </td>
                          <td
                            className={`py-2 pr-3 text-right font-mono font-bold tabular-nums ${
                              adj > 0
                                ? 'text-emerald-600'
                                : adj < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {adj > 0 ? `+${adj}` : adj}
                          </td>
                          <td className="py-2 text-slate-500">{String(r.Catatan || '-')}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
          {opCameraOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-label="Pemindai Barcode Stok Opname"
            >
              <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                      <Camera className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Pemindai Opname Kamera
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {opScanSummary.total} item discan · {opScanSummary.diffCount} ada selisih
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={stopOpnameCamera}
                    aria-label="Tutup pemindai kamera"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 overflow-y-auto p-5">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                        <Repeat className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-400" />
                        <span>Mode Multi-Scan</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {opMultiScan
                          ? 'Aktif — tetap memindai beruntun tanpa menutup layar.'
                          : 'Nonaktif — layar tertutup setelah 1 barcode terbaca.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={opMultiScan}
                      onClick={() => setOpMultiScan((v) => !v)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                        opMultiScan ? 'bg-cyan-700' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          opMultiScan ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="relative overflow-hidden rounded-xl bg-slate-950">
                    <video
                      ref={opVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="aspect-video w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="h-24 w-4/5 rounded-xl border-2 border-cyan-400/70 shadow-[0_0_0_9999px_rgba(2,6,23,0.28)]" />
                    </div>
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          opScanPaused ? 'bg-amber-400' : 'animate-pulse bg-emerald-400'
                        }`}
                      />
                      <span>
                        {!opDetectorSupported
                          ? 'Kamera Aktif (Manual)'
                          : opScanPaused
                            ? 'Pemindaian Dijeda'
                            : opMultiScan
                              ? 'Siap Multi-Scan Opname'
                              : 'Siap Pindai Tunggal'}
                      </span>
                    </div>
                    {opCameraHistory.length > 0 && (
                      <div className="absolute top-2.5 right-2.5 rounded-lg bg-slate-950/75 px-2.5 py-1 font-mono text-[11px] font-bold text-cyan-300 tabular-nums backdrop-blur-xs">
                        {opCameraHistory.filter((h) => h.ok).length} terpindai
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {opDetectorSupported && (
                      <button
                        type="button"
                        onClick={() => setOpScanPaused((p) => !p)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {opScanPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                        <span>{opScanPaused ? 'Lanjut Pindai' : 'Jeda Kamera'}</span>
                      </button>
                    )}
                    {opTorchSupported && (
                      <button
                        type="button"
                        onClick={() => void toggleOpTorch()}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                          opTorchOn
                            ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>{opTorchOn ? 'Flash Aktif' : 'Flash'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        opLastCamReadRef.current = {code: '', at: 0};
                        showToast('Jeda duplikat direset, siap pindai ulang item yang sama.', 'info');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Pindai Ulang Item Sama</span>
                    </button>
                  </div>

                  {opCameraFeedback && (
                    <div
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                        opCameraFeedback.ok
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                          : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                      }`}
                    >
                      {opCameraFeedback.ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-bold">
                          {opCameraFeedback.ok
                            ? `${opCameraFeedback.name} (${opCameraFeedback.batch})`
                            : `Barcode: ${opCameraFeedback.code}`}
                        </div>
                        <div className="font-mono text-[11px] opacity-90">
                          {opCameraFeedback.message}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] opacity-75">
                        {opCameraFeedback.time}
                      </span>
                    </div>
                  )}

                  <form onSubmit={(e) => void handleOpModalManualSubmit(e)} className="flex gap-2">
                    <input
                      type="text"
                      value={opModalBarcodeInput}
                      onChange={(e) => setOpModalBarcodeInput(e.target.value)}
                      placeholder="Ketik barcode atau kode produk manual..."
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={!opModalBarcodeInput.trim() || opLookupBusy}
                      className="rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                    >
                      Scan
                    </button>
                  </form>

                  {opCameraHistory.length > 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                        Riwayat Scan Kamera ({opCameraHistory.length})
                      </div>
                      <div className="max-h-36 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                        {opCameraHistory.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                                {item.ok ? `${item.name} · ${item.batch}` : item.code}
                              </div>
                              <div className="truncate font-mono text-[10px] text-slate-500">
                                {item.ok
                                  ? `Sistem ${item.qtySistem} | Fisik ${item.qtyFisik} | Selisih ${
                                      item.selisih > 0 ? `+${item.selisih}` : item.selisih
                                    }`
                                  : item.message}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[10px] font-bold ${
                                !item.ok
                                  ? 'text-amber-600'
                                  : item.selisih === 0
                                    ? 'text-emerald-600'
                                    : item.selisih > 0
                                      ? 'text-cyan-700'
                                      : 'text-rose-600'
                              }`}
                            >
                              {item.time}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="text-[11px] text-slate-500">
                    Tekan{' '}
                    <kbd className="rounded border border-slate-300 px-1 font-mono text-[10px] dark:border-slate-700">
                      F2
                    </kbd>{' '}
                    atau{' '}
                    <kbd className="rounded border border-slate-300 px-1 font-mono text-[10px] dark:border-slate-700">
                      Esc
                    </kbd>{' '}
                    untuk menutup.
                  </p>
                  <button
                    type="button"
                    onClick={stopOpnameCamera}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-cyan-700 dark:hover:bg-cyan-800"
                  >
                    Selesai &amp; Tutup
                  </button>
                </div>
              </div>
            </div>
          )}
      </div>
    );
  }

  if (mode === 'kartuStok') {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={ksProdSearch}
              onChange={(e) => setKsProdSearch(e.target.value)}
              placeholder="Saring pilihan produk..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={ksProdId}
            onChange={(e) => setKsProdId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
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
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="date"
            value={ksTo}
            onChange={(e) => setKsTo(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadStockCard(1, true)}
              className="flex-1 rounded-xl bg-cyan-700 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-800"
            >
              Muat
            </button>
            {canKartuActions && (
              <button
                type="button"
                disabled={!ksRows.length || ksExporting}
                onClick={() => void handleExportStockCardCsv()}
                title="Ekspor CSV"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{ksExporting ? '...' : 'CSV'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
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
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setStokTab('batches')}
            className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              stokTab === 'batches'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Stok &amp; Batch (FEFO)
          </button>
          <button
            type="button"
            onClick={() => setStokTab('control')}
            className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              stokTab === 'control'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Kontrol Persediaan
          </button>
        </div>

        {stokTab === 'batches' && (
          <div className="flex flex-wrap items-center gap-2">
            {Object.keys(selectedBatches).length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedBatches({})}
                className="shrink-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Batal Pilih ({Object.keys(selectedBatches).length})
              </button>
            )}
            <button
              type="button"
              disabled={rows.length === 0 && Object.keys(selectedBatches).length === 0}
              onClick={() => {
                const chosen =
                  Object.keys(selectedBatches).length > 0 ? Object.values(selectedBatches) : rows;
                if (chosen.length === 0) {
                  showToast('Tidak ada batch persediaan untuk dicetak.', 'warning');
                  return;
                }
                const seeds: LabelPrintSeed[] = chosen.map((b, idx) => {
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
                });
                setLabelModalSeeds(seeds);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-40"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>
                {Object.keys(selectedBatches).length > 0
                  ? `Cetak Label FEFO (${Object.keys(selectedBatches).length})`
                  : 'Cetak Label QR/Barcode FEFO'}
              </span>
            </button>
          </div>
        )}
      </div>

      {stokTab === 'control' ? (
        <InventoryControlPanel
          onJumpToBatches={(q) => {
            setSearch(q);
            setExpiryFilter('all');
            setStatusFilter('all');
            setLowStockOnly(false);
            setStokTab('batches');
          }}
        />
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Ringkasan Kondisi Persediaan
          </h3>
          <button
            type="button"
            onClick={() => setShowConditionSummary((v) => !v)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            {showConditionSummary ? 'Sembunyikan' : 'Tampilkan'}
          </button>
        </div>
        {showConditionSummary && (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Produk Dijual</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-emerald-600 tabular-nums">
                {conditionStats.sellable} produk
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Produk Nonaktif</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-700 tabular-nums dark:text-slate-200">
                {conditionStats.inactive} produk
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Berpotensi Rugi (HJ &lt; HB)</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-amber-600 tabular-nums">
                {conditionStats.potentialLoss} produk
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Stok Negatif</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-rose-600 tabular-nums">
                {conditionStats.negativeStock} produk
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama obat, kode, barcode, rak..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={expiryFilter}
            onChange={(e) => setExpiryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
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
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">Semua Status Stok</option>
            <option value="POSITIF">Positif</option>
            <option value="NORMAL">Normal</option>
            <option value="KOSONG">Kosong</option>
            <option value="NEGATIF">Negatif</option>
          </select>
          <label className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
            />
            <span>Stok Menipis</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setExpiryFilter('all');
              setStatusFilter('all');
              setLowStockOnly(false);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Reset Filter
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="w-8 py-2.5 pr-2">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua batch di halaman ini"
                    checked={
                      rows.length > 0 &&
                      rows.every((r, idx) =>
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
                        rows.forEach((r, idx) => {
                          const rowKey = String(r.ID || `${r.ProdukID}|${r.NoBatch || idx}`);
                          if (checked) next[rowKey] = r;
                          else delete next[rowKey];
                        });
                        return next;
                      });
                    }}
                  />
                </th>
                <th className="py-2.5 pr-3 font-semibold">Produk</th>
                <th className="py-2.5 pr-3 font-semibold">Batch</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Qty</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Nilai Batch</th>
                <th className="py-2.5 pr-3 font-semibold">Status</th>
                <th className="py-2.5 pr-3 font-semibold">Kadaluarsa</th>
                <th className="py-2.5 pr-3 font-semibold">Lokasi Rak</th>
                <th className="py-2.5 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Memuat data batch persediaan...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Tidak ada batch persediaan yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const rowSelectKey = String(row.ID || `${row.ProdukID}|${row.NoBatch || idx}`);
                  const isRowSelected = Boolean(selectedBatches[rowSelectKey]);
                  return (
                    <tr
                      key={rowSelectKey}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        isRowSelected ? 'bg-cyan-50/50 dark:bg-cyan-950/20' : ''
                      }`}
                    >
                      <td className="py-2.5 pr-2">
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
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.NamaProduk}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {row.KodeProduk} · {row.Kategori || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{row.NoBatch || '-'}</td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                        {row.Qty} {row.Satuan || ''}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {formatRupiah(Number(row.Qty || 0) * Number(row.HargaBeli || 0))}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`font-semibold ${
                            row.StatusStok === 'NEGATIF'
                              ? 'text-rose-600'
                              : row.StatusStok === 'KOSONG'
                                ? 'text-amber-600'
                                : 'text-emerald-600'
                          }`}
                        >
                          {row.StatusStok}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{formatDateID(row.Expired)}</td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                        {[row.LokasiRak, row.LokasiDetail].filter(Boolean).join(', ') || '-'}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const master = opProductsById.get(String(row.ProdukID));
                              const batchNo = String(row.NoBatch || 'DEFAULT').trim();
                              setLabelModalSeeds([
                                {
                                  key: `${String(row.ProdukID)}|${batchNo.toUpperCase()}_${String(row.ID || idx)}`,
                                  ProdukID: String(row.ProdukID),
                                  KodeProduk: row.KodeProduk || master?.KodeProduk || '',
                                  Barcode: master?.Barcode || '',
                                  NamaProduk: row.NamaProduk || master?.NamaProduk || '',
                                  Satuan: row.Satuan || master?.Satuan || '',
                                  NoBatch: batchNo,
                                  Expired: row.Expired ? String(row.Expired).slice(0, 10) : '',
                                  QtyStok: Number(row.Qty ?? 0),
                                  HargaJual: Number(master?.HargaJual || 0),
                                  LokasiRak: row.LokasiRak || master?.RakNama || '',
                                  LokasiDetail: row.LokasiDetail || '',
                                  copies: 1,
                                  source: 'batch',
                                },
                              ]);
                            }}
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

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>
            Total {totalRecords} batch · Halaman {page} / {totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void loadInventory(page - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void loadInventory(page + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>
        </>
      )}

      {locModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={saveLocation}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Atur Lokasi Batch</h3>
              <button type="button" onClick={() => setLocModal(null)} className="text-slate-400">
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
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLocModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={locSaving}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                {locSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {quickOpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={submitQuickOpname}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold">Opname Cepat · {quickOpModal.NamaProduk}</h3>
              <button type="button" onClick={() => setQuickOpModal(null)} className="text-slate-400">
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
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickOpModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={quickOpSaving}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                {quickOpSaving ? 'Menyimpan...' : 'Simpan Penyesuaian'}
              </button>
            </div>
          </form>
        </div>
      )}

      <BatchLabelPrintModal
        open={Boolean(labelModalSeeds)}
        initialItems={labelModalSeeds || []}
        title="Cetak Label QR Code & Barcode Batch FEFO"
        onClose={() => setLabelModalSeeds(null)}
      />
    </div>
  );
};
