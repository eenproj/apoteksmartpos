import React, {useCallback, useEffect, useState} from 'react';
import {CheckCircle2, Plus, Trash2} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {PaginatedResult} from '../types/apotek';

export const PembelianPage: React.FC<{
  mode: 'rencana' | 'pesanan' | 'pembelian' | 'returBeli';
}> = ({mode}) => {
  const {data, showToast, askConfirm, refreshBootstrap} = useApotek();

  // Shared transaction list
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);

  // Rencana Pembelian state
  const [planDate, setPlanDate] = useState(todayInputDate());
  const [planProdId, setPlanProdId] = useState('');
  const [planSupplierId, setPlanSupplierId] = useState('');
  const [planQty, setPlanQty] = useState('1');
  const [planPrice, setPlanPrice] = useState('0');
  const [planBusy, setPlanBusy] = useState(false);

  // Faktur Pembelian state
  const [invDate, setInvDate] = useState(todayInputDate());
  const [invNo, setInvNo] = useState('');
  const [invSupplierId, setInvSupplierId] = useState('');
  const [invItems, setInvItems] = useState<
    Array<{ProdukID: string; NoBatch: string; Expired: string; Qty: number; HargaBeli: number}>
  >([{ProdukID: '', NoBatch: '', Expired: '', Qty: 1, HargaBeli: 0}]);
  const [invBusy, setInvBusy] = useState(false);

  // PO Options
  const [poList, setPoList] = useState<Array<Record<string, unknown>>>([]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'pesanan') {
        const res = await apotekApi.call<Array<Record<string, unknown>>>('getPurchaseOrderOptions');
        setPoList(Array.isArray(res) ? res : []);
      } else {
        const type =
          mode === 'rencana' ? 'plan' : mode === 'pembelian' ? 'purchase' : 'purchaseReturn';
        const res = await apotekApi.call<PaginatedResult<Record<string, unknown>>>(
          'getTransactionsPage',
          type,
          1,
          25,
          {},
        );
        setRows(Array.isArray(res?.rows) ? res.rows : []);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data pembelian.', 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, showToast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const submitPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planProdId || !planSupplierId) {
      showToast('Produk dan Supplier wajib dipilih.', 'warning');
      return;
    }
    setPlanBusy(true);
    try {
      await apotekApi.call('savePurchasePlan', {
        Tanggal: planDate,
        ProdukID: planProdId,
        SupplierID: planSupplierId,
        Qty: Number(planQty || 1),
        HargaBeli: Number(planPrice || 0),
      });
      showToast('Rencana pembelian berhasil disimpan.');
      setPlanProdId('');
      setPlanQty('1');
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan rencana.', 'error');
    } finally {
      setPlanBusy(false);
    }
  };

  const submitPurchaseInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = invItems.filter((x) => x.ProdukID && x.Qty > 0);
    if (!invSupplierId || !invNo.trim() || !validItems.length) {
      showToast('Lengkapi Supplier, No. Faktur, dan minimal 1 item produk.', 'warning');
      return;
    }
    setInvBusy(true);
    try {
      await apotekApi.call('savePurchase', {
        tanggal: invDate,
        noFaktur: invNo.trim(),
        supplierId: invSupplierId,
        items: validItems,
      });
      showToast('Faktur pembelian berhasil diposting dan stok bertambah.');
      setInvNo('');
      setInvItems([{ProdukID: '', NoBatch: '', Expired: '', Qty: 1, HargaBeli: 0}]);
      await refreshBootstrap();
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan faktur.', 'error');
    } finally {
      setInvBusy(false);
    }
  };

  const updatePOStatus = async (noPesanan: string, status: string) => {
    const ok = await askConfirm({
      title: 'Ubah Status Pesanan',
      message: `Ubah status pesanan ${noPesanan} menjadi ${status}?`,
    });
    if (!ok) return;
    try {
      await apotekApi.call('setPurchaseOrderStatus', noPesanan, status);
      showToast(`Status PO ${noPesanan} diperbarui.`);
      void loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status PO.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {mode === 'rencana' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Tambah Rencana Pembelian
          </h2>
          <form onSubmit={submitPlan} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="date"
              value={planDate}
              onChange={(e) => setPlanDate(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <select
              value={planProdId}
              onChange={(e) => {
                const id = e.target.value;
                setPlanProdId(id);
                const prod = (data?.master?.produk || []).find((p) => String(p.ID) === id);
                if (prod) setPlanPrice(String(prod.HargaBeli || 0));
              }}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Pilih Produk...</option>
              {(data?.master?.produk || []).map((p) => (
                <option key={String(p.ID)} value={String(p.ID)}>
                  {p.NamaProduk}
                </option>
              ))}
            </select>
            <select
              value={planSupplierId}
              onChange={(e) => setPlanSupplierId(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Pilih Supplier...</option>
              {(data?.master?.supplier || []).map((s) => (
                <option key={String(s.ID)} value={String(s.ID)}>
                  {s.Nama}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                value={planQty}
                onChange={(e) => setPlanQty(e.target.value)}
                placeholder="Qty"
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                min={0}
                value={planPrice}
                onChange={(e) => setPlanPrice(e.target.value)}
                placeholder="Harga"
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              disabled={planBusy}
              className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
            >
              {planBusy ? 'Menyimpan...' : 'Simpan Rencana'}
            </button>
          </form>
        </section>
      )}

      {mode === 'pembelian' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Input Faktur Pembelian Masuk
          </h2>
          <form onSubmit={submitPurchaseInvoice} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="date"
                value={invDate}
                onChange={(e) => setInvDate(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="text"
                required
                value={invNo}
                onChange={(e) => setInvNo(e.target.value)}
                placeholder="Nomor Faktur Supplier"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                required
                value={invSupplierId}
                onChange={(e) => setInvSupplierId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Pilih Supplier...</option>
                {(data?.master?.supplier || []).map((s) => (
                  <option key={String(s.ID)} value={String(s.ID)}>
                    {s.Nama}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              {invItems.map((item, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-6">
                  <select
                    value={item.ProdukID}
                    onChange={(e) => {
                      const next = [...invItems];
                      const pid = e.target.value;
                      const prod = (data?.master?.produk || []).find((p) => String(p.ID) === pid);
                      next[idx] = {
                        ...next[idx],
                        ProdukID: pid,
                        HargaBeli: prod ? Number(prod.HargaBeli || 0) : next[idx].HargaBeli,
                      };
                      setInvItems(next);
                    }}
                    className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih Produk...</option>
                    {(data?.master?.produk || []).map((p) => (
                      <option key={String(p.ID)} value={String(p.ID)}>
                        {p.NamaProduk}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={item.NoBatch}
                    onChange={(e) => {
                      const next = [...invItems];
                      next[idx] = {...next[idx], NoBatch: e.target.value};
                      setInvItems(next);
                    }}
                    placeholder="No. Batch"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="date"
                    value={item.Expired}
                    onChange={(e) => {
                      const next = [...invItems];
                      next[idx] = {...next[idx], Expired: e.target.value};
                      setInvItems(next);
                    }}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="number"
                    min={1}
                    value={item.Qty}
                    onChange={(e) => {
                      const next = [...invItems];
                      next[idx] = {...next[idx], Qty: Number(e.target.value)};
                      setInvItems(next);
                    }}
                    placeholder="Qty"
                    className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={item.HargaBeli}
                      onChange={(e) => {
                        const next = [...invItems];
                        next[idx] = {...next[idx], HargaBeli: Number(e.target.value)};
                        setInvItems(next);
                      }}
                      placeholder="Harga"
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    {invItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setInvItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-xl border border-rose-200 px-2.5 text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setInvItems((prev) => [
                    ...prev,
                    {ProdukID: '', NoBatch: '', Expired: '', Qty: 1, HargaBeli: 0},
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Baris</span>
              </button>
              <button
                type="submit"
                disabled={invBusy}
                className="rounded-xl bg-cyan-700 px-5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                {invBusy ? 'Memposting...' : 'Posting Faktur Pembelian'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* List Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {mode === 'pesanan'
            ? 'Daftar Pesanan Pembelian (PO)'
            : mode === 'rencana'
              ? 'Daftar Rencana Pembelian'
              : mode === 'pembelian'
                ? 'Riwayat Faktur Pembelian'
                : 'Riwayat Retur Pembelian'}
        </h3>

        <div className="mt-3 overflow-x-auto">
          {mode === 'pesanan' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">No. Pesanan</th>
                  <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 pr-3 font-semibold">Supplier</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Total</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Memuat pesanan pembelian...
                    </td>
                  </tr>
                ) : poList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Belum ada pesanan pembelian.
                    </td>
                  </tr>
                ) : (
                  poList.map((po, idx) => {
                    const noPo = String(po.NoPesanan || '-');
                    const status = String(po.Status || 'DIPESAN').toUpperCase();
                    return (
                      <tr key={idx}>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                          {noPo}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">{formatDateID(po.Tanggal)}</td>
                        <td className="py-2.5 pr-3">{String(po.SupplierNama || '-')}</td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(po.Total)}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold">{status}</td>
                        <td className="py-2.5 text-right">
                          {status === 'DIPESAN' && (
                            <button
                              type="button"
                              onClick={() => void updatePOStatus(noPo, 'SELESAI')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Tandai Selesai</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 pr-3 font-semibold">Nomor / Referensi</th>
                  <th className="py-2.5 pr-3 font-semibold">Supplier / Produk</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Total / Harga</th>
                  <th className="py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Memuat riwayat...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Belum ada data transaksi.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 pr-3 font-mono">{formatDateID(r.Tanggal)}</td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                        {String(r.NoFaktur || r.NoRetur || r.ID || '-')}
                      </td>
                      <td className="py-2.5 pr-3">
                        {String(r.SupplierNama || r.NamaProduk || r.SupplierID || '-')}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(r.Total ?? r.HargaBeli)}
                      </td>
                      <td className="py-2.5 font-semibold">{String(r.Status || 'AKTIF')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
