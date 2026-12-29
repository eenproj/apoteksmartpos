import React, {Suspense, lazy, useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  Bluetooth,
  Cable,
  CheckCircle2,
  Eye,
  FileCode2,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Unplug,
  Usb,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {
  buildReceiptEscPosBytes,
  buildSampleReceipt,
} from '../services/thermalPrinter';
import type {ReceiptPrefs, SaleReceipt} from '../types/apotek';

const ThermalReceiptSheet = lazy(() =>
  import('../components/ReceiptPreviewModal').then((m) => ({
    default: m.ThermalReceiptSheet,
  })),
);

const ReceiptPreviewModal = lazy(() =>
  import('../components/ReceiptPreviewModal').then((m) => ({
    default: m.ReceiptPreviewModal,
  })),
);

export type ReceiptFormatPresetId =
  | 'mini58'
  | 'standard80'
  | 'pharmacyLicensed'
  | 'paperSaver';

export interface ReceiptFormatPreset {
  id: ReceiptFormatPresetId;
  label: string;
  description: string;
  patch: Partial<ReceiptPrefs>;
}

export const RECEIPT_FORMAT_PRESETS: ReceiptFormatPreset[] = [
  {
    id: 'mini58',
    label: 'Mini 58mm',
    description: 'Ringkas untuk printer Bluetooth portabel 58 mm (32 kolom).',
    patch: {
      receiptWidth: '58',
      charsPerLine: 32,
      fontSize: '10',
      headerAlign: 'center',
      showLogo: true,
      showAddress: true,
      showLicenseInfo: false,
      showReceiptNo: true,
      showCashier: true,
      showPayment: true,
      showTransactionType: false,
      showBatchInfo: false,
      showSubtotal: true,
      showDiscount: true,
      showTax: true,
      showCashInfo: true,
      showThankYou: true,
    },
  },
  {
    id: 'standard80',
    label: 'Standar 80mm',
    description: 'Format kasir desktop lengkap 80 mm (48 kolom).',
    patch: {
      receiptWidth: '80',
      charsPerLine: 48,
      fontSize: '11',
      headerAlign: 'center',
      showLogo: true,
      showAddress: true,
      showLicenseInfo: true,
      showReceiptNo: true,
      showCashier: true,
      showPayment: true,
      showTransactionType: true,
      showBatchInfo: true,
      showSubtotal: true,
      showDiscount: true,
      showTax: true,
      showCashInfo: true,
      showThankYou: true,
    },
  },
  {
    id: 'pharmacyLicensed',
    label: 'Apotek Resep + Izin',
    description: 'Menampilkan SIA/SIPA, no. resep, dan batch/ED lengkap.',
    patch: {
      receiptWidth: '80',
      charsPerLine: 42,
      fontSize: '11',
      headerAlign: 'center',
      showLogo: true,
      showAddress: true,
      showLicenseInfo: true,
      showReceiptNo: true,
      showCashier: true,
      showPayment: true,
      showTransactionType: true,
      showBatchInfo: true,
      showSubtotal: true,
      showDiscount: true,
      showTax: true,
      showCashInfo: true,
      showThankYou: true,
    },
  },
  {
    id: 'paperSaver',
    label: 'Hemat Kertas',
    description: 'Tanpa logo/alamat/catatan panjang untuk efisiensi rol.',
    patch: {
      receiptWidth: '58',
      charsPerLine: 32,
      fontSize: '9',
      headerAlign: 'left',
      showLogo: false,
      showAddress: false,
      showLicenseInfo: false,
      showReceiptNo: true,
      showCashier: false,
      showPayment: true,
      showTransactionType: false,
      showBatchInfo: false,
      showSubtotal: false,
      showDiscount: true,
      showTax: false,
      showCashInfo: true,
      showThankYou: false,
    },
  },
];

export function applyReceiptFormatPreset(
  current: ReceiptPrefs,
  presetId: ReceiptFormatPresetId,
): ReceiptPrefs {
  const preset = RECEIPT_FORMAT_PRESETS.find((item) => item.id === presetId);
  if (!preset) return current;
  return {
    ...current,
    ...preset.patch,
  };
}

function normalizeComparablePrefs(prefs: ReceiptPrefs): Omit<ReceiptPrefs, 'updatedAt'> {
  const {updatedAt: _updatedAt, ...rest} = prefs;
  return rest;
}

export const PrinterSettingsPage: React.FC = () => {
  const {
    user,
    profile,
    receiptPrefs,
    saveReceiptPrefs,
    resetReceiptPrefs,
    printerState,
    connectThermalPrinter,
    disconnectThermalPrinter,
    testPrintThermal,
    askConfirm,
    showToast,
  } = useApotek();

  const [rcptDraft, setRcptDraft] = useState<ReceiptPrefs>(receiptPrefs);
  const [browserPreviewOpen, setBrowserPreviewOpen] = useState(false);

  useEffect(() => {
    setRcptDraft(receiptPrefs);
  }, [receiptPrefs]);

  const cashierName = user?.nama || user?.username || 'Kasir Apotek';

  const sampleReceipt = useMemo<SaleReceipt>(
    () => buildSampleReceipt(cashierName),
    [cashierName],
  );

  const isDirty = useMemo(
    () =>
      JSON.stringify(normalizeComparablePrefs(rcptDraft)) !==
      JSON.stringify(normalizeComparablePrefs(receiptPrefs)),
    [rcptDraft, receiptPrefs],
  );

  const escPosBytesCount = useMemo(() => {
    try {
      return buildReceiptEscPosBytes(sampleReceipt, profile, rcptDraft, {
        cashierName,
      }).byteLength;
    } catch {
      return 0;
    }
  }, [cashierName, profile, rcptDraft, sampleReceipt]);

  const selectedTransport =
    rcptDraft.preferredTransport === 'usb' || rcptDraft.preferredTransport === 'serial'
      ? rcptDraft.preferredTransport
      : 'bluetooth';

  const anyHardwareSupported =
    printerState.supported.bluetooth ||
    printerState.supported.usb ||
    printerState.supported.serial;

  const effectiveCols =
    rcptDraft.charsPerLine || (rcptDraft.receiptWidth === '58' ? 32 : 48);

  const handleApplyPreset = (presetId: ReceiptFormatPresetId) => {
    const preset = RECEIPT_FORMAT_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setRcptDraft((prev) => applyReceiptFormatPreset(prev, presetId));
    showToast(`Preset "${preset.label}" diterapkan ke draf.`, 'info');
  };

  const handleDisconnect = async () => {
    const ok = await askConfirm({
      title: 'Putuskan Koneksi Printer',
      message: `Putuskan sambungan dari "${printerState.deviceName || 'printer thermal'}"? Anda dapat menghubungkannya kembali kapan saja.`,
      confirmText: 'Ya, Putuskan',
      danger: true,
    });
    if (!ok) return;
    await disconnectThermalPrinter();
  };

  const handleResetDefault = async () => {
    const ok = await askConfirm({
      title: 'Reset Pengaturan Struk',
      message:
        'Kembalikan semua kustomisasi header, footer, ukuran kertas, dan elemen struk ke setelan bawaan?',
      confirmText: 'Ya, Reset Default',
      danger: true,
    });
    if (!ok) return;
    resetReceiptPrefs();
  };

  const handleSavePrefs = async () => {
    const transportLabel =
      selectedTransport === 'bluetooth'
        ? 'Bluetooth (BLE)'
        : selectedTransport === 'usb'
          ? 'USB (WebUSB)'
          : `USB Serial (${rcptDraft.serialBaudRate || 9600} bps)`;
    const alignLabel = rcptDraft.headerAlign === 'left' ? 'Rata Kiri' : 'Rata Tengah';
    const ok = await askConfirm({
      title: 'Simpan Pengaturan Struk',
      message: `Terapkan format struk ini? Kertas ${rcptDraft.receiptWidth} mm, ${effectiveCols} kolom, ${alignLabel}, transport ${transportLabel}, cetak otomatis ${rcptDraft.autoPrintThermal ? 'aktif' : 'nonaktif'}, auto-cut ${rcptDraft.autoCut ? 'aktif' : 'nonaktif'}.`,
      confirmText: 'Ya, Simpan',
    });
    if (!ok) return;
    saveReceiptPrefs(rcptDraft);
  };

  return (
    <>
      <div className="space-y-4 sm:space-y-5">
        {/* Header & Quick Presets */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Pengaturan Printer Thermal &amp; Format Struk
                </h1>
                {isDirty && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    Belum Disimpan
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Konfigurasi koneksi Bluetooth/USB/Serial ESC/POS, ukuran kertas 58 mm atau 80 mm, serta tampilan kop dan elemen struk apotek.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBrowserPreviewOpen(true)}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Tes Cetak Browser</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSavePrefs()}
                disabled={!isDirty}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-45 sm:min-h-0"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Perubahan</span>
              </button>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Preset Format Struk Cepat</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {RECEIPT_FORMAT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.id)}
                  className="group rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-cyan-500 hover:bg-cyan-50/50 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-cyan-600 dark:hover:bg-cyan-950/25"
                >
                  <div className="text-xs font-bold text-slate-900 group-hover:text-cyan-800 dark:text-white dark:group-hover:text-cyan-300">
                    {preset.label}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {preset.description}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="grid min-w-0 max-w-full grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
          <div className="space-y-4 sm:space-y-5 xl:col-span-7">
            {/* Koneksi Printer Thermal */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Koneksi Printer Thermal (Bluetooth / USB)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Cetak struk penjualan ESC/POS langsung ke printer thermal 58 mm atau 80 mm.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold sm:bg-transparent sm:p-0 dark:bg-slate-800/50 sm:dark:bg-transparent">
                  {printerState.connected ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span className="break-words">
                        Terhubung · {printerState.deviceName}
                        {printerState.transport
                          ? ` (${printerState.transport.toUpperCase()})`
                          : ''}
                      </span>
                    </span>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      {rcptDraft.printerName
                        ? `Terakhir: ${rcptDraft.printerName} (Belum aktif)`
                        : 'Belum terhubung'}
                    </span>
                  )}
                </div>
              </div>

              {/* Hardware compatibility status strip */}
              <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    {
                      label: 'Bluetooth BLE',
                      ok: printerState.supported.bluetooth,
                    },
                    {
                      label: 'WebUSB',
                      ok: printerState.supported.usb,
                    },
                    {
                      label: 'Web Serial',
                      ok: printerState.supported.serial,
                    },
                    {
                      label: 'Konteks HTTPS',
                      ok: printerState.supported.secureContext,
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.label}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      item.ok
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400'
                    }`}
                  >
                    {item.label === 'Konteks HTTPS' ? (
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          item.ok ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                    )}
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>

              {/* Transport selector */}
              <div className="no-scrollbar mt-4 flex w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:gap-2 dark:bg-slate-800/80">
                {(
                  [
                    {
                      id: 'bluetooth',
                      short: 'Bluetooth',
                      label: 'Bluetooth (BLE)',
                      icon: Bluetooth,
                      ok: printerState.supported.bluetooth,
                    },
                    {
                      id: 'usb',
                      short: 'USB',
                      label: 'USB (WebUSB)',
                      icon: Usb,
                      ok: printerState.supported.usb,
                    },
                    {
                      id: 'serial',
                      short: 'Serial',
                      label: 'USB Serial (COM)',
                      icon: Cable,
                      ok: printerState.supported.serial,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = selectedTransport === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() =>
                        setRcptDraft({...rcptDraft, preferredTransport: tab.id})
                      }
                      className={`inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition sm:px-3 ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="sm:hidden">{tab.short}</span>
                      <span className="hidden sm:inline">{tab.label}</span>
                      {!tab.ok && (
                        <span className="sr-only"> (tidak didukung browser ini)</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedTransport === 'serial' && (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                  <label
                    htmlFor="printer-serial-baud"
                    className="font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Baud Rate Serial:
                  </label>
                  <select
                    id="printer-serial-baud"
                    value={rcptDraft.serialBaudRate || 9600}
                    onChange={(e) =>
                      setRcptDraft({
                        ...rcptDraft,
                        serialBaudRate: Number(e.target.value) || 9600,
                      })
                    }
                    className="rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    {[9600, 19200, 38400, 115200].map((rate) => (
                      <option key={rate} value={rate}>
                        {rate} bps
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Gunakan 9600 bps untuk sebagian besar printer 58 mm / 80 mm atau COM Bluetooth SPP.
                  </span>
                </div>
              )}

              {printerState.lastError && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold">Kendala Koneksi / Cetak</div>
                    <div className="mt-0.5 break-words">{printerState.lastError}</div>
                  </div>
                </div>
              )}

              {!anyHardwareSupported && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  Browser ini belum mendukung Web Bluetooth, WebUSB, atau Web Serial. Gunakan Chrome atau Edge pada desktop/Android (HTTPS) untuk cetak langsung, atau tetap gunakan fitur Tes Cetak Browser.
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  disabled={
                    printerState.connecting ||
                    (selectedTransport === 'bluetooth' && !printerState.supported.bluetooth) ||
                    (selectedTransport === 'usb' && !printerState.supported.usb) ||
                    (selectedTransport === 'serial' && !printerState.supported.serial)
                  }
                  onClick={() => void connectThermalPrinter(selectedTransport)}
                  className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-40 sm:min-h-0 sm:w-auto"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>
                    {printerState.connecting
                      ? 'Menghubungkan...'
                      : printerState.connected
                        ? 'Ganti / Hubungkan Ulang'
                        : 'Hubungkan Printer'}
                  </span>
                </button>

                {printerState.connected && (
                  <div className="flex w-full gap-2 sm:w-auto">
                    <button
                      type="button"
                      disabled={printerState.printing}
                      onClick={() => void testPrintThermal(rcptDraft)}
                      className="inline-flex min-h-[40px] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 disabled:opacity-40 sm:min-h-0 sm:flex-none dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/30"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>
                        {printerState.printing ? 'Mencetak...' : 'Tes Cetak Thermal'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisconnect()}
                      className="inline-flex min-h-[40px] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      <span>Putuskan</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setBrowserPreviewOpen(true)}
                  className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:w-auto dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Tes Cetak Browser</span>
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 dark:border-slate-800">
                <label className="flex items-center gap-2">
                  <input
                    id="printer-auto-print"
                    type="checkbox"
                    checked={Boolean(rcptDraft.autoPrintThermal)}
                    onChange={(e) =>
                      setRcptDraft({...rcptDraft, autoPrintThermal: e.target.checked})
                    }
                  />
                  <span>Cetak otomatis ke thermal setelah bayar di Kasir</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    id="printer-auto-cut"
                    type="checkbox"
                    checked={Boolean(rcptDraft.autoCut)}
                    onChange={(e) =>
                      setRcptDraft({...rcptDraft, autoCut: e.target.checked})
                    }
                  />
                  <span>Potong kertas otomatis (Auto-Cut ESC/POS)</span>
                </label>
              </div>
            </section>

            {/* Kustom Header & Footer Apotek */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Kustomisasi Header &amp; Footer Apotek
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sesuaikan identitas kop apotek, informasi izin, serta catatan kaki atau ketentuan retur pada struk.
              </p>

              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="rcpt-header-title"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Judul Header Struk (Opsional)
                    </label>
                    <input
                      id="rcpt-header-title"
                      type="text"
                      maxLength={80}
                      value={rcptDraft.headerTitle}
                      onChange={(e) =>
                        setRcptDraft({...rcptDraft, headerTitle: e.target.value})
                      }
                      placeholder={profile.namaApotek || 'Otomatis memakai Nama Apotek'}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rcpt-header-subtitle"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Sub-judul / Slogan Apotek
                    </label>
                    <input
                      id="rcpt-header-subtitle"
                      type="text"
                      maxLength={120}
                      value={rcptDraft.headerSubtitle}
                      onChange={(e) =>
                        setRcptDraft({...rcptDraft, headerSubtitle: e.target.value})
                      }
                      placeholder="Contoh: Apotek Berizin Resmi · Buka 07.00–22.00"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="rcpt-header-extra"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Baris Info Tambahan Header (Multi-baris)
                  </label>
                  <textarea
                    id="rcpt-header-extra"
                    rows={2}
                    maxLength={240}
                    value={rcptDraft.headerExtraLines}
                    onChange={(e) =>
                      setRcptDraft({...rcptDraft, headerExtraLines: e.target.value})
                    }
                    placeholder={'Contoh: WhatsApp: 0812-3456-7890\nInstagram: @apoteksehat'}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                  <label className="flex items-center gap-2">
                    <input
                      id="rcpt-show-logo"
                      type="checkbox"
                      checked={Boolean(rcptDraft.showLogo)}
                      onChange={(e) =>
                        setRcptDraft({...rcptDraft, showLogo: e.target.checked})
                      }
                    />
                    <span>Tampilkan logo apotek (jika profil memiliki logo)</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      id="rcpt-show-address"
                      type="checkbox"
                      checked={Boolean(rcptDraft.showAddress)}
                      onChange={(e) =>
                        setRcptDraft({...rcptDraft, showAddress: e.target.checked})
                      }
                    />
                    <span>Tampilkan alamat lengkap apotek</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      id="rcpt-show-license"
                      type="checkbox"
                      checked={Boolean(rcptDraft.showLicenseInfo)}
                      onChange={(e) =>
                        setRcptDraft({...rcptDraft, showLicenseInfo: e.target.checked})
                      }
                    />
                    <span>Tampilkan No. SIA, SIPA, Apoteker &amp; Telp</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <label htmlFor="rcpt-header-align" className="font-semibold">
                      Perataan Header:
                    </label>
                    <select
                      id="rcpt-header-align"
                      value={rcptDraft.headerAlign}
                      onChange={(e) =>
                        setRcptDraft({
                          ...rcptDraft,
                          headerAlign: e.target.value as 'center' | 'left',
                        })
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="center">Tengah</option>
                      <option value="left">Kiri</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <input
                      id="rcpt-show-thankyou"
                      type="checkbox"
                      checked={Boolean(rcptDraft.showThankYou)}
                      onChange={(e) =>
                        setRcptDraft({...rcptDraft, showThankYou: e.target.checked})
                      }
                    />
                    <span>Tampilkan Footer Penutup Struk</span>
                  </label>

                  {rcptDraft.showThankYou && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="rcpt-footer-text"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Pesan Utama Footer
                        </label>
                        <textarea
                          id="rcpt-footer-text"
                          rows={2}
                          maxLength={200}
                          value={rcptDraft.footerText}
                          onChange={(e) =>
                            setRcptDraft({...rcptDraft, footerText: e.target.value})
                          }
                          placeholder={'Terima kasih telah berbelanja.\nSemoga lekas sehat.'}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="rcpt-footer-note"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Catatan Tambahan / Syarat Retur
                        </label>
                        <textarea
                          id="rcpt-footer-note"
                          rows={2}
                          maxLength={240}
                          value={rcptDraft.footerNote}
                          onChange={(e) =>
                            setRcptDraft({...rcptDraft, footerNote: e.target.value})
                          }
                          placeholder="Contoh: Retur maksimal 3 hari disertai struk asli & kemasan utuh."
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Ukuran Kertas & Isi Detail Struk */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Ukuran Kertas &amp; Elemen Struk
              </h2>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
                <div>
                  <label
                    htmlFor="rcpt-width"
                    className="block text-[11px] font-semibold sm:text-xs"
                  >
                    Lebar Kertas
                  </label>
                  <select
                    id="rcpt-width"
                    value={rcptDraft.receiptWidth}
                    onChange={(e) => {
                      const nextW = e.target.value as '58' | '80';
                      setRcptDraft({
                        ...rcptDraft,
                        receiptWidth: nextW,
                        charsPerLine: nextW === '58' ? 32 : 48,
                      });
                    }}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="58">58 mm (Mini)</option>
                    <option value="80">80 mm (Standar)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="rcpt-font-size"
                    className="block text-[11px] font-semibold sm:text-xs"
                  >
                    Ukuran Huruf
                  </label>
                  <select
                    id="rcpt-font-size"
                    value={rcptDraft.fontSize}
                    onChange={(e) =>
                      setRcptDraft({...rcptDraft, fontSize: e.target.value})
                    }
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                  >
                    {['9', '10', '11', '12', '13'].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} px
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label
                    htmlFor="rcpt-chars-per-line"
                    className="block text-[11px] font-semibold sm:text-xs"
                  >
                    Kolom Karakter ESC/POS
                  </label>
                  <select
                    id="rcpt-chars-per-line"
                    value={effectiveCols}
                    onChange={(e) =>
                      setRcptDraft({
                        ...rcptDraft,
                        charsPerLine: Number(e.target.value) || 32,
                      })
                    }
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={32}>32 kolom (58 mm)</option>
                    <option value={42}>42 kolom (80 mm rapat)</option>
                    <option value={48}>48 kolom (80 mm standar)</option>
                  </select>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs sm:grid-cols-2 sm:gap-2 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 dark:border-slate-800 dark:bg-slate-800/40 sm:dark:bg-transparent">
                {(
                  [
                    ['showReceiptNo', 'Tampilkan nomor struk'],
                    ['showCashier', 'Tampilkan nama kasir / petugas'],
                    ['showPayment', 'Tampilkan metode pembayaran'],
                    ['showTransactionType', 'Tampilkan jenis transaksi & no. resep'],
                    ['showBatchInfo', 'Tampilkan nomor batch & tanggal kadaluarsa'],
                    ['showSubtotal', 'Tampilkan subtotal'],
                    ['showDiscount', 'Tampilkan diskon'],
                    ['showTax', 'Tampilkan pajak'],
                    ['showCashInfo', 'Tampilkan uang diterima & kembalian'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex min-h-[30px] items-center gap-2 sm:min-h-0"
                  >
                    <input
                      id={`rcpt-opt-${key}`}
                      type="checkbox"
                      checked={Boolean(rcptDraft[key])}
                      onChange={(e) =>
                        setRcptDraft({...rcptDraft, [key]: e.target.checked})
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 dark:border-slate-800">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => void handleResetDefault()}
                    className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:w-auto dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Default</span>
                  </button>
                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => setRcptDraft(receiptPrefs)}
                      className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold whitespace-nowrap text-amber-800 hover:bg-amber-100 sm:min-h-0 sm:w-auto dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                    >
                      <span>Batalkan Perubahan</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleSavePrefs()}
                  className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 sm:min-h-0 sm:w-auto"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Simpan Pengaturan Struk</span>
                </button>
              </div>
            </section>
          </div>

          {/* Live Receipt Preview */}
          <aside className="xl:col-span-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:sticky xl:top-20 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Pratinjau Langsung Struk
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Kertas {rcptDraft.receiptWidth} mm · {effectiveCols} kolom ·{' '}
                    {rcptDraft.headerAlign === 'left' ? 'Rata Kiri' : 'Rata Tengah'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBrowserPreviewOpen(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Cetak</span>
                  </button>
                  {printerState.connected && (
                    <button
                      type="button"
                      disabled={printerState.printing}
                      onClick={() => void testPrintThermal(rcptDraft)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-700 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 disabled:opacity-40 dark:border-cyan-500 dark:text-cyan-300"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Thermal</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <FileCode2 className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                  <span>Payload ESC/POS</span>
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {escPosBytesCount} byte
                  {rcptDraft.autoCut ? ' · Auto-Cut' : ''}
                </span>
              </div>

              <div className="mt-3 max-h-[70vh] overflow-y-auto rounded-xl bg-slate-100 p-3 sm:mt-4 sm:p-4 dark:bg-slate-950">
                <Suspense
                  fallback={
                    <div className="skeleton-shimmer min-h-[380px] w-full rounded-xl" />
                  }
                >
                  <ThermalReceiptSheet
                    receipt={sampleReceipt}
                    profile={profile}
                    prefs={rcptDraft}
                    cashierName={cashierName}
                  />
                </Suspense>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {browserPreviewOpen && (
        <Suspense fallback={null}>
          <ReceiptPreviewModal
            receipt={sampleReceipt}
            prefsOverride={rcptDraft}
            onClose={() => setBrowserPreviewOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
};
