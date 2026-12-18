import React from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  X,
  Zap,
} from 'lucide-react';
import {formatRupiah} from '../../services/security';

export interface CameraScanHistoryEntry {
  id: string;
  code: string;
  name: string;
  ok: boolean;
  message: string;
  time: string;
}

export const KasirCameraModal: React.FC<{
  open: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cartCount: number;
  cartTotal: number;
  multiScanMode: boolean;
  scanPaused: boolean;
  detectorSupported: boolean;
  torchSupported: boolean;
  torchOn: boolean;
  lookupBusy: boolean;
  modalBarcodeInput: string;
  lastScanFeedback: CameraScanHistoryEntry | null;
  scanHistory: CameraScanHistoryEntry[];
  onToggleMultiScan: () => void;
  onTogglePause: () => void;
  onToggleTorch: () => void;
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
  torchSupported,
  torchOn,
  lookupBusy,
  modalBarcodeInput,
  lastScanFeedback,
  scanHistory,
  onToggleMultiScan,
  onTogglePause,
  onToggleTorch,
  onResetCooldown,
  onChangeModalBarcode,
  onSubmitManualScan,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pemindai Barcode Kamera"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pemindai Barcode Kamera
              </h3>
              <p className="text-[11px] text-slate-500">
                {cartCount} item di keranjang ·{' '}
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
                {multiScanMode
                  ? 'Aktif — tetap memindai beruntun tanpa menutup layar.'
                  : 'Nonaktif — layar otomatis tertutup setelah 1 barcode terbaca.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={multiScanMode}
              onClick={onToggleMultiScan}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                multiScanMode ? 'bg-cyan-700' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  multiScanMode ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="relative overflow-hidden rounded-xl bg-slate-950">
            <video
              ref={videoRef}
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
                  scanPaused ? 'bg-amber-400' : 'animate-pulse bg-emerald-400'
                }`}
              />
              <span>
                {!detectorSupported
                  ? 'Kamera Aktif (Manual)'
                  : scanPaused
                    ? 'Pemindaian Dijeda'
                    : multiScanMode
                      ? 'Siap Multi-Scan'
                      : 'Siap Pindai Tunggal'}
              </span>
            </div>
            {scanHistory.length > 0 && (
              <div className="absolute top-2.5 right-2.5 rounded-lg bg-slate-950/75 px-2.5 py-1 font-mono text-[11px] font-bold text-cyan-300 tabular-nums backdrop-blur-xs">
                {scanHistory.filter((h) => h.ok).length} terpindai
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {detectorSupported && (
              <button
                type="button"
                onClick={onTogglePause}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {scanPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{scanPaused ? 'Lanjut Pindai' : 'Jeda Kamera'}</span>
              </button>
            )}
            {torchSupported && (
              <button
                type="button"
                onClick={onToggleTorch}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  torchOn
                    ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>{torchOn ? 'Flash Aktif' : 'Flash'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onResetCooldown}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Pindai Ulang Item Sama</span>
            </button>
          </div>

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
                <div className="font-bold">
                  {lastScanFeedback.ok ? lastScanFeedback.name : `Barcode: ${lastScanFeedback.code}`}
                </div>
                <div className="text-[11px] opacity-90">{lastScanFeedback.message}</div>
              </div>
              <span className="font-mono text-[10px] opacity-75">{lastScanFeedback.time}</span>
            </div>
          )}

          <form onSubmit={onSubmitManualScan} className="flex gap-2">
            <input
              type="text"
              value={modalBarcodeInput}
              onChange={(e) => onChangeModalBarcode(e.target.value)}
              placeholder="Atau ketik / tembak barcode manual..."
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              disabled={!modalBarcodeInput.trim() || lookupBusy}
              className="rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
            >
              Tambah
            </button>
          </form>

          {scanHistory.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                Riwayat Pindai Sesi Ini ({scanHistory.length})
              </div>
              <div className="max-h-36 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {scanHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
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
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-cyan-700 dark:hover:bg-cyan-800"
          >
            Selesai &amp; Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
