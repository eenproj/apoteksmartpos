import React from 'react';
import {AlertTriangle, Ban, Calendar, Edit3, FileText, Package, PackageCheck, Printer, X} from 'lucide-react';
import {formatDateID, formatRupiah} from '../../services/security';
import {AnimatedDataSheet} from '../AnimatedSheet';

export interface PlanOptionRow {
  planID: string | number;
  Tanggal: string;
  ProdukID: string | number;
  KodeProduk: string;
  NamaProduk: string;
  Barcode?: string;
  SupplierID: string | number;
  SupplierNama: string;
  SatuanID?: string | number;
  QtyRencana: number;
  SisaStok: number;
  HargaBeli: number;
  Status?: string;
}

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
  detailPlan?: PlanOptionRow | null;
  setDetailPlan?: React.Dispatch<React.SetStateAction<PlanOptionRow | null>>;
  onEditPlan?: (plan: PlanOptionRow) => void;
  onDeletePlan?: (planId: string | number, namaProduk: string) => void;
  onReceivePo?: (noPesanan: string) => void;
  onPrintPo?: (noPesanan: string, status: string) => void;
  onCancelPo?: (noPesanan: string) => void;
  onEditReturn?: (doc: GroupedDoc) => void;
  onPrintReturn?: (docNo: string) => void;
}

