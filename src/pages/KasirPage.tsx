import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Barcode,
  Camera,
  CreditCard,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {ReceiptPreviewModal} from '../components/ReceiptPreviewModal';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {formatRupiah, todayInputDate} from '../services/security';
import type {CartItem, Product, SaleReceipt} from '../types/apotek';

export const KasirPage: React.FC = () => {
  const {
    data,
    cart,
    setCart,
    isOnline,
    showToast,
    askConfirm,
    enqueueOfflineSale,
    refreshBootstrap,
  } = useApotek();

  const [searchTerm, setSearchTerm] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);

  const [tanggal, setTanggal] = useState(todayInputDate());
  const [noStruk, setNoStruk] = useState('');
  const [customer, setCustomer] = useState('Umum');
  const [jenisTransaksi, setJenisTransaksi] = useState<'Tanpa Resep' | 'Resep'>('Tanpa Resep');
  const [noResep, setNoResep] = useState('');
  const [metodePembayaran, setMetodePembayaran] = useState<'Cash' | 'QRIS' | 'Transfer' | 'Debit'>(
    'Cash',
  );
  const [discountPercent, setDiscountPercent] = useState<number>(
    Number(data?.settings?.defaultDiscount || 0),
  );
  const [taxPercent, setTaxPercent] = useState<number>(
    Number(data?.settings?.taxPercent || 0),
  );

  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashReceived, setCashReceived] = useState<string>('');
  const [postingSale, setPostingSale] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<SaleReceipt | null>(null);
  const [recentTx, setRecentTx] = useState<Array<Record<string, unknown>>>([]);

  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const barcodeRef = useRef<HTMLInputElement | null>(null);

  const activeProducts = useMemo(
    () =>
      (data?.master?.produk || []).filter(
        (p) => String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF',
      ),
    [data],
  );

  const filteredCatalog = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = q
      ? activeProducts.filter((p) =>
          [p.NamaProduk, p.KodeProduk, p.Barcode].some((v) =>
            String(v || '').toLowerCase().includes(q),
          ),
        )
      : activeProducts;
    return list.slice(0, 30);
  }, [activeProducts, searchTerm]);

  const totals = useMemo(() => {
    const subtotal = cart.reduce((sum, x) => sum + Number(x.Qty || 0) * Number(x.HargaJual || 0), 0);
    const discount = Math.round(subtotal * (Math.max(0, discountPercent) / 100));
    const afterDiscount = Math.max(0, subtotal - discount);
    const tax = Math.round(afterDiscount * (Math.max(0, taxPercent) / 100));
    const total = Math.max(0, afterDiscount + tax);
    return {subtotal, discount, tax, total};
  }, [cart, discountPercent, taxPercent]);

  const loadRecent = useCallback(async () => {
    if (!isOnline) return;
    try {
      const rows = await apotekApi.call<Array<Record<string, unknown>>>(
        'getKasirRecentTransactions',
        8,
      );
      if (Array.isArray(rows)) setRecentTx(rows);
    } catch {
      // Non-blocking recent list
    }
  }, [isOnline]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const addProductToCart = useCallback(
    (product: Product) => {
      const pid = String(product.ID);
      const stok = Number(product.Stok ?? 0);
      setCart((prev) => {
        const idx = prev.findIndex((item) => item.ProdukID === pid);
        if (idx >= 0) {
          const next = [...prev];
          const updatedQty = next[idx].Qty + 1;
          if (stok > 0 && updatedQty > stok) {
            showToast(`Stok ${product.NamaProduk} tersisa ${stok}.`, 'warning');
          }
          next[idx] = {...next[idx], Qty: updatedQty};
          return next;
        }
        const entry: CartItem = {
          ProdukID: pid,
          kode: product.KodeProduk,
          barcode: product.Barcode,
          nama: product.NamaProduk,
          satuan: product.Satuan,
          HargaJual: Number(product.HargaJual || 0),
          SifatHarga: product.SifatHarga,
          Qty: 1,
          StokTersedia: stok,
          _serverPriceAtAdd: Number(product.HargaJual || 0),
        };
        return [...prev, entry];
      });
    },
    [setCart, showToast],
  );

  const handleBarcodeLookup = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      setBarcodeInput('');

      const localMatch = activeProducts.find(
        (p) =>
          String(p.Barcode || '').trim().toLowerCase() === code.toLowerCase() ||
          String(p.KodeProduk || '').trim().toLowerCase() === code.toLowerCase(),
      );
      if (localMatch) {
        addProductToCart(localMatch);
        showToast(`${localMatch.NamaProduk} ditambahkan ke keranjang.`);
        return;
      }

      if (!isOnline) {
        showToast(`Barcode "${code}" tidak ditemukan di cache lokal.`, 'warning');
        return;
      }

      setLookupBusy(true);
      try {
        const res = await apotekApi.call<{ok?: boolean; found?: boolean; product?: Product}>(
          'getBarcodeProductFast',
          code,
        );
        if (res?.found && res.product) {
          addProductToCart(res.product);
          showToast(`${res.product.NamaProduk} ditambahkan ke keranjang.`);
        } else {
          showToast(`Produk dengan barcode "${code}" tidak ditemukan.`, 'warning');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mencari barcode.', 'error');
      } finally {
        setLookupBusy(false);
        barcodeRef.current?.focus();
      }
    },
    [activeProducts, addProductToCart, isOnline, showToast],
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  const startCameraScanner = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Browser tidak mendukung akses kamera.', 'error');
      return;
    }
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'environment'},
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const Detector = (window as unknown as {
        BarcodeDetector?: new (opts: {formats: string[]}) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{rawValue: string}>>;
        };
      }).BarcodeDetector;

      if (!Detector) {
        showToast('Kamera aktif, tetapi browser ini tidak mendukung BarcodeDetector API otomatis. Gunakan scanner USB atau ketik barcode.', 'warning');
        return;
      }

      const detector = new Detector({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a'],
      });
      const scanFrame = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const hits = await detector.detect(videoRef.current);
          if (hits.length && hits[0].rawValue) {
            const code = hits[0].rawValue;
            stopCamera();
            await handleBarcodeLookup(code);
            return;
          }
        } catch {
          // Continue scanning frames
        }
        window.requestAnimationFrame(() => void scanFrame());
      };
      window.requestAnimationFrame(() => void scanFrame());
    } catch (err) {
      stopCamera();
      showToast(err instanceof Error ? err.message : 'Izin kamera ditolak.', 'error');
    }
  };

  useEffect(() => () => stopCamera(), [stopCamera]);

  const updateQty = (pid: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((x) => x.ProdukID !== pid));
      return;
    }
    setCart((prev) => prev.map((x) => (x.ProdukID === pid ? {...x, Qty: nextQty} : x)));
  };

  const updatePrice = (pid: string, nextPrice: number) => {
    setCart((prev) =>
      prev.map((x) => (x.ProdukID === pid ? {...x, HargaJual: Math.max(0, nextPrice)} : x)),
    );
  };

  const handleCheckout = async (method: string, receivedCash?: number) => {
    if (!cart.length) {
      showToast('Keranjang belanja masih kosong.', 'warning');
      return;
    }
    if (jenisTransaksi === 'Resep' && !noResep.trim()) {
      showToast('Nomor resep wajib diisi untuk transaksi dengan resep.', 'warning');
      return;
    }

    const receiptBase: SaleReceipt = {
      noStruk: noStruk.trim() || `OFF-${Date.now().toString(36).toUpperCase()}`,
      tanggal,
      customer: customer.trim() || 'Umum',
      metodePembayaran: method,
      jenisTransaksi,
      noResep: noResep.trim(),
      items: cart.map((x) => ({
        nama: x.nama,
        qty: x.Qty,
        harga: x.HargaJual,
        subtotal: x.Qty * x.HargaJual,
      })),
      gross: totals.subtotal,
      discount: totals.discount,
      tax: totals.tax,
      total: totals.total,
      uangDiterima: receivedCash ?? null,
      kembalian: receivedCash != null ? Math.max(0, receivedCash - totals.total) : null,
    };

    const payload = {
      tanggal,
      noStruk: noStruk.trim(),
      customer: customer.trim() || 'Umum',
      discountPercent,
      taxPercent,
      metodePembayaran: method,
      jenisTransaksi,
      noResep: noResep.trim(),
      items: cart.map((x) => ({
        ProdukID: x.ProdukID,
        Qty: Number(x.Qty),
        HargaJual: Number(x.HargaJual),
      })),
    };

    if (!isOnline) {
      enqueueOfflineSale({
        id: receiptBase.noStruk,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        payload,
        receipt: {...receiptBase, offlinePending: true},
      });
      setCashModalOpen(false);
      setCart([]);
      setNoStruk('');
      setActiveReceipt({...receiptBase, offlinePending: true});
      return;
    }

    setPostingSale(true);
    try {
      const validation = await apotekApi.call<{
        ok: boolean;
        validatedAt?: string;
        revision?: string;
        items: Array<{
          ProdukID: string;
          NamaProduk: string;
          HargaJual: number;
          StokLayak: number;
          active: boolean;
        }>;
      }>(
        'validateSaleCart',
        cart.map((x) => ({ProdukID: x.ProdukID, Qty: Number(x.Qty)})),
      );

      if (!validation?.ok) {
        throw new Error('Validasi keranjang dari server gagal.');
      }

      const byId = new Map(validation.items.map((x) => [String(x.ProdukID), x]));
      const issues: string[] = [];
      const snapshots: Array<{ProdukID: string; HargaJual: number}> = [];

      cart.forEach((item) => {
        const srv = byId.get(item.ProdukID);
        if (!srv || !srv.active) {
          issues.push(`${item.nama}: produk tidak aktif.`);
          return;
        }
        if (item.Qty > Number(srv.StokLayak || 0)) {
          issues.push(`${item.nama}: diminta ${item.Qty}, stok tersedia ${srv.StokLayak}.`);
          return;
        }
        snapshots.push({ProdukID: item.ProdukID, HargaJual: Number(srv.HargaJual || 0)});
      });

      if (issues.length) {
        showToast(issues.join(' '), 'error');
        return;
      }

      const result = await apotekApi.call<SaleReceipt>('saveSale', {
        ...payload,
        serverPriceSnapshot: snapshots,
        serverValidatedAt: validation.validatedAt,
        serverRevision: validation.revision,
      });

      setCashModalOpen(false);
      setCart([]);
      setNoStruk('');
      setNoResep('');
      setActiveReceipt({
        ...receiptBase,
        ...result,
        uangDiterima: receivedCash ?? null,
        kembalian:
          receivedCash != null
            ? Math.max(0, receivedCash - Number(result.total ?? receiptBase.total))
            : null,
      });
      showToast('Transaksi penjualan berhasil disimpan.');
      void refreshBootstrap();
      void loadRecent();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses penjualan.', 'error');
    } finally {
      setPostingSale(false);
    }
  };

  const onPayClick = () => {
    if (!cart.length) {
      showToast('Tambahkan minimal satu produk ke keranjang.', 'warning');
      return;
    }
    if (metodePembayaran === 'Cash') {
      setCashReceived(String(totals.total));
      setCashModalOpen(true);
      return;
    }
    void handleCheckout(metodePembayaran);
  };

  const clearCart = async () => {
    if (!cart.length) return;
    const ok = await askConfirm({
      title: 'Kosongkan Keranjang',
      message: 'Hapus seluruh item dari keranjang kasir saat ini?',
      confirmText: 'Kosongkan',
      danger: true,
    });
    if (ok) setCart([]);
  };

  const receivedNum = Math.max(0, Number(cashReceived || 0));
  const changeAmount = receivedNum - totals.total;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Barcode + Catalog */}
        <div className="space-y-4 xl:col-span-7">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Pemindai Barcode &amp; Pencarian Obat
              </h2>
              <button
                type="button"
                onClick={() => void startCameraScanner()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Pindai Kamera</span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleBarcodeLookup(barcodeInput);
                }}
                className="relative"
              >
                <Barcode className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-cyan-700" />
                <input
                  ref={barcodeRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  disabled={lookupBusy}
                  placeholder="Scan barcode / tekan Enter..."
                  className="w-full rounded-xl border border-cyan-300 bg-cyan-50/40 py-2.5 pr-3 pl-10 font-mono text-sm text-slate-900 outline-none focus:border-cyan-700 dark:border-cyan-900 dark:bg-slate-800 dark:text-white"
                />
              </form>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari nama obat atau kode..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-10 text-sm text-slate-900 outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="mt-4 max-h-[420px] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Produk</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Stok</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Harga Jual</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCatalog.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        Tidak ada produk aktif yang cocok.
                      </td>
                    </tr>
                  ) : (
                    filteredCatalog.map((prod) => (
                      <tr key={String(prod.ID)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {prod.NamaProduk}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {prod.KodeProduk}
                            {prod.Barcode ? ` · ${prod.Barcode}` : ''}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          {prod.Stok ?? 0}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums">
                          {formatRupiah(prod.HargaJual)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => addProductToCart(prod)}
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Tambah</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent Transactions */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Transaksi Kasir Terakhir
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">No. Struk</th>
                    <th className="py-2 pr-3 font-semibold">Pelanggan</th>
                    <th className="py-2 pr-3 font-semibold">Metode</th>
                    <th className="py-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentTx.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-5 text-center text-slate-500">
                        Belum ada transaksi terbaru pada sesi ini.
                      </td>
                    </tr>
                  ) : (
                    recentTx.map((tx, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-3 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                          {String(tx.NoStruk || '-')}
                        </td>
                        <td className="py-2 pr-3">{String(tx.Customer || 'Umum')}</td>
                        <td className="py-2 pr-3">{String(tx.MetodePembayaran || 'Cash')}</td>
                        <td className="py-2 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(tx.Total)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right: Cart & Payment */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-cyan-700" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Keranjang Penjualan ({cart.reduce((n, x) => n + x.Qty, 0)} item)
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearCart()}
                  className="text-xs font-semibold text-rose-600 hover:underline"
                >
                  Kosongkan
                </button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Tanggal
                </label>
                <input
                  type="date"
                  value={tanggal}
                  onChange={(e) => setTanggal(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Pelanggan
                </label>
                <input
                  type="text"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  placeholder="Umum"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Jenis Transaksi
                </label>
                <select
                  value={jenisTransaksi}
                  onChange={(e) => setJenisTransaksi(e.target.value as 'Tanpa Resep' | 'Resep')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="Tanpa Resep">Tanpa Resep</option>
                  <option value="Resep">Resep Dokter</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Metode Pembayaran
                </label>
                <select
                  value={metodePembayaran}
                  onChange={(e) =>
                    setMetodePembayaran(e.target.value as 'Cash' | 'QRIS' | 'Transfer' | 'Debit')
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="Cash">Cash (Tunai)</option>
                  <option value="QRIS">QRIS</option>
                  <option value="Transfer">Transfer Bank</option>
                  <option value="Debit">Kartu Debit / Kredit</option>
                </select>
              </div>
              {jenisTransaksi === 'Resep' && (
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-600 dark:text-slate-400">
                    Nomor Resep Dokter
                  </label>
                  <input
                    type="text"
                    value={noResep}
                    onChange={(e) => setNoResep(e.target.value)}
                    placeholder="Masukkan nomor resep..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}
            </div>

            <div className="mt-4 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {cart.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Belum ada produk di keranjang. Scan barcode atau pilih dari daftar produk.
                </div>
              ) : (
                cart.map((item) => (
                  <div key={item.ProdukID} className="flex items-center justify-between gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                        {item.nama}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        {item.SifatHarga === 'FLEKSIBEL' ? (
                          <input
                            type="number"
                            min={0}
                            value={item.HargaJual}
                            onChange={(e) => updatePrice(item.ProdukID, Number(e.target.value))}
                            className="w-24 rounded border border-slate-300 px-1.5 py-0.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        ) : (
                          <span className="font-mono">{formatRupiah(item.HargaJual)}</span>
                        )}
                        <span>· Stok {item.StokTersedia}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQty(item.ProdukID, item.Qty - 1)}
                        className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={item.Qty}
                        onChange={(e) => updateQty(item.ProdukID, Math.max(1, Number(e.target.value)))}
                        className="w-12 rounded-lg border border-slate-200 py-1 text-center font-mono text-xs font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() => updateQty(item.ProdukID, item.Qty + 1)}
                        className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(item.ProdukID, 0)}
                        className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Diskon (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400">
                  Pajak / PPN (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="space-y-1 rounded-xl bg-slate-50 p-3.5 text-xs tabular-nums dark:bg-slate-800/60">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Subtotal</span>
                <span className="font-mono">{formatRupiah(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Diskon ({discountPercent}%)</span>
                <span className="font-mono">-{formatRupiah(totals.discount)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Pajak ({taxPercent}%)</span>
                <span className="font-mono">{formatRupiah(totals.tax)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900 dark:border-slate-700 dark:text-white">
                <span>Total Tagihan</span>
                <span className="font-mono text-cyan-700 dark:text-cyan-400">
                  {formatRupiah(totals.total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={!cart.length || postingSale}
              onClick={onPayClick}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-cyan-800 disabled:opacity-50"
            >
              <CreditCard className="h-4 w-4" />
              <span>
                {postingSale
                  ? 'Memproses Transaksi...'
                  : metodePembayaran === 'Cash'
                    ? 'Bayar Tunai & Cetak Struk'
                    : `Posting ${metodePembayaran} & Cetak Struk`}
              </span>
            </button>
          </div>
        </section>
      </div>

      {/* Camera Barcode Scanner Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Pemindai Barcode Kamera</h3>
              <button type="button" onClick={stopCamera} className="rounded-lg p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <video
              ref={videoRef}
              playsInline
              muted
              className="mt-3 aspect-video w-full rounded-xl bg-slate-950 object-cover"
            />
            <p className="mt-2 text-xs text-slate-500">
              Arahkan kamera ke barcode kemasan obat.
            </p>
          </div>
        </div>
      )}

      {/* Cash Payment Modal */}
      {cashModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Pembayaran Tunai
              </h3>
              <button
                type="button"
                onClick={() => setCashModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-sm dark:bg-slate-800/60">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Total Tagihan</span>
                <span className="font-mono text-lg font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
                  {formatRupiah(totals.total)}
                </span>
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Uang Diterima (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-lg font-bold outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[totals.total, 20000, 50000, 100000].map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setCashReceived(String(preset))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {i === 0 ? 'Uang Pas' : formatRupiah(preset)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
              <span className="font-medium text-slate-600 dark:text-slate-400">Kembalian</span>
              <span
                className={`font-mono text-base font-extrabold tabular-nums ${
                  changeAmount < 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {changeAmount < 0
                  ? `Kurang ${formatRupiah(Math.abs(changeAmount))}`
                  : formatRupiah(changeAmount)}
              </span>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCashModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={changeAmount < 0 || postingSale}
                onClick={() => void handleCheckout('Cash', receivedNum)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>{postingSale ? 'Memproses...' : 'Selesaikan & Cetak'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ReceiptPreviewModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
};
