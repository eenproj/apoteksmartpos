import React, {useEffect, useMemo, useState} from 'react';
import QRCode from 'qrcode';
import {
  CheckSquare,
  Download,
  Eye,
  Loader2,
  Printer,
  QrCode,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {
  buildLocationPayload,
  formatLocationCode,
  type LocationQrFormat,
} from '../services/locationQr';
import type {MasterItem} from '../types/apotek';
import {PrintPortal} from './PrintPortal';

type LocationLabelTemplateId = 'thermal-50x40' | 'thermal-70x40' | 'a4-grid-2x4';

interface TemplateSpec {
  id: LocationLabelTemplateId;
  label: string;
  subtitle: string;
  pageCss: string;
  qrPx: number;
}

const TEMPLATES: Record<LocationLabelTemplateId, TemplateSpec> = {
  'thermal-50x40': {
    id: 'thermal-50x40',
    label: 'Thermal 50 × 40 mm',
    subtitle: 'Label stiker roll kotak per rak',
    pageCss: '@page { size: 50mm 40mm; margin: 1.5mm; } body { margin: 0; background: #fff; }',
    qrPx: 92,
  },
  'thermal-70x40': {
    id: 'thermal-70x40',
    label: 'Thermal 70 × 40 mm',
    subtitle: 'Label strip rak landscape (QR kiri)',
    pageCss: '@page { size: 70mm 40mm; margin: 1.5mm; } body { margin: 0; background: #fff; }',
    qrPx: 96,
  },
  'a4-grid-2x4': {
    id: 'a4-grid-2x4',
    label: 'A4 Grid (2 × 4)',
    subtitle: '8 label besar per lembar untuk papan/rak',
    pageCss: '@page { size: A4 portrait; margin: 8mm; } body { margin: 0; background: #fff; }',
    qrPx: 112,
  },
};

export interface LocationQrLabelPrintModalProps {
  open: boolean;
  racks: MasterItem[];
  initialSelectedIds?: string[];
  skuCountByRackId: Record<string, number>;
  onClose: () => void;
}

export const LocationQrLabelPrintModal: React.FC<LocationQrLabelPrintModalProps> = ({
  open,
  racks,
  initialSelectedIds,
  skuCountByRackId,
  onClose,
}) => {
  const {data, showToast} = useApotek();
  const apotekName = String(data?.apotek?.namaApotek || 'SIM APOTEK')
    .trim()
    .toUpperCase();

  const [format, setFormat] = useState<LocationQrFormat>('url');
  const [templateId, setTemplateId] = useState<LocationLabelTemplateId>('thermal-70x40');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copies, setCopies] = useState(1);
  const [showApotekName, setShowApotekName] = useState(true);
  const [showSkuCount, setShowSkuCount] = useState(true);
  const [showPayloadText, setShowPayloadText] = useState(true);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [mobileTab, setMobileTab] = useState<'config' | 'preview'>('config');

  const activeRacks = useMemo(
    () => racks.filter((r) => String(r.Status || 'AKTIF').toUpperCase() !== 'NONAKTIF'),
    [racks],
  );

  useEffect(() => {
    if (!open) return;
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      setSelectedIds(initialSelectedIds.map(String));
    } else {
      setSelectedIds(activeRacks.map((r) => String(r.ID)));
    }
    setCopies(1);
    setMobileTab('config');
  }, [open, initialSelectedIds, activeRacks]);

  const selectedRacks = useMemo(() => {
    const idSet = new Set(selectedIds);
    return racks.filter((r) => idSet.has(String(r.ID)));
  }, [racks, selectedIds]);

  const printItems = useMemo(() => {
    const list: Array<{
      key: string;
      rack: MasterItem;
      code: string;
      payload: string;
      skuCount: number;
    }> = [];
    const safeCopies = Math.max(1, Math.min(20, Math.floor(copies) || 1));
    for (const rack of selectedRacks) {
      const code = formatLocationCode(rack.Nama, rack.ID);
      const payload = buildLocationPayload(rack, format);
      const skuCount = skuCountByRackId[String(rack.ID)] || 0;
      for (let i = 0; i < safeCopies; i += 1) {
        list.push({
          key: `${String(rack.ID)}-${i}`,
          rack,
          code,
          payload,
          skuCount,
        });
      }
    }
    return list;
  }, [selectedRacks, copies, format, skuCountByRackId]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const generate = async () => {
      setGenerating(true);
      const nextMap: Record<string, string> = {};
      try {
        for (const rack of selectedRacks) {
          const payload = buildLocationPayload(rack, format);
          const url = await QRCode.toDataURL(payload, {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 320,
            color: {dark: '#0f172a', light: '#ffffff'},
          });
          nextMap[payload] = url;
        }
        if (!cancelled) {
          setQrImages(nextMap);
        }
      } catch {
        if (!cancelled) {
          showToast('Gagal membuat gambar QR Code lokasi.', 'error');
        }
      } finally {
        if (!cancelled) setGenerating(false);
      }
    };
    void generate();
    return () => {
      cancelled = true;
    };
  }, [open, selectedRacks, format, showToast]);

  if (!open) return null;

  const tpl = TEMPLATES[templateId];
  const allActiveSelected =
    activeRacks.length > 0 && activeRacks.every((r) => selectedIds.includes(String(r.ID)));

  const toggleRack = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAllActive = () => {
    if (allActiveSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(activeRacks.map((r) => String(r.ID)));
    }
  };

  const handlePrint = () => {
    if (printItems.length === 0) {
      showToast('Pilih minimal satu lokasi rak untuk dicetak.', 'warning');
      return;
    }
    if (generating) {
      showToast('Tunggu sebentar, QR Code masih dibuat...', 'info');
      return;
    }
    window.print();
  };

  const handleDownloadSinglePng = async (rack: MasterItem) => {
    const code = formatLocationCode(rack.Nama, rack.ID);
    const payload = buildLocationPayload(rack, format);
    try {
      const dataUrl =
        qrImages[payload] ||
        (await QRCode.toDataURL(payload, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 600,
          color: {dark: '#0f172a', light: '#ffffff'},
        }));
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `QR-LOKASI-${code}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast(`QR Code ${code} diunduh.`);
    } catch {
      showToast('Gagal mengunduh gambar QR Code.', 'error');
    }
  };

  const renderLabelCard = (
    item: (typeof printItems)[number],
    isPrint: boolean,
  ) => {
    const qrSrc = qrImages[item.payload];
    const isLandscape = templateId === 'thermal-70x40';
    const isA4 = templateId === 'a4-grid-2x4';

    if (isLandscape) {
      return (
        <div
          key={`${isPrint ? 'p' : 'v'}-${item.key}`}
          style={
            isPrint
              ? {
                  width: '66mm',
                  height: '36mm',
                  boxSizing: 'border-box',
                  pageBreakAfter: 'always',
                  breakInside: 'avoid',
                }
              : undefined
          }
          className={`flex items-center gap-2.5 overflow-hidden rounded-lg border border-slate-300 bg-white p-2 text-slate-900 ${
            isPrint ? 'border-slate-900 rounded-none' : 'w-[280px] h-[160px] shadow-xs'
          }`}
        >
          <div className="flex shrink-0 flex-col items-center justify-center rounded border border-slate-200 bg-white p-1">
            {qrSrc ? (
              <img
                src={qrSrc}
                alt={`QR ${item.code}`}
                style={{width: isPrint ? '26mm' : '96px', height: isPrint ? '26mm' : '96px'}}
                className="block object-contain"
              />
            ) : (
              <div
                style={{width: isPrint ? '26mm' : '96px', height: isPrint ? '26mm' : '96px'}}
                className="flex items-center justify-center bg-slate-100 text-[9px] text-slate-400"
              >
                QR...
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
            <div>
              {showApotekName && (
                <div className="truncate text-[8px] font-bold tracking-wider text-slate-600 uppercase">
                  {apotekName}
                </div>
              )}
              <div className="mt-0.5 text-[8px] font-bold tracking-wide text-cyan-800 uppercase">
                ID Lokasi Rak
              </div>
              <div className="mt-0.5 break-all font-mono text-base leading-tight font-black tracking-tight text-slate-950">
                {item.code}
              </div>
              <div className="mt-0.5 line-clamp-2 text-[10px] leading-tight font-semibold text-slate-700">
                {item.rack.Nama}
              </div>
            </div>
            <div className="space-y-0.5 border-t border-slate-200 pt-1">
              {showSkuCount && (
                <div className="font-mono text-[9px] font-bold text-slate-800 tabular-nums">
                  {item.skuCount} SKU terdaftar
                </div>
              )}
              {showPayloadText && (
                <div className="truncate font-mono text-[7px] text-slate-500">
                  {format === 'code' ? item.payload : `/?page=rak&loc=${item.code}`}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (isA4) {
      return (
        <div
          key={`${isPrint ? 'p' : 'v'}-${item.key}`}
          style={
            isPrint
              ? {
                  breakInside: 'avoid',
                  pageBreakInside: 'avoid',
                }
              : undefined
          }
          className={`flex flex-col items-center justify-between overflow-hidden rounded-xl border-2 border-slate-800 bg-white p-3 text-center text-slate-900 ${
            isPrint ? 'h-[66mm]' : 'h-[248px] w-[205px] shadow-xs'
          }`}
        >
          <div className="w-full border-b border-slate-300 pb-1">
            {showApotekName && (
              <div className="truncate text-[9px] font-extrabold tracking-widest text-slate-600 uppercase">
                {apotekName}
              </div>
            )}
            <div className="mt-0.5 font-mono text-lg leading-tight font-black tracking-tight text-slate-950">
              {item.code}
            </div>
          </div>
          <div className="my-1.5 flex items-center justify-center">
            {qrSrc ? (
              <img
                src={qrSrc}
                alt={`QR ${item.code}`}
                style={{width: isPrint ? '32mm' : '112px', height: isPrint ? '32mm' : '112px'}}
                className="block object-contain"
              />
            ) : (
              <div
                style={{width: isPrint ? '32mm' : '112px', height: isPrint ? '32mm' : '112px'}}
                className="flex items-center justify-center bg-slate-100 text-[10px] text-slate-400"
              >
                QR...
              </div>
            )}
          </div>
          <div className="w-full space-y-0.5">
            <div className="truncate text-xs font-bold text-slate-900">{item.rack.Nama}</div>
            {showSkuCount && (
              <div className="font-mono text-[9px] font-semibold text-slate-600 tabular-nums">
                {item.skuCount} SKU terdaftar · Pindai untuk stok real-time
              </div>
            )}
            {showPayloadText && (
              <div className="truncate font-mono text-[8px] text-slate-500">
                {format === 'code' ? item.payload : `/?page=rak&loc=${item.code}`}
              </div>
            )}
          </div>
        </div>
      );
    }

    // Thermal 50 x 40 mm
    return (
      <div
        key={`${isPrint ? 'p' : 'v'}-${item.key}`}
        style={
          isPrint
            ? {
                width: '46mm',
                height: '36mm',
                boxSizing: 'border-box',
                pageBreakAfter: 'always',
                breakInside: 'avoid',
              }
            : undefined
        }
        className={`flex flex-col items-center justify-between overflow-hidden rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-center text-slate-900 ${
          isPrint ? 'border-slate-900 rounded-none' : 'h-[168px] w-[206px] shadow-xs'
        }`}
      >
        {showApotekName && (
          <div className="w-full truncate text-[7px] font-bold tracking-wider text-slate-600 uppercase">
            {apotekName}
          </div>
        )}
        <div className="w-full truncate font-mono text-xs leading-tight font-black text-slate-950">
          {item.code}
        </div>
        {qrSrc ? (
          <img
            src={qrSrc}
            alt={`QR ${item.code}`}
            style={{width: isPrint ? '21mm' : '84px', height: isPrint ? '21mm' : '84px'}}
            className="block object-contain"
          />
        ) : (
          <div
            style={{width: isPrint ? '21mm' : '84px', height: isPrint ? '21mm' : '84px'}}
            className="flex items-center justify-center bg-slate-100 text-[9px] text-slate-400"
          >
            QR...
          </div>
        )}
        <div className="w-full truncate text-[8px] leading-tight font-semibold text-slate-700">
          {item.rack.Nama}
          {showSkuCount ? ` · ${item.skuCount} SKU` : ''}
        </div>
        {showPayloadText && (
          <div className="w-full truncate font-mono text-[6.5px] leading-none text-slate-500">
            {format === 'code' ? item.payload : `loc=${item.code}`}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Cetak QR Code ID Lokasi Rak"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex h-[92vh] max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl lg:h-auto lg:max-h-[90vh] dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-cyan-50 p-2 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                <QrCode className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Cetak QR Code ID Lokasi Rak
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedRacks.length} rak dipilih · total {printItems.length} label siap cetak
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup cetak QR lokasi"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Mobile/tablet tab switcher adopting BatchLabelPrintModal pattern */}
          <div
            role="tablist"
            aria-label="Tampilan cetak label QR lokasi"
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
              <span className="truncate">Atur ({selectedRacks.length})</span>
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
              <span className="truncate">Pratinjau ({printItems.length})</span>
            </button>
          </div>

          {/* Body */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-12">
            {/* Controls column */}
            <div
              className={`${
                mobileTab === 'config' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } lg:col-span-5 lg:flex lg:min-h-0 lg:flex-col lg:border-r lg:border-slate-200 dark:lg:border-slate-800`}
            >
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              {/* Format QR */}
              <div>
                <label className="block text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                  Format Isi QR Code
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormat('url')}
                    className={`rounded-xl border px-2.5 py-2 text-left transition ${
                      format === 'url'
                        ? 'border-cyan-600 bg-cyan-50 text-cyan-900 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">URL Aplikasi</div>
                    <div className="mt-0.5 text-[10px] opacity-80">/?page=rak&amp;loc=KODE</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('code')}
                    className={`rounded-xl border px-2.5 py-2 text-left transition ${
                      format === 'code'
                        ? 'border-cyan-600 bg-cyan-50 text-cyan-900 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">Kode Unik LOC</div>
                    <div className="mt-0.5 text-[10px] opacity-80">LOC:RAK-A-02</div>
                  </button>
                </div>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {format === 'url'
                    ? 'Dapat dipindai kamera HP bawaan maupun pemindai di dalam aplikasi.'
                    : 'Format ringkas dan cepat untuk label thermal kecil & pemindai aplikasi.'}
                </p>
              </div>

              {/* Template ukuran */}
              <div>
                <label className="block text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                  Ukuran Label / Kertas
                </label>
                <div className="mt-1.5 space-y-1.5">
                  {Object.values(TEMPLATES).map((spec) => (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => setTemplateId(spec.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                        templateId === spec.id
                          ? 'border-cyan-600 bg-cyan-50 text-cyan-900 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-100'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold">{spec.label}</div>
                        <div className="text-[10px] opacity-80">{spec.subtitle}</div>
                      </div>
                      <span
                        className={`h-3.5 w-3.5 rounded-full border-2 ${
                          templateId === spec.id
                            ? 'border-cyan-600 bg-cyan-600 dark:border-cyan-400 dark:bg-cyan-400'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Opsi & salinan */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Salinan per rak
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={copies}
                  onChange={(e) =>
                    setCopies(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                  }
                  className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-xs font-bold text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={showApotekName}
                    onChange={(e) => setShowApotekName(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-cyan-700"
                  />
                  <span>Tampilkan nama apotek</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={showSkuCount}
                    onChange={(e) => setShowSkuCount(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-cyan-700"
                  />
                  <span>Tampilkan jumlah SKU terdaftar</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={showPayloadText}
                    onChange={(e) => setShowPayloadText(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-cyan-700"
                  />
                  <span>Tampilkan teks kode/tautan di bawah QR</span>
                </label>
              </div>

              {/* Pilih Rak */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                    Pilih Lokasi Rak ({selectedIds.length}/{racks.length})
                  </span>
                  <button
                    type="button"
                    onClick={toggleSelectAllActive}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                  >
                    {allActiveSelected ? (
                      <CheckSquare className="h-3.5 w-3.5" />
                    ) : (
                      <Square className="h-3.5 w-3.5" />
                    )}
                    <span>{allActiveSelected ? 'Kosongkan' : 'Pilih Semua Aktif'}</span>
                  </button>
                </div>
                <div className="mt-1.5 max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-1.5 dark:border-slate-800">
                  {racks.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      Belum ada master rak.
                    </div>
                  ) : (
                    racks.map((r) => {
                      const idStr = String(r.ID);
                      const checked = selectedIds.includes(idStr);
                      const code = formatLocationCode(r.Nama, r.ID);
                      const inactive = String(r.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';
                      return (
                        <button
                          key={idStr}
                          type="button"
                          onClick={() => toggleRack(idStr)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                            checked
                              ? 'bg-cyan-50 text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-100'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {checked ? (
                              <CheckSquare className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
                            ) : (
                              <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            )}
                            <span className="truncate font-semibold">{r.Nama}</span>
                            {inactive && (
                              <span className="rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                NONAKTIF
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                            {code}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
              </div>
            </div>

            {/* Live Preview column */}
            <div
              className={`${
                mobileTab === 'preview' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } bg-slate-100 lg:col-span-7 lg:flex lg:min-h-0 lg:flex-col dark:bg-slate-950`}
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:px-4 sm:py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                    <QrCode className="h-3.5 w-3.5 shrink-0 text-cyan-700" />
                    <span className="truncate">Pratinjau Label ({printItems.length} label)</span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-500 sm:text-[11px]">
                    {tpl.label}
                  </div>
                </div>
                {selectedRacks.length === 1 && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadSinglePng(selectedRacks[0])}
                    className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh PNG</span>
                  </button>
                )}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-5">
                {generating ? (
                  <div className="flex h-full min-h-[180px] items-center justify-center py-12 text-xs text-slate-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-600" />
                    Menghasilkan QR Code dinamis...
                  </div>
                ) : printItems.length === 0 ? (
                  <div className="flex h-full min-h-[180px] items-center justify-center rounded-xl border border-dashed border-slate-300 py-12 text-center text-xs text-slate-500 dark:border-slate-700">
                    Pilih minimal satu rak pada tab Atur untuk melihat pratinjau label.
                  </div>
                ) : (
                  <div className="flex flex-wrap content-start justify-center gap-3 py-1">
                    {printItems.slice(0, 12).map((item) => renderLabelCard(item, false))}
                    {printItems.length > 12 && (
                      <div className="w-full pt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                        Menampilkan 12 dari {printItems.length} label. Semua label akan tetap ikut tercetak.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={printItems.length === 0 || generating}
              onClick={handlePrint}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-cyan-700 px-4 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak {printItems.length > 0 ? `${printItems.length} Label QR` : 'Label QR'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated print output via PrintPortal */}
      <PrintPortal pageCss={tpl.pageCss}>
        {templateId === 'a4-grid-2x4' ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '5mm',
              width: '100%',
            }}
          >
            {printItems.map((item) => renderLabelCard(item, true))}
          </div>
        ) : (
          <div>{printItems.map((item) => renderLabelCard(item, true))}</div>
        )}
      </PrintPortal>
    </>
  );
};
