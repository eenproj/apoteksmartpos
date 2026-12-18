import React, {useEffect, useRef} from 'react';
import {Receipt, X} from 'lucide-react';
import {formatRupiah} from '../../services/security';

export const KasirCashPaymentModal: React.FC<{
  open: boolean;
  total: number;
  cashReceived: string;
  postingSale: boolean;
  onChangeCashReceived: (val: string) => void;
  onClose: () => void;
  onConfirm: (receivedNum: number) => void;
}> = ({
  open,
  total,
  cashReceived,
  postingSale,
  onChangeCashReceived,
  onClose,
  onConfirm,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  const receivedNum = Math.max(0, Number(cashReceived || 0));
  const changeAmount = receivedNum - total;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (changeAmount < 0 || postingSale) return;
    onConfirm(receivedNum);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pembayaran Tunai"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Pembayaran Tunai
            </h3>
            <p className="text-[11px] text-slate-500">Tekan Enter untuk selesaikan &amp; cetak struk</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal tunai"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-sm dark:bg-slate-800/60">
          <div className="flex justify-between">
            <span className="text-slate-600 dark:text-slate-400">Total Tagihan</span>
            <span className="font-mono text-lg font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
              {formatRupiah(total)}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Uang Diterima (Rp)
          </label>
          <input
            ref={inputRef}
            type="number"
            min={0}
            value={cashReceived}
            onChange={(e) => onChangeCashReceived(e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-lg font-bold outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
          />
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[total, 20000, 50000, 100000, 200000].map((preset, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onChangeCashReceived(String(preset))}
                className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {i === 0 ? 'Uang Pas' : formatRupiah(preset)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
          <span className="font-medium text-slate-600 dark:text-slate-400">Kembalian</span>
          <span
            className={`font-mono text-base font-extrabold tabular-nums ${
              changeAmount < 0 ? 'text-rose-600' : 'text-emerald-600'
            }`}
          >
            {changeAmount < 0
              ? `Kurang ${formatRupiah(Math.abs(changeAmount))}`
              : formatRupiah(changeAmount)}
          </span>
        </div>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
          >
            Batal (Esc)
          </button>
          <button
            type="submit"
            disabled={changeAmount < 0 || postingSale}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>{postingSale ? 'Memproses...' : 'Selesaikan & Cetak (Enter)'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
