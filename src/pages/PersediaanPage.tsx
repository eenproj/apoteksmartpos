import React, {useCallback, useEffect, useState} from 'react';
import {ClipboardList, MapPin, Search, X} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {formatDateID, todayInputDate} from '../services/security';
import type {PaginatedResult, StockBatch} from '../types/apotek';

export const PersediaanPage: React.FC<{mode: 'stok' | 'opname' | 'kartuStok'}> = ({mode}) => {
  const {
    data,
    stockPreset,
    clearStockPreset,
    showToast,
    refreshBootstrap,
  } = useApotek();

  // Stok & Batch state
  const [search, setSearch] = useState('');
  const [expiryFilter, setExpiryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StockBatch[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);
  const [locModal, setLocModal] = useState<{batchId: string; detail: string} | null>(null);
  const [locSaving, setLocSaving] = useState(false);

  // Opname state
  const [opDate, setOpDate] = useState(todayInputDate());
  const [opProdId, setOpProdId] = useState('');
  const [opBatch, setOpBatch] = useState('');
  const [opQty, setOpQty] = useState('');
  const [opExpired, setOpExpired] = useState('');
  const [opNote, setOpNote] = useState('');
  const [opBusy, setOpBusy] = useState(false);

  // Kartu Stok state
  const [ksProdId, setKsProdId] = useState('');
  const [ksFrom, setKsFrom] = useState('');
  const [ksTo, setKsTo] = useState('');
  const [ksRows, setKsRows] = useState<Array<Record<string, unknown>>>([]);
  const [ksLoading, setKsLoading] = useState(false);

  useEffect(() => {
    if (mode === 'stok' && stockPreset) {
      if (stockPreset.search !== undefined) setSearch(stockPreset.search);
      if (stockPreset.expiry !== undefined) setExpiryFilter(stockPreset.expiry);
      if (stockPreset.status !== undefined) setStatusFilter(stockPreset.status);
      if (stockPreset.lowStock !== undefined) setLowStockOnly(stockPreset.lowStock);
      clearStockPreset();
    }
  }, [mode, stockPreset, clearStockPreset]);

  const loadInventory = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'stok') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<PaginatedResult<StockBatch>>(
          'getInventoryPage',
          targetPage,
          25,
          {
            q: search,
            expiry: expiryFilter,
            status: statusFilter,
            lowStock: lowStockOnly,
          },
        );
        setRows(Array.isArray(res?.rows) ? res.rows : []);
        setPage(Number(res?.page || targetPage));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
        setTotalRecords(Number(res?.totalRecords || 0));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat stok batch.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, search, expiryFilter, statusFilter, lowStockOnly, showToast],
  );

  useEffect(() => {
    if (mode === 'stok') void loadInventory(1);
  }, [mode, loadInventory]);

  const loadStockCard = useCallback(async () => {
    if (mode !== 'kartuStok') return;
    setKsLoading(true);
    try {
      const res = await apotekApi.call<Array<Record<string, unknown>>>(
        'getStockCard',
        ksProdId,
        ksFrom,
        ksTo,
      );
      setKsRows(Array.isArray(res) ? res : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat kartu stok.', 'error');
    } finally {
      setKsLoading(false);
    }
  }, [mode, ksProdId, ksFrom, ksTo, showToast]);

  useEffect(() => {
    if (mode === 'kartuStok') void loadStockCard();
  }, [mode, loadStockCard]);

  const saveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locModal) return;
    setLocSaving(true);
    try {
      await apotekApi.call('updateBatchLocation', locModal.batchId, locModal.detail.trim());
      showToast('Lokasi penyimpanan batch diperbarui.');
      setLocModal(null);
      void loadInventory(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui lokasi.', 'error');
    } finally {
      setLocSaving(false);
    }
  };

  const submitOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opProdId || !opBatch.trim() || opQty === '') {
      showToast('Produk, nomor batch, dan kuantitas fisik wajib diisi.', 'warning');
      return;
    }
    setOpBusy(true);
    try {
      await apotekApi.call('saveStockOpname', {
        tanggal: opDate,
        ProdukID: opProdId,
        NoBatch: opBatch.trim(),
        QtyFisik: Number(opQty),
        Expired: opExpired,
        Catatan: opNote.trim(),
      });
      showToast('Stok opname berhasil disimpan.');
      setOpBatch('');
      setOpQty('');
      setOpNote('');
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan stok opname.', 'error');
    } finally {
      setOpBusy(false);
    }
  };

  if (mode === 'opname') {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-cyan-700" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Stok Opname Persediaan
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Sesuaikan jumlah stok fisik per batch dengan catatan sistem.
        </p>

        <form onSubmit={submitOpname} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Tanggal Opname
            </label>
            <input
              type="date"
              value={opDate}
              onChange={(e) => setOpDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Pilih Produk
            </label>
            <select
              required
              value={opProdId}
              onChange={(e) => setOpProdId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Pilih produk...</option>
              {(data?.master?.produk || []).map((p) => (
                <option key={String(p.ID)} value={String(p.ID)}>
                  {p.KodeProduk} — {p.NamaProduk}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Nomor Batch
            </label>
            <input
              type="text"
              required
              value={opBatch}
              onChange={(e) => setOpBatch(e.target.value)}
              placeholder="Contoh: B2026A"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Kuantitas Fisik
            </label>
            <input
              type="number"
              min={0}
              step="any"
              required
              value={opQty}
              onChange={(e) => setOpQty(e.target.value)}
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Tanggal Kedaluwarsa
            </label>
            <input
              type="date"
              value={opExpired}
              onChange={(e) => setOpExpired(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Catatan Penyesuaian
            </label>
            <input
              type="text"
              value={opNote}
              onChange={(e) => setOpNote(e.target.value)}
              placeholder="Alasan selisih stok (opsional)"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={opBusy}
              className="rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
            >
              {opBusy ? 'Menyimpan...' : 'Simpan Stok Opname'}
            </button>
          </div>
        </form>
      </section>
    );
  }

  if (mode === 'kartuStok') {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={ksProdId}
            onChange={(e) => setKsProdId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">Semua Produk</option>
            {(data?.master?.produk || []).map((p) => (
              <option key={String(p.ID)} value={String(p.ID)}>
                {p.NamaProduk}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={ksFrom}
            onChange={(e) => setKsFrom(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="date"
            value={ksTo}
            onChange={(e) => setKsTo(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            type="button"
            onClick={() => void loadStockCard()}
            className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800"
          >
            Muat Kartu Stok
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                <th className="py-2.5 pr-3 font-semibold">Produk</th>
                <th className="py-2.5 pr-3 font-semibold">Jenis Mutasi</th>
                <th className="py-2.5 pr-3 font-semibold">Batch</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Masuk</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Keluar</th>
                <th className="py-2.5 text-right font-semibold">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ksLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Memuat mutasi stok...
                  </td>
                </tr>
              ) : ksRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Tidak ada riwayat mutasi untuk filter ini.
                  </td>
                </tr>
              ) : (
                ksRows.slice(0, 100).map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-3 font-mono">{formatDateID(row.Tanggal)}</td>
                    <td className="py-2.5 pr-3 font-medium">{String(row.NamaProduk || '-')}</td>
                    <td className="py-2.5 pr-3">{String(row.Jenis || row.Keterangan || '-')}</td>
                    <td className="py-2.5 pr-3 font-mono">{String(row.NoBatch || '-')}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-emerald-600 tabular-nums">
                      {Number(row.Masuk || 0)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-rose-600 tabular-nums">
                      {Number(row.Keluar || 0)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums">
                      {Number(row.Saldo || 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama obat, kode, barcode, rak..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={expiryFilter}
            onChange={(e) => setExpiryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">Semua Masa Berlaku</option>
            <option value="expired">Sudah Kadaluarsa</option>
            <option value="90d">Expired &lt; 90 Hari</option>
            <option value="3m">Expired &lt; 3 Bulan</option>
            <option value="6m">Expired &lt; 6 Bulan</option>
            <option value="1y">Expired &lt; 1 Tahun</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">Semua Status Stok</option>
            <option value="POSITIF">Positif</option>
            <option value="NORMAL">Normal</option>
            <option value="KOSONG">Kosong</option>
            <option value="NEGATIF">Negatif</option>
          </select>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setExpiryFilter('all');
              setStatusFilter('all');
              setLowStockOnly(false);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Reset Filter
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Produk</th>
                <th className="py-2.5 pr-3 font-semibold">Batch</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Qty</th>
                <th className="py-2.5 pr-3 font-semibold">Status</th>
                <th className="py-2.5 pr-3 font-semibold">Kadaluarsa</th>
                <th className="py-2.5 pr-3 font-semibold">Lokasi Rak</th>
                <th className="py-2.5 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Memuat data batch persediaan...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Tidak ada batch persediaan yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {row.NamaProduk}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {row.KodeProduk} · {row.Kategori || '-'}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{row.NoBatch || '-'}</td>
                    <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                      {row.Qty} {row.Satuan || ''}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`font-semibold ${
                          row.StatusStok === 'NEGATIF'
                            ? 'text-rose-600'
                            : row.StatusStok === 'KOSONG'
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                        }`}
                      >
                        {row.StatusStok}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{formatDateID(row.Expired)}</td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                      {[row.LokasiRak, row.LokasiDetail].filter(Boolean).join(', ') || '-'}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setLocModal({
                            batchId: String(row.ID),
                            detail: row.LokasiDetail || '',
                          })
                        }
                        title="Atur lokasi rak batch"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>Total {totalRecords} batch · Halaman {page} / {totalPages}</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void loadInventory(page - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void loadInventory(page + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {locModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={saveLocation}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Atur Lokasi Batch</h3>
              <button type="button" onClick={() => setLocModal(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={120}
              value={locModal.detail}
              onChange={(e) => setLocModal({...locModal, detail: e.target.value})}
              placeholder="Contoh: Baris 2, Kotak B"
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLocModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={locSaving}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                {locSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
