import React, {useState} from 'react';
import {Clock, PauseCircle, Play, Trash2, X} from 'lucide-react';
import {formatRupiah} from '../../services/security';
import type {HeldKasirCart} from '../../types/apotek';

export const KasirHoldCartsModal: React.FC<{
  open: boolean;
  heldCarts: HeldKasirCart[];
  hasActiveCart: boolean;
  defaultLabel: string;
  onClose: () => void;
  onParkCurrent: (label: string) => void;
  onRecall: (id: string) => void;
  onDelete: (id: string) => void;
}> = ({
  open,
  heldCarts,
  hasActiveCart,
  defaultLabel,
  onClose,
  onParkCurrent,
  onRecall,
  onDelete,
}) => {
  const [labelInput, setLabelInput] = useState(defaultLabel);

  if (!open) return null;

  const handlePark = (e: React.FormEvent) => {
    e.preventDefault();
    onParkCurrent(labelInput.trim() || defaultLabel || 'Antrean Tertahan');
    setLabelInput('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang Tertahan (Hold Cart)"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Keranjang Tertahan ({heldCarts.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Parkirkan transaksi sementara sambil melayani pelanggan lain
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup keranjang tertahan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hasActiveCart && (
          <form
            onSubmit={handlePark}
            className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-800/40"
          >
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Tahan Keranjang Aktif Sekarang
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="Nama pasien / catatan antrean..."
                className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                <span>Tahan (F4)</span>
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5 py-2 dark:divide-slate-800">
          {heldCarts.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada keranjang yang ditahan.
            </div>
          ) : (
            heldCarts.map((entry) => {
              const totalQty = entry.cart.reduce((n, x) => n + Number(x.Qty || 0), 0);
              const gross = entry.cart.reduce(
                (n, x) => n + Number(x.Qty || 0) * Number(x.HargaJual || 0) + Number(x.biayaRacik || 0),
                0,
              );
              const timeStr = new Date(entry.createdAt).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold text-slate-900 dark:text-slate-100">
                      {entry.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {timeStr} · {entry.customer || 'Umum'} · {totalQty} item ·{' '}
                      <span className="font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
                        {formatRupiah(gross)}
                      </span>
                      {entry.noResep ? ` · Resep ${entry.noResep}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onRecall(entry.id)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-cyan-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-800"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Panggil</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(entry.id)}
                      aria-label={`Hapus keranjang tertahan ${entry.label}`}
                      className="min-h-[36px] rounded-xl border border-rose-200 p-2 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/40">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
          >
            Tutup (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
