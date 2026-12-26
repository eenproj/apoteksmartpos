import React from 'react';
import {ChevronDown, ChevronUp, Eye, Printer, RefreshCw, Tag, X} from 'lucide-react';
import {formatDateID, formatRupiah} from '../../services/security';
import {AnimatedDataSheet} from '../AnimatedSheet';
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

      <AnimatedDataSheet data={detailGroup}>
        {(group, anim) => (
          <div
            onClick={() => onSelectDetail(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  Detail Transaksi Kasir · {group.NoStruk}
                </h3>
                <button
                  type="button"
                  onClick={() => onSelectDetail(null)}
                  aria-label="Tutup detail"
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="sheet-scroll-body flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Tanggal: <strong className="text-slate-800 dark:text-slate-200">{formatDateID(group.Tanggal)}</strong> · Pelanggan:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">{group.Customer}</strong> · Pembayaran:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">{group.MetodePembayaran}</strong>
                </div>

                {/* Mobile item cards */}
                <div className="mt-3 space-y-2 md:hidden">
                  {group.items.map((x, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {String(x.NamaProduk)}
                        </span>
                        <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                          {formatRupiah(x.Subtotal || 0)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <span>Qty: {Number(x.Qty || 0)}</span>
                        <span>· Batch: {String(x.NoBatch || '-')}</span>
                        <span>· Exp: {formatDateID(x.Expired)}</span>
                        <span>· {String(x.LokasiDetail || '-')}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop table */}
                <div className="mt-3 hidden max-h-72 overflow-y-auto md:block">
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
                      {group.items.map((x, idx) => (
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
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:justify-end sm:px-5 dark:border-slate-800 dark:bg-slate-800/40">
                <button
                  type="button"
                  onClick={() => onSelectDetail(null)}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Tutup
                </button>
                {canEtiket && (
                  <button
                    type="button"
                    onClick={() => {
                      const rec = buildRecentSaleReceipt(group);
                      onSelectDetail(null);
                      onPrintEtiket(rec);
                    }}
                    className="min-h-[42px] rounded-xl border border-cyan-600/40 bg-cyan-50 px-4 py-2 text-xs font-bold text-cyan-800 sm:min-h-0 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
                  >
                    Cetak Etiket Obat
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rec = buildRecentSaleReceipt(group);
                    onSelectDetail(null);
                    onPrintReceipt(rec);
                  }}
                  className="min-h-[42px] rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white sm:min-h-0"
                >
                  Cetak Ulang Struk
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>
    </>
  );
};
