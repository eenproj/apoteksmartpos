import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ImageUp,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  Search,
  SwitchCamera,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import {
  createBarcodeDetector,
  detectBarcodeFromImageFile,
  listVideoInputDevices,
  openCameraMediaStream,
  type CameraDeviceOption,
  type CameraZoomRange,
  type UnifiedBarcodeDetector,
} from '../services/barcodeScanner';
import {parseLocationScanPayload} from '../services/locationQr';

function isFrontCameraLabel(label: string): boolean {
  return /\b(front|user|selfie|depan|facetime)\b/i.test(label);
}

export interface LocationQrScannerModalProps {
  open: boolean;
  onDetected: (rawCode: string, parsedCode: string) => void;
  onClose: () => void;
}

export const LocationQrScannerModal: React.FC<LocationQrScannerModalProps> = ({
  open,
  onDetected,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<UnifiedBarcodeDetector | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const lastHandledRef = useRef<{code: string; at: number}>({code: '', at: 0});
  const mountedRef = useRef(true);

  const [cameraError, setCameraError] = useState('');
  const [detectorSupported, setDetectorSupported] = useState(true);
  const [scanPaused, setScanPaused] = useState(false);
  const [photoScanning, setPhotoScanning] = useState(false);
  const [cameraDevices, setCameraDevices] = useState<CameraDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<CameraZoomRange | null>(null);
  const [zoomValue, setZoomValue] = useState(1);
  const [manualInput, setManualInput] = useState('');
  const [scanErrorNote, setScanErrorNote] = useState('');

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
    setZoomRange(null);
    setZoomValue(1);
  }, []);

  const handleRawHit = useCallback(
    (rawValue: string) => {
      const clean = String(rawValue || '').trim();
      if (!clean) return;
      const now = Date.now();
      if (lastHandledRef.current.code === clean && now - lastHandledRef.current.at < 2000) {
        return;
      }
      const parsed = parseLocationScanPayload(clean);
      if (!parsed) {
        setScanErrorNote(`QR terbaca ("${clean.slice(0, 40)}"), namun bukan kode ID Lokasi.`);
        return;
      }
      lastHandledRef.current = {code: clean, at: now};
      setScanErrorNote('');
      onDetected(clean, parsed);
    },
    [onDetected],
  );

  const startCamera = useCallback(
    async (opts?: {deviceId?: string; facing?: 'environment' | 'user'}) => {
      stopCamera();
      setCameraError('');
      setScanErrorNote('');
      try {
        const stream = await openCameraMediaStream({
          deviceId: opts?.deviceId,
          facingMode: opts?.facing || facingMode,
        });
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
            zoom?: {min: number; max: number; step?: number};
          };
          setTorchSupported(Boolean(caps.torch));
          if (caps.zoom && Number.isFinite(caps.zoom.min) && Number.isFinite(caps.zoom.max)) {
            setZoomRange({
              min: caps.zoom.min,
              max: caps.zoom.max,
              step: caps.zoom.step || 0.5,
            });
            setZoomValue(Math.max(caps.zoom.min, 1));
          }
        }

        const devices = await listVideoInputDevices();
        if (mountedRef.current) {
          setCameraDevices(devices);
          const activeId = track?.getSettings?.().deviceId;
          if (activeId) setSelectedCameraId(activeId);
        }

        if (!detectorRef.current) {
          try {
            const {detector} = await createBarcodeDetector(['qr_code', 'code_128', 'code_39']);
            detectorRef.current = detector;
            if (mountedRef.current) setDetectorSupported(true);
          } catch {
            if (mountedRef.current) setDetectorSupported(false);
          }
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Izin kamera ditolak oleh browser. Aktifkan izin kamera atau gunakan input manual / Scan Foto.'
            : err instanceof Error
              ? err.message
              : 'Kamera tidak dapat dibuka pada perangkat ini.';
        setCameraError(message);
      }
    },
    [facingMode, stopCamera],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setScanPaused(false);
      setManualInput('');
      setScanErrorNote('');
      lastHandledRef.current = {code: '', at: 0};
      return;
    }
    void startCamera();
  }, [open, startCamera, stopCamera]);

  useEffect(() => {
    if (!open || scanPaused || cameraError || !detectorSupported) return;
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
    }
    let busy = false;
    scanTimerRef.current = window.setInterval(async () => {
      if (busy || !detectorRef.current || !videoRef.current) return;
      const video = videoRef.current;
      if (video.readyState < 2 || video.videoWidth === 0) return;
      busy = true;
      try {
        const hits = await detectorRef.current.detect(video);
        const found = hits.find((h) => h.rawValue?.trim())?.rawValue?.trim();
        if (found) {
          handleRawHit(found);
        }
      } catch {
        // Abaikan frame yang gagal didekode
      } finally {
        busy = false;
      }
    }, 320);
    return () => {
      if (scanTimerRef.current !== null) {
        window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [open, scanPaused, cameraError, detectorSupported, handleRawHit]);

  const activeCameraIndex = useMemo(() => {
    if (cameraDevices.length === 0) return -1;
    const found = cameraDevices.findIndex((d) => d.deviceId === selectedCameraId);
    return found >= 0 ? found : 0;
  }, [cameraDevices, selectedCameraId]);

  const activeCameraLabel = useMemo(() => {
    if (activeCameraIndex < 0) return facingMode === 'user' ? 'Kamera Depan' : 'Kamera Belakang';
    const rawLabel = cameraDevices[activeCameraIndex]?.label || '';
    return isFrontCameraLabel(rawLabel) ? 'Kamera Depan' : 'Kamera Belakang';
  }, [activeCameraIndex, cameraDevices, facingMode]);

  if (!open) return null;

  const canAdjustZoom = Boolean(zoomRange && zoomRange.max > zoomRange.min);
  const canSwitchCamera = cameraDevices.length > 1;

  const handleCycleZoom = async () => {
    if (!zoomRange) return;
    const steps = [1, 1.5, 2, 3].filter((v) => v >= zoomRange.min && v <= zoomRange.max);
    const nextZoom =
      steps.length > 1
        ? steps[(steps.findIndex((v) => Math.abs(v - zoomValue) < 0.15) + 1) % steps.length]
        : Math.min(zoomRange.max, zoomValue + zoomRange.step > zoomRange.max ? zoomRange.min : zoomValue + zoomRange.step);
    const track = streamRef.current?.getVideoTracks()[0];
    if (track) {
      try {
        await track.applyConstraints({
          advanced: [{zoom: nextZoom} as MediaTrackConstraintSet],
        });
        setZoomValue(nextZoom);
      } catch {
        // Perangkat menolak constraint zoom
      }
    }
  };

  const handleSwitchCamera = () => {
    if (cameraDevices.length > 1) {
      const nextIdx = (activeCameraIndex + 1) % cameraDevices.length;
      const nextDevice = cameraDevices[nextIdx];
      if (nextDevice) {
        setSelectedCameraId(nextDevice.deviceId);
        void startCamera({deviceId: nextDevice.deviceId});
        return;
      }
    }
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    void startCamera({facing: nextFacing});
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Torch gagal diubah
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoScanning(true);
    setScanErrorNote('');
    try {
      const code = await detectBarcodeFromImageFile(file, detectorRef.current);
      if (code) {
        handleRawHit(code);
      } else {
        setScanErrorNote('QR Code lokasi tidak terdeteksi pada foto tersebut.');
      }
    } catch {
      setScanErrorNote('Gagal membaca foto QR Code.');
    } finally {
      setPhotoScanning(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleRawHit(manualInput.trim());
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pemindai QR Code ID Lokasi Rak"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-cyan-50 p-1.5 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pindai QR ID Lokasi Rak
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Arahkan kamera ke label LOC atau QR URL rak
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemindai QR lokasi"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Manual fallback input */}
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Ketik kode rak (mis. RAK-A-02 / LOC:RAK-A-02)"
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-cyan-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={!manualInput.trim()}
              className="shrink-0 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
            >
              Buka
            </button>
          </form>

          {/* Viewfinder with floating bottom-corner dark frosted capsules */}
          {cameraError ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="font-bold">Kamera tidak dapat dibuka</p>
                  <p className="leading-relaxed opacity-90">{cameraError}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-800 px-3 py-2 text-xs font-bold text-white hover:bg-amber-900 dark:bg-amber-600"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Coba Lagi</span>
                    </button>
                    <button
                      type="button"
                      disabled={photoScanning}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                    >
                      <ImageUp className="h-3.5 w-3.5" />
                      <span>{photoScanning ? 'Membaca...' : 'Scan Foto'}</span>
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
                className="aspect-[4/3] w-full object-cover"
              />

              {/* Square QR target reticle */}
              <div className="pointer-events-none absolute inset-x-0 top-10 bottom-12 flex items-center justify-center px-6">
                <div className="h-44 w-44 rounded-2xl border-2 border-cyan-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.34)]" />
              </div>

              {/* Live status badge */}
              <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                <span
                  className={`h-2 w-2 rounded-full ${
                    scanPaused ? 'bg-amber-400' : 'animate-pulse bg-emerald-400'
                  }`}
                />
                <span>{scanPaused ? 'Dijeda' : 'Siap Pindai QR'}</span>
              </div>

              {/* Bottom-left floating Zoom capsule */}
              <button
                type="button"
                disabled={!canAdjustZoom}
                onClick={() => void handleCycleZoom()}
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
            onChange={(e) => void handlePhotoChange(e)}
            className="hidden"
          />

          {/* Single-row controls: Jeda, Flash, Scan Foto, Scan Ulang */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={Boolean(cameraError) || !detectorSupported}
              onClick={() => setScanPaused((p) => !p)}
              className="inline-flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 sm:min-h-[40px] sm:flex-row sm:gap-1.5 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
            >
              {scanPaused ? <Play className="h-4 w-4 shrink-0" /> : <Pause className="h-4 w-4 shrink-0" />}
              <span className="truncate whitespace-nowrap">{scanPaused ? 'Lanjut' : 'Jeda'}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(cameraError) || !torchSupported}
              onClick={() => void handleToggleTorch()}
              className={`inline-flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-[11px] font-semibold disabled:opacity-45 sm:min-h-[40px] sm:flex-row sm:gap-1.5 ${
                torchOn
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
              }`}
            >
              <Zap className="h-4 w-4 shrink-0" />
              <span className="truncate whitespace-nowrap">{torchOn ? 'Flash On' : 'Flash'}</span>
            </button>

            <button
              type="button"
              disabled={photoScanning}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 sm:min-h-[40px] sm:flex-row sm:gap-1.5 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
            >
              <ImageUp className="h-4 w-4 shrink-0" />
              <span className="truncate whitespace-nowrap">
                {photoScanning ? 'Proses...' : 'Scan Foto'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                lastHandledRef.current = {code: '', at: 0};
                setScanErrorNote('');
                setScanPaused(false);
              }}
              className="inline-flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-[40px] sm:flex-row sm:gap-1.5 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
            >
              <RefreshCw className="h-4 w-4 shrink-0" />
              <span className="truncate whitespace-nowrap">Scan Ulang</span>
            </button>
          </div>

          {scanErrorNote && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {scanErrorNote}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
