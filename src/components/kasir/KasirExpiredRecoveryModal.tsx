import React from 'react';
import {AlertTriangle, X} from 'lucide-react';
import {formatDateID} from '../../services/security';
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
  if (!issues.length) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-rose-200 bg-white p-5 shadow-2xl dark:border-rose-900 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
            <AlertTriangle className="h-4 w-4" />
            <h3 className="text-sm font-bold">Pemulihan Keranjang — Produk Kedaluwarsa</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <p className="font-bold">Produk tidak dapat diproses karena batch kedaluwarsa.</p>
          <p className="mt-0.5">
            Hapus item terkait dari keranjang. Master Produk, stok, dan data batch tidak akan diubah.
          </p>
        </div>

        <div className="mt-3 max-h-64 overflow-y-auto">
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
              {issues.map((issue) => {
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
                              {b.NoBatch || '-'} · Exp {formatDateID(b.Expired)} · Qty {Number(b.Qty || 0)}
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

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={onRemoveAll}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
          >
            Hapus Semua Item Bermasalah
          </button>
        </div>
      </div>
    </div>
  );
};
