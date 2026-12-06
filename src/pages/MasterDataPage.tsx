import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Download, Edit3, Plus, Power, Search, X} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {exportRowsToCsv, formatRupiah} from '../services/security';
import type {ManagedUser, PaginatedResult, Product} from '../types/apotek';

export const MasterDataPage: React.FC<{
  mode: 'produk' | 'kategori' | 'satuan' | 'rak' | 'supplier' | 'users';
}> = ({mode}) => {
  const {data, showToast, askConfirm, refreshBootstrap} = useApotek();

  // Produk paginated state
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [page, setPage] = useState(1);
  const [products, setProducts] = useState<Product[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);

  // Users state
  const [users, setUsers] = useState<ManagedUser[]>([]);

  // Modal state for product
  const [prodModal, setProdModal] = useState<Partial<Product> & {AlasanPerubahan?: string} | null>(
    null,
  );
  const [saving, setSaving] = useState(false);

  // Modal state for simple master (kategori/satuan/rak)
  const [simpleModal, setSimpleModal] = useState<{
    ID?: string | number;
    Nama: string;
    Status: string;
  } | null>(null);

  const loadProducts = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'produk') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<PaginatedResult<Product>>(
          'getBootstrapProductsPage',
          targetPage,
          25,
          {q: search, category: catFilter, kind: kindFilter},
        );
        setProducts(Array.isArray(res?.rows) ? res.rows : []);
        setPage(Number(res?.page || targetPage));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
        setTotalRecords(Number(res?.totalRecords || 0));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat produk.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, search, catFilter, kindFilter, showToast],
  );

  const loadUsers = useCallback(async () => {
    if (mode !== 'users') return;
    setLoading(true);
    try {
      const res = await apotekApi.call<{rows?: ManagedUser[]}>('getUsersPage', 1, 50, '');
      setUsers(Array.isArray(res?.rows) ? res.rows : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat pengguna.', 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, showToast]);

  useEffect(() => {
    if (mode === 'produk') void loadProducts(1);
    if (mode === 'users') void loadUsers();
  }, [mode, loadProducts, loadUsers]);

  const catMap = useMemo(
    () => Object.fromEntries((data?.master?.kategori || []).map((x) => [String(x.ID), x.Nama])),
    [data],
  );
  const unitMap = useMemo(
    () => Object.fromEntries((data?.master?.satuan || []).map((x) => [String(x.ID), x.Nama])),
    [data],
  );
  const rackMap = useMemo(
    () => Object.fromEntries((data?.master?.rak || []).map((x) => [String(x.ID), x.Nama])),
    [data],
  );

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodModal) return;
    setSaving(true);
    try {
      await apotekApi.call('saveMaster', 'produk', {
        ID: prodModal.ID,
        KodeProduk: prodModal.KodeProduk || '',
        Barcode: prodModal.Barcode || '',
        NamaProduk: prodModal.NamaProduk || '',
        KategoriID: prodModal.KategoriID || '',
        SatuanID: prodModal.SatuanID || '',
        HargaBeli: Number(prodModal.HargaBeli || 0),
        HargaJual: Number(prodModal.HargaJual || 0),
        SifatHarga: prodModal.SifatHarga || 'FLEKSIBEL',
        JenisObat: prodModal.JenisObat || 'Bebas',
        StokMinimal: Number(prodModal.StokMinimal || 0),
        RakID: prodModal.RakID || '',
        Status: prodModal.Status || 'AKTIF',
        AlasanPerubahan: prodModal.AlasanPerubahan || '',
      });
      showToast('Data produk berhasil disimpan.');
      setProdModal(null);
      await refreshBootstrap();
      void loadProducts(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan produk.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleProductStatus = async (prod: Product) => {
    const current = String(prod.Status || 'AKTIF').toUpperCase();
    const next = current === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: next === 'NONAKTIF' ? 'Nonaktifkan Produk' : 'Aktifkan Produk',
      message: `${next === 'NONAKTIF' ? 'Nonaktifkan' : 'Aktifkan kembali'} ${prod.NamaProduk}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteMaster', 'produk', prod.ID, next);
      showToast(`Produk ${prod.NamaProduk} diperbarui menjadi ${next}.`);
      await refreshBootstrap();
      void loadProducts(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    }
  };

  const handleSaveSimple = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simpleModal || (mode !== 'kategori' && mode !== 'satuan' && mode !== 'rak')) return;
    setSaving(true);
    try {
      await apotekApi.call('saveMaster', mode, {
        ID: simpleModal.ID || '',
        Nama: simpleModal.Nama.trim(),
        Status: simpleModal.Status,
      });
      showToast('Master data tersimpan.');
      setSimpleModal(null);
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (mode === 'produk') {
    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kode, nama, barcode..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Kategori</option>
                {(data?.master?.kategori || []).map((c) => (
                  <option key={String(c.ID)} value={String(c.ID)}>
                    {c.Nama}
                  </option>
                ))}
              </select>
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Jenis Obat</option>
                {['Bebas', 'Bebas Terbatas', 'Keras', 'Narkotika', 'Psikotropika'].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    'master-produk.csv',
                    ['Kode', 'Barcode', 'Nama', 'Harga Beli', 'Harga Jual', 'Stok Min', 'Status'],
                    products.map((p) => [
                      p.KodeProduk,
                      p.Barcode || '',
                      p.NamaProduk,
                      p.HargaBeli,
                      p.HargaJual,
                      p.StokMinimal,
                      p.Status || 'AKTIF',
                    ]),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Ekspor CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setProdModal({
                    KodeProduk: '',
                    NamaProduk: '',
                    Barcode: '',
                    HargaBeli: 0,
                    HargaJual: 0,
                    StokMinimal: 5,
                    JenisObat: 'Bebas',
                    SifatHarga: 'FLEKSIBEL',
                    Status: 'AKTIF',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Obat</span>
              </button>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Kode / Barcode</th>
                  <th className="py-2.5 pr-3 font-semibold">Nama Obat</th>
                  <th className="py-2.5 pr-3 font-semibold">Kategori / Rak</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Harga Beli</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">Harga Jual</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Memuat daftar produk...
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Tidak ada produk ditemukan.
                    </td>
                  </tr>
                ) : (
                  products.map((p) => {
                    const active = String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF';
                    return (
                      <tr key={String(p.ID)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-mono">
                          <div className="font-semibold">{p.KodeProduk}</div>
                          <div className="text-[11px] text-slate-500">{p.Barcode || '—'}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {p.NamaProduk}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.JenisObat || 'Bebas'} · {unitMap[String(p.SatuanID)] || '-'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                          {p.KategoriNama || catMap[String(p.KategoriID)] || '-'} ·{' '}
                          {p.RakNama || rackMap[String(p.RakID)] || '-'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {formatRupiah(p.HargaBeli)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(p.HargaJual)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`font-semibold ${
                              active ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {active ? 'AKTIF' : 'NONAKTIF'}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setProdModal({...p, AlasanPerubahan: ''})}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleProductStatus(p)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
            <span>Total {totalRecords} produk · Halaman {page} / {totalPages}</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void loadProducts(page - 1)}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void loadProducts(page + 1)}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        {prodModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleSaveProduct}
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {prodModal.ID ? 'Edit Produk Obat' : 'Tambah Produk Baru'}
                </h3>
                <button type="button" onClick={() => setProdModal(null)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold">Kode Produk</label>
                  <input
                    required
                    value={prodModal.KodeProduk || ''}
                    onChange={(e) => setProdModal({...prodModal, KodeProduk: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Barcode</label>
                  <input
                    value={prodModal.Barcode || ''}
                    onChange={(e) => setProdModal({...prodModal, Barcode: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold">Nama Produk</label>
                  <input
                    required
                    value={prodModal.NamaProduk || ''}
                    onChange={(e) => setProdModal({...prodModal, NamaProduk: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Kategori</label>
                  <select
                    value={String(prodModal.KategoriID || '')}
                    onChange={(e) => setProdModal({...prodModal, KategoriID: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih kategori...</option>
                    {(data?.master?.kategori || []).map((k) => (
                      <option key={String(k.ID)} value={String(k.ID)}>
                        {k.Nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Satuan</label>
                  <select
                    value={String(prodModal.SatuanID || '')}
                    onChange={(e) => setProdModal({...prodModal, SatuanID: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih satuan...</option>
                    {(data?.master?.satuan || []).map((u) => (
                      <option key={String(u.ID)} value={String(u.ID)}>
                        {u.Nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Harga Beli</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(prodModal.HargaBeli || 0)}
                    onChange={(e) =>
                      setProdModal({...prodModal, HargaBeli: Number(e.target.value)})
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Harga Jual</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(prodModal.HargaJual || 0)}
                    onChange={(e) =>
                      setProdModal({...prodModal, HargaJual: Number(e.target.value)})
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                {prodModal.ID && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold">
                      Alasan Perubahan (wajib bila harga berubah)
                    </label>
                    <input
                      value={prodModal.AlasanPerubahan || ''}
                      onChange={(e) =>
                        setProdModal({...prodModal, AlasanPerubahan: e.target.value})
                      }
                      placeholder="Catatan riwayat harga..."
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProdModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'users') {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Daftar Pengguna &amp; Hak Akses
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Nama</th>
                <th className="py-2.5 pr-3 font-semibold">Email</th>
                <th className="py-2.5 pr-3 font-semibold">Peran</th>
                <th className="py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    Memuat pengguna...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    Data pengguna hanya dapat diakses oleh Admin.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={String(u.ID)}>
                    <td className="py-2.5 pr-3 font-semibold">{u.Nama}</td>
                    <td className="py-2.5 pr-3">{u.Email}</td>
                    <td className="py-2.5 pr-3 font-mono">{u.Role}</td>
                    <td className="py-2.5 font-semibold">{u.Status || 'AKTIF'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (mode === 'supplier') {
    const suppliers = data?.master?.supplier || [];
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Master Supplier ({suppliers.length})
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Kode</th>
                <th className="py-2.5 pr-3 font-semibold">Nama Supplier</th>
                <th className="py-2.5 pr-3 font-semibold">Kontak / Telepon</th>
                <th className="py-2.5 pr-3 font-semibold">Alamat</th>
                <th className="py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {suppliers.map((s) => (
                <tr key={String(s.ID)}>
                  <td className="py-2.5 pr-3 font-mono">{s.IDSupplier || s.ID}</td>
                  <td className="py-2.5 pr-3 font-semibold">{s.Nama}</td>
                  <td className="py-2.5 pr-3">{[s.Kontak, s.Telepon].filter(Boolean).join(' · ') || '-'}</td>
                  <td className="py-2.5 pr-3 text-slate-500">{s.Alamat || '-'}</td>
                  <td className="py-2.5 font-semibold">{s.Status || 'AKTIF'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  // Kategori, Satuan, Rak
  const simpleList = data?.master?.[mode] || [];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold capitalize text-slate-900 dark:text-white">
          Master {mode}
        </h2>
        <button
          type="button"
          onClick={() => setSimpleModal({Nama: '', Status: 'AKTIF'})}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Tambah</span>
        </button>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="py-2.5 pr-3 font-semibold">Nama</th>
              <th className="py-2.5 pr-3 font-semibold">Status</th>
              <th className="py-2.5 text-right font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {simpleList.map((item) => (
              <tr key={String(item.ID)}>
                <td className="py-2.5 pr-3 font-semibold">{item.Nama}</td>
                <td className="py-2.5 pr-3 font-semibold">{item.Status || 'AKTIF'}</td>
                <td className="py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      setSimpleModal({
                        ID: item.ID,
                        Nama: item.Nama,
                        Status: item.Status || 'AKTIF',
                      })
                    }
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {simpleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveSimple}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-bold capitalize">
              {simpleModal.ID ? `Edit ${mode}` : `Tambah ${mode}`}
            </h3>
            <div className="mt-3 space-y-3">
              <input
                type="text"
                required
                value={simpleModal.Nama}
                onChange={(e) => setSimpleModal({...simpleModal, Nama: e.target.value})}
                placeholder={`Nama ${mode}`}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                value={simpleModal.Status}
                onChange={(e) => setSimpleModal({...simpleModal, Status: e.target.value})}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="AKTIF">AKTIF</option>
                <option value="NONAKTIF">NONAKTIF</option>
              </select>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSimpleModal(null)}
                className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
