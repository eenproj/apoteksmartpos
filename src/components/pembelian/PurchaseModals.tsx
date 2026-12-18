import React from 'react';
import {AlertTriangle, X} from 'lucide-react';
import {formatDateID, formatRupiah} from '../../services/security';

export interface PoOptionRow {
  ID: string | number;
  NoPesanan: string;
  Tanggal: string;
  SupplierID: string | number;
  SupplierNama: string;
  PlanID?: string | number;
  ProdukID: string | number;
  KodeProduk: string;
  NamaProduk: string;
  Qty: number;
  SatuanID?: string | number;
  HargaBeli: number;
  Status: string;
}

export interface GroupedPo {
  NoPesanan: string;
  Tanggal: string;
  SupplierID: string;
  SupplierNama: string;
  Status: string;
  Total: number;
  items: PoOptionRow[];
}

export interface GroupedDoc {
  docNo: string;
  refNo: string;
  tanggal: string;
  supplier: string;
  status: string;
  total: number;
  items: Array<Record<string, unknown>>;
}

export interface EditReturnItemRow {
  id: string;
  produkId: string;
  namaProduk: string;
  noBatch: string;
  oldQty: number;
  qty: string;
  maxQty: number | null;
  hargaBeli: number;
}

export interface EditReturnModalState {
  docNo: string;
  refNo: string;
  tanggal: string;
  supplier: string;
  items: EditReturnItemRow[];
}

interface PurchaseModalsProps {
  mode: 'rencana' | 'pesanan' | 'pembelian' | 'returBeli';
  editPlanModal: {id: string; nama: string; qty: string} | null;
  setEditPlanModal: React.Dispatch<
    React.SetStateAction<{id: string; nama: string; qty: string} | null>
  >;
  onSaveEditedPlanQty: (e: React.FormEvent) => void;
  editReturnModal: EditReturnModalState | null;
  setEditReturnModal: React.Dispatch<React.SetStateAction<EditReturnModalState | null>>;
  editReturnBusy: boolean;
  editReturnError: string;
  setEditReturnError: React.Dispatch<React.SetStateAction<string>>;
  onSaveEditedPurchaseReturnQty: (e: React.FormEvent) => void;
  detailPo: GroupedPo | null;
  setDetailPo: React.Dispatch<React.SetStateAction<GroupedPo | null>>;
  detailDoc: GroupedDoc | null;
  setDetailDoc: React.Dispatch<React.SetStateAction<GroupedDoc | null>>;
}

