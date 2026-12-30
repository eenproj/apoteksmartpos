import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  FileText,
  FileUp,
  History,
  LayoutTemplate,
  Minus,
  Pause,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  Share2,
  SwitchCamera,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  createBarcodeDetector,
  listVideoInputDevices,
  openCameraMediaStream,
  type CameraDeviceOption,
  type CameraZoomRange,
} from '../services/barcodeScanner';
import {downloadOpnamePdf, shareOpnamePdf} from '../services/opnamePdf';
import {
  exportRowsToCsv,
  formatDateID,
  formatNumberID,
  formatRupiah,
  todayInputDate,
} from '../services/security';
import {
  OPNAME_DISCREPANCY_REASONS,
  type Product,
  type StockBatch,
  type StockOpnameRecord,
} from '../types/apotek';
import {OpnameBeritaAcaraModal, type OpnameBeritaAcaraPayload} from './OpnameBeritaAcaraModal';
import {AnimatedSheet} from './AnimatedSheet';
import {TableRowActionButton, TableRowActionSheet} from './TableRowActionSheet';

const OPNAME_MULTISCAN_KEY = 'apotek_opname_multiscan_v1';
const OPNAME_SCAN_MODE_KEY = 'apotek_opname_scan_mode_v2';
const OPNAME_WORKSHEET_DRAFT_KEY = 'apotek_opname_worksheet_draft_v2';
const LEGACY_OPNAME_DRAFT_KEY = 'apotek_opname_scan_draft_v1';
const OPNAME_SCAN_COOLDOWN_MS = 1600;
const WORKSHEET_PAGE_SIZE = 25;

function isFrontCameraLabel(label: string): boolean {
  return /\b(front|user|selfie|depan|facetime)\b/i.test(label);
}

type OpnameWorkspaceTab = 'worksheet' | 'manual' | 'history';
type WorksheetStatusFilter = 'all' | 'uncounted' | 'counted' | 'diff' | 'surplus' | 'shortage' | 'match';
type ScanActionMode = 'increment' | 'focus';
type HistoryStatusFilter = 'all' | 'diff' | 'LEBIH' | 'KURANG' | 'SESUAI';
type HistoryViewMode = 'sessions' | 'rows';

interface WorksheetEntryDraft {
  qtyFisik: string;
  alasanSelisih: string;
  catatan: string;
  expired?: string;
}

interface CustomWorksheetBatch {
  ProdukID: string;
  NoBatch: string;
  Expired: string;
  HargaBeli: number;
  LokasiDetail?: string;
}

