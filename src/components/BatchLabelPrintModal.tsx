import React, {useEffect, useMemo, useState} from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Barcode as BarcodeIcon,
  Calendar,
  Eye,
  Layers,
  Minus,
  Package,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {formatDateID, formatRupiah} from '../services/security';
import type {Product, StockBatch} from '../types/apotek';
import {useAnimatedSheetPresence} from './AnimatedSheet';
import {PrintPortal} from './PrintPortal';

export interface LabelPrintSeed {
  key: string;
  ProdukID: string;
  KodeProduk: string;
  Barcode?: string;
  NamaProduk: string;
  Satuan?: string;
  NoBatch?: string;
  Expired?: string;
  QtyStok?: number;
  HargaJual?: number;
  LokasiRak?: string;
  LokasiDetail?: string;
  copies?: number;
  source?: 'batch' | 'master';
}

interface LabelQueueItem extends LabelPrintSeed {
  copies: number;
  source: 'batch' | 'master';
}

export type LabelLayoutMode = 'fefo_batch' | 'shelf_price';
export type LabelPaperPreset =
  | 'thermal_50x30'
  | 'thermal_40x30'
  | 'thermal_60x40'
  | 'thermal_58x30_price'
  | 'a4_shelf_24'
  | 'a4_21'
  | 'a4_32';
type LabelCodeMode = 'both' | 'qr' | 'barcode';
type LabelQrPayloadMode = 'batch_fefo' | 'product_code';

export interface PresetSpec {
  id: LabelPaperPreset;
  label: string;
  subtitle: string;
  isThermal: boolean;
  widthMm: number;
  heightMm: number;
  cols: number;
  pageCss: string;
  shelfOptimized?: boolean;
}

export const LABEL_PAPER_PRESETS: Record<LabelPaperPreset, PresetSpec> = {
  thermal_50x30: {
    id: 'thermal_50x30',
    label: 'Thermal 50 × 30 mm',
    subtitle: 'Stiker roll apotek standar (1 label/feed)',
    isThermal: true,
    widthMm: 50,
    heightMm: 30,
    cols: 1,
    pageCss: '@page { size: 50mm 30mm; margin: 1.5mm; }',
  },
  thermal_40x30: {
    id: 'thermal_40x30',
    label: 'Thermal 40 × 30 mm',
    subtitle: 'Stiker kompak untuk botol/blister kecil',
    isThermal: true,
    widthMm: 40,
    heightMm: 30,
    cols: 1,
    pageCss: '@page { size: 40mm 30mm; margin: 1.5mm; }',
  },
  thermal_60x40: {
    id: 'thermal_60x40',
    label: 'Thermal 60 × 40 mm',
    subtitle: 'Stiker lebar (QR + Barcode + FEFO lengkap)',
    isThermal: true,
    widthMm: 60,
    heightMm: 40,
    cols: 1,
    pageCss: '@page { size: 60mm 40mm; margin: 2mm; }',
  },
  thermal_58x30_price: {
    id: 'thermal_58x30_price',
    label: 'Thermal 58 × 30 mm (Label Rak)',
    subtitle: 'Roll lebar khusus label harga & barcode rak',
    isThermal: true,
    widthMm: 58,
    heightMm: 30,
    cols: 1,
    pageCss: '@page { size: 58mm 30mm; margin: 1.5mm; }',
    shelfOptimized: true,
  },
  a4_shelf_24: {
    id: 'a4_shelf_24',
    label: 'A4 · Label Harga Rak 24 (66 × 33 mm)',
    subtitle: 'Grid 3 kolom proporsional untuk strip rak apotek',
    isThermal: false,
    widthMm: 66,
    heightMm: 33,
    cols: 3,
    pageCss: '@page { size: A4 portrait; margin: 6mm; }',
    shelfOptimized: true,
  },
  a4_21: {
    id: 'a4_21',
    label: 'Kertas A4 · 21 Label (63 × 38 mm)',
    subtitle: 'Grid 3 kolom untuk printer inkjet/laser',
    isThermal: false,
    widthMm: 63,
    heightMm: 38,
    cols: 3,
    pageCss: '@page { size: A4 portrait; margin: 8mm; }',
  },
  a4_32: {
    id: 'a4_32',
    label: 'Kertas A4 · 32 Label (48 × 28 mm)',
    subtitle: 'Grid 4 kolom padat untuk cetak massal',
    isThermal: false,
    widthMm: 48,
    heightMm: 28,
    cols: 4,
    pageCss: '@page { size: A4 portrait; margin: 6mm; }',
  },
};

const PRESET_SPECS = LABEL_PAPER_PRESETS;

const LABEL_PREFS_KEY = 'apotek_batch_label_prefs_v1';

function normalizeIsoDate(value?: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

export function sanitizeCode128(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, '').trim();
}

export function buildLabelBarcodeValue(item: {
  Barcode?: string;
  KodeProduk?: string;
  ProdukID?: string | number;
}): string {
  const candidate = String(item.Barcode || '').trim() || String(item.KodeProduk || '').trim();
  return sanitizeCode128(candidate) || sanitizeCode128(String(item.ProdukID || 'OBAT'));
}

function buildBarcodeValue(item: LabelQueueItem): string {
  return buildLabelBarcodeValue(item);
}

function buildQrValue(item: LabelQueueItem, mode: LabelQrPayloadMode): string {
  const baseCode = String(item.Barcode || '').trim() || String(item.KodeProduk || '').trim() || item.ProdukID;
  if (mode === 'product_code') return baseCode;
  const batch = String(item.NoBatch || '').trim();
  const exp = normalizeIsoDate(item.Expired);
  if (!batch && !exp) return baseCode;
  const parts = [baseCode, batch || 'DEFAULT'];
  if (exp) parts.push(exp);
  return parts.join('|');
}

function computeExpiryState(exp?: string): 'expired' | 'near' | 'ok' | 'none' {
  const iso = normalizeIsoDate(exp);
  if (!iso) return 'none';
  const expTime = new Date(`${iso}T00:00:00`).getTime();
  if (Number.isNaN(expTime)) return 'none';
  const now = new Date();
  const todayTime = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((expTime - todayTime) / 86400000);
  if (diffDays < 0) return 'expired';
  if (diffDays <= 90) return 'near';
  return 'ok';
}