function getExpiryTone(rawDate: unknown): {label: string; className: string} | null {
  const s = String(rawDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(`${s}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / 86400000);
  if (diffDays < 0) {
    return {
      label: 'ED Lewat',
      className: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    };
  }
  if (diffDays <= 90) {
    return {
      label: `${diffDays} hr lagi`,
      className: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    };
  }
  return null;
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
  detailPlan = null,
  setDetailPlan,
  onEditPlan,
  onDeletePlan,
  onReceivePo,
  onPrintPo,
  onCancelPo,
  onEditReturn,
  onPrintReturn,
}) => {
  return (
    <>
      <AnimatedDataSheet data={editPlanModal}>
        {(planItem, anim) => (
          <div
            onClick={() => setEditPlanModal(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <form
              onSubmit={onSaveEditedPlanQty}
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ubah Qty Rencana</h3>
                <button
                  type="button"
                  onClick={() => setEditPlanModal(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{planItem.nama}</p>
              <input
                type="number"
                min={1}
                required
                value={planItem.qty}
                onChange={(e) => setEditPlanModal({...planItem, qty: e.target.value})}
                className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm sm:py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="mt-4 flex gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEditPlanModal(null)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0 sm:flex-none"
                >
                  Simpan Qty
                </button>
              </div>
            </form>
          </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={editReturnModal}>
        {(retState, anim) => (
          <div
            onClick={() => {
              if (!editReturnBusy) setEditReturnModal(null);
            }}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <form
              onSubmit={onSaveEditedPurchaseReturnQty}
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Edit Qty Retur · {retState.docNo}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {retState.supplier} · Faktur <span className="font-mono">{retState.refNo}</span> ·{' '}
                    {formatDateID(retState.tanggal)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditReturnModal(null)}
                  aria-label="Tutup modal edit retur"
                  className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="sheet-scroll-body flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                {editReturnError && (
                  <div
                    role="alert"
                    className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <div className="flex-1 leading-relaxed">{editReturnError}</div>
                  </div>
                )}

                {/* Mobile Cards */}
                <div className="space-y-2.5 md:hidden">
                  {retState.items.map((item, idx) => {
                    const qtyVal = Number(item.qty || 0);
                    const sub = (Number.isFinite(qtyVal) ? qtyVal : 0) * item.hargaBeli;
                    return (
                      <div
                        key={`m_${item.id || item.produkId}_${item.noBatch}_${idx}`}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.namaProduk}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          Batch: {item.noBatch} · Awal: {item.oldQty}
                          {item.maxQty !== null ? ` · Maks: ${item.maxQty}` : ''}
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-2">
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
                            className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-right font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500">{formatRupiah(item.hargaBeli)}</div>
                            <div className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                              {formatRupiah(sub)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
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
                      {retState.items.map((item, idx) => {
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
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 dark:border-slate-800">
                <div className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
                  Total Baru:{' '}
                  <strong className="font-mono text-cyan-700 dark:text-cyan-400">
                    {formatRupiah(
                      retState.items.reduce(
                        (sum, item) => sum + Number(item.qty || 0) * item.hargaBeli,
                        0,
                      ),
                    )}
                  </strong>
                </div>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setEditReturnModal(null)}
                    disabled={editReturnBusy}
                    className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={editReturnBusy}
                    className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                  >
                    {editReturnBusy ? 'Menyimpan...' : 'Simpan Qty'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={detailPo}>
        {(po, anim) => (
          <div
            onClick={() => setDetailPo(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Detail Surat Pesanan ${po.NoPesanan}`}
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[85vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                    Surat Pesanan · {po.Status}
                  </div>
                  <h3 className="mt-0.5 font-mono text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                    {po.NoPesanan}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {po.SupplierNama} · {formatDateID(po.Tanggal)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailPo(null)}
                  className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="sheet-scroll-body flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                {/* Mobile Cards */}
                <div className="space-y-2 md:hidden">
                  {po.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {it.NamaProduk}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {it.Qty} × {formatRupiah(it.HargaBeli)}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                          {formatRupiah(Number(it.Qty) * Number(it.HargaBeli))}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <table className="hidden w-full text-left text-xs md:table">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Produk</th>
                      <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                      <th className="py-2 pr-2 text-right font-semibold">Harga Beli</th>
                      <th className="py-2 text-right font-semibold">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {po.items.map((it, idx) => (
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

              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {po.items.length} item · Estimasi{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {formatRupiah(po.Total)}
                  </strong>
                </span>
                <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:justify-end">
                  {po.Status === 'SELESAI' && onReceivePo && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailPo(null);
                        onReceivePo(po.NoPesanan);
                      }}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 sm:min-h-0 sm:flex-none"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      <span>Terima & Batch</span>
                    </button>
                  )}
                  {po.Status !== 'DIBATALKAN' && onPrintPo && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailPo(null);
                        onPrintPo(po.NoPesanan, po.Status);
                      }}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 sm:min-h-0 sm:flex-none"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Cetak SP</span>
                    </button>
                  )}
                  {po.Status === 'DIPESAN' && onCancelPo && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailPo(null);
                        onCancelPo(po.NoPesanan);
                      }}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 sm:min-h-0 dark:border-rose-900 dark:text-rose-400"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>Batal</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailPo(null)}
                    className="min-h-[38px] rounded-xl border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:text-slate-200"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={detailDoc}>
        {(doc, anim) => (
          <div
            onClick={() => setDetailDoc(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Detail ${mode === 'pembelian' ? 'Faktur Pembelian' : 'Retur Pembelian'} ${doc.docNo}`}
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[86vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                    {mode === 'pembelian' ? 'Faktur Pembelian' : 'Retur Pembelian'}
                  </div>
                  <h3 className="mt-0.5 font-mono text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                    {doc.docNo}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {doc.supplier} · {formatDateID(doc.tanggal)} · Ref{' '}
                    <span className="font-mono">{doc.refNo}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailDoc(null)}
                  className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="sheet-scroll-body flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                {/* Mobile Cards with Batch & Expired */}
                <div className="space-y-2 md:hidden">
                  {doc.items.map((it, idx) => {
                    const edTone = getExpiryTone(it.Expired);
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {String(it.NamaProduk || '-')}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <Package className="h-3 w-3 text-slate-400" />
                            {String(it.NoBatch || '-')}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-slate-400" />
                            ED: {it.Expired ? formatDateID(it.Expired) : '-'}
                          </span>
                          {edTone && (
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${edTone.className}`}>
                              {edTone.label}
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {Number(it.Qty || 0)} × {formatRupiah(it.HargaBeli || 0)}
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                            {formatRupiah(it.Total ?? Number(it.Qty || 0) * Number(it.HargaBeli || 0))}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table with Batch & Expired */}
                <table className="hidden w-full text-left text-xs md:table">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Produk</th>
                      <th className="py-2 pr-2 font-semibold">Batch</th>
                      <th className="py-2 pr-2 font-semibold">Tgl. Expired</th>
                      <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                      <th className="py-2 pr-2 text-right font-semibold">Harga Beli</th>
                      <th className="py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {doc.items.map((it, idx) => {
                      const edTone = getExpiryTone(it.Expired);
                      return (
                        <tr key={idx}>
                          <td className="py-2 pr-2 font-semibold">{String(it.NamaProduk || '-')}</td>
                          <td className="py-2 pr-2 font-mono">{String(it.NoBatch || '-')}</td>
                          <td className="py-2 pr-2 font-mono">
                            <span>{it.Expired ? formatDateID(it.Expired) : '-'}</span>
                            {edTone && (
                              <span
                                className={`ml-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${edTone.className}`}
                              >
                                {edTone.label}
                              </span>
                            )}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono tabular-nums">
                            {Number(it.Qty || 0)}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono tabular-nums">
                            {formatRupiah(it.HargaBeli || 0)}
                          </td>
                          <td className="py-2 text-right font-mono font-bold tabular-nums">
                            {formatRupiah(
                              it.Total ?? Number(it.Qty || 0) * Number(it.HargaBeli || 0),
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {doc.items.length} item batch · Total{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {formatRupiah(doc.total)}
                  </strong>
                </span>
                <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:justify-end">
                  {mode === 'returBeli' &&
                    doc.status !== 'DIBATALKAN' &&
                    doc.status !== 'BATAL' &&
                    doc.status !== 'VOID' &&
                    onEditReturn && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailDoc(null);
                          onEditReturn(doc);
                        }}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit Qty</span>
                      </button>
                    )}
                  {mode === 'returBeli' && onPrintReturn && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailDoc(null);
                        onPrintReturn(doc.docNo);
                      }}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 sm:min-h-0 sm:flex-none"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Blanko</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailDoc(null)}
                    className="min-h-[38px] rounded-xl border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:text-slate-200"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      {/* Detail Rencana Pembelian Bottom Sheet */}
      <AnimatedDataSheet data={detailPlan}>
        {(plan, anim) => {
          const st = String(plan.Status || 'RENCANA').toUpperCase();
          const estSubtotal = Number(plan.QtyRencana || 0) * Number(plan.HargaBeli || 0);
          return (
            <div
              onClick={() => setDetailPlan?.(null)}
              className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Detail rencana pembelian"
                onClick={(e) => e.stopPropagation()}
                className={`${anim.panelClass} flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
                <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {plan.NamaProduk}
                      </h3>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          st === 'DIPESAN'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300'
                        }`}
                      >
                        {st}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {plan.KodeProduk}
                      {plan.Barcode ? ` · ${plan.Barcode}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailPlan?.(null)}
                    aria-label="Tutup detail rencana"
                    className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" width={16} height={16} />
                  </button>
                </div>

                <div className="sheet-scroll-body flex-1 space-y-3 overflow-y-auto p-4 text-xs sm:p-5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[10px] font-medium text-slate-500">Tanggal</div>
                      <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                        {formatDateID(plan.Tanggal)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[10px] font-medium text-slate-500">Sisa Stok</div>
                      <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {plan.SisaStok}
                      </div>
                    </div>
                    <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[10px] font-medium text-slate-500">Supplier</div>
                      <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {plan.SupplierNama || '-'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[10px] font-medium text-slate-500">Qty Rencana</div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-cyan-700 dark:text-cyan-400">
                        {plan.QtyRencana}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="text-[10px] font-medium text-slate-500">Harga Beli Est.</div>
                      <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatRupiah(Number(plan.HargaBeli || 0))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-cyan-200 bg-cyan-50/70 px-3.5 py-2.5 dark:border-cyan-900/60 dark:bg-cyan-950/30">
                    <span className="font-semibold text-cyan-900 dark:text-cyan-200">
                      Est. Subtotal
                    </span>
                    <span className="font-mono text-sm font-extrabold tabular-nums text-cyan-800 dark:text-cyan-300">
                      {formatRupiah(estSubtotal)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-800">
                  {st === 'RENCANA' && (
                    <>
                      {onDeletePlan && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailPlan?.(null);
                            onDeletePlan(plan.planID, plan.NamaProduk);
                          }}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 sm:min-h-0 sm:flex-none dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <span>Hapus</span>
                        </button>
                      )}
                      {onEditPlan && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailPlan?.(null);
                            onEditPlan(plan);
                          }}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0 sm:flex-none"
                        >
                          <Edit3 className="h-3.5 w-3.5" width={14} height={14} />
                          <span>Edit Qty</span>
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailPlan?.(null)}
                    className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 sm:w-auto dark:border-slate-700 dark:text-slate-200"
                  >
                    Tutup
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
