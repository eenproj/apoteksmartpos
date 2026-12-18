import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Copy, Layers, Plus, Printer, Receipt, Sparkles, Tag, X} from 'lucide-react';
import {formatDateID} from '../../services/security';
import {resolveReceiptAddress} from '../../services/thermalPrinter';
import type {ApotekProfile, EtiketLabelItem, EtiketLabelType, SaleReceipt} from '../../types/apotek';
import {PrintPortal} from '../PrintPortal';

const CUSTOM_SIGNA_PRESETS_KEY = 'apotek_etiket_signa_presets_v1';
const DRUG_SIGNA_MEMORY_KEY = 'apotek_etiket_drug_signa_v1';
const ETIKET_LAYOUT_KEY = 'apotek_etiket_layout_v1';
const ETIKET_AUTOPRINT_KEY = 'apotek_etiket_autoprint_v1';

export const DEFAULT_SIGNA_PRESETS: string[] = [
  '3 x 1 Sehari · Sesudah Makan',
  '3 x 1 Sehari · Sebelum Makan',
  '2 x 1 Sehari · Pagi & Malam',
  '1 x 1 Sehari · Malam Sebelum Tidur',
  '1 x 1 Sehari · Pagi Hari',
  '3 x 1 Sendok Takar (5 ml) · Sesudah Makan',
  'Bila Demam / Nyeri (Maks. 3x Sehari)',
  'Oleskan Tipis 2-3 x Sehari (Obat Luar)',
  '2 x 2 Tetes · Mata / Telinga Kanan & Kiri',
];

const EXTERNAL_KEYWORD_RE =
  /(salep|krim|cream|gel|tetes|drops|eye|ear|topikal|luar|suppositoria|ovula|inhaler|spray|semprot|kumur|gargle|plester|koyo|balsem|lotion)/i;

export function inferEtiketType(
  nama: string,
  explicit?: EtiketLabelType,
): EtiketLabelType {
  if (explicit === 'LUAR' || explicit === 'DALAM') return explicit;
  return EXTERNAL_KEYWORD_RE.test(nama) ? 'LUAR' : 'DALAM';
}

