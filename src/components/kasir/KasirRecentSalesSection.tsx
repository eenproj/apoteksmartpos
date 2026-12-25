import React from 'react';
import {ChevronDown, ChevronUp, Eye, Printer, RefreshCw, Tag, X} from 'lucide-react';
import {formatDateID, formatRupiah} from '../../services/security';
import type {SaleReceipt} from '../../types/apotek';

export interface RecentSaleGroup {
  NoStruk: string;
  Tanggal: string;
  Customer: string;
  MetodePembayaran: string;
  JenisTransaksi: string;
  NoResep: string;
  items: Array<Record<string, unknown>>;
}

export function buildRecentSaleReceipt(g: RecentSaleGroup): SaleReceipt {
  const items = g.items.map((x) => ({
    ProdukID: x.ProdukID as string | number | undefined,
    nama: String(x.NamaProduk || x.ProdukID || 'Produk'),
    qty: Number(x.Qty || 0),
    harga: Number(x.HargaJual || 0),
    subtotal: Number(x.Subtotal ?? Number(x.Qty || 0) * Number(x.HargaJual || 0)),
    batch: String(x.NoBatch || ''),
    expired: String(x.Expired || ''),
    lokasi: String(x.LokasiDetail || ''),
    racikanNama: String(x.RacikanNama || ''),
    biayaRacik: Number(x.BiayaRacik || 0),
    signa: String(x.Signa || ''),
    labelType:
      String(x.TipeEtiket || 'DALAM').toUpperCase() === 'LUAR'
        ? ('LUAR' as const)
        : ('DALAM' as const),
  }));
  const gross = g.items.reduce((n, x) => n + Number(x.Subtotal || 0), 0);
  const discount = g.items.reduce((n, x) => n + Number(x.Discount || 0), 0);
  const tax = g.items.reduce((n, x) => n + Number(x.Tax || 0), 0);
  const total = g.items.reduce(
    (n, x) =>
      n +
      Number(
        x.GrandTotal ?? Number(x.Subtotal || 0) - Number(x.Discount || 0) + Number(x.Tax || 0),
      ),
    0,
  );
  return {
    noStruk: g.NoStruk,
    tanggal: formatDateID(g.Tanggal),
    customer: g.Customer || 'Umum',
    metodePembayaran: g.MetodePembayaran || 'Cash',
    jenisTransaksi: g.JenisTransaksi || 'Tanpa Resep',
    noResep: g.NoResep || '',
    items,
    gross,
    discount,
    tax,
    total,
  };
}