interface WorksheetRow {
  key: string;
  ProdukID: string;
  KodeProduk: string;
  Barcode: string;
  NamaProduk: string;
  Kategori: string;
  Satuan: string;
  JenisObat: string;
  LokasiRak: string;
  LokasiDetail: string;
  NoBatch: string;
  Expired: string;
  HargaBeli: number;
  QtySistem: number;
  qtyFisikStr: string;
  hasCount: boolean;
  qtyFisikNum: number;
  selisihQty: number;
  selisihRp: number;
  nilaiSistem: number;
  nilaiFisik: number;
  alasanSelisih: string;
  catatan: string;
  isCustomBatch: boolean;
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

interface ScannedProductFocus {
  ProdukID: string;
  KodeProduk: string;
  NamaProduk: string;
  NoBatch: string;
  scannedCode: string;
  time: string;
}

interface OpnameImportRow {
  ProdukID: string;
  KodeProduk: string;
  NamaProduk: string;
  NoBatch: string;
  QtyFisik: number;
  Expired: string;
  AlasanSelisih: string;
  Catatan: string;
}

function makeBatchKey(productId: string | number, batchNo: string): string {
  return `${String(productId || '').trim()}|${String(batchNo || 'DEFAULT').trim().toLowerCase()}`;
}

function createClientOpnameNo(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 900 + 100);
  return `SO-${y}${m}${d}-${hh}${mm}${ss}-${rand}`;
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

export const StockOpnameModule: React.FC = () => {
  const {data, user, hasFeature, openStockWithPreset, setActivePage, showToast, askConfirm, refreshBootstrap} =
    useApotek();
  const isOwner = Boolean(user?.isLicenseOwner);
  const canOpenControl = isOwner || hasFeature('stokKontrolPersediaan') || hasFeature('rencana');
  const wsSearchInputRef = useRef<HTMLInputElement>(null);
  const [postCommitLowStockCount, setPostCommitLowStockCount] = useState(0);

  const [activeTab, setActiveTab] = useState<OpnameWorkspaceTab>('worksheet');
  const [opDate, setOpDate] = useState(todayInputDate());
  const [blindCount, setBlindCount] = useState(false);

  // Live batch inventory state
  const [opInventory, setOpInventory] = useState<StockBatch[]>([]);
  const [opInvLoading, setOpInvLoading] = useState(false);
  const opInventoryRef = useRef<StockBatch[]>([]);
  opInventoryRef.current = opInventory;
  const loadedOpProductsRef = useRef<Set<string>>(new Set());

  // Worksheet draft state (persisted locally until committed)
  const [drafts, setDrafts] = useState<Record<string, WorksheetEntryDraft>>(() => {
    const initial: Record<string, WorksheetEntryDraft> = {};
    try {
      const savedV2 = localStorage.getItem(OPNAME_WORKSHEET_DRAFT_KEY);
      if (savedV2) {
        const parsed = JSON.parse(savedV2);
        if (parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object') {
          Object.assign(initial, parsed.entries);
        }
      } else {
        const legacyRaw = localStorage.getItem(LEGACY_OPNAME_DRAFT_KEY);
        if (legacyRaw) {
          const legacyArr = JSON.parse(legacyRaw);
          if (Array.isArray(legacyArr)) {
            legacyArr.forEach((item) => {
              if (!item || !item.ProdukID) return;
              const k = makeBatchKey(item.ProdukID, item.NoBatch || 'DEFAULT');
              initial[k] = {
                qtyFisik: String(item.QtyFisik ?? ''),
                alasanSelisih: '',
                catatan: String(item.Catatan || ''),
                expired: String(item.Expired || ''),
              };
            });
          }
          localStorage.removeItem(LEGACY_OPNAME_DRAFT_KEY);
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return initial;
  });
  const draftsRef = useRef<Record<string, WorksheetEntryDraft>>(drafts);
  draftsRef.current = drafts;

  const [customBatches, setCustomBatches] = useState<CustomWorksheetBatch[]>(() => {
    try {
      const savedV2 = localStorage.getItem(OPNAME_WORKSHEET_DRAFT_KEY);
      if (savedV2) {
        const parsed = JSON.parse(savedV2);
        if (Array.isArray(parsed?.customBatches)) {
          return parsed.customBatches;
        }
      }
    } catch {
      // Ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      if (Object.keys(drafts).length === 0 && customBatches.length === 0) {
        localStorage.removeItem(OPNAME_WORKSHEET_DRAFT_KEY);
      } else {
        localStorage.setItem(
          OPNAME_WORKSHEET_DRAFT_KEY,
          JSON.stringify({entries: drafts, customBatches}),
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [drafts, customBatches]);

  // Worksheet filters
  const [wsSearch, setWsSearch] = useState('');
  const [wsRackFilter, setWsRackFilter] = useState('all');
  const [wsCategoryFilter, setWsCategoryFilter] = useState('all');
  const [wsStatusFilter, setWsStatusFilter] = useState<WorksheetStatusFilter>('all');
  const [showZeroBatches, setShowZeroBatches] = useState(false);
  const [wsPage, setWsPage] = useState(1);
  const [lastScannedKey, setLastScannedKey] = useState('');
  const [scannedProductFocus, setScannedProductFocus] = useState<ScannedProductFocus | null>(null);
  const [extraScannedProducts, setExtraScannedProducts] = useState<Record<string, Product>>({});

  // Commit review modal & posting progress
  const [reviewOpen, setReviewOpen] = useState(false);
  const [postingBatch, setPostingBatch] = useState(false);
  const [postingProgress, setPostingProgress] = useState('');

  // Add new custom batch modal
  const [addBatchOpen, setAddBatchOpen] = useState(false);
  const [addBatchProdId, setAddBatchProdId] = useState('');
  const [addBatchNo, setAddBatchNo] = useState('');
  const [addBatchExp, setAddBatchExp] = useState('');
  const [addBatchQty, setAddBatchQty] = useState('');
  const [addBatchNote, setAddBatchNote] = useState('');

  // Barcode & Camera Scanner state
  const [scanMode, setScanMode] = useState<ScanActionMode>(() => {
    try {
      return localStorage.getItem(OPNAME_SCAN_MODE_KEY) === 'focus' ? 'focus' : 'increment';
    } catch {
      return 'increment';
    }
  });
  const scanModeRef = useRef<ScanActionMode>(scanMode);
  scanModeRef.current = scanMode;

  const [multiScan, setMultiScan] = useState<boolean>(() => {
    try {
      return localStorage.getItem(OPNAME_MULTISCAN_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const multiScanRef = useRef(multiScan);
  multiScanRef.current = multiScan;

  useEffect(() => {
    try {
      localStorage.setItem(OPNAME_SCAN_MODE_KEY, scanMode);
    } catch {
      // Ignore
    }
  }, [scanMode]);

  useEffect(() => {
    try {
      localStorage.setItem(OPNAME_MULTISCAN_KEY, String(multiScan));
    } catch {
      // Ignore
    }
  }, [multiScan]);

  const [barcodeInput, setBarcodeInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const wedgeTimerRef = useRef<number>(0);
  const wedgeCountRef = useRef<number>(0);
  const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Camera modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const cameraOpenRef = useRef(false);
  cameraOpenRef.current = cameraOpen;
  const [scanPaused, setScanPaused] = useState(false);
  const scanPausedRef = useRef(false);
  scanPausedRef.current = scanPaused;
  const [detectorSupported, setDetectorSupported] = useState(true);
  const [scannerEngine, setScannerEngine] = useState<'native' | 'wasm' | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [cameraDevices, setCameraDevices] = useState<CameraDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [zoomRange, setZoomRange] = useState<CameraZoomRange | null>(null);
  const [zoomValue, setZoomValue] = useState(1);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraFeedback, setCameraFeedback] = useState<OpnameCameraFeedback | null>(null);
  const [cameraHistory, setCameraHistory] = useState<OpnameCameraFeedback[]>([]);
  const [modalBarcodeInput, setModalBarcodeInput] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanBusyRef = useRef(false);
  const lastCamReadRef = useRef<{code: string; at: number}>({code: '', at: 0});

  // Tab 2: Single Input & Excel Import
  const [singleProdId, setSingleProdId] = useState('');
  const [singleBatch, setSingleBatch] = useState('');
  const [singleQty, setSingleQty] = useState('');
  const [singleExpired, setSingleExpired] = useState('');
  const [singleReason, setSingleReason] = useState('');
  const [singleNote, setSingleNote] = useState('');
  const [singleBusy, setSingleBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importRows, setImportRows] = useState<OpnameImportRow[]>([]);
  const [importBusy, setImportBusy] = useState(false);

  // Tab 3: History & Berita Acara
  const [historyRows, setHistoryRows] = useState<StockOpnameRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [histSearch, setHistSearch] = useState('');
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [histStatus, setHistStatus] = useState<HistoryStatusFilter>('all');
  const [histReason, setHistReason] = useState('all');
  const [histViewMode, setHistViewMode] = useState<HistoryViewMode>('sessions');
  const [beritaAcaraPayload, setBeritaAcaraPayload] = useState<OpnameBeritaAcaraPayload | null>(null);
  const [actionSession, setActionSession] = useState<{
    sessionKey: string;
    noOpname: string;
    tanggal: string;
    petugas: string;
    rows: StockOpnameRecord[];
    matchCount: number;
    surplusCount: number;
    shortageCount: number;
    sysRp: number;
    physRp: number;
    diffRp: number;
  } | null>(null);
  const [actionHistoryRow, setActionHistoryRow] = useState<StockOpnameRecord | null>(null);

  const productsById = useMemo(() => {
    const map = new Map<string, Product>();
    Object.values(extraScannedProducts).forEach((p) => {
      map.set(String(p.ID), p);
    });
    (data?.master?.produk || []).forEach((p) => {
      map.set(String(p.ID), p);
    });
    return map;
  }, [data, extraScannedProducts]);

  const kategoriNameById = useMemo(
    () => new Map((data?.master?.kategori || []).map((k) => [String(k.ID), k.Nama])),
    [data],
  );

  const satuanNameById = useMemo(
    () => new Map((data?.master?.satuan || []).map((s) => [String(s.ID), s.Nama])),
    [data],
  );

  const rakNameById = useMemo(
    () => new Map((data?.master?.rak || []).map((r) => [String(r.ID), r.Nama])),
    [data],
  );

  const loadOpnameInventory = useCallback(
    async (forceFresh = false) => {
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
      } catch (err) {
        if (forceFresh) {
          showToast(
            err instanceof Error ? err.message : 'Gagal menyinkronkan data stok batch.',
            'error',
          );
        }
      } finally {
        setOpInvLoading(false);
      }
    },
    [showToast],
  );

  const loadOpnameHistory = useCallback(async (forceFresh = false) => {
    setHistoryLoading(true);
    try {
      const res = forceFresh
        ? await apotekApi.callFresh<StockOpnameRecord[]>('getStockHistory', 1000)
        : await apotekApi.call<StockOpnameRecord[]>('getStockHistory', 1000);
      setHistoryRows(Array.isArray(res) ? res : []);
    } catch {
      // Optional permission handling
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOpnameInventory(false);
    void loadOpnameHistory(false);
  }, [loadOpnameInventory, loadOpnameHistory]);

  const ensureProductBatchesLoaded = useCallback(
    async (productId: string, forceFresh = false): Promise<StockBatch[]> => {
      const pid = String(productId || '').trim();
      if (!pid) return [];
      const existing = opInventoryRef.current.filter((b) => String(b.ProdukID || '') === pid);
      if (!forceFresh && (loadedOpProductsRef.current.has(pid) || existing.length > 0)) {
        return existing;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return existing;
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
        // Ignore fallback
      }
      return existing;
    },
    [],
  );

  const batchesByProduct = useMemo(() => {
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
      const batches = batchesByProduct.get(pid) || [];
      const matched = cleanBatch
        ? batches.find((b) => String(b.NoBatch || '').trim().toLowerCase() === cleanBatch) || null
        : null;
      const prodTotal =
        batches.length > 0
          ? batches.reduce((sum, b) => sum + Number(b.Qty || 0), 0)
          : Number(productsById.get(pid)?.Stok ?? 0);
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
    [batchesByProduct, productsById],
  );

  // Merge live batches + custom-added batches + drafts into unified WorksheetRows
  const allWorksheetRows = useMemo<WorksheetRow[]>(() => {
    const seen = new Set<string>();
    const rows: WorksheetRow[] = [];

    const pushRow = (
      pid: string,
      batchNo: string,
      sysQty: number,
      cost: number,
      expired: string,
      lokasiDetail: string,
      isCustomBatch: boolean,
      batchMeta?: Partial<StockBatch>,
    ) => {
      const cleanBatch = String(batchNo || 'DEFAULT').trim() || 'DEFAULT';
      const key = makeBatchKey(pid, cleanBatch);
      if (seen.has(key)) return;
      seen.add(key);

      const prod = productsById.get(pid);
      const draft = drafts[key];
      const qtyFisikStr = draft?.qtyFisik ?? '';
      const hasCount = qtyFisikStr !== '' && Number.isFinite(Number(qtyFisikStr)) && Number(qtyFisikStr) >= 0;
      const qtyFisikNum = hasCount ? Number(qtyFisikStr) : 0;
      const selisihQty = hasCount ? qtyFisikNum - sysQty : 0;
      const nilaiSistem = cost * sysQty;
      const nilaiFisik = hasCount ? cost * qtyFisikNum : 0;
      const selisihRp = hasCount ? cost * selisihQty : 0;

      const namaProduk = batchMeta?.NamaProduk || prod?.NamaProduk || `Produk #${pid}`;
      const kodeProduk = batchMeta?.KodeProduk || prod?.KodeProduk || '';
      const barcode = prod?.Barcode || '';
      const kategori =
        batchMeta?.Kategori ||
        (prod?.KategoriID ? kategoriNameById.get(String(prod.KategoriID)) || '' : '');
      const satuan =
        batchMeta?.Satuan ||
        (prod?.SatuanID ? satuanNameById.get(String(prod.SatuanID)) || '' : '');
      const lokasiRak =
        batchMeta?.LokasiRak ||
        (prod?.RakID ? rakNameById.get(String(prod.RakID)) || '' : prod?.RakNama || '');
      const jenisObat = prod?.JenisObat || '';

      rows.push({
        key,
        ProdukID: pid,
        KodeProduk: kodeProduk,
        Barcode: barcode,
        NamaProduk: namaProduk,
        Kategori: kategori,
        Satuan: satuan,
        JenisObat: jenisObat,
        LokasiRak: lokasiRak,
        LokasiDetail: lokasiDetail,
        NoBatch: cleanBatch,
        Expired: draft?.expired || expired,
        HargaBeli: cost,
        QtySistem: sysQty,
        qtyFisikStr,
        hasCount,
        qtyFisikNum,
        selisihQty,
        selisihRp,
        nilaiSistem,
        nilaiFisik,
        alasanSelisih: draft?.alasanSelisih || '',
        catatan: draft?.catatan || '',
        isCustomBatch,
      });
    };

    for (const b of opInventory) {
      const pid = String(b.ProdukID || '').trim();
      if (!pid) continue;
      const prod = productsById.get(pid);
      const cost = Number(b.HargaBeli || prod?.HargaBeli || 0);
      const exp = b.Expired ? String(b.Expired).slice(0, 10) : '';
      pushRow(pid, String(b.NoBatch || 'DEFAULT'), Number(b.Qty || 0), cost, exp, String(b.LokasiDetail || ''), false, b);
    }

    for (const cb of customBatches) {
      const pid = String(cb.ProdukID || '').trim();
      if (!pid) continue;
      const prod = productsById.get(pid);
      const cost = Number(cb.HargaBeli || prod?.HargaBeli || 0);
      pushRow(pid, cb.NoBatch, 0, cost, cb.Expired || '', cb.LokasiDetail || '', true);
    }

    rows.sort((a, b) => {
      const nameCmp = a.NamaProduk.localeCompare(b.NamaProduk, 'id');
      if (nameCmp !== 0) return nameCmp;
      return String(a.Expired || '9999-12-31').localeCompare(String(b.Expired || '9999-12-31'));
    });

    return rows;
  }, [opInventory, customBatches, drafts, productsById, kategoriNameById, satuanNameById, rakNameById]);

  const rackOptions = useMemo(() => {
    const set = new Set<string>();
    allWorksheetRows.forEach((r) => {
      if (r.LokasiRak) set.add(r.LokasiRak);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [allWorksheetRows]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    allWorksheetRows.forEach((r) => {
      if (r.Kategori) set.add(r.Kategori);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [allWorksheetRows]);

  const worksheetRowsBase = useMemo(() => {
    return allWorksheetRows.filter((r) => {
      if (scannedProductFocus && r.ProdukID === scannedProductFocus.ProdukID) return true;
      if (!showZeroBatches && r.QtySistem === 0 && !r.hasCount && !r.isCustomBatch) return false;
      return true;
    });
  }, [allWorksheetRows, showZeroBatches, scannedProductFocus]);

  const filteredWorksheetRows = useMemo(() => {
    if (scannedProductFocus) {
      const matched = worksheetRowsBase.filter((r) => r.ProdukID === scannedProductFocus.ProdukID);
      return matched.sort((a, b) => {
        if (a.key === lastScannedKey && b.key !== lastScannedKey) return -1;
        if (b.key === lastScannedKey && a.key !== lastScannedKey) return 1;
        return String(a.Expired || '9999-12-31').localeCompare(String(b.Expired || '9999-12-31'));
      });
    }
    const q = wsSearch.trim().toLowerCase();
    return worksheetRowsBase.filter((r) => {
      if (wsRackFilter !== 'all' && r.LokasiRak !== wsRackFilter) return false;
      if (wsCategoryFilter !== 'all' && r.Kategori !== wsCategoryFilter) return false;
      if (wsStatusFilter === 'uncounted' && r.hasCount) return false;
      if (wsStatusFilter === 'counted' && !r.hasCount) return false;
      if (wsStatusFilter === 'diff' && (!r.hasCount || r.selisihQty === 0)) return false;
      if (wsStatusFilter === 'surplus' && (!r.hasCount || r.selisihQty <= 0)) return false;
      if (wsStatusFilter === 'shortage' && (!r.hasCount || r.selisihQty >= 0)) return false;
      if (wsStatusFilter === 'match' && (!r.hasCount || r.selisihQty !== 0)) return false;
      if (q) {
        const hit = [r.NamaProduk, r.KodeProduk, r.Barcode, r.NoBatch, r.LokasiRak, r.LokasiDetail].some(
          (v) => String(v || '').toLowerCase().includes(q),
        );
        if (!hit) return false;
      }
      return true;
    });
  }, [
    worksheetRowsBase,
    scannedProductFocus,
    lastScannedKey,
    wsSearch,
    wsRackFilter,
    wsCategoryFilter,
    wsStatusFilter,
  ]);

  useEffect(() => {
    setWsPage(1);
  }, [wsSearch, wsRackFilter, wsCategoryFilter, wsStatusFilter, showZeroBatches, scannedProductFocus]);

  const wsTotalPages = Math.max(1, Math.ceil(filteredWorksheetRows.length / WORKSHEET_PAGE_SIZE));
  const safeWsPage = Math.min(wsPage, wsTotalPages);
  const wsPageSlice = useMemo(
    () =>
      filteredWorksheetRows.slice(
        (safeWsPage - 1) * WORKSHEET_PAGE_SIZE,
        safeWsPage * WORKSHEET_PAGE_SIZE,
      ),
    [filteredWorksheetRows, safeWsPage],
  );

  const countedRows = useMemo(
    () => allWorksheetRows.filter((r) => r.hasCount),
    [allWorksheetRows],
  );

  const discrepancyRows = useMemo(
    () => countedRows.filter((r) => r.selisihQty !== 0),
    [countedRows],
  );

  const wsStats = useMemo(() => {
    let matchCount = 0;
    let surplusCount = 0;
    let shortageCount = 0;
    let surplusQty = 0;
    let shortageQty = 0;
    let surplusRp = 0;
    let shortageRp = 0;
    let totalSysRp = 0;
    let totalPhysRp = 0;

    for (const r of countedRows) {
      totalSysRp += r.nilaiSistem;
      totalPhysRp += r.nilaiFisik;
      if (r.selisihQty > 0) {
        surplusCount += 1;
        surplusQty += r.selisihQty;
        surplusRp += r.selisihRp;
      } else if (r.selisihQty < 0) {
        shortageCount += 1;
        shortageQty += Math.abs(r.selisihQty);
        shortageRp += r.selisihRp;
      } else {
        matchCount += 1;
      }
    }

    const totalBatches = worksheetRowsBase.length;
    const countedCount = countedRows.length;
    const progressPct = totalBatches > 0 ? Math.min(100, Math.round((countedCount / totalBatches) * 100)) : 0;

    return {
      totalBatches,
      countedCount,
      progressPct,
      matchCount,
      surplusCount,
      shortageCount,
      diffCount: surplusCount + shortageCount,
      surplusQty,
      shortageQty,
      surplusRp,
      shortageRp,
      netDiffRp: totalPhysRp - totalSysRp,
      totalSysRp,
      totalPhysRp,
    };
  }, [countedRows, worksheetRowsBase.length]);

  const updateRowDraft = useCallback(
    (key: string, patch: Partial<WorksheetEntryDraft>) => {
      setDrafts((prev) => {
        const current = prev[key] || {qtyFisik: '', alasanSelisih: '', catatan: ''};
        const merged = {...current, ...patch};
        if (!merged.qtyFisik && !merged.alasanSelisih && !merged.catatan && !merged.expired) {
          const copy = {...prev};
          delete copy[key];
          return copy;
        }
        return {...prev, [key]: merged};
      });
    },
    [],
  );

  const fillVisibleWithSystem = async () => {
    const uncountedVisible = filteredWorksheetRows.filter((r) => !r.hasCount);
    if (!uncountedVisible.length) {
      showToast('Semua baris yang tampil sudah terisi kuantitas fisiknya.', 'info');
      return;
    }
    const ok = await askConfirm({
      title: 'Isi Sisa Baris Sesuai Sistem',
      message: `Tandai ${uncountedVisible.length} baris yang belum dihitung pada filter saat ini sebagai sesuai dengan stok sistem?`,
      confirmText: 'Isi Sesuai Sistem',
    });
    if (!ok) return;

    setDrafts((prev) => {
      const next = {...prev};
      uncountedVisible.forEach((r) => {
        next[r.key] = {
          qtyFisik: String(r.QtySistem),
          alasanSelisih: next[r.key]?.alasanSelisih || 'Sesuai Fisik',
          catatan: next[r.key]?.catatan || '',
          expired: next[r.key]?.expired || r.Expired,
        };
      });
      return next;
    });
    showToast(`${uncountedVisible.length} baris diisi sesuai stok sistem.`);
  };

  const resetAllCounts = async () => {
    if (Object.keys(drafts).length === 0 && customBatches.length === 0) return;
    const ok = await askConfirm({
      title: 'Reset Kertas Kerja Opname',
      message: 'Hapus seluruh hitungan fisik yang belum diposting ke server?',
      confirmText: 'Reset Hitungan',
      danger: true,
    });
    if (!ok) return;
    setDrafts({});
    setCustomBatches([]);
    setLastScannedKey('');
    setScannedProductFocus(null);
    showToast('Hitungan kertas kerja dibersihkan.');
  };

  // Barcode scan handler — syncs directly with worksheet!
  const handleBarcodeScan = useCallback(
    async (
      rawCode: string,
      options?: {source?: 'camera' | 'hid' | 'manual'},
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
      setBarcodeInput('');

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
        setLookupBusy(true);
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
          // Non-blocking
        } finally {
          setLookupBusy(false);
        }
      }

      if (!prod) {
        const msg = `Barcode/Kode "${code}" tidak ditemukan di master produk.`;
        showToast(msg, 'warning');
        if (options?.source !== 'camera' && !cameraOpenRef.current) {
          barcodeInputRef.current?.focus();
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
      if (!allProds.some((p) => String(p.ID) === pid)) {
        const resolvedProd = prod;
        setExtraScannedProducts((prev) => ({...prev, [pid]: resolvedProd}));
      }

      let prodBatches = batchesByProduct.get(pid) || [];
      if (prodBatches.length === 0 && !loadedOpProductsRef.current.has(pid)) {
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
      const rowKey = makeBatchKey(pid, batchNo);

      // Ensure batch appears in worksheet even if it's brand new
      if (!chosenBatch) {
        const prodCost = Number(prod?.HargaBeli || 0);
        setCustomBatches((prev) => {
          if (prev.some((cb) => makeBatchKey(cb.ProdukID, cb.NoBatch) === rowKey)) {
            return prev;
          }
          return [
            ...prev,
            {
              ProdukID: pid,
              NoBatch: batchNo,
              Expired: expStr,
              HargaBeli: prodCost,
            },
          ];
        });
      }

      const curDraft = draftsRef.current[rowKey];
      const curVal =
        curDraft?.qtyFisik !== undefined && curDraft.qtyFisik !== ''
          ? Number(curDraft.qtyFisik)
          : null;
      const nextFisik =
        scanModeRef.current === 'increment'
          ? (curVal !== null && Number.isFinite(curVal) ? curVal : 0) + 1
          : curVal !== null && Number.isFinite(curVal)
            ? curVal
            : sysQty;

      setDrafts((prev) => {
        const cur = prev[rowKey];
        const prevVal = cur?.qtyFisik !== undefined && cur.qtyFisik !== '' ? Number(cur.qtyFisik) : null;
        const resolvedFisik =
          scanModeRef.current === 'increment'
            ? (prevVal !== null && Number.isFinite(prevVal) ? prevVal : 0) + 1
            : prevVal !== null && Number.isFinite(prevVal)
              ? prevVal
              : sysQty;
        const nextMap = {
          ...prev,
          [rowKey]: {
            qtyFisik: String(resolvedFisik),
            alasanSelisih: cur?.alasanSelisih || '',
            catatan: cur?.catatan || '',
            expired: cur?.expired || expStr,
          },
        };
        draftsRef.current = nextMap;
        return nextMap;
      });

      // Immediately isolate & display scanned product on worksheet across all scan sources & modes
      setScannedProductFocus({
        ProdukID: pid,
        KodeProduk: prod.KodeProduk || '',
        NamaProduk: prod.NamaProduk,
        NoBatch: batchNo,
        scannedCode: code,
        time: timeStr,
      });
      setWsSearch('');
      setWsRackFilter('all');
      setWsCategoryFilter('all');
      setWsStatusFilter('all');
      setWsPage(1);
      setLastScannedKey(rowKey);
      if (activeTab !== 'worksheet') {
        setActiveTab('worksheet');
      }

      const diff = nextFisik - sysQty;
      const summaryMsg = blindCount
        ? `Batch ${batchNo} · Terhitung: ${nextFisik}`
        : `Sistem ${sysQty} · Fisik ${nextFisik} · Selisih ${diff > 0 ? `+${diff}` : diff}`;
      showToast(`${prod.NamaProduk} [${batchNo}] — ${summaryMsg}`);

      // Focus row qty input or keep scanner input ready for next scan
      if (!cameraOpenRef.current) {
        if (scanModeRef.current === 'focus') {
          window.setTimeout(() => {
            const el = qtyInputRefs.current[rowKey];
            el?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
            el?.focus();
            el?.select();
          }, 90);
        } else if (options?.source !== 'camera') {
          barcodeInputRef.current?.focus();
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
        message: summaryMsg,
        time: timeStr,
      };
    },
    [
      activeTab,
      batchesByProduct,
      blindCount,
      data,
      ensureProductBatchesLoaded,
      showToast,
    ],
  );

  const handleBarcodeScanRef = useRef(handleBarcodeScan);
  handleBarcodeScanRef.current = handleBarcodeScan;

  const stopCameraStreamOnly = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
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
    scanPausedRef.current = false;
    cameraOpenRef.current = false;
    setScanPaused(false);
    setCameraError('');
    setScannerEngine(null);
    setCameraOpen(false);
  }, [stopCameraStreamOnly]);

  const recordCameraFeedback = useCallback((fb: OpnameCameraFeedback) => {
    setCameraFeedback(fb);
    setCameraHistory((prev) => [fb, ...prev].slice(0, 8));
    playOpnameScanBeep(fb.ok);
    try {
      navigator.vibrate?.(fb.ok ? 40 : [40, 40, 40]);
    } catch {
      // Ignore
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
  }, [torchOn, showToast]);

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

  const activeCameraIndex = useMemo(() => {
    if (cameraDevices.length === 0) return -1;
    const found = cameraDevices.findIndex((d) => d.deviceId === selectedCameraId);
    return found >= 0 ? found : 0;
  }, [cameraDevices, selectedCameraId]);

  const activeCameraLabel = useMemo(() => {
    if (activeCameraIndex < 0) return 'Kamera Belakang';
    const rawLabel = cameraDevices[activeCameraIndex]?.label || '';
    return isFrontCameraLabel(rawLabel) ? 'Kamera Depan' : 'Kamera Belakang';
  }, [activeCameraIndex, cameraDevices]);

  const canSwitchCamera = cameraDevices.length > 1;
  const canAdjustZoom = Boolean(zoomRange && zoomRange.max > zoomRange.min);

  const handleCycleZoom = useCallback(() => {
    if (!zoomRange) return;
    const min = Math.max(0.5, Number(zoomRange.min.toFixed(1)));
    const max = Math.max(min, Number(zoomRange.max.toFixed(1)));
    if (max <= min) return;

    const presets = [min, 1.5, 2, 2.5, 3, max]
      .filter((v, idx, arr) => v >= min && v <= max && arr.findIndex((x) => Math.abs(x - v) < 0.15) === idx)
      .sort((a, b) => a - b);

    const next = presets.find((v) => v > zoomValue + 0.12) ?? min;
    void handleZoomChange(Number(next.toFixed(1)));
  }, [handleZoomChange, zoomRange, zoomValue]);

  const startCamera = useCallback(
    async (options?: {deviceId?: string; keepHistory?: boolean}) => {
      if (!options?.keepHistory) {
        setCameraFeedback(null);
        setCameraHistory([]);
        setModalBarcodeInput('');
        lastCamReadRef.current = {code: '', at: 0};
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
          'Browser ini tidak mendukung akses kamera langsung. Gunakan input barcode manual atau scanner USB.',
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
            'Kamera aktif, tetapi detektor otomatis gagal dimuat. Gunakan input manual atau scanner Bluetooth.',
            'warning',
          );
          return;
        }

        if (!streamRef.current || !cameraOpenRef.current) return;

        const {detector, engine} = detectorBundle;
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
                  code.toLowerCase() === lastCamReadRef.current.code.toLowerCase() &&
                  now - lastCamReadRef.current.at < OPNAME_SCAN_COOLDOWN_MS;
                const isAnyTooFast = now - lastCamReadRef.current.at < 450;

                if (code && !isSameWithinCooldown && !isAnyTooFast) {
                  scanBusyRef.current = true;
                  lastCamReadRef.current = {code, at: now};
                  try {
                    if (!multiScanRef.current) {
                      stopCamera();
                      const res = await handleBarcodeScanRef.current(code, {source: 'camera'});
                      playOpnameScanBeep(res.ok);
                      return;
                    }
                    const res = await handleBarcodeScanRef.current(code, {source: 'camera'});
                    recordCameraFeedback(res);
                  } finally {
                    scanBusyRef.current = false;
                  }
                }
              }
            } catch {
              // Continue frame loop
            }
          }
          if (streamRef.current) {
            rafRef.current = window.requestAnimationFrame(() => void scanFrame());
          }
        };
        rafRef.current = window.requestAnimationFrame(() => void scanFrame());
      } catch (err) {
        stopCameraStreamOnly();
        setScannerEngine(null);
        setCameraError(
          err instanceof Error
            ? err.message
            : 'Izin kamera ditolak. Periksa izin kamera browser lalu coba lagi.',
        );
      }
    },
    [recordCameraFeedback, showToast, stopCamera, stopCameraStreamOnly],
  );

  const handleSwitchCamera = useCallback(() => {
    if (cameraDevices.length <= 1) return;
    const nextIdx = (activeCameraIndex + 1) % cameraDevices.length;
    const nextDevice = cameraDevices[nextIdx];
    if (nextDevice?.deviceId) {
      setSelectedCameraId(nextDevice.deviceId);
      void startCamera({deviceId: nextDevice.deviceId, keepHistory: true});
    }
  }, [activeCameraIndex, cameraDevices, startCamera]);

  const handleModalManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = modalBarcodeInput.trim();
    if (!code || scanBusyRef.current) return;
    setModalBarcodeInput('');
    scanBusyRef.current = true;
    try {
      if (!multiScan) {
        stopCamera();
        const res = await handleBarcodeScanRef.current(code, {source: 'manual'});
        playOpnameScanBeep(res.ok);
        return;
      }
      const res = await handleBarcodeScanRef.current(code, {source: 'camera'});
      recordCameraFeedback(res);
    } finally {
      scanBusyRef.current = false;
    }
  };

  useEffect(() => () => stopCamera(), [stopCamera]);

  useEffect(() => {
    let buffer = '';
    let lastTick = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        if (cameraOpenRef.current) stopCamera();
        else void startCamera();
        return;
      }
      if (e.key === 'F3') {
        e.preventDefault();
        wsSearchInputRef.current?.focus();
        wsSearchInputRef.current?.select();
        return;
      }
      if (e.key === 'Escape' && cameraOpenRef.current) {
        e.preventDefault();
        stopCamera();
        return;
      }
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

      const now = Date.now();
      if (now - lastTick > 100) buffer = '';
      lastTick = now;

      if ((e.key === 'Enter' || e.key === 'Tab') && buffer.length >= 3) {
        e.preventDefault();
        const scanned = buffer;
        buffer = '';
        void handleBarcodeScanRef.current(scanned, {source: 'hid'});
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startCamera, stopCamera]);

  const handleAddCustomBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addBatchProdId || !addBatchNo.trim() || addBatchQty === '') {
      showToast('Produk, nomor batch, dan kuantitas fisik wajib diisi.', 'warning');
      return;
    }
    const cleanBatch = addBatchNo.trim();
    const qtyNum = Number(addBatchQty);
    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      showToast('Kuantitas fisik harus berupa angka 0 atau lebih.', 'warning');
      return;
    }
    const key = makeBatchKey(addBatchProdId, cleanBatch);
    const prod = productsById.get(String(addBatchProdId));
    const existingBatch = (batchesByProduct.get(String(addBatchProdId)) || []).find(
      (b) => String(b.NoBatch || '').trim().toLowerCase() === cleanBatch.toLowerCase(),
    );
    if (!existingBatch && !customBatches.some((cb) => makeBatchKey(cb.ProdukID, cb.NoBatch) === key)) {
      setCustomBatches((prev) => [
        ...prev,
        {
          ProdukID: String(addBatchProdId),
          NoBatch: cleanBatch,
          Expired: addBatchExp,
          HargaBeli: Number(prod?.HargaBeli || 0),
        },
      ]);
    }
    updateRowDraft(key, {
      qtyFisik: String(qtyNum),
      expired: addBatchExp || (existingBatch?.Expired ? String(existingBatch.Expired).slice(0, 10) : ''),
      alasanSelisih: existingBatch ? '' : 'Stok Awal / Penyesuaian Batch',
      catatan: addBatchNote.trim(),
    });
    setLastScannedKey(key);
    setAddBatchOpen(false);
    setAddBatchProdId('');
    setAddBatchNo('');
    setAddBatchExp('');
    setAddBatchQty('');
    setAddBatchNote('');
    showToast(`Batch ${cleanBatch} ditambahkan ke kertas kerja.`);
  };

  const commitWorksheetOpname = async () => {
    if (!countedRows.length) return;
    setPostingBatch(true);
    const sessionNo = createClientOpnameNo();
    const chunkSize = 200;
    const totalChunks = Math.ceil(countedRows.length / chunkSize);

    try {
      for (let i = 0; i < totalChunks; i += 1) {
        const slice = countedRows.slice(i * chunkSize, (i + 1) * chunkSize);
        setPostingProgress(
          totalChunks > 1
            ? `Menyimpan bagian ${i + 1} dari ${totalChunks} (${slice.length} baris)...`
            : `Menyimpan ${slice.length} baris opname...`,
        );
        await apotekApi.call('saveStockOpnameBatch', {
          tanggal: opDate,
          noOpname: sessionNo,
          items: slice.map((r) => ({
            ProdukID: r.ProdukID,
            NoBatch: r.NoBatch,
            QtyFisik: r.qtyFisikNum,
            Expired: r.Expired,
            AlasanSelisih:
              r.alasanSelisih || (r.selisihQty === 0 ? 'Sesuai Fisik' : 'Penyesuaian Opname'),
            Catatan: r.catatan || 'Stok opname fisik',
          })),
          idempotencyKey: `OPNAME_WS_${sessionNo}_${i + 1}`,
        });
      }

      const committedRecords: StockOpnameRecord[] = countedRows.map((r, idx) => ({
        ID: `LOCAL_${idx}`,
        Tanggal: opDate,
        ProdukID: r.ProdukID,
        KodeProduk: r.KodeProduk,
        NamaProduk: r.NamaProduk,
        Satuan: r.Satuan,
        LokasiRak: r.LokasiRak,
        NoBatch: r.NoBatch,
        NoOpname: sessionNo,
        QtySistem: r.QtySistem,
        QtyFisik: r.qtyFisikNum,
        Penyesuaian: r.selisihQty,
        HargaBeli: r.HargaBeli,
        NilaiSistem: r.nilaiSistem,
        NilaiFisik: r.nilaiFisik,
        HargaPenyesuaian: r.selisihRp,
        StatusSelisih: r.selisihQty > 0 ? 'LEBIH' : r.selisihQty < 0 ? 'KURANG' : 'SESUAI',
        AlasanSelisih:
          r.alasanSelisih || (r.selisihQty === 0 ? 'Sesuai Fisik' : 'Penyesuaian Opname'),
        Expired: r.Expired,
        Catatan: r.catatan || 'Stok opname fisik',
        DibuatOleh: apotekApi.getUser()?.username || '',
      }));

      setReviewOpen(false);
      setDrafts({});
      setCustomBatches([]);
      setLastScannedKey('');
      setScannedProductFocus(null);
      const lowAfterCount = countedRows.filter((r) => {
        const prod = productsById.get(String(r.ProdukID));
        const min = Number(prod?.StokMinimal || 0);
        return r.qtyFisikNum <= 0 || (min > 0 && r.qtyFisikNum <= min);
      }).length;
      setPostCommitLowStockCount(lowAfterCount);
      showToast(
        `${countedRows.length} baris stok opname berhasil diposting (${sessionNo}).`,
      );

      await refreshBootstrap();
      await loadOpnameInventory(true);
      void loadOpnameHistory(true);

      setBeritaAcaraPayload({
        title: `Berita Acara Stok Opname · ${sessionNo}`,
        noOpname: sessionNo,
        tanggal: opDate,
        petugas: apotekApi.getUser()?.nama || apotekApi.getUser()?.username || '',
        rows: committedRecords,
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memposting hasil stok opname.',
        'error',
      );
    } finally {
      setPostingBatch(false);
      setPostingProgress('');
    }
  };

  // Tab 2: Single-item & Excel handlers
  const selectedSingleProd = useMemo(
    () => (singleProdId ? productsById.get(String(singleProdId)) || null : null),
    [singleProdId, productsById],
  );
  const selectedSingleBatches = useMemo(
    () => (singleProdId ? batchesByProduct.get(String(singleProdId)) || [] : []),
    [singleProdId, batchesByProduct],
  );
  const singleSystemCheck = useMemo(() => {
    if (!singleProdId) return null;
    const info = getBatchSystemStock(singleProdId, singleBatch);
    const hasFisik = singleQty !== '' && Number.isFinite(Number(singleQty));
    const fisikNum = hasFisik ? Number(singleQty) : 0;
    const selisih = hasFisik ? fisikNum - info.qty : 0;
    const unitCost = Number(
      info.matchedBatch?.HargaBeli || selectedSingleProd?.HargaBeli || 0,
    );
    return {
      ...info,
      hasFisik,
      fisikNum,
      selisih,
      unitCost,
      selisihRp: hasFisik ? selisih * unitCost : 0,
    };
  }, [singleProdId, singleBatch, singleQty, getBatchSystemStock, selectedSingleProd]);

  const handleSingleProdChange = (nextPid: string) => {
    setSingleProdId(nextPid);
    if (!nextPid) {
      setSingleBatch('');
      setSingleExpired('');
      return;
    }
    const batches = batchesByProduct.get(String(nextPid)) || [];
    if (batches.length > 0) {
      const primary = batches[0];
      setSingleBatch(primary.NoBatch || 'DEFAULT');
      setSingleExpired(primary.Expired ? String(primary.Expired).slice(0, 10) : '');
    } else {
      setSingleBatch('DEFAULT');
      setSingleExpired('');
      void ensureProductBatchesLoaded(nextPid);
    }
  };

  const submitSingleOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleProdId || !singleBatch.trim() || singleQty === '') {
      showToast('Produk, nomor batch, dan kuantitas fisik wajib diisi.', 'warning');
      return;
    }
    setSingleBusy(true);
    try {
      const res = await apotekApi.call<{noOpname?: string}>('saveStockOpname', {
        tanggal: opDate,
        ProdukID: singleProdId,
        NoBatch: singleBatch.trim(),
        QtyFisik: Number(singleQty),
        Expired: singleExpired,
        AlasanSelisih: singleReason,
        Catatan: singleNote.trim(),
      });
      showToast(`Stok opname berhasil disimpan${res?.noOpname ? ` (${res.noOpname})` : ''}.`);
      setSingleBatch('');
      setSingleQty('');
      setSingleReason('');
      setSingleNote('');
      await refreshBootstrap();
      await loadOpnameInventory(true);
      void loadOpnameHistory(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan stok opname.', 'error');
    } finally {
      setSingleBusy(false);
    }
  };

  const downloadActiveWorksheetExcel = () => {
    const sourceRows = worksheetRowsBase.map((r) => ({
      ProdukID: r.ProdukID,
      KodeProduk: r.KodeProduk,
      NamaProduk: r.NamaProduk,
      LokasiRak: r.LokasiRak,
      NoBatch: r.NoBatch,
      Expired: r.Expired || '',
      QtySistem: r.QtySistem,
      QtyFisik: r.hasCount ? r.qtyFisikNum : '',
      AlasanSelisih: r.alasanSelisih || '',
      Catatan: r.catatan || '',
    }));
    const ws = XLSX.utils.json_to_sheet(
      sourceRows.length
        ? sourceRows
        : [
            {
              ProdukID: '',
              KodeProduk: 'OBT-001',
              NamaProduk: 'Contoh Obat',
              LokasiRak: 'Rak A',
              NoBatch: 'B2026A',
              Expired: '2027-12-31',
              QtySistem: 10,
              QtyFisik: 10,
              AlasanSelisih: 'Sesuai Fisik',
              Catatan: '',
            },
          ],
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'KertasKerjaOpname');
    XLSX.writeFile(wb, `kertas_kerja_opname_${opDate}.xlsx`);
    showToast('Kertas kerja Excel batch aktif berhasil diunduh.');
  };

  const downloadBlankTemplateExcel = () => {
    const sampleRows = (data?.master?.produk || []).slice(0, 30).map((p) => ({
      ProdukID: String(p.ID),
      KodeProduk: p.KodeProduk,
      NamaProduk: p.NamaProduk,
      NoBatch: 'DEFAULT',
      QtyFisik: p.Stok ?? 0,
      Expired: '',
      AlasanSelisih: 'Stok Awal / Penyesuaian Batch',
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
              AlasanSelisih: 'Stok Awal / Penyesuaian Batch',
              Catatan: 'Opname awal',
            },
          ],
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TemplateOpname');
    XLSX.writeFile(wb, `template_stok_opname_${opDate}.xlsx`);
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
        const rawQty = row.QtyFisik;
        if (rawQty === '' || rawQty === null || rawQty === undefined) continue;
        const qtyVal = Number(rawQty);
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
          AlasanSelisih: String(row.AlasanSelisih || '').trim(),
          Catatan: String(row.Catatan || 'Impor batch opname'),
        });
      }

      if (!mapped.length) {
        showToast(
          'Tidak ada baris valid ditemukan. Pastikan ProdukID/KodeProduk, NoBatch, dan QtyFisik angka terisi.',
          'warning',
        );
        return;
      }
      setImportRows(mapped);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file Excel.', 'error');
    }
  };

  const commitImportedExcel = async () => {
    if (!importRows.length) return;
    setImportBusy(true);
    const sessionNo = createClientOpnameNo();
    const chunkSize = 200;
    const totalChunks = Math.ceil(importRows.length / chunkSize);

    try {
      for (let i = 0; i < totalChunks; i += 1) {
        const slice = importRows.slice(i * chunkSize, (i + 1) * chunkSize);
        await apotekApi.call('saveStockOpnameBatch', {
          tanggal: opDate,
          noOpname: sessionNo,
          items: slice.map((x) => ({
            ProdukID: x.ProdukID,
            NoBatch: x.NoBatch,
            QtyFisik: x.QtyFisik,
            Expired: x.Expired,
            AlasanSelisih: x.AlasanSelisih,
            Catatan: x.Catatan,
          })),
          idempotencyKey: `OPNAME_XLS_${sessionNo}_${i + 1}`,
        });
      }
      showToast(`${importRows.length} baris impor stok opname berhasil diposting (${sessionNo}).`);
      setImportRows([]);
      await refreshBootstrap();
      await loadOpnameInventory(true);
      void loadOpnameHistory(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memposting batch opname.', 'error');
    } finally {
      setImportBusy(false);
    }
  };

  // Tab 3: History & Discrepancy Ledger
  const historyReasonOptions = useMemo(() => {
    const set = new Set<string>(OPNAME_DISCREPANCY_REASONS);
    historyRows.forEach((r) => {
      const reason = String(r.AlasanSelisih || '').trim();
      if (reason) set.add(reason);
    });
    return Array.from(set);
  }, [historyRows]);

  const filteredHistoryRows = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return historyRows.filter((r) => {
      const adj = Number(r.Penyesuaian || 0);
      const status = String(r.StatusSelisih || (adj > 0 ? 'LEBIH' : adj < 0 ? 'KURANG' : 'SESUAI'));
      if (histStatus === 'diff' && adj === 0) return false;
      if ((histStatus === 'LEBIH' || histStatus === 'KURANG' || histStatus === 'SESUAI') && status !== histStatus) {
        return false;
      }
      if (histReason !== 'all' && String(r.AlasanSelisih || '').trim() !== histReason) {
        return false;
      }
      if (histFrom || histTo) {
        const rowDate = normalizeOpHistoryDate(r.Tanggal);
        if (!rowDate) return false;
        if (histFrom && rowDate < histFrom) return false;
        if (histTo && rowDate > histTo) return false;
      }
      if (q) {
        const hit = [
          r.NoOpname,
          r.NamaProduk,
          r.KodeProduk,
          r.NoBatch,
          r.AlasanSelisih,
          r.Catatan,
          r.DibuatOleh,
        ].some((v) => String(v || '').toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [historyRows, histSearch, histFrom, histTo, histStatus, histReason]);

  const historySummary = useMemo(() => {
    let surplusQty = 0;
    let shortageQty = 0;
    let surplusRp = 0;
    let shortageRp = 0;
    let diffRows = 0;

    for (const r of filteredHistoryRows) {
      const adj = Number(r.Penyesuaian || 0);
      const valAdj = Number(r.HargaPenyesuaian || 0);
      if (adj > 0) {
        diffRows += 1;
        surplusQty += adj;
        surplusRp += valAdj;
      } else if (adj < 0) {
        diffRows += 1;
        shortageQty += Math.abs(adj);
        shortageRp += valAdj;
      }
    }
    return {
      totalRows: filteredHistoryRows.length,
      diffRows,
      surplusQty,
      shortageQty,
      surplusRp,
      shortageRp,
      netRp: surplusRp + shortageRp,
    };
  }, [filteredHistoryRows]);

  const groupedSessions = useMemo(() => {
    const groups = new Map<
      string,
      {
        sessionKey: string;
        noOpname: string;
        tanggal: string;
        petugas: string;
        rows: StockOpnameRecord[];
        matchCount: number;
        surplusCount: number;
        shortageCount: number;
        sysRp: number;
        physRp: number;
        diffRp: number;
      }
    >();

    for (const r of filteredHistoryRows) {
      const no = String(r.NoOpname || '').trim();
      const dateStr = normalizeOpHistoryDate(r.Tanggal) || String(r.Tanggal || '');
      const userStr = String(r.DibuatOleh || '-');
      const key = no || `LEGACY|${dateStr}|${userStr}`;
      let grp = groups.get(key);
      if (!grp) {
        grp = {
          sessionKey: key,
          noOpname: no || `OPNAME-${dateStr || 'LAMA'}`,
          tanggal: dateStr,
          petugas: userStr,
          rows: [],
          matchCount: 0,
          surplusCount: 0,
          shortageCount: 0,
          sysRp: 0,
          physRp: 0,
          diffRp: 0,
        };
        groups.set(key, grp);
      }
      grp.rows.push(r);
      const adj = Number(r.Penyesuaian || 0);
      if (adj > 0) grp.surplusCount += 1;
      else if (adj < 0) grp.shortageCount += 1;
      else grp.matchCount += 1;

      const qSys = Number(r.QtySistem || 0);
      const qPhys = Number(r.QtyFisik || 0);
      const cost = Number(r.HargaBeli || 0);
      grp.sysRp += Number(r.NilaiSistem ?? cost * qSys);
      grp.physRp += Number(r.NilaiFisik ?? cost * qPhys);
      grp.diffRp += Number(r.HargaPenyesuaian ?? cost * adj);
    }

    return Array.from(groups.values());
  }, [filteredHistoryRows]);

  return (
    <div className={`space-y-5 ${activeTab === 'worksheet' ? 'pb-20 sm:pb-0' : ''}`}>
      {/* Top Header & KPI Strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-cyan-700 dark:text-cyan-400" />
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                Opname Fisik Stok Obat
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Audit fisik stok per batch dengan pembanding stok sistem, perhitungan selisih kuantitas &amp; nilai persediaan (HPP), serta Berita Acara opname.
            </p>
          </div>

          <div className="flex w-full flex-nowrap items-center gap-1.5 sm:w-auto sm:flex-wrap sm:gap-2">
            <div className="min-w-0 flex-1 sm:flex-initial">
              <label htmlFor="opnameSessionDate" className="sr-only">
                Tanggal Opname
              </label>
              <input
                id="opnameSessionDate"
                type="date"
                value={opDate}
                onChange={(e) => setOpDate(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs font-semibold text-slate-900 sm:w-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setBlindCount((v) => !v)}
              aria-pressed={blindCount}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold whitespace-nowrap transition sm:h-auto sm:px-3 sm:py-1.5 ${
                blindCount
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
              title="Sembunyikan stok sistem di kertas kerja saat menghitung fisik"
            >
              {blindCount ? <EyeOff className="h-3.5 w-3.5 shrink-0" /> : <Eye className="h-3.5 w-3.5 shrink-0" />}
              <span className="sm:hidden">{blindCount ? 'Buta: On' : 'Buta'}</span>
              <span className="hidden sm:inline">{blindCount ? 'Hitung Buta: Aktif' : 'Hitung Buta'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void loadOpnameInventory(true);
                void loadOpnameHistory(true);
              }}
              disabled={opInvLoading || historyLoading}
              title="Sinkron Batch"
              aria-label="Sinkron Batch"
              className="inline-flex h-[34px] w-[36px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${opInvLoading || historyLoading ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Sinkron Batch</span>
            </button>
          </div>
        </div>

        {postCommitLowStockCount > 0 && (canOpenControl || hasFeature('stok')) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Ditemukan <strong className="font-mono">{postCommitLowStockCount}</strong> batch hasil opname dengan stok kosong atau di bawah stok minimal.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canOpenControl && (
                <button
                  type="button"
                  onClick={() =>
                    openStockWithPreset({
                      tab: 'control',
                      controlStatusFilter: 'reorder',
                    })
                  }
                  className="rounded-lg bg-cyan-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-cyan-800"
                >
                  Tinjau Saran Order (ROP)
                </button>
              )}
              {hasFeature('rencana') && (
                <button
                  type="button"
                  onClick={() => setActivePage('rencana')}
                  className="rounded-lg border border-cyan-700 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-600 dark:bg-slate-900 dark:text-cyan-300"
                >
                  Buka Rencana Pembelian
                </button>
              )}
              <button
                type="button"
                onClick={() => setPostCommitLowStockCount(0)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Tutup pengingat stok kritis"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 4 Summary Metrics */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Batch Aktif Dipantau
            </div>
            <div className="mt-1 truncate font-mono text-lg font-extrabold tabular-nums text-slate-900 sm:text-xl dark:text-white">
              {formatNumberID(wsStats.totalBatches)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {opInvLoading ? 'Menyinkronkan batch...' : `${customBatches.length} batch tambahan baru`}
            </div>
          </div>

          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex min-w-0 items-start justify-between gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span className="min-w-0 leading-tight">Progres Hitung Fisik</span>
              <span className="shrink-0 font-mono tabular-nums">{wsStats.progressPct}%</span>
            </div>
            <div className="mt-1 truncate font-mono text-lg font-extrabold tabular-nums text-cyan-700 sm:text-xl dark:text-cyan-400">
              {formatNumberID(wsStats.countedCount)}
              <span className="text-xs font-semibold text-slate-400">
                {' '}
                / {formatNumberID(wsStats.totalBatches)}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-full bg-cyan-700 transition-all dark:bg-cyan-500"
                style={{width: `${wsStats.progressPct}%`}}
              />
            </div>
          </div>

          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-[11px] font-semibold leading-tight text-slate-500 dark:text-slate-400">
              Temuan Selisih Kuantitas
            </div>
            <div
              className={`mt-1 break-words font-mono font-extrabold leading-tight text-slate-900 tabular-nums dark:text-white ${
                blindCount ? 'text-sm sm:text-lg xl:text-xl' : 'text-lg sm:text-xl'
              }`}
            >
              {blindCount ? 'Tersembunyi' : `${formatNumberID(wsStats.diffCount)} batch`}
            </div>
            <div className="mt-0.5 break-words font-mono text-[11px] tabular-nums text-slate-500">
              {blindCount
                ? 'Mode hitung buta aktif'
                : `+${formatNumberID(wsStats.surplusQty)} lebih · -${formatNumberID(wsStats.shortageQty)} kurang`}
            </div>
          </div>

          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-[11px] font-semibold leading-tight text-slate-500 dark:text-slate-400">
              Estimasi Selisih Nilai (HPP)
            </div>
            <div
              className={`mt-1 break-words font-mono font-extrabold leading-tight tabular-nums ${
                blindCount ? 'text-sm sm:text-lg xl:text-xl' : 'text-base sm:text-lg xl:text-xl'
              } ${
                blindCount
                  ? 'text-slate-700 dark:text-slate-300'
                  : wsStats.netDiffRp > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : wsStats.netDiffRp < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-white'
              }`}
            >
              {blindCount
                ? 'Tersembunyi'
                : `${wsStats.netDiffRp > 0 ? '+' : ''}${formatRupiah(wsStats.netDiffRp)}`}
            </div>
            <div className="mt-0.5 break-words text-[11px] text-slate-500">
              {blindCount
                ? 'Ditampilkan sebelum posting'
                : `Nilai fisik: ${formatRupiah(wsStats.totalPhysRp)}`}
            </div>
          </div>
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Navigasi ruang kerja stok opname"
            className="no-scrollbar flex w-full flex-nowrap overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs sm:inline-flex sm:w-auto sm:flex-wrap dark:border-slate-700 dark:bg-slate-800"
          >
            {(
              [
                {
                  id: 'worksheet' as const,
                  label: `Lembar Kerja Opname (${wsStats.countedCount})`,
                  mobileLabel: `Lembar Kerja (${wsStats.countedCount})`,
                  icon: ClipboardCheck,
                },
                {
                  id: 'manual' as const,
                  label: 'Input Satuan & Impor Excel',
                  mobileLabel: 'Input Satuan',
                  icon: FileSpreadsheet,
                },
                {
                  id: 'history' as const,
                  label: `Riwayat & Berita Acara (${historyRows.length})`,
                  mobileLabel: `Riwayat (${historyRows.length})`,
                  icon: History,
                },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-cyan-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">{tab.mobileLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {wsStats.countedCount > 0 && (
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="hidden items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-cyan-800 sm:inline-flex"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Tinjau &amp; Posting Opname ({wsStats.countedCount})</span>
            </button>
          )}
        </div>
      </section>

      {/* TAB 1: WORKSHEET & BARCODE SCANNER */}
      {activeTab === 'worksheet' && (
        <>
          {/* Barcode Scanner & Worksheet Toolbar */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Barcode className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pemindai Barcode &amp; Kertas Kerja Batch
                </h3>
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-wrap">
                <div className="inline-flex min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs sm:flex-initial dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setScanMode('increment')}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:flex-initial sm:px-2.5 sm:py-1 sm:text-xs ${
                      scanMode === 'increment'
                        ? 'bg-cyan-700 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Hitung +1 / Scan
                  </button>
                  <button
                    type="button"
                    onClick={() => setScanMode('focus')}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:flex-initial sm:px-2.5 sm:py-1 sm:text-xs ${
                      scanMode === 'focus'
                        ? 'bg-cyan-700 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Fokus Input Baris
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void startCamera()}
                  title="Pindai Kamera (F2)"
                  aria-label="Pindai Kamera (F2)"
                  className="inline-flex h-[34px] w-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 text-xs font-bold text-white hover:bg-cyan-800 sm:h-auto sm:w-auto sm:px-3.5 sm:py-2"
                >
                  <Camera className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Pindai Kamera (F2)</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleBarcodeScan(barcodeInput, {source: 'hid'});
              }}
              className="mt-3 flex flex-row items-center gap-2"
            >
              <div className="relative min-w-0 flex-1">
                <Barcode className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-cyan-700" />
                <input
                  ref={barcodeInputRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    const now = Date.now();
                    if (now - wedgeTimerRef.current < 100) wedgeCountRef.current += 1;
                    else wedgeCountRef.current = 1;
                    wedgeTimerRef.current = now;
                    if (e.key === 'Tab' && wedgeCountRef.current >= 3 && barcodeInput.trim()) {
                      e.preventDefault();
                      void handleBarcodeScan(barcodeInput, {source: 'hid'});
                    }
                  }}
                  disabled={lookupBusy}
                  placeholder="Scan barcode produk / label QR batch FEFO (atau ketik kode produk + Enter) untuk hitung langsung ke tabel..."
                  className="w-full rounded-xl border border-cyan-300 bg-cyan-50/40 py-2 pr-3 pl-10 font-mono text-xs text-slate-900 outline-none focus:border-cyan-700 dark:border-cyan-900 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={!barcodeInput.trim() || lookupBusy}
                className="shrink-0 rounded-xl border border-cyan-700 px-3 py-2 text-xs font-bold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 disabled:opacity-40 sm:px-4 dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
              >
                <span className="sm:hidden">{lookupBusy ? '...' : 'Hitung'}</span>
                <span className="hidden sm:inline">{lookupBusy ? 'Mencari...' : 'Pindai / Hitung'}</span>
              </button>
            </form>

            {/* Filter & Bulk Actions */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={wsSearchInputRef}
                  type="search"
                  value={wsSearch}
                  onChange={(e) => {
                    setScannedProductFocus(null);
                    setWsSearch(e.target.value);
                  }}
                  placeholder="Cari nama obat, kode, barcode, no. batch, rak... (F3)"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <select
                aria-label="Filter Rak"
                value={wsRackFilter}
                onChange={(e) => {
                  setScannedProductFocus(null);
                  setWsRackFilter(e.target.value);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="all">Semua Rak</option>
                {rackOptions.map((rak) => (
                  <option key={rak} value={rak}>
                    Rak: {rak}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter Kategori"
                value={wsCategoryFilter}
                onChange={(e) => {
                  setScannedProductFocus(null);
                  setWsCategoryFilter(e.target.value);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="all">Semua Kategori</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter Status Hitung"
                value={wsStatusFilter}
                onChange={(e) => {
                  setScannedProductFocus(null);
                  setWsStatusFilter(e.target.value as WorksheetStatusFilter);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="all">Semua Status ({worksheetRowsBase.length})</option>
                <option value="uncounted">Belum Dihitung</option>
                <option value="counted">Sudah Dihitung ({wsStats.countedCount})</option>
                {!blindCount && (
                  <>
                    <option value="diff">Ada Selisih ({wsStats.diffCount})</option>
                    <option value="surplus">Lebih / Surplus ({wsStats.surplusCount})</option>
                    <option value="shortage">Kurang / Defisit ({wsStats.shortageCount})</option>
                    <option value="match">Cocok ({wsStats.matchCount})</option>
                  </>
                )}
              </select>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={showZeroBatches}
                  onChange={(e) => setShowZeroBatches(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-cyan-700"
                />
                <span>Tampilkan batch dengan stok sistem 0</span>
              </label>

              <div className="no-scrollbar flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap sm:gap-2">
                <button
                  type="button"
                  onClick={() => setAddBatchOpen(true)}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:h-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">Batch Baru</span>
                  <span className="hidden sm:inline">Tambah Batch Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() => void fillVisibleWithSystem()}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:h-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="sm:hidden">Isi Sistem</span>
                  <span className="hidden sm:inline">Isi Sisa Sesuai Sistem</span>
                </button>
                <button
                  type="button"
                  title="Ekspor CSV"
                  aria-label="Ekspor CSV"
                  onClick={() => {
                    exportRowsToCsv(
                      `kertas_kerja_opname_${opDate}.csv`,
                      [
                        'Kode',
                        'Nama Obat',
                        'Rak',
                        'No Batch',
                        'Expired',
                        ...(blindCount ? [] : ['Stok Sistem']),
                        'Stok Fisik',
                        ...(blindCount ? [] : ['Selisih Qty', 'Selisih Nilai Rp']),
                        'Alasan Selisih',
                        'Catatan',
                      ],
                      filteredWorksheetRows.map((r) => [
                        r.KodeProduk,
                        r.NamaProduk,
                        r.LokasiRak || '-',
                        r.NoBatch,
                        r.Expired || '-',
                        ...(blindCount ? [] : [r.QtySistem]),
                        r.hasCount ? r.qtyFisikNum : '',
                        ...(blindCount ? [] : [r.hasCount ? r.selisihQty : '', r.hasCount ? r.selisihRp : '']),
                        r.alasanSelisih || '-',
                        r.catatan || '',
                      ]),
                    );
                  }}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileDown className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Ekspor CSV</span>
                </button>
                <button
                  type="button"
                  title="Ekspor PDF"
                  aria-label="Ekspor PDF"
                  disabled={filteredWorksheetRows.length === 0}
                  onClick={() => {
                    const sourceRows = countedRows.length > 0 ? countedRows : filteredWorksheetRows;
                    const pdfRows: StockOpnameRecord[] = sourceRows.map((r) => {
                      const qPhys = r.hasCount ? r.qtyFisikNum : r.QtySistem;
                      const adj = qPhys - r.QtySistem;
                      return {
                        ID: r.key,
                        Tanggal: opDate,
                        NoOpname: `DRAFT-${opDate}`,
                        ProdukID: r.ProdukID,
                        KodeProduk: r.KodeProduk,
                        NamaProduk: r.NamaProduk,
                        LokasiRak: r.LokasiRak,
                        NoBatch: r.NoBatch,
                        Expired: r.Expired,
                        QtySistem: r.QtySistem,
                        QtyFisik: qPhys,
                        Penyesuaian: adj,
                        StatusSelisih: adj > 0 ? 'LEBIH' : adj < 0 ? 'KURANG' : 'SESUAI',
                        HargaBeli: r.HargaBeli,
                        NilaiSistem: r.nilaiSistem,
                        NilaiFisik: r.HargaBeli * qPhys,
                        HargaPenyesuaian: r.HargaBeli * adj,
                        AlasanSelisih: r.alasanSelisih || (r.hasCount ? 'Sesuai Fisik' : 'Belum dihitung'),
                        Catatan: r.catatan,
                        DibuatOleh: apotekApi.getUser()?.nama || apotekApi.getUser()?.username || '',
                      };
                    });
                    const filename = downloadOpnamePdf({
                      title:
                        countedRows.length > 0
                          ? 'Laporan Hasil Hitung Fisik Opname (Draf)'
                          : 'Kertas Kerja Stok Opname',
                      noOpname: `DRAFT-${opDate}`,
                      tanggal: opDate,
                      petugas: apotekApi.getUser()?.nama || apotekApi.getUser()?.username || '',
                      apotek: data?.apotek,
                      rows: pdfRows,
                      blindMode: blindCount,
                    });
                    showToast(`PDF "${filename}" berhasil diunduh.`);
                  }}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-cyan-700 bg-white text-xs font-semibold whitespace-nowrap text-cyan-800 hover:bg-cyan-50 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-cyan-500 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Ekspor PDF</span>
                </button>
                {(wsStats.countedCount > 0 || customBatches.length > 0) && (
                  <button
                    type="button"
                    title="Reset Hitungan"
                    aria-label="Reset Hitungan"
                    onClick={() => void resetAllCounts()}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-rose-200 bg-white text-xs font-semibold whitespace-nowrap text-rose-600 hover:bg-rose-50 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-rose-900 dark:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Reset Hitungan</span>
                  </button>
                )}
              </div>
            </div>

            {scannedProductFocus && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-300 bg-cyan-50/80 px-4 py-2.5 text-xs dark:border-cyan-800 dark:bg-cyan-950/40">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Barcode className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
                  <div className="min-w-0">
                    <div className="truncate font-bold text-cyan-950 dark:text-cyan-100">
                      Menampilkan Produk Hasil Pemindaian: {scannedProductFocus.NamaProduk}
                      {scannedProductFocus.KodeProduk ? ` (${scannedProductFocus.KodeProduk})` : ''}
                    </div>
                    <div className="font-mono text-[11px] text-cyan-800 dark:text-cyan-300">
                      Kode dipindai: {scannedProductFocus.scannedCode} · Batch fokus:{' '}
                      {scannedProductFocus.NoBatch} · {filteredWorksheetRows.length} batch ditampilkan (
                      {scannedProductFocus.time})
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {lastScannedKey && (
                    <button
                      type="button"
                      onClick={() => {
                        const el = qtyInputRefs.current[lastScannedKey];
                        el?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
                        el?.focus();
                        el?.select();
                      }}
                      className="rounded-lg border border-cyan-600 bg-white px-2.5 py-1 text-[11px] font-bold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-700 dark:bg-slate-900 dark:text-cyan-200"
                    >
                      Ubah Qty Fisik
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setScannedProductFocus(null);
                      barcodeInputRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-cyan-800"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Tampilkan Semua Produk</span>
                  </button>
                </div>
              </div>
            )}

            {/* Mobile Card List (< lg) */}
            <div className="mt-4 space-y-3 lg:hidden">
              {opInvLoading && allWorksheetRows.length === 0 ? (
                <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                  Memuat daftar batch stok sistem...
                </div>
              ) : wsPageSlice.length === 0 ? (
                <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                  Tidak ada batch obat pada filter ini.
                </div>
              ) : (
                wsPageSlice.map((row) => {
                  const isLatest = row.key === lastScannedKey;
                  return (
                    <div
                      key={row.key}
                      className={`rounded-xl border p-3.5 text-xs transition ${
                        isLatest
                          ? 'border-cyan-500 bg-cyan-50/40 dark:border-cyan-700 dark:bg-cyan-950/20'
                          : row.hasCount && !blindCount && row.selisihQty !== 0
                            ? 'border-amber-300 bg-amber-50/30 dark:border-amber-800 dark:bg-amber-950/15'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                              {row.NamaProduk}
                            </span>
                            {isLatest && (
                              <span className="rounded bg-cyan-700 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                Hasil Pindai
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {row.KodeProduk}
                            {row.LokasiRak ? ` · Rak ${row.LokasiRak}` : ''}
                            {row.LokasiDetail ? ` (${row.LokasiDetail})` : ''}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px]">
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {row.NoBatch}
                          </div>
                          <div className="text-slate-500">
                            {row.Expired ? `Exp ${formatDateID(row.Expired)}` : 'Tanpa exp'}
                          </div>
                        </div>
                      </div>

                      {!blindCount && (
                        <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                          <div>
                            <span className="text-[11px] text-slate-500">Stok Sistem: </span>
                            <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                              {formatNumberID(row.QtySistem)} {row.Satuan}
                            </strong>
                          </div>
                          {row.hasCount ? (
                            <div
                              className={`font-mono font-bold tabular-nums ${
                                row.selisihQty === 0
                                  ? 'text-emerald-600'
                                  : row.selisihQty > 0
                                    ? 'text-cyan-700 dark:text-cyan-400'
                                    : 'text-rose-600'
                              }`}
                            >
                              {row.selisihQty === 0
                                ? 'Cocok (0)'
                                : `${row.selisihQty > 0 ? `+${row.selisihQty}` : row.selisihQty} (${formatRupiah(row.selisihRp)})`}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Belum dihitung</span>
                          )}
                        </div>
                      )}

                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-slate-500">
                              Stok Fisik Riil
                            </span>
                            {!blindCount && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowDraft(row.key, {
                                    qtyFisik: String(row.QtySistem),
                                    alasanSelisih: row.alasanSelisih || 'Sesuai Fisik',
                                  })
                                }
                                className="text-[11px] font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                              >
                                Samakan ({row.QtySistem})
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateRowDraft(row.key, {
                                  qtyFisik: String(Math.max(0, (row.hasCount ? row.qtyFisikNum : 0) - 1)),
                                })
                              }
                              aria-label="Kurangi fisik"
                              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              ref={(el) => {
                                qtyInputRefs.current[row.key] = el;
                              }}
                              type="number"
                              min={0}
                              step="any"
                              value={row.qtyFisikStr}
                              placeholder="Isi qty..."
                              onChange={(e) =>
                                updateRowDraft(row.key, {qtyFisik: e.target.value})
                              }
                              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateRowDraft(row.key, {
                                  qtyFisik: String((row.hasCount ? row.qtyFisikNum : 0) + 1),
                                })
                              }
                              aria-label="Tambah fisik"
                              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <div className="mb-1 text-[11px] font-semibold text-slate-500">
                            Alasan Selisih &amp; Catatan
                          </div>
                          <div className="space-y-1.5">
                            <select
                              value={row.alasanSelisih}
                              onChange={(e) =>
                                updateRowDraft(row.key, {alasanSelisih: e.target.value})
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">Alasan selisih (opsional)...</option>
                              {OPNAME_DISCREPANCY_REASONS.map((reason) => (
                                <option key={reason} value={reason}>
                                  {reason}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={row.catatan}
                              onChange={(e) => updateRowDraft(row.key, {catatan: e.target.value})}
                              placeholder="Catatan pemeriksaan..."
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table (>= lg) */}
            <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 lg:block dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Obat / Alkes &amp; Rak</th>
                    <th className="px-3 py-2.5 font-semibold">No. Batch &amp; ED</th>
                    {!blindCount && (
                      <th className="px-3 py-2.5 text-right font-semibold">Stok Sistem</th>
                    )}
                    <th className="px-3 py-2.5 text-center font-semibold">Qty Fisik Riil</th>
                    {!blindCount && (
                      <th className="px-3 py-2.5 text-right font-semibold">Selisih (Qty &amp; Rp)</th>
                    )}
                    <th className="px-3 py-2.5 font-semibold">Alasan Selisih</th>
                    <th className="px-3 py-2.5 font-semibold">Catatan</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {opInvLoading && allWorksheetRows.length === 0 ? (
                    <tr>
                      <td colSpan={blindCount ? 6 : 8} className="py-10 text-center text-slate-500">
                        Memuat seluruh batch persediaan dari server...
                      </td>
                    </tr>
                  ) : wsPageSlice.length === 0 ? (
                    <tr>
                      <td colSpan={blindCount ? 6 : 8} className="py-10 text-center text-slate-500">
                        Tidak ada batch obat pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    wsPageSlice.map((row) => {
                      const isLatest = row.key === lastScannedKey;
                      return (
                        <tr
                          key={row.key}
                          className={
                            isLatest
                              ? 'bg-cyan-50/70 dark:bg-cyan-950/25'
                              : row.hasCount && !blindCount && row.selisihQty !== 0
                                ? 'bg-amber-50/40 dark:bg-amber-950/15'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }
                        >
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {row.NamaProduk}
                              </span>
                              {isLatest && (
                                <span className="rounded bg-cyan-700 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                  Hasil Pindai
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {row.KodeProduk}
                              {row.LokasiRak ? ` · Rak ${row.LokasiRak}` : ''}
                              {row.LokasiDetail ? ` (${row.LokasiDetail})` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {row.NoBatch}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.Expired ? `Exp ${formatDateID(row.Expired)}` : 'Tanpa exp'}
                            </div>
                          </td>
                          {!blindCount && (
                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                              <div>
                                {formatNumberID(row.QtySistem)} {row.Satuan}
                              </div>
                              <div className="text-[10px] font-normal text-slate-400">
                                @ {formatRupiah(row.HargaBeli)}
                              </div>
                            </td>
                          )}
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowDraft(row.key, {
                                    qtyFisik: String(
                                      Math.max(0, (row.hasCount ? row.qtyFisikNum : 0) - 1),
                                    ),
                                  })
                                }
                                aria-label={`Kurangi ${row.NamaProduk}`}
                                className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <input
                                ref={(el) => {
                                  qtyInputRefs.current[row.key] = el;
                                }}
                                type="number"
                                min={0}
                                step="any"
                                value={row.qtyFisikStr}
                                placeholder="-"
                                onChange={(e) =>
                                  updateRowDraft(row.key, {qtyFisik: e.target.value})
                                }
                                className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowDraft(row.key, {
                                    qtyFisik: String((row.hasCount ? row.qtyFisikNum : 0) + 1),
                                  })
                                }
                                aria-label={`Tambah ${row.NamaProduk}`}
                                className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                          {!blindCount && (
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {!row.hasCount ? (
                                <span className="text-slate-400">Belum dihitung</span>
                              ) : row.selisihQty === 0 ? (
                                <span className="font-bold text-emerald-600">Sesuai (0)</span>
                              ) : (
                                <div>
                                  <div
                                    className={`font-bold ${
                                      row.selisihQty > 0
                                        ? 'text-cyan-700 dark:text-cyan-400'
                                        : 'text-rose-600'
                                    }`}
                                  >
                                    {row.selisihQty > 0
                                      ? `+${formatNumberID(row.selisihQty)} Lebih`
                                      : `${formatNumberID(row.selisihQty)} Kurang`}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {row.selisihRp > 0 ? '+' : ''}
                                    {formatRupiah(row.selisihRp)}
                                  </div>
                                </div>
                              )}
                            </td>
                          )}
                          <td className="px-3 py-2">
                            <select
                              aria-label={`Alasan selisih ${row.NamaProduk}`}
                              value={row.alasanSelisih}
                              onChange={(e) =>
                                updateRowDraft(row.key, {alasanSelisih: e.target.value})
                              }
                              className="w-40 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">Pilih alasan...</option>
                              {OPNAME_DISCREPANCY_REASONS.map((reason) => (
                                <option key={reason} value={reason}>
                                  {reason}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={row.catatan}
                              onChange={(e) => updateRowDraft(row.key, {catatan: e.target.value})}
                              placeholder="Catatan..."
                              className="w-36 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {!blindCount && (
                                <button
                                  type="button"
                                  title="Samakan dengan stok sistem"
                                  onClick={() =>
                                    updateRowDraft(row.key, {
                                      qtyFisik: String(row.QtySistem),
                                      alasanSelisih: row.alasanSelisih || 'Sesuai Fisik',
                                    })
                                  }
                                  className="rounded-lg border border-slate-200 px-2 py-1 font-mono text-[11px] font-semibold text-cyan-700 hover:bg-cyan-50 dark:border-slate-700 dark:text-cyan-300 dark:hover:bg-cyan-950/30"
                                >
                                  =Sistem
                                </button>
                              )}
                              {row.hasCount && (
                                <button
                                  type="button"
                                  title="Kosongkan hitungan baris ini"
                                  onClick={() => updateRowDraft(row.key, {qtyFisik: ''})}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                                >
                                  <X className="h-3.5 w-3.5" />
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

            {/* Pagination Footer */}
            {filteredWorksheetRows.length > WORKSHEET_PAGE_SIZE && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Menampilkan {(safeWsPage - 1) * WORKSHEET_PAGE_SIZE + 1}–
                  {Math.min(safeWsPage * WORKSHEET_PAGE_SIZE, filteredWorksheetRows.length)} dari{' '}
                  {formatNumberID(filteredWorksheetRows.length)} batch
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeWsPage <= 1}
                    onClick={() => setWsPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40 dark:border-slate-700"
                  >
                    Sebelumnya
                  </button>
                  <span className="px-2 font-mono tabular-nums">
                    {safeWsPage} / {wsTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeWsPage >= wsTotalPages}
                    onClick={() => setWsPage((p) => Math.min(wsTotalPages, p + 1))}
                    className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40 dark:border-slate-700"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* TAB 2: MANUAL SINGLE INPUT & EXCEL IMPORT */}
      {activeTab === 'manual' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Input Opname Satuan &amp; Impor Kertas Kerja Excel
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Cocok untuk penyesuaian cepat satu batch atau opname massal secara offline menggunakan spreadsheet.
              </p>
            </div>
            <div className="flex flex-nowrap items-center gap-2 sm:flex-wrap">
              <button
                type="button"
                onClick={downloadActiveWorksheetExcel}
                title="Unduh Kertas Kerja Aktif"
                aria-label="Unduh Kertas Kerja Aktif"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-700 text-xs font-semibold text-cyan-700 hover:bg-cyan-50 sm:h-auto sm:w-auto sm:px-3 sm:py-2 dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/30"
              >
                <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Unduh Kertas Kerja Aktif</span>
              </button>
              <button
                type="button"
                onClick={downloadBlankTemplateExcel}
                title="Template Contoh"
                aria-label="Template Contoh"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:h-auto sm:w-auto sm:px-3 sm:py-2 dark:border-slate-700 dark:text-slate-200"
              >
                <LayoutTemplate className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Template Contoh</span>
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
                title="Impor File Excel"
                aria-label="Impor File Excel"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 sm:h-auto sm:w-auto sm:px-3 sm:py-2 dark:bg-slate-700"
              >
                <FileUp className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Impor File Excel</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={submitSingleOpname}
            className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Pilih Produk
              </label>
              <select
                required
                value={singleProdId}
                onChange={(e) => handleSingleProdChange(e.target.value)}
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
                value={singleBatch}
                onChange={(e) => setSingleBatch(e.target.value)}
                placeholder="Contoh: B2026A"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Kuantitas Fisik Riil
              </label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={singleQty}
                onChange={(e) => setSingleQty(e.target.value)}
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
                value={singleExpired}
                onChange={(e) => setSingleExpired(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Alasan Selisih
              </label>
              <select
                value={singleReason}
                onChange={(e) => setSingleReason(e.target.value)}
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
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Catatan Penyesuaian
              </label>
              <input
                type="text"
                value={singleNote}
                onChange={(e) => setSingleNote(e.target.value)}
                placeholder="Keterangan tambahan (opsional)"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            {selectedSingleProd && singleSystemCheck && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:col-span-2 lg:col-span-3 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {selectedSingleProd.NamaProduk}
                    </span>{' '}
                    <span className="font-mono text-slate-500">
                      ({selectedSingleProd.KodeProduk})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <span>
                      Stok Sistem:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {formatNumberID(singleSystemCheck.qty)}
                      </strong>
                    </span>
                    {singleSystemCheck.hasFisik && (
                      <span>
                        Selisih:{' '}
                        <strong
                          className={
                            singleSystemCheck.selisih === 0
                              ? 'text-emerald-600'
                              : singleSystemCheck.selisih > 0
                                ? 'text-cyan-700 dark:text-cyan-400'
                                : 'text-rose-600'
                          }
                        >
                          {singleSystemCheck.selisih === 0
                            ? 'Sesuai (0)'
                            : `${singleSystemCheck.selisih > 0 ? `+${singleSystemCheck.selisih}` : singleSystemCheck.selisih} · ${singleSystemCheck.selisihRp > 0 ? '+' : ''}${formatRupiah(singleSystemCheck.selisihRp)}`}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                {selectedSingleBatches.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Batch Terdaftar:
                    </span>
                    {selectedSingleBatches.map((b) => {
                      const active =
                        String(b.NoBatch || '').trim().toLowerCase() ===
                        singleBatch.trim().toLowerCase();
                      return (
                        <button
                          key={String(b.ID)}
                          type="button"
                          onClick={() => {
                            setSingleBatch(b.NoBatch || 'DEFAULT');
                            setSingleExpired(b.Expired ? String(b.Expired).slice(0, 10) : '');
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
                disabled={singleBusy}
                className="rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                {singleBusy ? 'Menyimpan...' : 'Simpan Opname Satuan'}
              </button>
            </div>
          </form>

          {importRows.length > 0 && (
            <div className="mt-6 rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 dark:border-cyan-900 dark:bg-cyan-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  Pratinjau Impor Excel ({importRows.length} baris)
                </h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setImportRows([])}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => void commitImportedExcel()}
                    className="rounded-lg bg-cyan-700 px-3.5 py-1 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                  >
                    {importBusy ? 'Memposting...' : 'Posting Semua ke Server'}
                  </button>
                </div>
              </div>
              <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Produk</th>
                      <th className="px-3 py-2 font-semibold">Batch</th>
                      <th className="px-3 py-2 text-right font-semibold">Sistem</th>
                      <th className="px-3 py-2 text-right font-semibold">Fisik</th>
                      <th className="px-3 py-2 text-right font-semibold">Selisih</th>
                      <th className="px-3 py-2 font-semibold">Alasan</th>
                      <th className="px-3 py-2 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importRows.map((row, idx) => {
                      const sys = getBatchSystemStock(row.ProdukID, row.NoBatch).qty;
                      const diff = row.QtyFisik - sys;
                      return (
                        <tr key={`${row.ProdukID}-${row.NoBatch}-${idx}`}>
                          <td className="px-3 py-1.5 font-medium">{row.NamaProduk}</td>
                          <td className="px-3 py-1.5 font-mono">{row.NoBatch}</td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums">{sys}</td>
                          <td className="px-3 py-1.5 text-right font-mono font-bold tabular-nums">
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
                          <td className="px-3 py-1.5 text-slate-600 dark:text-slate-300">
                            {row.AlasanSelisih || '-'}
                          </td>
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
      )}

      {/* TAB 3: DISCREPANCY LEDGER & BERITA ACARA */}
      {activeTab === 'history' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Riwayat &amp; Pencatatan Selisih Opname
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Rekap dokumen sesi opname dan rincian selisih kuantitas maupun valuasi HPP.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setHistViewMode('sessions')}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    histViewMode === 'sessions'
                      ? 'bg-slate-900 text-white dark:bg-cyan-700'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Per Dokumen ({groupedSessions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistViewMode('rows')}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    histViewMode === 'rows'
                      ? 'bg-slate-900 text-white dark:bg-cyan-700'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Rincian Baris ({filteredHistoryRows.length})
                </button>
              </div>
              <div className="flex flex-nowrap items-center gap-2 sm:contents">
                <button
                  type="button"
                  disabled={filteredHistoryRows.length === 0}
                  onClick={() => {
                    exportRowsToCsv(
                      `riwayat_selisih_opname_${todayInputDate()}.csv`,
                      [
                        'Tanggal',
                        'No Opname',
                        'Kode Produk',
                        'Nama Produk',
                        'Rak',
                        'No Batch',
                        'Expired',
                        'Stok Sistem',
                        'Stok Fisik',
                        'Selisih Qty',
                        'Status Selisih',
                        'Harga Beli HPP',
                        'Selisih Nilai Rp',
                        'Alasan Selisih',
                        'Catatan',
                        'Petugas',
                      ],
                      filteredHistoryRows.map((r) => [
                        formatDateID(r.Tanggal),
                        r.NoOpname || '-',
                        r.KodeProduk || '-',
                        r.NamaProduk || String(r.ProdukID),
                        r.LokasiRak || '-',
                        r.NoBatch || '-',
                        r.Expired ? formatDateID(r.Expired) : '-',
                        Number(r.QtySistem || 0),
                        Number(r.QtyFisik || 0),
                        Number(r.Penyesuaian || 0),
                        r.StatusSelisih || '-',
                        Number(r.HargaBeli || 0),
                        Number(r.HargaPenyesuaian || 0),
                        r.AlasanSelisih || '-',
                        r.Catatan || '-',
                        r.DibuatOleh || '-',
                      ]),
                    );
                  }}
                  title="Ekspor CSV"
                  aria-label="Ekspor CSV"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileDown className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Ekspor CSV</span>
                </button>
                <button
                  type="button"
                  disabled={filteredHistoryRows.length === 0}
                  onClick={() => {
                    const periodCode =
                      histFrom || histTo
                        ? `PERIODE_${histFrom || 'AWAL'}_sd_${histTo || 'AKHIR'}`
                        : 'REKAP_OPNAME';
                    const filename = downloadOpnamePdf({
                      title: 'Laporan Hasil Opname Fisik Stok',
                      noOpname: periodCode,
                      tanggal: histTo || todayInputDate(),
                      petugas: apotekApi.getUser()?.nama || apotekApi.getUser()?.username || '',
                      apotek: data?.apotek,
                      rows: filteredHistoryRows,
                    });
                    showToast(`PDF "${filename}" berhasil diunduh.`);
                  }}
                  title="Unduh PDF"
                  aria-label="Unduh PDF"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-700 bg-white text-xs font-semibold whitespace-nowrap text-cyan-800 hover:bg-cyan-50 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-cyan-500 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
                >
                  <FileText className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Unduh PDF</span>
                </button>
                <button
                  type="button"
                  disabled={filteredHistoryRows.length === 0}
                  onClick={async () => {
                    const periodCode =
                      histFrom || histTo
                        ? `PERIODE_${histFrom || 'AWAL'}_sd_${histTo || 'AKHIR'}`
                        : 'REKAP_OPNAME';
                    const res = await shareOpnamePdf({
                      title: 'Laporan Hasil Opname Fisik Stok',
                      noOpname: periodCode,
                      tanggal: histTo || todayInputDate(),
                      petugas: apotekApi.getUser()?.nama || apotekApi.getUser()?.username || '',
                      apotek: data?.apotek,
                      rows: filteredHistoryRows,
                    });
                    showToast(res.message, res.mode === 'shared' ? 'success' : 'info');
                  }}
                  title="Bagikan PDF"
                  aria-label="Bagikan PDF"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Share2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Bagikan PDF</span>
                </button>
                <button
                  type="button"
                  disabled={filteredHistoryRows.length === 0}
                  onClick={() =>
                    setBeritaAcaraPayload({
                      title: 'Berita Acara Rekap Selisih Stok Opname',
                      noOpname:
                        histFrom || histTo
                          ? `PERIODE ${histFrom || '...'} s/d ${histTo || '...'}`
                          : 'REKAP TERFILTER',
                      tanggal: histTo || todayInputDate(),
                      petugas: apotekApi.getUser()?.nama || apotekApi.getUser()?.username || '',
                      rows: filteredHistoryRows,
                    })
                  }
                  title="Pratinjau / Cetak"
                  aria-label="Pratinjau / Cetak"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-40 sm:h-auto sm:w-auto sm:px-3.5 sm:py-1.5"
                >
                  <Printer className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Pratinjau / Cetak</span>
                </button>
              </div>
            </div>
          </div>

          {/* History Filters */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <input
              type="search"
              value={histSearch}
              onChange={(e) => setHistSearch(e.target.value)}
              placeholder="Cari No. Opname, produk, batch..."
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs lg:col-span-2 dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="date"
              aria-label="Tanggal mulai riwayat"
              value={histFrom}
              max={histTo || undefined}
              onChange={(e) => setHistFrom(e.target.value)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="date"
              aria-label="Tanggal akhir riwayat"
              value={histTo}
              min={histFrom || undefined}
              onChange={(e) => setHistTo(e.target.value)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <select
              aria-label="Filter status selisih"
              value={histStatus}
              onChange={(e) => setHistStatus(e.target.value as HistoryStatusFilter)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="all">Semua Status</option>
              <option value="diff">Semua Ada Selisih</option>
              <option value="LEBIH">Lebih (+)</option>
              <option value="KURANG">Kurang (-)</option>
              <option value="SESUAI">Sesuai (0)</option>
            </select>
            <select
              aria-label="Filter alasan selisih"
              value={histReason}
              onChange={(e) => setHistReason(e.target.value)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="all">Semua Alasan</option>
              {historyReasonOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {/* Filtered Summary Strip */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50">
              <div className="text-[11px] text-slate-500">Baris Terfilter</div>
              <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {formatNumberID(historySummary.totalRows)} ({historySummary.diffRows} selisih)
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                Total Selisih Lebih (+)
              </div>
              <div className="font-mono font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                +{formatNumberID(historySummary.surplusQty)} · +{formatRupiah(historySummary.surplusRp)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs dark:border-rose-900/60 dark:bg-rose-950/20">
              <div className="text-[11px] text-rose-700 dark:text-rose-400">
                Total Selisih Kurang (-)
              </div>
              <div className="font-mono font-bold tabular-nums text-rose-800 dark:text-rose-300">
                -{formatNumberID(historySummary.shortageQty)} · {formatRupiah(historySummary.shortageRp)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50">
              <div className="text-[11px] text-slate-500">Selisih Netto (Rp)</div>
              <div
                className={`font-mono font-bold tabular-nums ${
                  historySummary.netRp > 0
                    ? 'text-emerald-600'
                    : historySummary.netRp < 0
                      ? 'text-rose-600'
                      : 'text-slate-900 dark:text-white'
                }`}
              >
                {historySummary.netRp > 0 ? '+' : ''}
                {formatRupiah(historySummary.netRp)}
              </div>
            </div>
          </div>

          {historyLoading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Memuat riwayat opname dan catatan selisih...
            </div>
          ) : histViewMode === 'sessions' ? (
            <>
              {/* Mobile cards with row action menu */}
              <div className="mt-4 space-y-2.5 md:hidden">
                {groupedSessions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                    Belum ada dokumen opname pada filter ini.
                  </div>
                ) : (
                  groupedSessions.map((grp) => (
                    <div
                      key={`m-op-${grp.sessionKey}`}
                      onClick={() => setActionSession(grp)}
                      className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 text-xs active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono font-bold text-slate-900 dark:text-white">
                            {grp.noOpname}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{formatDateID(grp.tanggal)}</span> · {grp.petugas}
                          </div>
                        </div>
                        <TableRowActionButton
                          label={`Aksi dokumen ${grp.noOpname}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionSession(grp);
                          }}
                        />
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-2 text-[11px] tabular-nums dark:border-slate-700/70">
                        <div>
                          <div className="text-[10px] text-slate-500">Batch Diperiksa</div>
                          <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {grp.rows.length} baris
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-500">Selisih Netto</div>
                          <div
                            className={`font-mono font-bold ${
                              grp.diffRp > 0
                                ? 'text-emerald-600'
                                : grp.diffRp < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {grp.diffRp > 0 ? '+' : ''}
                            {formatRupiah(grp.diffRp)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop table */}
              <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">No. Opname &amp; Tanggal</th>
                      <th className="px-3 py-2.5 font-semibold">Petugas</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Batch Diperiksa</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Nilai Sistem</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Nilai Fisik</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Selisih Netto</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Berita Acara</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {groupedSessions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Belum ada dokumen opname pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      groupedSessions.map((grp) => (
                        <tr key={grp.sessionKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-bold text-slate-900 dark:text-white">
                              {grp.noOpname}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {formatDateID(grp.tanggal)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                            {grp.petugas}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="font-semibold">{grp.rows.length} baris</div>
                            <div className="text-[10px] text-slate-500">
                              Cocok {grp.matchCount} · +{grp.surplusCount} · -{grp.shortageCount}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatRupiah(grp.sysRp)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                            {formatRupiah(grp.physRp)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums ${
                              grp.diffRp > 0
                                ? 'text-emerald-600'
                                : grp.diffRp < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {grp.diffRp > 0 ? '+' : ''}
                            {formatRupiah(grp.diffRp)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const filename = downloadOpnamePdf({
                                    title: `Berita Acara Stok Opname · ${grp.noOpname}`,
                                    noOpname: grp.noOpname,
                                    tanggal: grp.tanggal,
                                    petugas: grp.petugas,
                                    apotek: data?.apotek,
                                    rows: grp.rows,
                                  });
                                  showToast(`PDF "${filename}" berhasil diunduh.`);
                                }}
                                title="Unduh langsung laporan opname sebagai file PDF"
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                <FileText className="h-3 w-3" />
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setBeritaAcaraPayload({
                                    title: `Berita Acara Stok Opname · ${grp.noOpname}`,
                                    noOpname: grp.noOpname,
                                    tanggal: grp.tanggal,
                                    petugas: grp.petugas,
                                    rows: grp.rows,
                                  })
                                }
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-700 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
                              >
                                <FileText className="h-3 w-3" />
                                <span>Berita Acara</span>
                              </button>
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
            <>
              {/* Mobile cards with row detail sheet */}
              <div className="mt-4 space-y-2 md:hidden">
                {filteredHistoryRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                    Tidak ada catatan opname pada filter ini.
                  </div>
                ) : (
                  filteredHistoryRows.slice(0, 200).map((r, i) => {
                    const adj = Number(r.Penyesuaian || 0);
                    const valAdj = Number(r.HargaPenyesuaian || 0);
                    return (
                      <div
                        key={`m-opr-${String(r.ID || i)}`}
                        onClick={() => setActionHistoryRow(r)}
                        className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 text-xs active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-bold text-slate-900 dark:text-white">
                              {String(r.NamaProduk || r.ProdukID || '-')}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                              {formatDateID(r.Tanggal)} · Batch {String(r.NoBatch || '-')}
                            </div>
                          </div>
                          <TableRowActionButton
                            label={`Detail ${String(r.NamaProduk || r.ProdukID || 'baris opname')}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActionHistoryRow(r);
                            }}
                          />
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2 font-mono text-[11px] tabular-nums dark:border-slate-700/70">
                          <span className="text-slate-600 dark:text-slate-300">
                            Sis {formatNumberID(r.QtySistem)} · Fis {formatNumberID(r.QtyFisik)}
                          </span>
                          <span
                            className={`font-bold ${
                              adj > 0
                                ? 'text-emerald-600'
                                : adj < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {adj > 0 ? `+${formatNumberID(adj)}` : formatNumberID(adj)} ({valAdj > 0 ? '+' : ''}
                            {formatRupiah(valAdj)})
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="mt-4 hidden max-h-[30rem] overflow-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Tanggal / No. Opname</th>
                    <th className="px-3 py-2 font-semibold">Produk &amp; Rak</th>
                    <th className="px-3 py-2 font-semibold">Batch</th>
                    <th className="px-3 py-2 text-right font-semibold">Sistem</th>
                    <th className="px-3 py-2 text-right font-semibold">Fisik</th>
                    <th className="px-3 py-2 text-right font-semibold">Selisih Qty</th>
                    <th className="px-3 py-2 text-right font-semibold">Selisih Rp</th>
                    <th className="px-3 py-2 font-semibold">Alasan &amp; Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHistoryRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        Tidak ada catatan opname pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredHistoryRows.slice(0, 200).map((r, i) => {
                      const adj = Number(r.Penyesuaian || 0);
                      const valAdj = Number(r.HargaPenyesuaian || 0);
                      return (
                        <tr key={String(r.ID || i)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2 font-mono">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {formatDateID(r.Tanggal)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {r.NoOpname || '-'} · {r.DibuatOleh || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {String(r.NamaProduk || r.ProdukID || '-')}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {r.KodeProduk || '-'}
                              {r.LokasiRak ? ` · Rak ${r.LokasiRak}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono">
                            <div>{String(r.NoBatch || '-')}</div>
                            {r.Expired && (
                              <div className="text-[10px] text-slate-400">
                                Exp {formatDateID(r.Expired)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatNumberID(r.QtySistem)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                            {formatNumberID(r.QtyFisik)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                              adj > 0
                                ? 'text-emerald-600'
                                : adj < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {adj > 0 ? `+${formatNumberID(adj)}` : formatNumberID(adj)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums ${
                              valAdj > 0
                                ? 'text-emerald-600'
                                : valAdj < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {valAdj > 0 ? '+' : ''}
                            {formatRupiah(valAdj)}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {r.AlasanSelisih || '-'}
                            </div>
                            {r.Catatan && (
                              <div className="text-[11px] text-slate-500">{r.Catatan}</div>
                            )}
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
        </section>
      )}

      {/* PRE-COMMIT DISCREPANCY REVIEW MODAL */}
      <AnimatedSheet open={reviewOpen}>
        {(anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi dan Ringkasan Selisih Opname"
        >
          <div className={`${anim.panelClass} flex max-h-[96dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}>
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ringkasan Perbandingan Sistem &amp; Posting Stok Opname
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tanggal opname {formatDateID(opDate)} · {wsStats.countedCount} batch dihitung ·{' '}
                  {wsStats.diffCount} batch memiliki selisih
                </p>
              </div>
              <button
                type="button"
                disabled={postingBatch}
                onClick={() => setReviewOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="text-[11px] text-slate-500">Total Dihitung</div>
                  <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {wsStats.countedCount} batch
                  </div>
                  <div className="text-[10px] text-slate-500">Cocok: {wsStats.matchCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="text-[11px] text-slate-500">Nilai Sistem (HPP)</div>
                  <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatRupiah(wsStats.totalSysRp)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="text-[11px] text-slate-500">Nilai Fisik (HPP)</div>
                  <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatRupiah(wsStats.totalPhysRp)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="text-[11px] text-slate-500">Selisih Netto (Rp)</div>
                  <div
                    className={`font-mono text-base font-bold tabular-nums ${
                      wsStats.netDiffRp > 0
                        ? 'text-emerald-600'
                        : wsStats.netDiffRp < 0
                          ? 'text-rose-600'
                          : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {wsStats.netDiffRp > 0 ? '+' : ''}
                    {formatRupiah(wsStats.netDiffRp)}
                  </div>
                </div>
              </div>

              {discrepancyRows.length === 0 ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                  Seluruh {wsStats.countedCount} batch yang dihitung cocok 100% dengan stok sistem (tidak ada selisih). Tetap posting untuk mencatat Berita Acara audit fisik?
                </div>
              ) : (
                <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Produk &amp; Batch</th>
                        <th className="px-3 py-2 text-right font-semibold">Sistem</th>
                        <th className="px-3 py-2 text-right font-semibold">Fisik</th>
                        <th className="px-3 py-2 text-right font-semibold">Selisih</th>
                        <th className="px-3 py-2 text-right font-semibold">Selisih Rp</th>
                        <th className="px-3 py-2 font-semibold">Alasan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {discrepancyRows.map((r) => (
                        <tr key={r.key}>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {r.NamaProduk}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {r.NoBatch}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatNumberID(r.QtySistem)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                            {formatNumberID(r.qtyFisikNum)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                              r.selisihQty > 0 ? 'text-cyan-700' : 'text-rose-600'
                            }`}
                          >
                            {r.selisihQty > 0 ? `+${r.selisihQty}` : r.selisihQty}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums ${
                              r.selisihRp > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {r.selisihRp > 0 ? '+' : ''}
                            {formatRupiah(r.selisihRp)}
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                            {r.alasanSelisih || 'Penyesuaian Opname'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {postingProgress && (
                <div className="rounded-xl bg-cyan-50 px-3.5 py-2.5 text-xs font-semibold text-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-300">
                  {postingProgress}
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:justify-end sm:px-5 sm:py-3.5 dark:border-slate-800">
              <button
                type="button"
                disabled={postingBatch}
                onClick={() => setReviewOpen(false)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-300"
              >
                Kembali Periksa
              </button>
              <button
                type="button"
                disabled={postingBatch}
                onClick={() => void commitWorksheetOpname()}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:flex-none sm:px-5"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {postingBatch
                    ? 'Memposting...'
                    : `Posting ${wsStats.countedCount} Batch`}
                </span>
              </button>
            </div>
          </div>
        </div>
        )}
      </AnimatedSheet>

      {/* ADD NEW BATCH MODAL */}
      <AnimatedSheet open={addBatchOpen}>
        {(anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          role="dialog"
          aria-modal="true"
          aria-label="Tambah Batch Fisik Baru ke Kertas Kerja"
        >
          <div className={`${anim.panelClass} max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Tambah Batch Fisik Baru
              </h3>
              <button
                type="button"
                onClick={() => setAddBatchOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddCustomBatch} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Produk
                </label>
                <select
                  required
                  value={addBatchProdId}
                  onChange={(e) => setAddBatchProdId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Pilih produk...</option>
                  {(data?.master?.produk || []).map((p) => (
                    <option key={String(p.ID)} value={String(p.ID)}>
                      {p.KodeProduk} — {p.NamaProduk}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nomor Batch
                  </label>
                  <input
                    type="text"
                    required
                    value={addBatchNo}
                    onChange={(e) => setAddBatchNo(e.target.value)}
                    placeholder="Contoh: B2027X"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Qty Fisik
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={addBatchQty}
                    onChange={(e) => setAddBatchQty(e.target.value)}
                    placeholder="0"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tanggal Kedaluwarsa
                </label>
                <input
                  type="date"
                  value={addBatchExp}
                  onChange={(e) => setAddBatchExp(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Catatan
                </label>
                <input
                  type="text"
                  value={addBatchNote}
                  onChange={(e) => setAddBatchNote(e.target.value)}
                  placeholder="Batch ditemukan di rak..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex gap-2 pt-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setAddBatchOpen(false)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0 sm:flex-none"
                >
                  <span className="sm:hidden">Tambahkan</span>
                  <span className="hidden sm:inline">Tambahkan ke Kertas Kerja</span>
                </button>
              </div>
            </form>
          </div>
        </div>
        )}
      </AnimatedSheet>

      {/* CAMERA BARCODE SCANNER MODAL */}
      <AnimatedSheet open={cameraOpen}>
        {(anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          role="dialog"
          aria-modal="true"
          aria-label="Pemindai Barcode Stok Opname"
        >
          <div className={`${anim.panelClass} flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-h-[92dvh] sm:max-w-xl sm:rounded-2xl md:max-w-2xl lg:max-w-lg dark:border-slate-800 dark:bg-slate-900`}>
            {/* Drag handle for smartphone bottom sheet */}
            <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                  <Camera className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    <span className="truncate">Pemindai Opname Kamera</span>
                    {scannerEngine && !cameraError && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {scannerEngine === 'native' ? 'Native' : 'WASM'}
                      </span>
                    )}
                  </h3>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {wsStats.countedCount} batch dihitung · {blindCount ? 'Mode hitung buta' : `${wsStats.diffCount} selisih`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={stopCamera}
                aria-label="Tutup pemindai kamera"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 sm:h-9 sm:w-9 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5 sm:h-4 sm:w-4" />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:space-y-3.5 sm:p-5">
              {/* Manual barcode input */}
              <form onSubmit={(e) => void handleModalManualSubmit(e)} className="flex items-stretch gap-2">
                <div className="relative min-w-0 flex-1">
                  <input
                    type="text"
                    inputMode="text"
                    enterKeyHint="search"
                    autoComplete="off"
                    value={modalBarcodeInput}
                    onChange={(e) => setModalBarcodeInput(e.target.value)}
                    placeholder="Ketik barcode atau kode produk manual..."
                    aria-label="Input barcode opname manual"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 pr-9 font-mono text-base text-slate-900 outline-none focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/15 sm:min-h-[40px] sm:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  {modalBarcodeInput && (
                    <button
                      type="button"
                      onClick={() => setModalBarcodeInput('')}
                      aria-label="Bersihkan barcode"
                      className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={!modalBarcodeInput.trim() || lookupBusy}
                  className="min-h-[44px] shrink-0 rounded-xl bg-cyan-700 px-4 text-sm font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-[40px] sm:text-xs"
                >
                  {lookupBusy ? 'Cari...' : 'Scan'}
                </button>
              </form>

              {/* Camera viewport with floating bottom corner capsules */}
              {cameraError ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <p className="text-sm font-bold sm:text-xs">Kamera tidak dapat dibuka</p>
                      <p className="text-xs leading-relaxed opacity-90 sm:text-[11px]">{cameraError}</p>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => void startCamera({deviceId: selectedCameraId || undefined, keepHistory: true})}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-amber-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-900 sm:min-h-[38px] sm:w-auto dark:bg-amber-600 dark:hover:bg-amber-500"
                        >
                          <RefreshCw className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                          <span>Coba Buka Kamera</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-2xl bg-slate-950">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="aspect-[4/3] w-full object-cover sm:aspect-video"
                  />

                  {/* Centered scan reticle with vertical clearance away from top/bottom overlays */}
                  <div className="pointer-events-none absolute inset-x-0 top-10 bottom-12 flex items-center justify-center px-5 sm:top-11 sm:bottom-13">
                    <div className="h-full max-h-28 w-full max-w-[90%] rounded-xl border-2 border-cyan-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.32)] sm:max-h-24 sm:max-w-[82%]" />
                  </div>

                  {/* Top-left live status badge */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        scanPaused ? 'bg-amber-400' : 'animate-pulse bg-emerald-400'
                      }`}
                    />
                    <span>
                      {!detectorSupported
                        ? 'Kamera Aktif'
                        : scanPaused
                          ? 'Dijeda'
                          : multiScan
                            ? 'Siap Multi-Scan'
                            : 'Siap Pindai'}
                    </span>
                  </div>

                  {/* Top-right scanned counter */}
                  {cameraHistory.length > 0 && (
                    <div className="absolute top-2.5 right-2.5 rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-1 font-mono text-[11px] font-bold text-cyan-300 tabular-nums backdrop-blur-md">
                      {cameraHistory.filter((h) => h.ok).length} terpindai
                    </div>
                  )}

                  {/* Bottom-left floating Zoom Lensa capsule */}
                  <button
                    type="button"
                    disabled={!canAdjustZoom}
                    onClick={handleCycleZoom}
                    aria-label={
                      canAdjustZoom
                        ? `Ubah zoom lensa kamera, saat ini ${zoomValue.toFixed(1)}x`
                        : `Zoom lensa ${zoomValue.toFixed(1)}x`
                    }
                    title={
                      canAdjustZoom
                        ? 'Ketuk untuk mengubah pembesaran lensa'
                        : 'Zoom lensa tidak didukung perangkat ini'
                    }
                    className="absolute bottom-2.5 left-2.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/70 px-3 py-1.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-slate-950/85 active:scale-95 disabled:cursor-default disabled:opacity-75"
                  >
                    <ZoomIn className="h-3.5 w-3.5 shrink-0 text-white" />
                    <span className="font-mono text-xs font-bold text-white tabular-nums">
                      {(zoomValue || 1).toFixed(1)}x
                    </span>
                  </button>

                  {/* Bottom-right floating Switch Camera capsule */}
                  <button
                    type="button"
                    disabled={!canSwitchCamera}
                    onClick={handleSwitchCamera}
                    aria-label={
                      canSwitchCamera
                        ? `Ganti kamera, saat ini ${activeCameraLabel}`
                        : activeCameraLabel
                    }
                    title={
                      canSwitchCamera
                        ? 'Ketuk untuk berpindah kamera depan/belakang'
                        : activeCameraLabel
                    }
                    className="absolute right-2.5 bottom-2.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/70 px-3 py-1.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-slate-950/85 active:scale-95 disabled:cursor-default disabled:opacity-75"
                  >
                    <SwitchCamera className="h-3.5 w-3.5 shrink-0 text-white" />
                    <span className="whitespace-nowrap text-xs font-semibold text-white">
                      {activeCameraLabel}
                    </span>
                  </button>
                </div>
              )}

              {/* Single-row control buttons: Jeda, Flash, Scan Ulang (tanpa Scan Foto) */}
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  disabled={Boolean(cameraError) || !detectorSupported}
                  onClick={() => setScanPaused((p) => !p)}
                  className="inline-flex min-h-[50px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-45 sm:min-h-[42px] sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {scanPaused ? (
                    <Play className="h-4 w-4 shrink-0" />
                  ) : (
                    <Pause className="h-4 w-4 shrink-0" />
                  )}
                  <span className="truncate whitespace-nowrap">
                    {scanPaused ? 'Lanjut' : 'Jeda'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(cameraError) || !torchSupported}
                  onClick={() => void toggleTorch()}
                  title={
                    torchSupported
                      ? torchOn
                        ? 'Matikan lampu flash'
                        : 'Nyalakan lampu flash'
                      : 'Flash tidak tersedia pada kamera ini'
                  }
                  className={`inline-flex min-h-[50px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.98] disabled:opacity-45 sm:min-h-[42px] sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                    torchOn
                      ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Zap className="h-4 w-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">
                    {torchOn ? 'Flash On' : 'Flash'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    lastCamReadRef.current = {code: '', at: 0};
                    showToast('Jeda duplikat direset, siap pindai ulang item yang sama.', 'info');
                  }}
                  className="inline-flex min-h-[50px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] sm:min-h-[42px] sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-4 w-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">Scan Ulang</span>
                </button>
              </div>

              {/* Multi-Scan toggle */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Repeat className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
                    <span>Mode Multi-Scan</span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {multiScan
                      ? 'Aktif — tetap memindai beruntun ke kertas kerja.'
                      : 'Nonaktif — layar tertutup setelah 1 barcode terbaca.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={multiScan}
                  onClick={() => setMultiScan((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                    multiScan ? 'bg-cyan-700' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      multiScan ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Last scan feedback */}
              {cameraFeedback && (
                <div
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                    cameraFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                      : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                  }`}
                >
                  {cameraFeedback.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-bold">
                      {cameraFeedback.ok
                        ? `${cameraFeedback.name} (${cameraFeedback.batch})`
                        : `Barcode: ${cameraFeedback.code}`}
                    </div>
                    <div className="font-mono text-[11px] opacity-90">
                      {cameraFeedback.message}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-mono text-[10px] opacity-75">{cameraFeedback.time}</span>
                    {cameraFeedback.ok && (
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="rounded-lg bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-800"
                      >
                        Lihat Produk di Tabel
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Scan history */}
              {cameraHistory.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                    Riwayat Scan Kamera ({cameraHistory.length})
                  </div>
                  <div className="max-h-36 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                    {cameraHistory.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                            {item.ok ? item.name : `Tidak ditemukan: ${item.code}`}
                          </div>
                          <div className="truncate font-mono text-[10px] text-slate-500">
                            {item.ok
                              ? blindCount
                                ? `${item.batch} · Terhitung ${item.qtyFisik}`
                                : `${item.batch} · Sis ${item.qtySistem} · Fis ${item.qtyFisik}`
                              : item.message}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 font-mono text-[10px] font-bold ${
                            item.ok ? 'text-emerald-600' : 'text-amber-600'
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

            {/* Sticky footer with safe-area padding */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="hidden text-[11px] text-slate-500 lg:block dark:text-slate-400">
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
                onClick={stopCamera}
                className="min-h-[44px] w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 sm:min-h-[40px] sm:w-auto sm:text-xs dark:bg-cyan-700 dark:hover:bg-cyan-800"
              >
                Selesai &amp; Tutup
              </button>
            </div>
          </div>
        </div>
        )}
      </AnimatedSheet>

      {/* MOBILE STICKY ONE-HANDED ACTION DOCK */}
      {activeTab === 'worksheet' && (
        <div className="no-print fixed right-3 bottom-[68px] left-3 z-20 flex items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-lg backdrop-blur-md sm:hidden dark:border-slate-700 dark:bg-slate-900/95">
          <button
            type="button"
            onClick={() => void startCamera()}
            title="Pindai Kamera (F2)"
            aria-label="Pindai Kamera (F2)"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-700 bg-cyan-50 px-3 text-xs font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-200"
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span>Kamera</span>
          </button>
          {wsStats.countedCount > 0 ? (
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-3 text-xs font-bold text-white shadow-xs hover:bg-cyan-800"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="truncate">Tinjau &amp; Posting ({wsStats.countedCount})</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                barcodeInputRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
                barcodeInputRef.current?.focus();
              }}
              className="inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-cyan-700 dark:hover:bg-cyan-800"
            >
              <Barcode className="h-4 w-4 shrink-0" />
              <span className="truncate">Fokus Input Barcode</span>
            </button>
          )}
        </div>
      )}

      {/* MOBILE TABLE ROW ACTION BOTTOM SHEETS */}
      <TableRowActionSheet
        data={actionSession}
        onClose={() => setActionSession(null)}
        eyebrow="Dokumen Stok Opname"
        title={(grp) => <span className="font-mono">{grp.noOpname}</span>}
        subtitle={(grp) => `${formatDateID(grp.tanggal)} · Petugas: ${grp.petugas}`}
        metrics={(grp) => [
          {
            label: 'Batch Diperiksa',
            value: `${grp.rows.length} baris (=${grp.matchCount} +${grp.surplusCount} -${grp.shortageCount})`,
            mono: true,
          },
          {
            label: 'Selisih Netto',
            value: `${grp.diffRp > 0 ? '+' : ''}${formatRupiah(grp.diffRp)}`,
            align: 'right',
            mono: true,
            toneClass:
              grp.diffRp > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : grp.diffRp < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-600 dark:text-slate-300',
          },
          {label: 'Nilai Sistem', value: formatRupiah(grp.sysRp), mono: true},
          {label: 'Nilai Fisik', value: formatRupiah(grp.physRp), align: 'right', mono: true},
        ]}
        actions={(grp) => [
          {
            key: 'berita-acara',
            label: 'Lihat & Cetak Berita Acara',
            icon: <FileText className="h-4 w-4" />,
            variant: 'primary',
            onClick: () => {
              setActionSession(null);
              setBeritaAcaraPayload({
                title: `Berita Acara Stok Opname · ${grp.noOpname}`,
                noOpname: grp.noOpname,
                tanggal: grp.tanggal,
                petugas: grp.petugas,
                rows: grp.rows,
              });
            },
          },
          {
            key: 'download-pdf',
            label: 'Unduh PDF Opname',
            icon: <Download className="h-4 w-4" />,
            variant: 'secondary',
            onClick: () => {
              setActionSession(null);
              const filename = downloadOpnamePdf({
                title: `Berita Acara Stok Opname · ${grp.noOpname}`,
                noOpname: grp.noOpname,
                tanggal: grp.tanggal,
                petugas: grp.petugas,
                apotek: data?.apotek,
                rows: grp.rows,
              });
              showToast(`PDF "${filename}" berhasil diunduh.`);
            },
          },
        ]}
      />

      <TableRowActionSheet
        data={actionHistoryRow}
        onClose={() => setActionHistoryRow(null)}
        eyebrow="Detail Catatan Opname"
        title={(r) => String(r.NamaProduk || r.ProdukID || '-')}
        subtitle={(r) =>
          `${formatDateID(r.Tanggal)} · ${r.NoOpname || '-'} · ${r.DibuatOleh || '-'}`
        }
        metrics={(r) => {
          const adj = Number(r.Penyesuaian || 0);
          const valAdj = Number(r.HargaPenyesuaian || 0);
          return [
            {label: 'No. Batch', value: String(r.NoBatch || '-'), mono: true},
            {
              label: 'Kadaluarsa / Rak',
              value: `${r.Expired ? formatDateID(r.Expired) : '-'}${r.LokasiRak ? ` · ${r.LokasiRak}` : ''}`,
              align: 'right',
              mono: true,
            },
            {label: 'Stok Sistem', value: formatNumberID(r.QtySistem), mono: true},
            {
              label: 'Stok Fisik',
              value: formatNumberID(r.QtyFisik),
              align: 'right',
              mono: true,
            },
            {
              label: 'Selisih Qty',
              value: adj > 0 ? `+${formatNumberID(adj)}` : formatNumberID(adj),
              mono: true,
              toneClass:
                adj > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : adj < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : '',
            },
            {
              label: 'Selisih Nilai',
              value: `${valAdj > 0 ? '+' : ''}${formatRupiah(valAdj)}`,
              align: 'right',
              mono: true,
              toneClass:
                valAdj > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : valAdj < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : '',
            },
          ];
        }}
        note={(r) => (
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-100">
              Alasan: {r.AlasanSelisih || '-'}
            </div>
            {r.Catatan && <div className="mt-0.5 text-slate-500 dark:text-slate-400">{r.Catatan}</div>}
          </div>
        )}
      />

      {/* BERITA ACARA MODAL */}
      <OpnameBeritaAcaraModal
        payload={beritaAcaraPayload}
        onClose={() => setBeritaAcaraPayload(null)}
      />
    </div>
  );
};