function sortQueueFefo(list: LabelQueueItem[]): LabelQueueItem[] {
  return [...list].sort((a, b) => {
    const expA = normalizeIsoDate(a.Expired) || '9999-12-31';
    const expB = normalizeIsoDate(b.Expired) || '9999-12-31';
    if (expA !== expB) return expA.localeCompare(expB);
    const nameCmp = String(a.NamaProduk || '').localeCompare(String(b.NamaProduk || ''), 'id');
    if (nameCmp !== 0) return nameCmp;
    return String(a.NoBatch || '').localeCompare(String(b.NoBatch || ''), 'id');
  });
}

function generateCode128DataUrl(value: string): string {
  const clean = sanitizeCode128(value);
  if (!clean || typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    JsBarcode(canvas, clean, {
      format: 'CODE128',
      width: 2,
      height: 44,
      displayValue: false,
      margin: 0,
      background: '#ffffff',
      lineColor: '#000000',
    });
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export const BatchLabelPrintModal: React.FC<{
  open: boolean;
  initialItems: LabelPrintSeed[];
  title?: string;
  initialLayoutMode?: LabelLayoutMode;
  onClose: () => void;
}> = ({
  open,
  initialItems,
  title = 'Cetak Label QR Code & Barcode FEFO',
  initialLayoutMode,
  onClose,
}) => {
  const {data, showToast} = useApotek();
  const sheetAnim = useAnimatedSheetPresence(open);

  const savedPrefs = useMemo(() => {
    try {
      const raw = localStorage.getItem(LABEL_PREFS_KEY);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }, []);

  const [queue, setQueue] = useState<LabelQueueItem[]>([]);
  const [layoutMode, setLayoutMode] = useState<LabelLayoutMode>(
    initialLayoutMode || ((savedPrefs.layoutMode as LabelLayoutMode) || 'fefo_batch'),
  );
  const [preset, setPreset] = useState<LabelPaperPreset>(
    (savedPrefs.preset as LabelPaperPreset) || 'thermal_50x30',
  );
  const [codeMode, setCodeMode] = useState<LabelCodeMode>(
    (savedPrefs.codeMode as LabelCodeMode) || 'both',
  );
  const [qrPayloadMode, setQrPayloadMode] = useState<LabelQrPayloadMode>(
    (savedPrefs.qrPayloadMode as LabelQrPayloadMode) || 'batch_fefo',
  );
  const [showApotekName, setShowApotekName] = useState<boolean>(
    savedPrefs.showApotekName !== undefined ? Boolean(savedPrefs.showApotekName) : true,
  );
  const [showPrice, setShowPrice] = useState<boolean>(
    savedPrefs.showPrice !== undefined ? Boolean(savedPrefs.showPrice) : true,
  );
  const [showRack, setShowRack] = useState<boolean>(
    savedPrefs.showRack !== undefined ? Boolean(savedPrefs.showRack) : true,
  );
  const [showFefoRank, setShowFefoRank] = useState<boolean>(
    savedPrefs.showFefoRank !== undefined ? Boolean(savedPrefs.showFefoRank) : true,
  );
  const [sortFefo, setSortFefo] = useState<boolean>(
    savedPrefs.sortFefo !== undefined ? Boolean(savedPrefs.sortFefo) : true,
  );

  const [addSearch, setAddSearch] = useState('');
  const [bulkRackId, setBulkRackId] = useState('');
  const [fetchingBatchesId, setFetchingBatchesId] = useState<string | null>(null);
  const [fetchingAllBatches, setFetchingAllBatches] = useState(false);
  const [mobileTab, setMobileTab] = useState<'config' | 'preview'>('config');
  const [previewLarge, setPreviewLarge] = useState(false);

  // Cache of generated QR and Barcode data URLs keyed by encoded value
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [barcodeMap, setBarcodeMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setMobileTab('config');
    setBulkRackId('');
    if (initialLayoutMode) {
      setLayoutMode(initialLayoutMode);
      if (initialLayoutMode === 'shelf_price') {
        setCodeMode('barcode');
        setShowPrice(true);
        setPreset((prev) =>
          LABEL_PAPER_PRESETS[prev]?.shelfOptimized ? prev : 'a4_shelf_24',
        );
      }
    }
    setQueue(
      initialItems.map((item) => ({
        ...item,
        Expired: normalizeIsoDate(item.Expired) || item.Expired || '',
        copies: Math.max(1, Math.min(200, Number(item.copies || 1))),
        source: item.source || (item.NoBatch ? 'batch' : 'master'),
      })),
    );
  }, [open, initialItems, initialLayoutMode]);

  useEffect(() => {
    try {
      localStorage.setItem(
        LABEL_PREFS_KEY,
        JSON.stringify({
          layoutMode,
          preset,
          codeMode,
          qrPayloadMode,
          showApotekName,
          showPrice,
          showRack,
          showFefoRank,
          sortFefo,
        }),
      );
    } catch {
      // Ignore storage failures
    }
  }, [
    layoutMode,
    preset,
    codeMode,
    qrPayloadMode,
    showApotekName,
    showPrice,
    showRack,
    showFefoRank,
    sortFefo,
  ]);

  const orderedQueue = useMemo(
    () =>
      sortFefo && layoutMode === 'fefo_batch'
        ? sortQueueFefo(queue)
        : queue,
    [queue, sortFefo, layoutMode],
  );

  // Compute FEFO sequence rank per product (1 = earliest expiry among queued batches for that product)
  const fefoRankMap = useMemo(() => {
    const rankByKey = new Map<string, {rank: number; total: number}>();
    const byProd = new Map<string, LabelQueueItem[]>();
    orderedQueue.forEach((item) => {
      const pid = String(item.ProdukID);
      const list = byProd.get(pid) || [];
      list.push(item);
      byProd.set(pid, list);
    });
    byProd.forEach((items) => {
      const sorted = sortQueueFefo(items);
      sorted.forEach((it, idx) => {
        rankByKey.set(it.key, {rank: idx + 1, total: sorted.length});
      });
    });
    return rankByKey;
  }, [orderedQueue]);

  // Generate QR & Barcode image data URLs whenever queue or encoding mode changes
  useEffect(() => {
    if (!open || orderedQueue.length === 0) return;
    let cancelled = false;

    const neededQrValues = new Set<string>();
    const neededBarcodeValues = new Set<string>();
    orderedQueue.forEach((item) => {
      if (codeMode === 'both' || codeMode === 'qr') {
        neededQrValues.add(buildQrValue(item, qrPayloadMode));
      }
      if (codeMode === 'both' || codeMode === 'barcode') {
        neededBarcodeValues.add(buildBarcodeValue(item));
      }
    });

    // Synchronous Code128 generation
    if (neededBarcodeValues.size > 0) {
      setBarcodeMap((prev) => {
        let changed = false;
        const next = {...prev};
        neededBarcodeValues.forEach((val) => {
          if (!(val in next)) {
            next[val] = generateCode128DataUrl(val);
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }

    // Asynchronous QR generation
    const missingQr = Array.from(neededQrValues).filter((val) => !(val in qrMap));
    if (missingQr.length > 0) {
      void (async () => {
        const entries: Array<[string, string]> = [];
        for (const val of missingQr) {
          try {
            const url = await QRCode.toDataURL(val, {
              width: 220,
              margin: 0,
              errorCorrectionLevel: 'M',
              color: {dark: '#000000', light: '#ffffff'},
            });
            entries.push([val, url]);
          } catch {
            entries.push([val, '']);
          }
        }
        if (!cancelled && entries.length > 0) {
          setQrMap((prev) => {
            const next = {...prev};
            entries.forEach(([k, v]) => {
              next[k] = v;
            });
            return next;
          });
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [open, orderedQueue, codeMode, qrPayloadMode, qrMap]);

  const masterProducts = data?.master?.produk || [];
  const productById = useMemo(
    () => new Map(masterProducts.map((p) => [String(p.ID), p])),
    [masterProducts],
  );
  const rackMap = useMemo(
    () => new Map((data?.master?.rak || []).map((r) => [String(r.ID), r.Nama])),
    [data],
  );

  const searchSuggestions = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    if (!q) return [];
    return masterProducts
      .filter((p) =>
        [p.NamaProduk, p.KodeProduk, p.Barcode].some((v) => String(v || '').toLowerCase().includes(q)),
      )
      .slice(0, 8);
  }, [addSearch, masterProducts]);

  const totalLabels = useMemo(
    () => orderedQueue.reduce((sum, item) => sum + Math.max(1, Number(item.copies || 1)), 0),
    [orderedQueue],
  );

  const expandedLabels = useMemo(() => {
    const list: Array<{item: LabelQueueItem; copyIndex: number; uniqueKey: string}> = [];
    orderedQueue.forEach((item) => {
      const count = Math.max(1, Math.min(200, Number(item.copies || 1)));
      for (let i = 0; i < count; i++) {
        list.push({item, copyIndex: i + 1, uniqueKey: `${item.key}__${i}`});
      }
    });
    return list;
  }, [orderedQueue]);

  const activeSpec = PRESET_SPECS[preset];
  const apotekName = String(data?.apotek?.namaApotek || 'Apotek').trim();

  const updateItemCopies = (key: string, nextCopies: number) => {
    const clamped = Math.max(1, Math.min(200, Math.round(nextCopies || 1)));
    setQueue((prev) => prev.map((x) => (x.key === key ? {...x, copies: clamped} : x)));
  };

  const updateItemField = (key: string, patch: Partial<LabelQueueItem>) => {
    setQueue((prev) => prev.map((x) => (x.key === key ? {...x, ...patch} : x)));
  };

  const removeItem = (key: string) => {
    setQueue((prev) => prev.filter((x) => x.key !== key));
  };

  const handleAddProduct = (prod: Product) => {
    const pid = String(prod.ID);
    const key = `${pid}|MASTER`;
    if (queue.some((x) => x.key === key)) {
      updateItemCopies(key, (queue.find((x) => x.key === key)?.copies || 1) + 1);
      setAddSearch('');
      return;
    }
    setQueue((prev) => [
      ...prev,
      {
        key,
        ProdukID: pid,
        KodeProduk: prod.KodeProduk,
        Barcode: prod.Barcode || '',
        NamaProduk: prod.NamaProduk,
        Satuan: prod.Satuan || '',
        NoBatch: '',
        Expired: '',
        HargaJual: Number(prod.HargaJual || 0),
        LokasiRak: prod.RakNama || rackMap.get(String(prod.RakID || '')) || '',
        copies: 1,
        source: 'master',
      },
    ]);
    setAddSearch('');
  };

  const handleLoadProductsByRack = () => {
    if (!bulkRackId) {
      showToast('Pilih lokasi rak terlebih dahulu.', 'warning');
      return;
    }
    const matching = masterProducts.filter(
      (p) =>
        String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF' &&
        String(p.RakID || '') === bulkRackId,
    );
    if (matching.length === 0) {
      showToast('Tidak ada produk aktif pada rak tersebut.', 'info');
      return;
    }
    let added = 0;
    setQueue((prev) => {
      const existing = new Set(prev.map((x) => `${x.ProdukID}|MASTER`));
      const next = [...prev];
      matching.forEach((prod) => {
        const pid = String(prod.ID);
        const key = `${pid}|MASTER`;
        if (existing.has(key)) return;
        existing.add(key);
        added += 1;
        next.push({
          key,
          ProdukID: pid,
          KodeProduk: prod.KodeProduk,
          Barcode: prod.Barcode || '',
          NamaProduk: prod.NamaProduk,
          Satuan: prod.Satuan || '',
          NoBatch: '',
          Expired: '',
          HargaJual: Number(prod.HargaJual || 0),
          LokasiRak: prod.RakNama || rackMap.get(String(prod.RakID || '')) || '',
          copies: 1,
          source: 'master',
        });
      });
      return next;
    });
    const rackLabel = rackMap.get(bulkRackId) || 'Rak';
    showToast(
      added > 0
        ? `${added} produk dari ${rackLabel} ditambahkan ke antrean.`
        : `Semua produk aktif dari ${rackLabel} sudah ada di antrean.`,
      added > 0 ? 'success' : 'info',
    );
  };

  const setAllCopies = (count: number) => {
    const clamped = Math.max(1, Math.min(200, Math.round(count)));
    setQueue((prev) => prev.map((x) => ({...x, copies: clamped})));
    showToast(`Semua item diatur menjadi ${clamped}× label.`);
  };

  const expandItemToFefoBatches = async (item: LabelQueueItem) => {
    setFetchingBatchesId(item.key);
    try {
      const batches = await apotekApi.call<StockBatch[]>('getProductBatches', item.ProdukID);
      const validBatches = (Array.isArray(batches) ? batches : []).filter(
        (b) => Number(b.Qty || 0) > 0,
      );
      if (validBatches.length === 0) {
        showToast(`Belum ada batch aktif (Qty > 0) untuk ${item.NamaProduk}.`, 'warning');
        return;
      }
      const master = productById.get(String(item.ProdukID));
      const newEntries: LabelQueueItem[] = validBatches.map((b) => {
        const batchNo = String(b.NoBatch || 'DEFAULT').trim();
        return {
          key: `${item.ProdukID}|${batchNo.toUpperCase()}`,
          ProdukID: String(item.ProdukID),
          KodeProduk: item.KodeProduk || master?.KodeProduk || '',
          Barcode: item.Barcode || master?.Barcode || '',
          NamaProduk: item.NamaProduk,
          Satuan: b.Satuan || item.Satuan || master?.Satuan || '',
          NoBatch: batchNo,
          Expired: normalizeIsoDate(b.Expired),
          QtyStok: Number(b.Qty || 0),
          HargaJual: item.HargaJual ?? Number(master?.HargaJual || 0),
          LokasiRak:
            b.LokasiRak ||
            item.LokasiRak ||
            master?.RakNama ||
            rackMap.get(String(master?.RakID || '')) ||
            '',
          LokasiDetail: b.LokasiDetail || '',
          copies: 1,
          source: 'batch',
        };
      });
      setQueue((prev) => {
        const withoutOld = prev.filter(
          (x) => x.key !== item.key && !newEntries.some((n) => n.key === x.key),
        );
        return [...withoutOld, ...newEntries];
      });
      showToast(`${newEntries.length} batch FEFO aktif dimuat untuk ${item.NamaProduk}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat batch FEFO produk.', 'error');
    } finally {
      setFetchingBatchesId(null);
    }
  };

  const expandAllMasterItemsToBatches = async () => {
    const masterItems = queue.filter((x) => !x.NoBatch);
    if (masterItems.length === 0) {
      showToast('Semua item di antrean sudah memiliki nomor batch.', 'info');
      return;
    }
    setFetchingAllBatches(true);
    let loadedProducts = 0;
    let totalAddedBatches = 0;
    try {
      const additions: LabelQueueItem[] = [];
      const keysToRemove = new Set<string>();
      for (const item of masterItems.slice(0, 20)) {
        try {
          const batches = await apotekApi.call<StockBatch[]>('getProductBatches', item.ProdukID);
          const valid = (Array.isArray(batches) ? batches : []).filter((b) => Number(b.Qty || 0) > 0);
          if (valid.length > 0) {
            loadedProducts += 1;
            keysToRemove.add(item.key);
            const master = productById.get(String(item.ProdukID));
            valid.forEach((b) => {
              const batchNo = String(b.NoBatch || 'DEFAULT').trim();
              totalAddedBatches += 1;
              additions.push({
                key: `${item.ProdukID}|${batchNo.toUpperCase()}`,
                ProdukID: String(item.ProdukID),
                KodeProduk: item.KodeProduk || master?.KodeProduk || '',
                Barcode: item.Barcode || master?.Barcode || '',
                NamaProduk: item.NamaProduk,
                Satuan: b.Satuan || item.Satuan || master?.Satuan || '',
                NoBatch: batchNo,
                Expired: normalizeIsoDate(b.Expired),
                QtyStok: Number(b.Qty || 0),
                HargaJual: item.HargaJual ?? Number(master?.HargaJual || 0),
                LokasiRak:
                  b.LokasiRak ||
                  item.LokasiRak ||
                  master?.RakNama ||
                  rackMap.get(String(master?.RakID || '')) ||
                  '',
                LokasiDetail: b.LokasiDetail || '',
                copies: item.copies || 1,
                source: 'batch',
              });
            });
          }
        } catch {
          // Keep item as-is if individual batch fetch fails
        }
      }
      if (additions.length > 0) {
        setQueue((prev) => {
          const filtered = prev.filter(
            (x) => !keysToRemove.has(x.key) && !additions.some((a) => a.key === x.key),
          );
          return [...filtered, ...additions];
        });
        showToast(
          `Memuat ${totalAddedBatches} batch FEFO dari ${loadedProducts} produk.`,
        );
      } else {
        showToast('Tidak ada batch aktif (Qty > 0) tambahan yang ditemukan.', 'warning');
      }
    } finally {
      setFetchingAllBatches(false);
    }
  };

  const applyStockQtyAsCopies = () => {
    let updated = 0;
    setQueue((prev) =>
      prev.map((x) => {
        const qty = Math.floor(Number(x.QtyStok || 0));
        if (qty > 0) {
          updated += 1;
          return {...x, copies: Math.min(200, qty)};
        }
        return x;
      }),
    );
    if (updated > 0) {
      showToast(`Jumlah salinan disesuaikan dengan stok batch (${updated} item, maks 200/batch).`);
    } else {
      showToast('Tidak ada item dengan data Qty stok batch.', 'info');
    }
  };

  if (!sheetAnim.mounted) return null;

  const renderLabelCard = (item: LabelQueueItem, forPrint: boolean, isLastPrintItem = false) => {
    const barcodeVal = buildBarcodeValue(item);
    const qrVal = buildQrValue(item, qrPayloadMode);
    const qrUrl = qrMap[qrVal] || '';
    const barcodeUrl = barcodeMap[barcodeVal] || '';
    const expIso = normalizeIsoDate(item.Expired);
    const rankInfo = fefoRankMap.get(item.key);
    const rackText = [item.LokasiRak, item.LokasiDetail].filter(Boolean).join(' · ');
    const compact = preset === 'thermal_40x30' || preset === 'a4_32';
    const wide = preset === 'thermal_60x40' || preset === 'a4_21';

    const isPreviewEnlarged = !forPrint && previewLarge;
    const previewScale = isPreviewEnlarged ? 5.8 : 4.8;

    const cardStyle: React.CSSProperties = forPrint
      ? activeSpec.isThermal
        ? {
            width: `${activeSpec.widthMm - 3}mm`,
            height: `${activeSpec.heightMm - 3}mm`,
            pageBreakAfter: isLastPrintItem ? 'auto' : 'always',
            breakAfter: isLastPrintItem ? 'auto' : 'page',
            breakInside: 'avoid',
          }
        : {
            minHeight: `${activeSpec.heightMm}mm`,
            breakInside: 'avoid',
          }
      : {
          width: activeSpec.isThermal
            ? `min(100%, ${Math.round(activeSpec.widthMm * previewScale)}px)`
            : '100%',
          minHeight: activeSpec.isThermal
            ? `${Math.round(activeSpec.heightMm * previewScale)}px`
            : isPreviewEnlarged
              ? '168px'
              : '140px',
        };

    const qrSizeClass = isPreviewEnlarged
      ? codeMode === 'qr'
        ? 'h-20 w-20'
        : 'h-16 w-16'
      : compact
        ? codeMode === 'qr'
          ? 'h-12 w-12'
          : 'h-10 w-10'
        : wide
          ? codeMode === 'qr'
            ? 'h-16 w-16'
            : 'h-12 w-12'
          : codeMode === 'qr'
            ? 'h-14 w-14'
            : 'h-11 w-11';

    if (layoutMode === 'shelf_price') {
      return (
        <div
          style={cardStyle}
          className={`flex flex-col justify-between overflow-hidden bg-white text-slate-950 ${
            forPrint
              ? activeSpec.isThermal
                ? 'p-0.5'
                : 'rounded border border-dashed border-slate-500 p-2'
              : isPreviewEnlarged
                ? 'rounded-xl border border-slate-300 p-3 shadow-sm'
                : 'rounded-lg border border-slate-300 p-2 shadow-xs'
          }`}
        >
          {/* Top header: Apotek name + Rack badge */}
          {(showApotekName || (showRack && rackText)) && (
            <div
              className={`flex items-center justify-between gap-1 border-b border-slate-900 pb-0.5 leading-none ${
                isPreviewEnlarged ? 'text-[9.5px]' : 'text-[7.5px]'
              }`}
            >
              <span className="truncate font-extrabold tracking-wide text-slate-700 uppercase">
                {showApotekName ? apotekName : ''}
              </span>
              {showRack && rackText ? (
                <span className="shrink-0 rounded bg-slate-900 px-1 py-0.5 font-mono font-bold text-white uppercase">
                  {rackText}
                </span>
              ) : null}
            </div>
          )}

          {/* Product name & unit */}
          <div className="mt-0.5">
            <div
              className={`line-clamp-2 leading-tight font-extrabold text-slate-950 ${
                isPreviewEnlarged
                  ? 'text-[13px]'
                  : compact
                    ? 'text-[9.5px]'
                    : wide
                      ? 'text-[11px]'
                      : 'text-[10px]'
              }`}
            >
              {item.NamaProduk}
            </div>
          </div>

          {/* Dominant Shelf Price + optional compact QR */}
          <div className="my-0.5 flex items-center justify-between gap-1.5">
            {(codeMode === 'both' || codeMode === 'qr') && (
              <div
                className={`shrink-0 bg-white ${
                  isPreviewEnlarged ? 'h-12 w-12' : 'h-9 w-9'
                }`}
              >
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`QR ${item.KodeProduk}`}
                    className="aspect-square h-full w-full object-contain"
                    style={{imageRendering: 'pixelated'}}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center border border-slate-200 text-[7px] text-slate-400">
                    QR
                  </div>
                )}
              </div>
            )}
            <div className="min-w-0 flex-1 text-right">
              <div
                className={`font-mono font-black tracking-tight text-slate-950 tabular-nums leading-none ${
                  isPreviewEnlarged
                    ? 'text-[22px]'
                    : compact
                      ? 'text-[14px]'
                      : wide
                        ? 'text-[18px]'
                        : 'text-[16px]'
                }`}
              >
                {Number(item.HargaJual || 0) > 0
                  ? formatRupiah(Number(item.HargaJual || 0))
                  : 'Rp -'}
              </div>
              <div
                className={`mt-0.5 truncate font-semibold text-slate-600 ${
                  isPreviewEnlarged ? 'text-[9.5px]' : 'text-[7.5px]'
                }`}
              >
                {item.Satuan ? `per ${item.Satuan}` : ''}
                {item.Satuan && item.KodeProduk ? ' · ' : ''}
                <span className="font-mono">{item.KodeProduk}</span>
              </div>
            </div>
          </div>

          {/* Full-width 1D Barcode */}
          {(codeMode === 'both' || codeMode === 'barcode') && (
            <div className="border-t border-slate-200 pt-0.5">
              {barcodeUrl ? (
                <img
                  src={barcodeUrl}
                  alt={`Barcode ${barcodeVal}`}
                  className={`w-full object-fill ${
                    isPreviewEnlarged ? 'h-9' : compact ? 'h-4' : wide ? 'h-6' : 'h-5'
                  }`}
                />
              ) : (
                <div className="text-center font-mono text-[8px] text-slate-500">
                  {barcodeVal}
                </div>
              )}
              <div
                className={`mt-0.5 truncate text-center font-mono leading-none font-bold tracking-wider text-slate-800 ${
                  isPreviewEnlarged ? 'text-[10px]' : 'text-[7.5px]'
                }`}
              >
                {barcodeVal}
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        style={cardStyle}
        className={`flex flex-col justify-between overflow-hidden bg-white text-slate-950 ${
          forPrint
            ? activeSpec.isThermal
              ? 'p-0.5'
              : 'rounded border border-dashed border-slate-400 p-1.5'
            : isPreviewEnlarged
              ? 'rounded-xl border border-slate-300 p-3 shadow-sm'
              : 'rounded-lg border border-slate-300 p-2 shadow-xs'
        }`}
      >
        {/* Top line: Apotek & FEFO / Price */}
        <div>
          {(showApotekName || (showFefoRank && item.NoBatch)) && (
            <div
              className={`flex items-center justify-between gap-1 border-b border-slate-300 pb-0.5 leading-tight ${
                isPreviewEnlarged ? 'text-[10px]' : 'text-[8px]'
              }`}
            >
              <span className="truncate font-bold tracking-wide text-slate-700 uppercase">
                {showApotekName ? apotekName : ''}
              </span>
              {showFefoRank && item.NoBatch ? (
                <span className="shrink-0 font-mono font-extrabold text-slate-900">
                  FEFO {rankInfo && rankInfo.total > 1 ? `#${rankInfo.rank}` : '✓'}
                </span>
              ) : null}
            </div>
          )}

          <div
            className={`mt-0.5 line-clamp-2 leading-tight font-extrabold text-slate-950 ${
              isPreviewEnlarged
                ? 'text-[13px]'
                : compact
                  ? 'text-[9.5px]'
                  : wide
                    ? 'text-[11px]'
                    : 'text-[10px]'
            }`}
          >
            {item.NamaProduk}
          </div>
        </div>

        {/* Middle section: QR + Metadata */}
        <div className={`my-0.5 flex items-center ${isPreviewEnlarged ? 'my-1.5 gap-2.5' : 'gap-1.5'}`}>
          {(codeMode === 'both' || codeMode === 'qr') && (
            <div className={`shrink-0 bg-white ${qrSizeClass}`}>
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR ${item.KodeProduk}`}
                  width={isPreviewEnlarged ? 80 : 64}
                  height={isPreviewEnlarged ? 80 : 64}
                  className="aspect-square h-full w-full object-contain"
                  style={{imageRendering: 'pixelated'}}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center border border-slate-200 text-[7px] text-slate-400">
                  QR
                </div>
              )}
            </div>
          )}

          <div className={`min-w-0 flex-1 leading-tight ${isPreviewEnlarged ? 'space-y-1' : 'space-y-0.5'}`}>
            <div
              className={`truncate font-mono font-bold text-slate-800 ${
                isPreviewEnlarged ? 'text-[11px]' : 'text-[8.5px]'
              }`}
            >
              {item.KodeProduk}
              {item.Satuan ? ` · ${item.Satuan}` : ''}
            </div>
            <div
              className={`truncate font-mono font-bold text-slate-950 ${
                isPreviewEnlarged ? 'text-[11px]' : 'text-[8.5px]'
              }`}
            >
              B: {item.NoBatch || '—'}
            </div>
            <div
              className={`truncate font-mono font-extrabold text-slate-950 ${
                isPreviewEnlarged ? 'text-[11px]' : 'text-[8.5px]'
              }`}
            >
              ED: {expIso ? formatDateID(expIso) : '—'}
            </div>
            {showRack && rackText ? (
              <div
                className={`truncate font-semibold text-slate-700 ${
                  isPreviewEnlarged ? 'text-[10px]' : 'text-[7.5px]'
                }`}
              >
                Rak: {rackText}
              </div>
            ) : null}
            {showPrice && Number(item.HargaJual || 0) > 0 ? (
              <div
                className={`truncate font-mono font-extrabold text-slate-950 tabular-nums ${
                  isPreviewEnlarged ? 'text-[12px]' : 'text-[9px]'
                }`}
              >
                {formatRupiah(Number(item.HargaJual || 0))}
              </div>
            ) : null}
          </div>
        </div>

        {/* Bottom section: 1D Barcode */}
        {(codeMode === 'both' || codeMode === 'barcode') && (
          <div className={isPreviewEnlarged ? 'pt-1' : 'pt-0.5'}>
            {barcodeUrl ? (
              <img
                src={barcodeUrl}
                alt={`Barcode ${barcodeVal}`}
                width={isPreviewEnlarged ? 220 : 160}
                height={isPreviewEnlarged ? 36 : compact ? 16 : wide ? 24 : 20}
                className={`w-full object-fill ${
                  isPreviewEnlarged ? 'h-9' : compact ? 'h-4' : wide ? 'h-6' : 'h-5'
                }`}
              />
            ) : (
              <div className="text-center font-mono text-[8px] text-slate-500">{barcodeVal}</div>
            )}
            <div
              className={`mt-0.5 truncate text-center font-mono leading-none font-semibold tracking-wider text-slate-800 ${
                isPreviewEnlarged ? 'text-[10px]' : 'text-[7.5px]'
              }`}
            >
              {barcodeVal}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div
        className={`${sheetAnim.backdropClass} no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
        role="dialog"
        aria-modal="true"
      >
        <div className={`${sheetAnim.panelClass} flex h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:h-auto sm:max-h-[94vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}>
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                <QrCode className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {orderedQueue.length} item · Total {totalLabels} stiker siap cetak ({activeSpec.label})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal cetak label"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Mobile/tablet tab switcher so Pratinjau Label uses full modal height */}
          <div
            role="tablist"
            aria-label="Tampilan cetak label"
            className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2 lg:hidden dark:border-slate-800 dark:bg-slate-900/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'config'}
              onClick={() => setMobileTab('config')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                mobileTab === 'config'
                  ? 'bg-white text-cyan-800 shadow-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:text-cyan-300 dark:ring-slate-700'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Atur ({orderedQueue.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'preview'}
              onClick={() => setMobileTab('preview')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                mobileTab === 'preview'
                  ? 'bg-cyan-700 text-white shadow-xs dark:bg-cyan-600'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Pratinjau ({expandedLabels.length})</span>
            </button>
          </div>

          {/* Body: Left Controls + Queue, Right Live Sheet Preview */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-12">
            {/* Left panel */}
            <div
              className={`${
                mobileTab === 'config' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } lg:col-span-6 lg:flex lg:min-h-0 lg:flex-col lg:border-r lg:border-slate-200 dark:lg:border-slate-800`}
            >
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
                {/* Paper & Format settings */}
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Mode Tata Letak Label
                    </label>
                    <div className="mt-1 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white p-1 text-xs dark:border-slate-700 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => setLayoutMode('fefo_batch')}
                        className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                          layoutMode === 'fefo_batch'
                            ? 'bg-cyan-700 text-white'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">FEFO Batch</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLayoutMode('shelf_price');
                          setShowPrice(true);
                          if (codeMode === 'qr') setCodeMode('both');
                          if (!LABEL_PAPER_PRESETS[preset]?.shelfOptimized) {
                            setPreset('a4_shelf_24');
                          }
                        }}
                        className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                          layoutMode === 'shelf_price'
                            ? 'bg-cyan-700 text-white'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Tag className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Label Harga Rak</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Ukuran Kertas / Stiker
                    </label>
                    <select
                      value={preset}
                      onChange={(e) => setPreset(e.target.value as LabelPaperPreset)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {Object.values(PRESET_SPECS).map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500">{activeSpec.subtitle}</p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Jenis Kode Cetak
                    </label>
                    <div className="mt-1 grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
                      {(
                        [
                          {id: 'both', label: 'QR + 1D'},
                          {id: 'qr', label: 'QR Saja'},
                          {id: 'barcode', label: '1D Saja'},
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCodeMode(opt.id)}
                          className={`rounded-md px-2 py-1 font-semibold transition ${
                            codeMode === opt.id
                              ? 'bg-cyan-700 text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {layoutMode === 'fefo_batch' && (codeMode === 'both' || codeMode === 'qr') && (
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Isi Data QR Code
                      </label>
                      <select
                        value={qrPayloadMode}
                        onChange={(e) => setQrPayloadMode(e.target.value as LabelQrPayloadMode)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="batch_fefo">
                          FEFO Batch Terstruktur (KODE|BATCH|ED — otomatis pilih batch saat scan opname)
                        </option>
                        <option value="product_code">
                          Kode / Barcode Produk Standar (kompatibel semua scanner eksternal)
                        </option>
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1 text-xs sm:col-span-2">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={showApotekName}
                        onChange={(e) => setShowApotekName(e.target.checked)}
                      />
                      <span>Nama Apotek</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={showPrice}
                        onChange={(e) => setShowPrice(e.target.checked)}
                      />
                      <span>Harga Jual</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={showRack}
                        onChange={(e) => setShowRack(e.target.checked)}
                      />
                      <span>Lokasi Rak</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={showFefoRank}
                        onChange={(e) => setShowFefoRank(e.target.checked)}
                      />
                      <span>Penanda FEFO</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={sortFefo}
                        onChange={(e) => setSortFefo(e.target.checked)}
                      />
                      <span>Urutkan ED Terdekat</span>
                    </label>
                  </div>
                </div>

                {/* Add product to label queue */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Antrean Label ({orderedQueue.length} item)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {queue.some((x) => !x.NoBatch) && (
                        <button
                          type="button"
                          disabled={fetchingAllBatches}
                          onClick={() => void expandAllMasterItemsToBatches()}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
                        >
                          <Layers className="h-3 w-3" />
                          <span>
                            {fetchingAllBatches ? 'Memuat Batch...' : 'Muat Batch FEFO'}
                          </span>
                        </button>
                      )}
                      {queue.some((x) => Number(x.QtyStok || 0) > 0) && (
                        <button
                          type="button"
                          onClick={applyStockQtyAsCopies}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Package className="h-3 w-3" />
                          <span>Salinan = Stok Batch</span>
                        </button>
                      )}
                      {queue.length > 0 && (
                        <>
                          <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                            {[1, 2, 3, 5].map((cnt) => (
                              <button
                                key={cnt}
                                type="button"
                                onClick={() => setAllCopies(cnt)}
                                title={`Atur semua item menjadi ${cnt} salinan`}
                                className="rounded px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-700 hover:bg-cyan-50 hover:text-cyan-700 dark:text-slate-300 dark:hover:bg-cyan-950/50 dark:hover:text-cyan-300"
                              >
                                {cnt}×
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setQueue([])}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/30"
                          >
                            Kosongkan
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Bulk load all active products from a pharmacy rack */}
                  {(data?.master?.rak || []).length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40">
                      <select
                        value={bulkRackId}
                        onChange={(e) => setBulkRackId(e.target.value)}
                        aria-label="Pilih rak untuk memuat produk massal"
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="">Muat massal berdasarkan rak...</option>
                        {(data?.master?.rak || []).map((r) => (
                          <option key={String(r.ID)} value={String(r.ID)}>
                            {r.Nama}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!bulkRackId}
                        onClick={handleLoadProductsByRack}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-cyan-700 dark:hover:bg-cyan-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Muat Rak</span>
                      </button>
                    </div>
                  )}

                  {/* Quick search to add product */}
                  <div className="relative mt-2">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={addSearch}
                      onChange={(e) => setAddSearch(e.target.value)}
                      placeholder="Tambah obat lain ke antrean cetak (nama, kode, barcode)..."
                      className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                    />
                    {searchSuggestions.length > 0 && (
                      <div className="absolute right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                        {searchSuggestions.map((p) => (
                          <button
                            key={String(p.ID)}
                            type="button"
                            onClick={() => handleAddProduct(p)}
                            className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                {p.NamaProduk}
                              </div>
                              <div className="truncate font-mono text-[10px] text-slate-500">
                                {p.KodeProduk}
                                {p.Barcode ? ` · ${p.Barcode}` : ''}
                              </div>
                            </div>
                            <Plus className="h-3.5 w-3.5 shrink-0 text-cyan-700" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Queue list */}
                {orderedQueue.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                    Antrean cetak kosong. Gunakan kolom pencarian di atas untuk menambahkan produk.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {orderedQueue.map((item) => {
                      const expState = computeExpiryState(item.Expired);
                      const rankInfo = fefoRankMap.get(item.key);
                      const hasSanitizedBarcode = Boolean(buildBarcodeValue(item));
                      return (
                        <div
                          key={item.key}
                          className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900/70"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {item.NamaProduk}
                                </span>
                                {rankInfo && item.NoBatch && (
                                  <span
                                    className={`font-mono text-[10px] font-bold ${
                                      rankInfo.rank === 1
                                        ? 'text-cyan-700 dark:text-cyan-300'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    FEFO #{rankInfo.rank}
                                  </span>
                                )}
                                {expState === 'expired' && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600">
                                    <AlertTriangle className="h-3 w-3" />
                                    Expired
                                  </span>
                                )}
                                {expState === 'near' && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-600">
                                    <Calendar className="h-3 w-3" />
                                    Dekat ED
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                                {item.KodeProduk}
                                {item.Barcode ? ` · ${item.Barcode}` : ' · (pakai kode produk)'}
                                {item.QtyStok !== undefined ? ` · Stok: ${item.QtyStok}` : ''}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {!item.NoBatch && (
                                <button
                                  type="button"
                                  disabled={fetchingBatchesId === item.key}
                                  onClick={() => void expandItemToFefoBatches(item)}
                                  title="Ambil batch aktif FEFO produk ini"
                                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-200 px-2 py-1 text-[10px] font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-900 dark:text-cyan-300"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${
                                      fetchingBatchesId === item.key ? 'animate-spin' : ''
                                    }`}
                                  />
                                  <span>Ambil Batch</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeItem(item.key)}
                                title="Hapus dari antrean"
                                className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Editable batch/ED/copies */}
                          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">
                                No. Batch
                              </label>
                              <input
                                type="text"
                                value={item.NoBatch || ''}
                                onChange={(e) => updateItemField(item.key, {NoBatch: e.target.value})}
                                placeholder="Isi No. Batch..."
                                className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">
                                Expired Date
                              </label>
                              <input
                                type="date"
                                value={normalizeIsoDate(item.Expired)}
                                onChange={(e) => updateItemField(item.key, {Expired: e.target.value})}
                                className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">
                                Jumlah Label
                              </label>
                              <div className="mt-0.5 flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateItemCopies(item.key, item.copies - 1)}
                                  className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  max={200}
                                  value={item.copies}
                                  onChange={(e) =>
                                    updateItemCopies(item.key, Number(e.target.value || 1))
                                  }
                                  className="w-full rounded-lg border border-slate-200 px-1.5 py-1 text-center font-mono text-[11px] font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateItemCopies(item.key, item.copies + 1)}
                                  className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>

                          {!hasSanitizedBarcode && (
                            <p className="mt-1.5 text-[10px] text-amber-600">
                              Barcode/kode produk tidak mengandung karakter ASCII Code128 yang valid.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right panel: Live Print Preview */}
            <div
              className={`${
                mobileTab === 'preview' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } bg-slate-100 lg:col-span-6 lg:flex lg:min-h-0 lg:flex-col dark:bg-slate-950`}
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:px-4 sm:py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                    <BarcodeIcon className="h-3.5 w-3.5 shrink-0 text-cyan-700" />
                    <span className="truncate">Pratinjau Label ({expandedLabels.length} stiker)</span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-500 sm:text-[11px]">
                    {activeSpec.label}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewLarge((prev) => !prev)}
                  aria-pressed={previewLarge}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {previewLarge ? (
                    <>
                      <ZoomOut className="h-3.5 w-3.5" />
                      <span>Normal</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="h-3.5 w-3.5" />
                      <span>Perbesar</span>
                    </>
                  )}
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-5">
                {expandedLabels.length === 0 ? (
                  <div className="flex h-full min-h-[200px] items-center justify-center text-center text-xs text-slate-500">
                    Tambahkan minimal 1 item untuk melihat pratinjau label.
                  </div>
                ) : activeSpec.isThermal ? (
                  <div className="flex w-full flex-col items-center gap-3.5">
                    {expandedLabels.slice(0, 60).map(({item, uniqueKey}) => (
                      <div key={uniqueKey} className="flex w-full justify-center">
                        {renderLabelCard(item, false)}
                      </div>
                    ))}
                    {expandedLabels.length > 60 && (
                      <p className="text-center text-[11px] text-slate-500">
                        Menampilkan 60 pratinjau pertama dari {expandedLabels.length} stiker (semua tetap tercetak).
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mx-auto max-w-[680px] rounded-xl border border-slate-300 bg-white p-3 shadow-xs sm:p-4">
                    <div
                      className={`grid gap-2.5 sm:gap-2 ${
                        previewLarge
                          ? 'grid-cols-1 sm:grid-cols-2'
                          : activeSpec.cols === 4
                            ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-4'
                            : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3'
                      }`}
                    >
                      {expandedLabels.slice(0, 64).map(({item, uniqueKey}) => (
                        <div key={uniqueKey} className="min-w-0">
                          {renderLabelCard(item, false)}
                        </div>
                      ))}
                    </div>
                    {expandedLabels.length > 64 && (
                      <p className="mt-3 text-center text-[11px] text-slate-500">
                        Menampilkan 64 pratinjau pertama dari {expandedLabels.length} label (semua tetap tercetak).
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
            <p className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
              Tips cetak thermal: pastikan ukuran kertas di dialog printer disetel ke{' '}
              <strong className="font-mono">
                {activeSpec.widthMm}×{activeSpec.heightMm}mm
              </strong>{' '}
              tanpa margin tambahan.
            </p>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-300"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={expandedLabels.length === 0}
                onClick={() => window.print()}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-40 sm:min-h-0 sm:flex-none"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak {expandedLabels.length} Label</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Print Portal */}
      <PrintPortal pageCss={activeSpec.pageCss}>
        {activeSpec.isThermal ? (
          <div className="bg-white text-slate-950">
            {expandedLabels.map(({item, uniqueKey}, idx) => (
              <React.Fragment key={uniqueKey}>
                {renderLabelCard(item, true, idx === expandedLabels.length - 1)}
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div
            className="grid gap-2 bg-white text-slate-950"
            style={{
              gridTemplateColumns: `repeat(${activeSpec.cols}, minmax(0, 1fr))`,
            }}
          >
            {expandedLabels.map(({item, uniqueKey}) => (
              <React.Fragment key={uniqueKey}>{renderLabelCard(item, true)}</React.Fragment>
            ))}
          </div>
        )}
      </PrintPortal>
    </>
  );
};
