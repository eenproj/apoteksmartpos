import React, {useMemo, useRef} from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ImageUp,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  SwitchCamera,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import type {CameraDeviceOption, CameraZoomRange} from '../../services/barcodeScanner';
import {formatRupiah} from '../../services/security';

export interface CameraScanHistoryEntry {
  id: string;
  code: string;
  name: string;
  ok: boolean;
  message: string;
  time: string;
}

function isFrontCameraLabel(label: string): boolean {
  return /\b(front|user|selfie|depan|facetime)\b/i.test(label);
}

export const KasirCameraModal: React.FC<{
  open: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cartCount: number;
  cartTotal: number;
  multiScanMode: boolean;
  scanPaused: boolean;
  detectorSupported: boolean;
  scannerEngine: 'native' | 'wasm' | null;
  cameraError: string;
  cameraDevices: CameraDeviceOption[];
  selectedCameraId: string;
  zoomRange: CameraZoomRange | null;
  zoomValue: number;
  photoScanning: boolean;
  torchSupported: boolean;
  torchOn: boolean;
  lookupBusy: boolean;
  modalBarcodeInput: string;
  lastScanFeedback: CameraScanHistoryEntry | null;
  scanHistory: CameraScanHistoryEntry[];
  onToggleMultiScan: () => void;
  onTogglePause: () => void;
  onToggleTorch: () => void;
  onSelectCamera: (deviceId: string) => void;
  onChangeZoom: (zoom: number) => void;
  onRetryCamera: () => void;
  onScanPhotoFile: (file: File) => void;
  onResetCooldown: () => void;
  onChangeModalBarcode: (val: string) => void;
  onSubmitManualScan: (e: React.FormEvent) => void;
  onClose: () => void;
}> = ({
  open,
  videoRef,
  cartCount,
  cartTotal,
  multiScanMode,
  scanPaused,
  detectorSupported,
  scannerEngine,
  cameraError,
  cameraDevices,
  selectedCameraId,
  zoomRange,
  zoomValue,
  photoScanning,
  torchSupported,
  torchOn,
  lookupBusy,
  modalBarcodeInput,
  lastScanFeedback,
  scanHistory,
  onToggleMultiScan,
  onTogglePause,
  onToggleTorch,
  onSelectCamera,
  onChangeZoom,
  onRetryCamera,
  onScanPhotoFile,
  onResetCooldown,
  onChangeModalBarcode,
  onSubmitManualScan,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onScanPhotoFile(file);
  };

  const handleCycleZoom = () => {
    if (!zoomRange) return;
    const min = Math.max(0.5, Number(zoomRange.min.toFixed(1)));
    const max = Math.max(min, Number(zoomRange.max.toFixed(1)));
    if (max <= min) return;

    const presets = [min, 1.5, 2, 2.5, 3, max]
      .filter((v, idx, arr) => v >= min && v <= max && arr.findIndex((x) => Math.abs(x - v) < 0.15) === idx)
      .sort((a, b) => a - b);

    const next = presets.find((v) => v > zoomValue + 0.12) ?? min;
    onChangeZoom(Number(next.toFixed(1)));
  };

  const handleSwitchCamera = () => {
    if (cameraDevices.length <= 1) return;
    const nextIdx = (activeCameraIndex + 1) % cameraDevices.length;
    const nextDevice = cameraDevices[nextIdx];
    if (nextDevice?.deviceId) {
      onSelectCamera(nextDevice.deviceId);
    }
  };

  const canSwitchCamera = cameraDevices.length > 1;
  const canAdjustZoom = Boolean(zoomRange && zoomRange.max > zoomRange.min);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pemindai Barcode Kamera"
    >
      <div className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-h-[92dvh] sm:max-w-xl sm:rounded-2xl md:max-w-2xl lg:max-w-lg dark:border-slate-800 dark:bg-slate-900">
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
                <span className="truncate">Pemindai Barcode Kamera</span>
                {scannerEngine && !cameraError && (
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {scannerEngine === 'native' ? 'Native' : 'WASM'}
                  </span>
                )}
              </h3>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {cartCount} item ·{' '}
                <span className="font-mono font-semibold text-cyan-700 tabular-nums dark:text-cyan-400">
                  {formatRupiah(cartTotal)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemindai kamera"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 sm:h-9 sm:w-9 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5 sm:h-4 sm:w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:space-y-3.5 sm:p-5">
          {/* Manual barcode input */}
          <form onSubmit={onSubmitManualScan} className="flex items-stretch gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                type="text"
                inputMode="text"
                enterKeyHint="search"
                autoComplete="off"
                value={modalBarcodeInput}
                onChange={(e) => onChangeModalBarcode(e.target.value)}
                placeholder="Ketik / tembak barcode manual..."
                aria-label="Input barcode manual"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 pr-9 font-mono text-base text-slate-900 outline-none focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/15 sm:min-h-[40px] sm:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              {modalBarcodeInput && (
                <button
                  type="button"
                  onClick={() => onChangeModalBarcode('')}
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
              {lookupBusy ? 'Cari...' : 'Tambah'}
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
                  <div className="grid grid-cols-1 gap-2 pt-1 sm:flex sm:flex-wrap">
                    <button
                      type="button"
                      onClick={onRetryCamera}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-900 sm:min-h-[38px] dark:bg-amber-600 dark:hover:bg-amber-500"
                    >
                      <RefreshCw className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      <span>Coba Buka Kamera</span>
                    </button>
                    <button
                      type="button"
                      disabled={photoScanning}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 sm:min-h-[38px] dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                    >
                      <ImageUp className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      <span>{photoScanning ? 'Membaca Foto...' : 'Pindai dari Foto'}</span>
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
                      : multiScanMode
                        ? 'Siap Multi-Scan'
                        : 'Siap Pindai'}
                </span>
              </div>

              {/* Top-right scanned counter */}
              {scanHistory.length > 0 && (
                <div className="absolute top-2.5 right-2.5 rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-1 font-mono text-[11px] font-bold text-cyan-300 tabular-nums backdrop-blur-md">
                  {scanHistory.filter((h) => h.ok).length} terpindai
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

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Pilih foto barcode untuk dipindai"
          />

          {/* Single-row control buttons: Jeda, Flash, Scan Foto, Scan Ulang */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={Boolean(cameraError) || !detectorSupported}
              onClick={onTogglePause}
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
              onClick={onToggleTorch}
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
              disabled={photoScanning || lookupBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[50px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-45 sm:min-h-[42px] sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ImageUp className="h-4 w-4 shrink-0" />
              <span className="truncate whitespace-nowrap">
                {photoScanning ? 'Proses...' : 'Scan Foto'}
              </span>
            </button>

            <button
              type="button"
              onClick={onResetCooldown}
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
                {multiScanMode
                  ? 'Aktif — pindai banyak barang beruntun tanpa menutup layar.'
                  : 'Nonaktif — layar otomatis tertutup setelah 1 barcode terbaca.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={multiScanMode}
              onClick={onToggleMultiScan}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                multiScanMode ? 'bg-cyan-700' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  multiScanMode ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Last scan feedback */}
          {lastScanFeedback && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                lastScanFeedback.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
              }`}
            >
              {lastScanFeedback.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0 flex-1">
                <div className="break-words font-bold">
                  {lastScanFeedback.ok ? lastScanFeedback.name : `Barcode: ${lastScanFeedback.code}`}
                </div>
                <div className="text-[11px] opacity-90">{lastScanFeedback.message}</div>
              </div>
              <span className="shrink-0 font-mono text-[10px] opacity-75">{lastScanFeedback.time}</span>
            </div>
          )}

          {/* Scan history */}
          {scanHistory.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                Riwayat Pindai Sesi Ini ({scanHistory.length})
              </div>
              <div className="max-h-36 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {scanHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                        {item.ok ? item.name : item.code}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-500">
                        {item.code} · {item.ok ? '+1 ke keranjang' : item.message}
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
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 sm:min-h-[40px] sm:w-auto sm:text-xs dark:bg-cyan-700 dark:hover:bg-cyan-800"
          >
            Selesai &amp; Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
