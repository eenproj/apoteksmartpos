import React, {useCallback, useEffect, useState} from 'react';
import {Ban, Printer, RotateCcw, Search} from 'lucide-react';
import {ReceiptPreviewModal} from '../components/ReceiptPreviewModal';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {PaginatedResult, SaleReceipt} from '../types/apotek';

export const PenjualanPage: React.FC<{mode: 'sales' | 'returns'}> = ({mode}) => {
  const {data, showToast, askConfirm, refreshBootstrap} = useApotek();

  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [previewReceipt, setPreviewReceipt] = useState<SaleReceipt | null>(null);

  // Sales Return form states
  const [retDate, setRetDate] = useState(todayInputDate());
  const [retStruk, setRetStruk] = useState('');
  const [retProductId, setRetProductId] = useState('');
  const [retBatch, setRetBatch] = useState('');
  const [retQty, setRetQty] = useState('1');
  const [retBatches, setRetBatches] = useState<Array<{NoBatch: string; QtyDapatDiretur: number}>>([]);
  const [retBusy, setRetBusy] = useState(false);

  const loadData = useCallback(
    async (targetPage = 1) => {
      setLoading(true);
      try {
        const type = mode === 'sales' ? 'sales' : 'salesReturn';
        const res = await apotekApi.call<PaginatedResult<Record<string, unknown>>>(
          'getTransactionsPage',
          type,
          targetPage,
          20,
          {q: search, from: fromDate, to: toDate},
        );
        setRows(Array.isArray(res?.rows) ? res.rows : []);
        setPage(Number(res?.page || targetPage));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
        setTotalRecords(Number(res?.totalRecords || 0));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, search, fromDate, toDate, showToast],
  );

  useEffect(() => {
    void loadData(1);
  }, [loadData]);

  const handleCancelSale = async (noStruk: string) => {
    const ok = await askConfirm({
      title: 'Batalkan Transaksi Penjualan',
      message: `Batalkan transaksi ${noStruk}? Stok produk akan dikembalikan otomatis ke persediaan.`,
      confirmText: 'Ya, Batalkan',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('cancelSaleTransaction', noStruk);
      showToast(`Transaksi ${noStruk} berhasil dibatalkan.`);
      await refreshBootstrap();
      void loadData(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membatalkan transaksi.', 'error');
    }
  };

  const lookupEligibility = async (strukVal: string, prodId: string) => {
    if (!strukVal.trim() || !prodId) {
      setRetBatches([]);
      return;
    }
    try {
      const res = await apotekApi.call<{
        batches?: Array<{NoBatch: string; QtyDapatDiretur: number}>;
      }>('getSaleReturnEligibility', strukVal.trim(), prodId);
      const list = Array.isArray(res?.batches) ? res.batches : [];
      setRetBatches(list);
      if (list.length) setRetBatch(list[0].NoBatch);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memeriksa batch retur.', 'error');
    }
  };

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retStruk.trim() || !retProductId || !retBatch) {
      showToast('Lengkapi No. Struk, Produk, dan Batch terlebih dahulu.', 'warning');
      return;
    }
    setRetBusy(true);
    try {
      await apotekApi.call('saveSaleReturn', {
        tanggal: retDate,
        noStruk: retStruk.trim(),
        items: [{ProdukID: retProductId, NoBatch: retBatch, Qty: Number(retQty || 1)}],
      });
      showToast('Retur penjualan berhasil diposting.');
      setRetStruk('');
      setRetBatch('');
      setRetBatches([]);
      await refreshBootstrap();
      void loadData(1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan retur.', 'error');
    } finally {
      setRetBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {mode === 'returns' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-cyan-700" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Input Retur Penjualan
            </h2>
          </div>
          <form onSubmit={submitReturn} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                Tanggal Retur
              </label>
              <input
                type="date"
                value={retDate}
                onChange={(e) => setRetDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                No. Struk Penjualan
              </label>
              <input
                type="text"
                value={retStruk}
                onChange={(e) => setRetStruk(e.target.value)}
                onBlur={() => void lookupEligibility(retStruk, retProductId)}
                placeholder="Contoh: TRX-001"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                Produk
              </label>
              <select
                value={retProductId}
                onChange={(e) => {
                  const val = e.target.value;
                  setRetProductId(val);
                  void lookupEligibility(retStruk, val);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Pilih produk...</option>
                {(data?.master?.produk || []).map((p) => (
                  <option key={String(p.ID)} value={String(p.ID)}>
                    {p.NamaProduk}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                Batch Layak Retur
              </label>
              <select
                value={retBatch}
                onChange={(e) => setRetBatch(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Pilih batch...</option>
                {retBatches.map((b) => (
                  <option key={b.NoBatch} value={b.NoBatch}>
                    {b.NoBatch} (maks {b.QtyDapatDiretur})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  value={retQty}
                  onChange={(e) => setRetQty(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <button
                type="submit"
                disabled={retBusy}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white whitespace-nowrap hover:bg-cyan-800 disabled:opacity-50"
              >
                {retBusy ? 'Menyimpan...' : 'Simpan Retur'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari No. Struk, pelanggan, produk..."
                className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadData(1)}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-cyan-700"
          >
            Terapkan Filter
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                <th className="py-2.5 pr-3 font-semibold">No. Struk</th>
                <th className="py-2.5 pr-3 font-semibold">Pelanggan</th>
                <th className="py-2.5 pr-3 font-semibold">Metode</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Total</th>
                <th className="py-2.5 pr-3 font-semibold">Status</th>
                {mode === 'sales' && <th className="py-2.5 text-right font-semibold">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Memuat data transaksi...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Tidak ada transaksi ditemukan.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const struk = String(row.NoStruk || row.NoRetur || '-');
                  const status = String(row.Status || 'POSTED').toUpperCase();
                  return (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono">{formatDateID(row.Tanggal)}</td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                        {struk}
                      </td>
                      <td className="py-2.5 pr-3">{String(row.Customer || 'Umum')}</td>
                      <td className="py-2.5 pr-3">{String(row.MetodePembayaran || '-')}</td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(row.Total ?? row.Subtotal)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`font-semibold ${
                            status === 'DIBATALKAN' ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      {mode === 'sales' && (
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewReceipt({
                                  noStruk: struk,
                                  tanggal: formatDateID(row.Tanggal),
                                  customer: String(row.Customer || 'Umum'),
                                  metodePembayaran: String(row.MetodePembayaran || 'Cash'),
                                  jenisTransaksi: String(row.JenisTransaksi || 'Tanpa Resep'),
                                  noResep: String(row.NoResep || ''),
                                  gross: Number(row.Subtotal || row.Total || 0),
                                  discount: Number(row.Diskon || 0),
                                  tax: Number(row.Pajak || 0),
                                  total: Number(row.Total || 0),
                                  items: [
                                    {
                                      nama: String(row.ProdukNama || 'Item Penjualan'),
                                      qty: Number(row.Qty || 1),
                                      harga: Number(row.HargaJual || row.Total || 0),
                                      subtotal: Number(row.Subtotal || row.Total || 0),
                                    },
                                  ],
                                })
                              }
                              title="Lihat / Cetak Struk"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            {status !== 'DIBATALKAN' && (
                              <button
                                type="button"
                                onClick={() => void handleCancelSale(struk)}
                                title="Batalkan Penjualan"
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>Total {totalRecords} transaksi · Halaman {page} / {totalPages}</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void loadData(page - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void loadData(page + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      <ReceiptPreviewModal receipt={previewReceipt} onClose={() => setPreviewReceipt(null)} />
    </div>
  );
};
