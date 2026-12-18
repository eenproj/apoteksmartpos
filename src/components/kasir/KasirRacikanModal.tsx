import React, {useMemo, useState} from 'react';
import {FlaskConical, Minus, Plus, Search, Trash2, X} from 'lucide-react';
import type {KasirBatchMeta, KasirLocalIndex} from '../../services/kasirSearchIndex';
import {formatRupiah} from '../../services/security';
import type {CartItem, Product} from '../../types/apotek';

interface RacikanDraftIngredient {
  product: Product;
  qty: number;
  availableStock: number;
}

export const KasirRacikanModal: React.FC<{
  open: boolean;
  localIndex: KasirLocalIndex;
  fefoBatchMap: Map<string, KasirBatchMeta>;
  cartQtyById: Map<string, number>;
  isOnline: boolean;
  defaultNoResep: string;
  onClose: () => void;
  onAddRacikan: (payload: {
    racikanNama: string;
    bungkus: number;
    biayaRacik: number;
    noResep: string;
    items: CartItem[];
    containsKeras: boolean;
  }) => void;
}> = ({
  open,
  localIndex,
  fefoBatchMap,
  cartQtyById,
  isOnline,
  defaultNoResep,
  onClose,
  onAddRacikan,
}) => {
  const [racikanNama, setRacikanNama] = useState('');
  const [bungkus, setBungkus] = useState<number>(10);
  const [biayaRacik, setBiayaRacik] = useState<number>(5000);
  const [noResep, setNoResep] = useState(defaultNoResep);
  const [query, setQuery] = useState('');
  const [ingredients, setIngredients] = useState<RacikanDraftIngredient[]>([]);
  const [formError, setFormError] = useState('');

  const searchHits = useMemo(() => localIndex.search(query, 18), [localIndex, query]);

  const summary = useMemo(() => {
    const bahanTotal = ingredients.reduce(
      (n, item) => n + Number(item.qty || 0) * Number(item.product.HargaJual || 0),
      0,
    );
    const fee = Math.max(0, Math.round(Number(biayaRacik || 0)));
    const total = bahanTotal + fee;
    const count = Math.max(1, Math.floor(Number(bungkus || 1)));
    const containsKeras = ingredients.some(
      (x) => String(x.product.JenisObat || '').toLowerCase() === 'keras',
    );
    return {bahanTotal, fee, total, count, perUnit: Math.round(total / count), containsKeras};
  }, [ingredients, biayaRacik, bungkus]);

  if (!open) return null;

  const getRemainingStock = (prod: Product) => {
    const pid = String(prod.ID);
    const batchMeta = fefoBatchMap.get(pid);
    const totalUsable = batchMeta ? batchMeta.usableQty : Number(prod.Stok ?? 0);
    const usedInCart = cartQtyById.get(pid) || 0;
    return Math.max(0, totalUsable - usedInCart);
  };

  const handleAddIngredient = (prod: Product) => {
    setFormError('');
    const pid = String(prod.ID);
    const avail = getRemainingStock(prod);
    if (isOnline && avail <= 0) {
      setFormError(`Stok ${prod.NamaProduk} sudah habis atau sudah penuh di keranjang.`);
      return;
    }
    setIngredients((prev) => {
      const existing = prev.find((x) => String(x.product.ID) === pid);
      if (existing) {
        const nextQty = existing.qty + 1;
        if (isOnline && avail > 0 && nextQty > avail) {
          setFormError(`Stok tersedia untuk ${prod.NamaProduk} maksimal ${avail}.`);
          return prev;
        }
        return prev.map((x) => (String(x.product.ID) === pid ? {...x, qty: nextQty} : x));
      }
      return [...prev, {product: prod, qty: 1, availableStock: avail}];
    });
  };

  const handleUpdateQty = (pid: string, nextQty: number) => {
    setFormError('');
    if (nextQty <= 0) {
      setIngredients((prev) => prev.filter((x) => String(x.product.ID) !== pid));
      return;
    }
    setIngredients((prev) =>
      prev.map((x) => {
        if (String(x.product.ID) !== pid) return x;
        if (isOnline && x.availableStock > 0 && nextQty > x.availableStock) {
          setFormError(`Stok tersedia ${x.product.NamaProduk} maksimal ${x.availableStock}.`);
          return {...x, qty: x.availableStock};
        }
        return {...x, qty: nextQty};
      }),
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = racikanNama.trim();
    if (!cleanName) {
      setFormError('Nama obat racikan wajib diisi.');
      return;
    }
    if (!ingredients.length) {
      setFormError('Pilih minimal satu bahan obat ke dalam komposisi racikan.');
      return;
    }
    if (summary.containsKeras && !noResep.trim()) {
      setFormError('Komposisi mengandung Obat Keras. Nomor Resep wajib diisi.');
      return;
    }
    const groupId = `RCK_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const groupLabel = `${cleanName} (${summary.count} bks)`;
    const items: CartItem[] = ingredients.map((ing, idx) => {
      const pid = String(ing.product.ID);
      const batchMeta = fefoBatchMap.get(pid);
      const totalUsable = batchMeta ? batchMeta.usableQty : Number(ing.product.Stok ?? 0);
      return {
        cartLineId: `${groupId}_${pid}`,
        ProdukID: pid,
        kode: ing.product.KodeProduk,
        barcode: ing.product.Barcode,
        nama: ing.product.NamaProduk,
        satuan: ing.product.Satuan || 'unit',
        SatuanID: ing.product.SatuanID,
        JenisObat: ing.product.JenisObat,
        HargaJual: Number(ing.product.HargaJual || 0),
        SifatHarga: ing.product.SifatHarga,
        Qty: Number(ing.qty),
        StokTersedia: totalUsable,
        _serverPriceAtAdd: Number(ing.product.HargaJual || 0),
        racikanGroupId: groupId,
        racikanNama: groupLabel,
        racikanQty: summary.count,
        biayaRacik: idx === 0 ? summary.fee : 0,
      };
    });

    onAddRacikan({
      racikanNama: groupLabel,
      bungkus: summary.count,
      biayaRacik: summary.fee,
      noResep: noResep.trim(),
      items,
      containsKeras: summary.containsKeras,
    });
    setRacikanNama('');
    setIngredients([]);
    setQuery('');
    setFormError('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Buat Obat Racikan"
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Peracikan Obat &amp; Komposisi FEFO
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Setiap bahan otomatis memotong stok batch FEFO dan menambahkan biaya jasa racik ke struk
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal racikan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Kiri: Cari & Pilih Bahan */}
          <div className="space-y-3 lg:col-span-6">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari bahan obat berdasarkan nama, kode, atau rak..."
                className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {searchHits.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Tidak ada obat aktif yang cocok.
                </div>
              ) : (
                searchHits.map((prod) => {
                  const avail = getRemainingStock(prod);
                  return (
                    <div
                      key={String(prod.ID)}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {prod.NamaProduk}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatRupiah(prod.HargaJual)} · Sisa layak: {avail}{' '}
                          {prod.Satuan || 'unit'}
                          {prod.JenisObat ? ` · ${prod.JenisObat}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddIngredient(prod)}
                        disabled={isOnline && avail <= 0}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-cyan-700 px-3 py-1 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Pilih</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Kanan: Detail Racikan & Komposisi Terpilih */}
          <div className="flex flex-col justify-between space-y-3 lg:col-span-6">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Nama Racikan
                  </label>
                  <input
                    type="text"
                    value={racikanNama}
                    onChange={(e) => setRacikanNama(e.target.value)}
                    placeholder="Contoh: Puyer Demam Anak / Kapsul Batuk"
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Jumlah Bungkus / Kapsul
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={bungkus}
                    onChange={(e) => setBungkus(Math.max(1, Number(e.target.value || 1)))}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Biaya Racik / Tuslah (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={biayaRacik}
                    onChange={(e) => setBiayaRacik(Math.max(0, Number(e.target.value || 0)))}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    No. Resep Dokter{' '}
                    {summary.containsKeras && (
                      <span className="font-bold text-amber-600">(Wajib karena ada Obat Keras)</span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={noResep}
                    onChange={(e) => setNoResep(e.target.value)}
                    placeholder="Opsional untuk obat bebas; wajib jika mengandung obat keras..."
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {ingredients.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Pilih bahan obat dari daftar di samping kiri.
                  </div>
                ) : (
                  ingredients.map((item) => (
                    <div
                      key={String(item.product.ID)}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {item.product.NamaProduk}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatRupiah(item.product.HargaJual)} × {item.qty} ={' '}
                          {formatRupiah(Number(item.product.HargaJual) * item.qty)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(String(item.product.ID), item.qty - 1)}
                          className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={item.qty}
                          onChange={(e) =>
                            handleUpdateQty(
                              String(item.product.ID),
                              Math.max(1, Number(e.target.value || 1)),
                            )
                          }
                          className="w-12 rounded-lg border border-slate-200 py-1 text-center font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(String(item.product.ID), item.qty + 1)}
                          className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(String(item.product.ID), 0)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {formError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                {formError}
              </div>
            )}

            <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs tabular-nums dark:bg-slate-800/60">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Total Harga Bahan ({ingredients.length} macam)</span>
                <span className="font-mono">{formatRupiah(summary.bahanTotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Biaya Racik / Tuslah</span>
                <span className="font-mono">{formatRupiah(summary.fee)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 font-extrabold text-slate-900 dark:border-slate-700 dark:text-white">
                <span>
                  Total Racikan (~{formatRupiah(summary.perUnit)} / bungkus)
                </span>
                <span className="font-mono text-cyan-700 dark:text-cyan-400">
                  {formatRupiah(summary.total)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
          >
            Batal (Esc)
          </button>
          <button
            type="submit"
            disabled={!ingredients.length}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-cyan-700 px-5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>Masukkan Racikan ke Keranjang</span>
          </button>
        </div>
      </form>
    </div>
  );
};