export function loadRememberedDrugSigna(): Record<string, {signa: string; labelType: EtiketLabelType}> {
  try {
    const raw = localStorage.getItem(DRUG_SIGNA_MEMORY_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveRememberedDrugSigna(
  drugKey: string,
  signa: string,
  labelType: EtiketLabelType,
) {
  const cleanKey = drugKey.trim().toLowerCase();
  if (!cleanKey || !signa.trim()) return;
  try {
    const current = loadRememberedDrugSigna();
    const next = {
      ...current,
      [cleanKey]: {signa: signa.trim(), labelType},
    };
    const entries = Object.entries(next).slice(-120);
    localStorage.setItem(DRUG_SIGNA_MEMORY_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota
  }
}

function buildEtiketLabels(
  receipt: SaleReceipt,
  mergeRacikan: boolean,
): EtiketLabelItem[] {
  const remembered = loadRememberedDrugSigna();
  const items = Array.isArray(receipt.items) ? receipt.items : [];
  if (!mergeRacikan) {
    return items.map((it, idx) => {
      const mem = remembered[String(it.nama || '').trim().toLowerCase()];
      const labelType = inferEtiketType(
        it.nama,
        it.labelType || mem?.labelType,
      );
      const defaultSigna =
        it.signa ||
        mem?.signa ||
        (labelType === 'LUAR'
          ? 'Oleskan / Gunakan 2-3 x Sehari'
          : '3 x 1 Sehari · Sesudah Makan');
      return {
        id: `et_${idx}_${String(it.ProdukID || idx)}`,
        nama: it.racikanNama ? `${it.racikanNama} (${it.nama})` : it.nama,
        qtyLabel: `${it.qty}${it.satuan ? ` ${it.satuan}` : ''}`,
        signa: defaultSigna,
        extraNote: '',
        labelType,
        batch: it.batch || '',
        expired: it.expired || '',
        racikanNama: it.racikanNama || '',
        included: true,
      };
    });
  }

  const out: EtiketLabelItem[] = [];
  const racikanBuckets = new Map<
    string,
    {
      nama: string;
      parts: string[];
      signa: string;
      labelType: EtiketLabelType;
      batch: string;
      expired: string;
    }
  >();

  items.forEach((it, idx) => {
    const racik = String(it.racikanNama || '').trim();
    const mem = remembered[String(it.nama || '').trim().toLowerCase()];
    if (!racik) {
      const labelType = inferEtiketType(it.nama, it.labelType || mem?.labelType);
      out.push({
        id: `et_${idx}_${String(it.ProdukID || idx)}`,
        nama: it.nama,
        qtyLabel: `${it.qty}${it.satuan ? ` ${it.satuan}` : ''}`,
        signa:
          it.signa ||
          mem?.signa ||
          (labelType === 'LUAR'
            ? 'Oleskan / Gunakan 2-3 x Sehari'
            : '3 x 1 Sehari · Sesudah Makan'),
        extraNote: '',
        labelType,
        batch: it.batch || '',
        expired: it.expired || '',
        included: true,
      });
      return;
    }

    const rMem = remembered[racik.toLowerCase()];
    const existing = racikanBuckets.get(racik);
    if (!existing) {
      racikanBuckets.set(racik, {
        nama: racik,
        parts: [`${it.nama} (${it.qty})`],
        signa: it.signa || rMem?.signa || '3 x 1 Bungkus Sehari · Sesudah Makan',
        labelType: inferEtiketType(racik, it.labelType || rMem?.labelType),
        batch: it.batch || '',
        expired: it.expired || '',
      });
    } else {
      existing.parts.push(`${it.nama} (${it.qty})`);
      if (!existing.signa && it.signa) existing.signa = it.signa;
    }
  });

  let rIdx = 0;
  racikanBuckets.forEach((bucket) => {
    rIdx += 1;
    out.push({
      id: `et_racik_${rIdx}`,
      nama: bucket.nama,
      qtyLabel: bucket.parts.join(' + '),
      signa: bucket.signa,
      extraNote: 'Obat Racikan',
      labelType: bucket.labelType,
      batch: bucket.batch,
      expired: bucket.expired,
      racikanNama: bucket.nama,
      included: true,
    });
  });

  return out;
}

const EtiketCardSheet: React.FC<{
  label: EtiketLabelItem;
  receipt: SaleReceipt;
  profile: ApotekProfile;
  layout: 'sticker' | 'a4';
  forPrint?: boolean;
}> = ({label, receipt, profile, layout, forPrint = false}) => {
  const isLuar = label.labelType === 'LUAR';
  const apotekName = (profile.namaApotek || 'APOTEK').toUpperCase();
  const address = resolveReceiptAddress(profile);
  const sipaLine = [
    profile.apotekerNama ? `Apt. ${profile.apotekerNama}` : '',
    profile.nomorSIPA ? `SIPA: ${profile.nomorSIPA}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className={`flex flex-col justify-between overflow-hidden border bg-white text-slate-900 ${
        layout === 'sticker' && forPrint
          ? 'h-[36mm] w-[56mm] border-black p-1.5 text-[8.5px] leading-tight break-after-page last:break-after-auto'
          : 'rounded-lg border-slate-300 p-3 text-[11px] leading-snug break-inside-avoid'
      }`}
    >
      {/* Header Apotek + Strip Putih / Biru Permenkes */}
      <div>
        <div
          className={`flex items-start justify-between gap-2 border-b pb-1 ${
            isLuar
              ? 'border-blue-700 bg-blue-50 px-1.5 py-1 text-blue-950'
              : 'border-slate-300 bg-white pb-1 text-slate-900'
          }`}
          style={
            forPrint && isLuar
              ? {backgroundColor: '#dbeafe', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact'}
              : undefined
          }
        >
          <div className="min-w-0 flex-1">
            <div className="truncate font-extrabold tracking-tight">{apotekName}</div>
            {address && (
              <div className="truncate text-[0.82em] opacity-85">{address}</div>
            )}
            {sipaLine && (
              <div className="truncate text-[0.78em] font-medium opacity-80">{sipaLine}</div>
            )}
          </div>
          <div
            className={`shrink-0 border px-1.5 py-0.5 text-[0.78em] font-extrabold tracking-wide uppercase ${
              isLuar
                ? 'border-blue-800 bg-blue-700 text-white'
                : 'border-slate-800 bg-slate-900 text-white'
            }`}
            style={
              forPrint
                ? {
                    backgroundColor: isLuar ? '#1d4ed8' : '#0f172a',
                    color: '#ffffff',
                    WebkitPrintColorAdjust: 'exact',
                    printColorAdjust: 'exact',
                  }
                : undefined
            }
          >
            {isLuar ? 'OBAT LUAR' : 'OBAT DALAM'}
          </div>
        </div>

        {/* Pasien & Tanggal */}
        <div className="mt-1 flex items-center justify-between gap-2 text-[0.86em] text-slate-700">
          <div className="truncate">
            Pasien: <strong className="text-slate-950">{receipt.customer || 'Umum'}</strong>
          </div>
          <div className="shrink-0 font-mono tabular-nums">
            {formatDateID(receipt.tanggal)}
          </div>
        </div>

        {/* Nama Obat & Aturan Pakai */}
        <div className="mt-1 border-t border-dashed border-slate-300 pt-1">
          <div className="flex items-baseline justify-between gap-2">
            <div className="truncate font-bold text-slate-950 text-[1.05em]">{label.nama}</div>
            <div className="shrink-0 font-mono text-[0.88em] font-semibold text-slate-700 tabular-nums">
              Qty: {label.qtyLabel}
            </div>
          </div>
          <div className="mt-0.5 border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-bold text-slate-950 text-[1.06em]">
            {label.signa || '-'}
          </div>
          {label.extraNote && (
            <div className="mt-0.5 text-center text-[0.84em] font-semibold text-slate-700">
              {label.extraNote}
            </div>
          )}
        </div>
      </div>

      {/* Footer No Struk + Batch / ED */}
      <div className="mt-1 flex items-center justify-between gap-2 border-t border-slate-200 pt-0.5 font-mono text-[0.78em] text-slate-600 tabular-nums">
        <span className="truncate">Struk: {receipt.noStruk}</span>
        <span className="shrink-0">
          {label.batch ? `B:${label.batch}` : ''}
          {label.batch && label.expired ? ' · ' : ''}
          {label.expired ? `ED:${formatDateID(label.expired)}` : ''}
        </span>
      </div>
    </div>
  );
};

export const KasirEtiketPrintModal: React.FC<{
  open: boolean;
  receipt: SaleReceipt | null;
  profile: ApotekProfile;
  autoTriggered?: boolean;
  onClose: () => void;
  onOpenReceipt?: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({
  open,
  receipt,
  profile,
  autoTriggered = false,
  onClose,
  onOpenReceipt,
  showToast,
}) => {
  const [mergeRacikan, setMergeRacikan] = useState(true);
  const [labels, setLabels] = useState<EtiketLabelItem[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [layout, setLayout] = useState<'sticker' | 'a4'>(() => {
    try {
      const saved = localStorage.getItem(ETIKET_LAYOUT_KEY);
      return saved === 'a4' ? 'a4' : 'sticker';
    } catch {
      return 'sticker';
    }
  });
  const [autoPrintOnOpen, setAutoPrintOnOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ETIKET_AUTOPRINT_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [customPresets, setCustomPresets] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_SIGNA_PRESETS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
    } catch {
      return [];
    }
  });
  const [newPresetInput, setNewPresetInput] = useState('');
  const autoPrintedStrukRef = useRef<string>('');

  useEffect(() => {
    if (!open || !receipt) return;
    const built = buildEtiketLabels(receipt, mergeRacikan);
    setLabels(built);
    setActiveId(built[0]?.id || '');
  }, [open, receipt, mergeRacikan]);

  useEffect(() => {
    try {
      localStorage.setItem(ETIKET_LAYOUT_KEY, layout);
    } catch {
      // Ignore
    }
  }, [layout]);

  useEffect(() => {
    try {
      localStorage.setItem(ETIKET_AUTOPRINT_KEY, String(autoPrintOnOpen));
    } catch {
      // Ignore
    }
  }, [autoPrintOnOpen]);

  useEffect(() => {
    if (!open || !autoTriggered || !autoPrintOnOpen || !receipt || labels.length === 0) return;
    if (autoPrintedStrukRef.current === receipt.noStruk) return;
    autoPrintedStrukRef.current = receipt.noStruk;
    const timer = window.setTimeout(() => {
      window.print();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [open, autoTriggered, autoPrintOnOpen, receipt, labels.length]);

  const allPresets = useMemo(
    () => Array.from(new Set([...customPresets, ...DEFAULT_SIGNA_PRESETS])),
    [customPresets],
  );

  const selectedLabels = useMemo(
    () => labels.filter((l) => l.included),
    [labels],
  );

  const activeLabel = useMemo(
    () => labels.find((l) => l.id === activeId) || labels[0] || null,
    [labels, activeId],
  );

  if (!open || !receipt) return null;

  const updateLabel = (id: string, patch: Partial<EtiketLabelItem>) => {
    setLabels((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        const updated = {...l, ...patch};
        saveRememberedDrugSigna(updated.nama, updated.signa, updated.labelType);
        return updated;
      }),
    );
  };

  const applySignaToAll = (signaVal: string) => {
    setLabels((prev) => prev.map((l) => ({...l, signa: signaVal})));
    showToast('Aturan pakai diterapkan ke semua etiket.', 'info');
  };

  const addCustomPreset = () => {
    const clean = newPresetInput.trim();
    if (!clean) return;
    const next = Array.from(new Set([clean, ...customPresets])).slice(0, 12);
    setCustomPresets(next);
    setNewPresetInput('');
    try {
      localStorage.setItem(CUSTOM_SIGNA_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
    if (activeLabel) {
      updateLabel(activeLabel.id, {signa: clean});
    }
    showToast('Template signa tersimpan.');
  };

  const handlePrint = () => {
    if (!selectedLabels.length) {
      showToast('Pilih minimal satu etiket obat untuk dicetak.', 'warning');
      return;
    }
    labels
      .filter((l) => l.included)
      .forEach((l) => saveRememberedDrugSigna(l.nama, l.signa, l.labelType));
    window.print();
  };

  const pageCss =
    layout === 'sticker'
      ? '@page { size: 60mm 40mm; margin: 1.5mm; }'
      : '@page { size: A4 portrait; margin: 8mm; }';

  const hasRacikan = (receipt.items || []).some((it) => Boolean(it.racikanNama));

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label="Cetak Etiket Obat Pasien"
      >
        <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Tag className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Etiket Obat &amp; Aturan Pakai (Signa)
                </h3>
                {autoTriggered && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <Sparkles className="h-3 w-3" />
                    <span>Transaksi Selesai · Siap Cetak</span>
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Struk {receipt.noStruk} · Pasien {receipt.customer || 'Umum'} · {selectedLabels.length} dari {labels.length} label dipilih
              </p>
            </div>
            <div className="flex items-center gap-2">
              {onOpenReceipt && (
                <button
                  type="button"
                  onClick={onOpenReceipt}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Receipt className="h-3.5 w-3.5" />
                  <span>Lihat Struk</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal etiket"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-200/80 p-0.5 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setLayout('sticker')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    layout === 'sticker'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Label Thermal (60×40 mm)
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('a4')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    layout === 'a4'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Lembar A4 (2 Kolom)
                </button>
              </div>

              {hasRacikan && (
                <button
                  type="button"
                  onClick={() => setMergeRacikan((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    mergeRacikan
                      ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-200'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>{mergeRacikan ? 'Racikan Digabung: Ya' : 'Racikan Per Bahan'}</span>
                </button>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoPrintOnOpen}
                onChange={(e) => setAutoPrintOnOpen(e.target.checked)}
              />
              <span>Otomatis buka dialog print setelah checkout</span>
            </label>
          </div>

          {/* Main Split: Editor + Live Print Preview */}
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
            {/* Left: Daftar Item & Editor Signa */}
            <div className="flex min-h-0 flex-col overflow-y-auto border-b border-slate-200 p-4 lg:col-span-6 lg:border-r lg:border-b-0 dark:border-slate-800">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Daftar Label Obat ({labels.length})
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLabels((prev) => prev.map((l) => ({...l, included: true})))}
                    className="font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                  >
                    Pilih Semua
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setLabels((prev) => prev.map((l) => ({...l, included: false})))}
                    className="font-semibold text-slate-500 hover:underline"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {labels.map((l) => {
                  const isActive = activeLabel?.id === l.id;
                  const isLuar = l.labelType === 'LUAR';
                  return (
                    <div
                      key={l.id}
                      onClick={() => setActiveId(l.id)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        isActive
                          ? 'border-cyan-600 bg-cyan-50/50 dark:border-cyan-500 dark:bg-cyan-950/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label
                          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={l.included}
                            onChange={(e) => updateLabel(l.id, {included: e.target.checked})}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                              {l.nama}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              Qty: {l.qtyLabel} · Signa: <strong className="text-slate-700 dark:text-slate-200">{l.signa || '-'}</strong>
                            </div>
                          </div>
                        </label>
                        <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => updateLabel(l.id, {labelType: 'DALAM'})}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                              !isLuar
                                ? 'border-slate-800 bg-slate-900 text-white dark:border-slate-200 dark:bg-slate-100 dark:text-slate-900'
                                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            Putih
                          </button>
                          <button
                            type="button"
                            onClick={() => updateLabel(l.id, {labelType: 'LUAR'})}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                              isLuar
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            Biru
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {activeLabel && (
                <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Edit Label: {activeLabel.nama}
                    </span>
                    <button
                      type="button"
                      onClick={() => applySignaToAll(activeLabel.signa)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                    >
                      <Copy className="h-3 w-3" />
                      <span>Terapkan Signa ke Semua</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Nama Obat / Racikan pada Label
                      </label>
                      <input
                        type="text"
                        value={activeLabel.nama}
                        onChange={(e) => updateLabel(activeLabel.id, {nama: e.target.value})}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Jumlah / Kemasan
                      </label>
                      <input
                        type="text"
                        value={activeLabel.qtyLabel}
                        onChange={(e) => updateLabel(activeLabel.id, {qtyLabel: e.target.value})}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Aturan Pakai (Signa)
                      </label>
                      <input
                        type="text"
                        value={activeLabel.signa}
                        onChange={(e) => updateLabel(activeLabel.id, {signa: e.target.value})}
                        placeholder="Contoh: 3 x 1 Sehari · Sesudah Makan"
                        className="mt-1 w-full rounded-lg border border-cyan-400 bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-cyan-700 dark:border-cyan-700 dark:bg-slate-800"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Catatan Tambahan (Opsional)
                      </label>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <input
                          type="text"
                          value={activeLabel.extraNote}
                          onChange={(e) => updateLabel(activeLabel.id, {extraNote: e.target.value})}
                          placeholder="Contoh: Habiskan · Kocok Dahulu · Simpan Kulkas"
                          className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        {['Habiskan (Antibiotik)', 'Kocok Dahulu', 'Simpan di Kulkas'].map((note) => (
                          <button
                            key={note}
                            type="button"
                            onClick={() => updateLabel(activeLabel.id, {extraNote: note})}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            {note}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Quick Signa Presets */}
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Pilih Cepat Template Aturan Pakai:
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {allPresets.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => updateLabel(activeLabel.id, {signa: preset})}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                            activeLabel.signa === preset
                              ? 'border-cyan-700 bg-cyan-700 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <input
                        type="text"
                        value={newPresetInput}
                        onChange={(e) => setNewPresetInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomPreset();
                          }
                        }}
                        placeholder="Simpan template signa kustom..."
                        className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        onClick={addCustomPreset}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Simpan</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right: Live Etiket Preview */}
            <div className="min-h-0 overflow-y-auto bg-slate-100 p-4 lg:col-span-6 dark:bg-slate-950">
              <div className="mb-2.5 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  Pratinjau Etiket ({selectedLabels.length} lembar)
                </span>
                <span className="text-[11px] text-slate-500">
                  Putih = Obat Dalam · Biru = Obat Luar
                </span>
              </div>
              {selectedLabels.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                  Centang minimal satu item di sebelah kiri untuk melihat pratinjau etiket.
                </div>
              ) : (
                <div
                  className={
                    layout === 'a4'
                      ? 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                      : 'mx-auto max-w-[300px] space-y-3'
                  }
                >
                  {selectedLabels.map((lbl) => (
                    <EtiketCardSheet
                      key={lbl.id}
                      label={lbl}
                      receipt={receipt}
                      profile={profile}
                      layout={layout}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Aturan pakai otomatis diingat per nama obat untuk transaksi berikutnya.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Selesai
              </button>
              <button
                type="button"
                disabled={selectedLabels.length === 0}
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak Etiket ({selectedLabels.length})</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {selectedLabels.length > 0 && (
        <PrintPortal pageCss={pageCss}>
          <div
            className={
              layout === 'a4'
                ? 'grid grid-cols-2 gap-3 bg-white p-0 text-black'
                : 'bg-white p-0 text-black'
            }
          >
            {selectedLabels.map((lbl) => (
              <EtiketCardSheet
                key={lbl.id}
                label={lbl}
                receipt={receipt}
                profile={profile}
                layout={layout}
                forPrint
              />
            ))}
          </div>
        </PrintPortal>
      )}
    </>
  );
};