export const PurchaseModals: React.FC<PurchaseModalsProps> = ({
  mode,
  editPlanModal,
  setEditPlanModal,
  onSaveEditedPlanQty,
  editReturnModal,
  setEditReturnModal,
  editReturnBusy,
  editReturnError,
  setEditReturnError,
  onSaveEditedPurchaseReturnQty,
  detailPo,
  setDetailPo,
  detailDoc,
  setDetailDoc,
}) => {
  return (
    <>
      {editPlanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={onSaveEditedPlanQty}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Ubah Qty Rencana</h3>
              <button
                type="button"
                onClick={() => setEditPlanModal(null)}
                className="text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">{editPlanModal.nama}</p>
            <input
              type="number"
              min={1}
              required
              value={editPlanModal.qty}
              onChange={(e) => setEditPlanModal({...editPlanModal, qty: e.target.value})}
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditPlanModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                Simpan Qty
              </button>
            </div>
          </form>
        </div>
      )}

      {editReturnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={onSaveEditedPurchaseReturnQty}
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Edit Qty Retur Pembelian · {editReturnModal.docNo}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Supplier: <strong>{editReturnModal.supplier}</strong> · Faktur:{' '}
                  <strong className="font-mono">{editReturnModal.refNo}</strong> · Tanggal:{' '}
                  <strong>{formatDateID(editReturnModal.tanggal)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditReturnModal(null)}
                aria-label="Tutup modal edit retur"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editReturnError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="flex-1 leading-relaxed">{editReturnError}</div>
              </div>
            )}

            <div className="mt-3 max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-2 font-semibold">Produk / Batch</th>
                    <th className="py-2 pr-2 text-right font-semibold">Qty Awal</th>
                    <th className="py-2 pr-2 text-right font-semibold">Qty Baru</th>
                    <th className="py-2 pr-2 text-right font-semibold">Harga Beli</th>
                    <th className="py-2 text-right font-semibold">Subtotal Baru</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {editReturnModal.items.map((item, idx) => {
                    const qtyVal = Number(item.qty || 0);
                    const sub = (Number.isFinite(qtyVal) ? qtyVal : 0) * item.hargaBeli;
                    return (
                      <tr key={`${item.id || item.produkId}_${item.noBatch}_${idx}`}>
                        <td className="py-2.5 pr-2">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.namaProduk}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            Batch: {item.noBatch}
                            {item.maxQty !== null ? ` · Maks: ${item.maxQty}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {item.oldQty}
                        </td>
                        <td className="py-2.5 pr-2 text-right">
                          <input
                            type="number"
                            min={1}
                            max={item.maxQty ?? undefined}
                            step={1}
                            required
                            value={item.qty}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditReturnError('');
                              setEditReturnModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((row, i) =>
                                        i === idx ? {...row, qty: val} : row,
                                      ),
                                    }
                                  : null,
                              );
                            }}
                            aria-label={`Qty baru ${item.namaProduk} batch ${item.noBatch}`}
                            className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-right font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                          />
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono tabular-nums">
                          {formatRupiah(item.hargaBeli)}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(sub)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
                Total Retur Baru:{' '}
                <strong className="font-mono text-cyan-700 dark:text-cyan-400">
                  {formatRupiah(
                    editReturnModal.items.reduce(
                      (sum, item) => sum + Number(item.qty || 0) * item.hargaBeli,
                      0,
                    ),
                  )}
                </strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditReturnModal(null)}
                  disabled={editReturnBusy}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editReturnBusy}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  {editReturnBusy ? 'Menyimpan...' : 'Simpan Perubahan Qty'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {detailPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold">Detail Surat Pesanan · {detailPo.NoPesanan}</h3>
              <button type="button" onClick={() => setDetailPo(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 text-xs text-slate-500">
              Supplier: <strong>{detailPo.SupplierNama}</strong> · Tanggal:{' '}
              <strong>{formatDateID(detailPo.Tanggal)}</strong> · Status:{' '}
              <strong>{detailPo.Status}</strong>
            </div>
            <div className="mt-3 max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-2 font-semibold">Produk</th>
                    <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                    <th className="py-2 pr-2 text-right font-semibold">Harga Beli</th>
                    <th className="py-2 text-right font-semibold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detailPo.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-2 font-semibold">{it.NamaProduk}</td>
                      <td className="py-2 pr-2 text-right font-mono tabular-nums">{it.Qty}</td>
                      <td className="py-2 pr-2 text-right font-mono tabular-nums">
                        {formatRupiah(it.HargaBeli)}
                      </td>
                      <td className="py-2 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(Number(it.Qty) * Number(it.HargaBeli))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {detailDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold">
                Detail {mode === 'pembelian' ? 'Faktur Pembelian' : 'Retur Pembelian'} ·{' '}
                {detailDoc.docNo}
              </h3>
              <button type="button" onClick={() => setDetailDoc(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 text-xs text-slate-500">
              Supplier: <strong>{detailDoc.supplier}</strong> · Tanggal:{' '}
              <strong>{formatDateID(detailDoc.tanggal)}</strong> · Ref:{' '}
              <strong className="font-mono">{detailDoc.refNo}</strong>
            </div>
            <div className="mt-3 max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-2 font-semibold">Produk</th>
                    <th className="py-2 pr-2 font-semibold">Batch</th>
                    <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                    <th className="py-2 pr-2 text-right font-semibold">Harga Beli</th>
                    <th className="py-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detailDoc.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-2 font-semibold">{String(it.NamaProduk)}</td>
                      <td className="py-2 pr-2 font-mono">{String(it.NoBatch || '-')}</td>
                      <td className="py-2 pr-2 text-right font-mono tabular-nums">
                        {Number(it.Qty || 0)}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono tabular-nums">
                        {formatRupiah(it.HargaBeli || 0)}
                      </td>
                      <td className="py-2 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(it.Total ?? Number(it.Qty || 0) * Number(it.HargaBeli || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