export const KasirRecentSalesSection: React.FC<{
  recentGroups: RecentSaleGroup[];
  recentLoading: boolean;
  recentExpanded: boolean;
  canShowRecentActions: boolean;
  canEtiket: boolean;
  detailGroup: RecentSaleGroup | null;
  onToggleExpanded: () => void;
  onRefresh: () => void;
  onSelectDetail: (g: RecentSaleGroup | null) => void;
  onPrintReceipt: (receipt: SaleReceipt) => void;
  onPrintEtiket: (receipt: SaleReceipt) => void;
}> = ({
  recentGroups,
  recentLoading,
  recentExpanded,
  canShowRecentActions,
  canEtiket,
  detailGroup,
  onToggleExpanded,
  onRefresh,
  onSelectDetail,
  onPrintReceipt,
  onPrintEtiket,
}) => {
  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Transaksi Kasir Terakhir
            </h3>
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-expanded={recentExpanded}
              aria-label={
                recentExpanded
                  ? 'Sembunyikan Transaksi Kasir Terakhir'
                  : 'Tampilkan Transaksi Kasir Terakhir'
              }
              title={recentExpanded ? 'Sembunyikan daftar transaksi' : 'Tampilkan daftar transaksi'}
              className="inline-flex h-7 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {recentExpanded ? (
                <ChevronUp className="h-4 w-4 stroke-[2.25]" />
              ) : (
                <ChevronDown className="h-4 w-4 stroke-[2.25]" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
          >
            <RefreshCw className={`h-3 w-3 ${recentLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {recentExpanded && (
          <div className="mt-3 space-y-2.5">
            {recentGroups.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500">
                Belum ada transaksi terbaru pada sesi ini.
              </div>
            ) : (
              recentGroups.map((g) => {
                const total = g.items.reduce(
                  (n, x) =>
                    n +
                    Number(
                      x.GrandTotal ??
                        Number(x.Subtotal || 0) - Number(x.Discount || 0) + Number(x.Tax || 0),
                    ),
                  0,
                );
                const qty = g.items.reduce((n, x) => n + Number(x.Qty || 0), 0);
                return (
                  <div
                    key={g.NoStruk}
                    className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-cyan-700 dark:text-cyan-400">
                          {g.NoStruk}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateID(g.Tanggal)} · {g.Customer} · {g.MetodePembayaran}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-extrabold text-emerald-600 tabular-nums">
                          {formatRupiah(total)}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {g.items.length} batch · {qty} unit
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 divide-y divide-dashed divide-slate-200 dark:divide-slate-800">
                      {g.items.map((x, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[11px]"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {String(x.NamaProduk)} ({Number(x.Qty || 0)})
                          </span>
                          <span className="font-mono text-slate-500">
                            Batch {String(x.NoBatch || '-')} · Exp {formatDateID(x.Expired)} ·{' '}
                            {String(x.LokasiDetail || '-')}
                          </span>
                        </div>
                      ))}
                    </div>
                    {(canShowRecentActions || canEtiket) && (
                      <div className="mt-2.5 flex flex-nowrap items-center gap-1.5 sm:flex-wrap sm:justify-end sm:gap-2">
                        {canShowRecentActions && (
                          <button
                            type="button"
                            onClick={() => onSelectDetail(g)}
                            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1 dark:border-slate-700 dark:text-slate-200"
                          >
                            <Eye className="h-3 w-3 shrink-0" />
                            <span>Detail</span>
                          </button>
                        )}
                        {canEtiket && (
                          <button
                            type="button"
                            onClick={() => onPrintEtiket(buildRecentSaleReceipt(g))}
                            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-cyan-600/40 bg-cyan-50/70 px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap text-cyan-800 hover:bg-cyan-100 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
                          >
                            <Tag className="h-3 w-3 shrink-0" />
                            <span className="sm:hidden">Etiket</span>
                            <span className="hidden sm:inline">Etiket Obat</span>
                          </button>
                        )}
                        {canShowRecentActions && (
                          <button
                            type="button"
                            onClick={() => onPrintReceipt(buildRecentSaleReceipt(g))}
                            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-cyan-700 px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap text-white hover:bg-cyan-800 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1"
                          >
                            <Printer className="h-3 w-3 shrink-0" />
                            <span className="sm:hidden">Struk</span>
                            <span className="hidden sm:inline">Cetak Struk</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {detailGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Detail Transaksi Kasir · {detailGroup.NoStruk}
              </h3>
              <button
                type="button"
                onClick={() => onSelectDetail(null)}
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 text-xs text-slate-500">
              Tanggal: <strong>{formatDateID(detailGroup.Tanggal)}</strong> · Pelanggan:{' '}
              <strong>{detailGroup.Customer}</strong> · Pembayaran:{' '}
              <strong>{detailGroup.MetodePembayaran}</strong>
            </div>
            <div className="mt-3 max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-2 font-semibold">Produk</th>
                    <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                    <th className="py-2 pr-2 font-semibold">No. Batch</th>
                    <th className="py-2 pr-2 font-semibold">Kadaluarsa</th>
                    <th className="py-2 pr-2 font-semibold">Lokasi</th>
                    <th className="py-2 text-right font-semibold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detailGroup.items.map((x, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-2 font-medium">{String(x.NamaProduk)}</td>
                      <td className="py-2 pr-2 text-right font-mono tabular-nums">
                        {Number(x.Qty || 0)}
                      </td>
                      <td className="py-2 pr-2 font-mono">{String(x.NoBatch || '-')}</td>
                      <td className="py-2 pr-2 font-mono">{formatDateID(x.Expired)}</td>
                      <td className="py-2 pr-2">{String(x.LokasiDetail || '-')}</td>
                      <td className="py-2 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(x.Subtotal || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => onSelectDetail(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Tutup
              </button>
              {canEtiket && (
                <button
                  type="button"
                  onClick={() => {
                    const rec = buildRecentSaleReceipt(detailGroup);
                    onSelectDetail(null);
                    onPrintEtiket(rec);
                  }}
                  className="rounded-xl border border-cyan-600/40 bg-cyan-50 px-4 py-2 text-xs font-bold text-cyan-800 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
                >
                  Cetak Etiket Obat
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const rec = buildRecentSaleReceipt(detailGroup);
                  onSelectDetail(null);
                  onPrintReceipt(rec);
                }}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                Cetak Ulang Struk
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
