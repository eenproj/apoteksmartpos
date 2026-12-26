import React, {useState} from 'react';
import {AlertTriangle, MoreVertical, Trash2, X} from 'lucide-react';
import {formatDateID} from '../../services/security';
import {AnimatedDataSheet} from '../AnimatedSheet';
import type {CartItem} from '../../types/apotek';

export interface ExpiredCartIssue {
  ProdukID: string | number;
  NamaProduk?: string;
  Batches?: Array<{
    NoBatch?: string;
    Expired?: string;
    Qty?: number;
  }>;
}

export const KasirExpiredRecoveryModal: React.FC<{
  issues: ExpiredCartIssue[];
  cart: CartItem[];
  onRemoveProduct: (productId: string | number) => void;
  onRemoveAll: () => void;
  onClose: () => void;
}> = ({issues, cart, onRemoveProduct, onRemoveAll, onClose}) => {
  const [actionIssue, setActionIssue] = useState<ExpiredCartIssue | null>(null);

  if (!issues.length) return null;

  return (
    <>
      <AnimatedDataSheet data={issues.length > 0 ? issues : null}>
        {(currentIssues, anim) => (
          <div
            onClick={onClose}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-rose-200 bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-2xl dark:border-rose-900 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
                <div className="flex min-w-0 items-center gap-2 text-rose-700 dark:text-rose-400">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <h3 className="truncate text-sm font-bold">
                    Pemulihan Keranjang — Produk Kedaluwarsa
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup"
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="sheet-scroll-body flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4">
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                  <p className="font-bold">Produk tidak dapat diproses karena batch kedaluwarsa.</p>
                  <p className="mt-0.5">
                    Hapus item terkait dari keranjang. Master Produk, stok, dan data batch tidak akan diubah.
                  </p>
                </div>

                {/* Mobile cards */}
                <div className="mt-3 space-y-2 md:hidden">
                  {currentIssues.map((issue) => {
                    const pid = String(issue.ProdukID);
                    const cartItem = cart.find((c) => c.ProdukID === pid);
                    const nama = cartItem?.nama || issue.NamaProduk || pid;
                    return (
                      <div
                        key={pid}
                        onClick={() => setActionIssue(issue)}
                        className="flex cursor-pointer items-start justify-between gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/30 p-3 active:bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/20"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {nama}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] font-semibold text-rose-700 tabular-nums dark:text-rose-400">
                            Qty: {cartItem?.Qty ?? 0}
                          </div>
                          <div className="mt-1 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {(issue.Batches || []).length
                              ? issue.Batches!.map((b, i) => (
                                  <div key={i} className="font-mono">
                                    {b.NoBatch || '-'} · Exp {formatDateID(b.Expired)} · Qty{' '}
                                    {Number(b.Qty || 0)}
                                  </div>
                                ))
                              : 'Batch kedaluwarsa'}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Aksi untuk ${nama}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionIssue(issue);
                          }}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table */}
                <div className="mt-3 hidden max-h-64 overflow-y-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2 pr-2 font-semibold">Produk</th>
                        <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                        <th className="py-2 pr-2 font-semibold">Batch Kedaluwarsa</th>
                        <th className="py-2 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {currentIssues.map((issue) => {
                        const pid = String(issue.ProdukID);
                        const cartItem = cart.find((c) => c.ProdukID === pid);
                        return (
                          <tr key={pid}>
                            <td className="py-2 pr-2 font-semibold">
                              {cartItem?.nama || issue.NamaProduk || pid}
                            </td>
                            <td className="py-2 pr-2 text-right font-mono tabular-nums">
                              {cartItem?.Qty ?? 0}
                            </td>
                            <td className="py-2 pr-2 text-[11px] text-slate-600 dark:text-slate-300">
                              {(issue.Batches || []).length
                                ? issue.Batches!.map((b, i) => (
                                    <div key={i} className="font-mono">
                                      {b.NoBatch || '-'} · Exp {formatDateID(b.Expired)} · Qty{' '}
                                      {Number(b.Qty || 0)}
                                    </div>
                                  ))
                                : 'Batch kedaluwarsa'}
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                onClick={() => onRemoveProduct(pid)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                              >
                                Hapus
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-5 dark:border-slate-800 dark:bg-slate-800/40">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={onRemoveAll}
                  className="min-h-[42px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 sm:min-h-0"
                >
                  Hapus Semua Item Bermasalah
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={actionIssue}>
        {(issue, anim) => {
          const pid = String(issue.ProdukID);
          const cartItem = cart.find((c) => c.ProdukID === pid);
          const nama = cartItem?.nama || issue.NamaProduk || pid;
          return (
            <div
              onClick={() => setActionIssue(null)}
              className={`${anim.backdropClass} fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
              role="dialog"
              aria-modal="true"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`${anim.panelClass} w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
                <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {nama}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-rose-600 tabular-nums dark:text-rose-400">
                      Qty di keranjang: {cartItem?.Qty ?? 0}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionIssue(null)}
                    aria-label="Tutup aksi"
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="space-y-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  {(issue.Batches || []).length > 0 && (
                    <div className="mb-3 space-y-1 rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 text-[11px] text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                      {issue.Batches!.map((b, i) => (
                        <div key={i} className="font-mono">
                          Batch {b.NoBatch || '-'} · Exp {formatDateID(b.Expired)} · Qty{' '}
                          {Number(b.Qty || 0)}
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveProduct(pid);
                      setActionIssue(null);
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Hapus dari Keranjang</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionIssue(null)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                </div>
              </div>
            </div>
          );
        }}
      </AnimatedDataSheet>
    </>
  );
};
