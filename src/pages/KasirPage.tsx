import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CreditCard,
  Eye,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {ReceiptPreviewModal} from '../components/ReceiptPreviewModal';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {CartItem, Product, SaleReceipt} from '../types/apotek';

interface RecentSaleGroup {
  NoStruk: string;
  Tanggal: string;
  Customer: string;
  MetodePembayaran: string;
  JenisTransaksi: string;
  NoResep: string;
  items: Array<Record<string, unknown>>;
}

interface ExpiredBatchInfo {
  NoBatch?: string;
  Expired?: string;
  Qty?: number;
}

interface ExpiredCartIssue {
  ProdukID: string | number;
  NamaProduk?: string;
  Batches?: ExpiredBatchInfo[];
}

function parseExpiredCartIssue(error: unknown): ExpiredCartIssue[] | null {
  const raw = String(error instanceof Error ? error.message : error || '');
  const marker = 'EXPIRED_CART_ITEMS::';
  const at = raw.indexOf(marker);
  if (at < 0) return null;
  try {
    const parsed = JSON.parse(raw.slice(at + marker.length));
    return Array.isArray(parsed)
      ? parsed.filter((x): x is ExpiredCartIssue => Boolean(x && x.ProdukID != null))
      : null;
  } catch {
    return null;
  }
}

export const KasirPage: React.FC = () => {
  const {
    user,
    data,
    cart,
    setCart,
    isOnline,
    hasFeature,
    showToast,
    askConfirm,
    enqueueOfflineSale,
    refreshBootstrap,
  } = useApotek();

  const role = String(user?.role || '').toUpperCase();
  const isGudangViewOnly = role === 'GUDANG';
  const canShowRecentActions = hasFeature('kasirRecentActions');

  const draftKey = useMemo(
    () =>
      `apotek_kasir_draft_v1_${String(user?.tenantCode || 'DEFAULT')}_${String(
        user?.username || user?.email || 'GUEST',
      )}`,
    [user],
  );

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
  const [draftRestored, setDraftRestored] = useState(false);

  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashReceived, setCashReceived] = useState<string>('');
  const [postingSale, setPostingSale] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<SaleReceipt | null>(null);

  const [recentGroups, setRecentGroups] = useState<RecentSaleGroup[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [detailGroup, setDetailGroup] = useState<RecentSaleGroup | null>(null);
  const [expiredIssues, setExpiredIssues] = useState<ExpiredCartIssue[]>([]);

  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const barcodeRef = useRef<HTMLInputElement | null>(null);
  const noResepRef = useRef<HTMLInputElement | null>(null);

  // Restore saved Kasir draft once per session/user
  useEffect(() => {
    if (isGudangViewOnly || draftRestored) return;
    setDraftRestored(true);
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        cart?: CartItem[];
        tanggal?: string;
        noStruk?: string;
        customer?: string;
        jenisTransaksi?: 'Tanpa Resep' | 'Resep';
        noResep?: string;
        metodePembayaran?: 'Cash' | 'QRIS' | 'Transfer' | 'Debit';
        discountPercent?: number;
        taxPercent?: number;
      };
      if (Array.isArray(parsed.cart) && parsed.cart.length > 0 && cart.length === 0) {
        setCart(parsed.cart);
      }
      if (parsed.tanggal) setTanggal(parsed.tanggal);
      if (parsed.noStruk) setNoStruk(parsed.noStruk);
      if (parsed.customer) setCustomer(parsed.customer);
      if (parsed.jenisTransaksi) setJenisTransaksi(parsed.jenisTransaksi);
      if (parsed.noResep) setNoResep(parsed.noResep);
      if (parsed.metodePembayaran) setMetodePembayaran(parsed.metodePembayaran);
      if (typeof parsed.discountPercent === 'number') setDiscountPercent(parsed.discountPercent);
      if (typeof parsed.taxPercent === 'number') setTaxPercent(parsed.taxPercent);
    } catch {
      // Ignore corrupt draft
    }
  }, [draftKey, draftRestored, isGudangViewOnly, cart.length, setCart]);

  // Persist Kasir draft
  useEffect(() => {
    if (isGudangViewOnly || !draftRestored) return;
    const timer = window.setTimeout(() => {
      try {
        if (!cart.length && !noResep && customer === 'Umum' && !noStruk) {
          localStorage.removeItem(draftKey);
          return;
        }
        localStorage.setItem(
          draftKey,
          JSON.stringify({
            cart,
            tanggal,
            noStruk,
            customer,
            jenisTransaksi,
            noResep,
            metodePembayaran,
            discountPercent,
            taxPercent,
          }),
        );
      } catch {
        // Ignore storage quota issues
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    isGudangViewOnly,
    draftRestored,
    draftKey,
    cart,
    tanggal,
    noStruk,
    customer,
    jenisTransaksi,
    noResep,
    metodePembayaran,
    discountPercent,
    taxPercent,
  ]);

  const activeProducts = useMemo(
    () =>
      (data?.master?.produk || []).filter(
        (p) => String(p.Status || 'AKTIF').toUpperCase() === 'AKTIF',
      ),
    [data],
  );

  const productById = useMemo(
    () => new Map(activeProducts.map((p) => [String(p.ID), p])),
    [activeProducts],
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
    return list.slice(0, 40);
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
    setRecentLoading(true);
    try {
      const rows = await apotekApi.call<Array<Record<string, unknown>>>(
        'getKasirRecentTransactions',
        10,
      );
      const groups = new Map<string, RecentSaleGroup>();
      const allProducts = new Map(
        (data?.master?.produk || []).map((p) => [String(p.ID), p]),
      );
      (Array.isArray(rows) ? rows : [])
        .filter((x) => String(x.Status || 'POSTED').toUpperCase() === 'POSTED')
        .forEach((x) => {
          const key = String(x.NoStruk || x.ID || '');
          if (!key) return;
          if (!groups.has(key)) {
            groups.set(key, {
              NoStruk: String(x.NoStruk || key),
              Tanggal: String(x.Tanggal || ''),
              Customer: String(x.Customer || 'Umum'),
              MetodePembayaran: String(x.MetodePembayaran || 'Cash'),
              JenisTransaksi: String(x.JenisTransaksi || 'Tanpa Resep'),
              NoResep: String(x.NoResep || ''),
              items: [],
            });
          }
          const prod = allProducts.get(String(x.ProdukID || ''));
          groups.get(key)!.items.push({
            ...x,
            NamaProduk: prod?.NamaProduk || x.NamaProduk || x.ProdukID || 'Produk',
          });
        });
      setRecentGroups(Array.from(groups.values()).slice(0, 10));
    } catch {
      // Non-blocking recent list
    } finally {
      setRecentLoading(false);
    }
  }, [isOnline, data]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const addProductToCart = useCallback(
    async (rawProduct: Product) => {
      let prod = rawProduct;
      if ((prod.Stok === undefined || prod.Stok === null) && isOnline) {
        try {
          const detail = await apotekApi.call<Product>('getProductDetail', String(prod.ID));
          if (detail) prod = {...prod, ...detail};
        } catch {
          // Keep cached product info
        }
      }

      const pid = String(prod.ID);
      const stok = Number(prod.Stok ?? 0);
      const jenisObat = String(prod.JenisObat || 'Bebas');

      if (jenisObat.toLowerCase() === 'keras' && jenisTransaksi !== 'Resep') {
        setJenisTransaksi('Resep');
        showToast(
          `${prod.NamaProduk} termasuk Obat Keras. Jenis transaksi otomatis diubah menjadi Resep Dokter — lengkapi Nomor Resep.`,
          'warning',
        );
        window.setTimeout(() => noResepRef.current?.focus(), 60);
      }

      setCart((prev) => {
        const idx = prev.findIndex((item) => item.ProdukID === pid);
        const alreadyQty = idx >= 0 ? prev[idx].Qty : 0;
        const nextQty = alreadyQty + 1;
        if (isOnline && stok > 0 && nextQty > stok) {
          showToast(`Stok ${prod.NamaProduk} hanya tersedia ${stok} unit.`, 'warning');
          return prev;
        }
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = {...next[idx], Qty: nextQty, StokTersedia: stok};
          return next;
        }
        const entry: CartItem = {
          ProdukID: pid,
          kode: prod.KodeProduk,
          barcode: prod.Barcode,
          nama: prod.NamaProduk,
          satuan: prod.Satuan,
          SatuanID: prod.SatuanID,
          JenisObat: jenisObat,
          HargaJual: Number(prod.HargaJual || 0),
          SifatHarga: prod.SifatHarga,
          Qty: 1,
          StokTersedia: stok,
          _serverPriceAtAdd: Number(prod.HargaJual || 0),
        };
        return [...prev, entry];
      });
    },
    [isOnline, jenisTransaksi, setCart, showToast],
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
        await addProductToCart(localMatch);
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
          await addProductToCart(res.product);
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

  const startCameraScanner = useCallback(async () => {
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

      const Detector = (
        window as unknown as {
          BarcodeDetector?: new (opts: {formats: string[]}) => {
            detect: (src: HTMLVideoElement) => Promise<Array<{rawValue: string}>>;
          };
        }
      ).BarcodeDetector;

      if (!Detector) {
        showToast(
          'Kamera aktif, tetapi browser tidak mendukung BarcodeDetector otomatis. Gunakan scanner USB atau ketik barcode.',
          'warning',
        );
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
  }, [handleBarcodeLookup, showToast, stopCamera]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  // F2 shortcut to toggle camera scanner + HID USB barcode buffer listener
  useEffect(() => {
    if (isGudangViewOnly) return;
    let buffer = '';
    let lastTick = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        if (cameraOpen) stopCamera();
        else void startCameraScanner();
        return;
      }

      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isFocusedInput =
        activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (isFocusedInput) return;

      const now = Date.now();
      if (now - lastTick > 100) buffer = '';
      lastTick = now;

      if (e.key === 'Enter' && buffer.length >= 4) {
        e.preventDefault();
        const scanned = buffer;
        buffer = '';
        void handleBarcodeLookup(scanned);
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isGudangViewOnly, cameraOpen, stopCamera, startCameraScanner, handleBarcodeLookup]);

  const updateQty = (pid: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((x) => x.ProdukID !== pid));
      return;
    }
    setCart((prev) =>
      prev.map((x) => {
        if (x.ProdukID !== pid) return x;
        if (isOnline && x.StokTersedia > 0 && nextQty > x.StokTersedia) {
          showToast(`Stok ${x.nama} maksimal ${x.StokTersedia}.`, 'warning');
          return {...x, Qty: x.StokTersedia};
        }
        return {...x, Qty: nextQty};
      }),
    );
  };

  const updatePrice = (pid: string, nextPrice: number) => {
    setCart((prev) =>
      prev.map((x) => (x.ProdukID === pid ? {...x, HargaJual: Math.max(0, nextPrice)} : x)),
    );
  };

  const buildRecentReceipt = (g: RecentSaleGroup): SaleReceipt => {
    const items = g.items.map((x) => ({
      nama: String(x.NamaProduk || x.ProdukID || 'Produk'),
      qty: Number(x.Qty || 0),
      harga: Number(x.HargaJual || 0),
      subtotal: Number(x.Subtotal ?? Number(x.Qty || 0) * Number(x.HargaJual || 0)),
      batch: String(x.NoBatch || ''),
      expired: String(x.Expired || ''),
      lokasi: String(x.LokasiDetail || ''),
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
  };

  const removeExpiredProduct = (productId: string | number) => {
    const pid = String(productId);
    setCart((prev) => prev.filter((x) => x.ProdukID !== pid));
    setExpiredIssues((prev) => {
      const next = prev.filter((x) => String(x.ProdukID) !== pid);
      if (!next.length) {
        showToast('Item kedaluwarsa telah dihapus. Silakan posting ulang transaksi.');
      } else {
        showToast('Produk bermasalah dihapus dari keranjang.', 'info');
      }
      return next;
    });
  };

  const removeAllExpiredProducts = () => {
    const ids = new Set(expiredIssues.map((x) => String(x.ProdukID)));
    setCart((prev) => prev.filter((x) => !ids.has(x.ProdukID)));
    setExpiredIssues([]);
    showToast('Semua item bermasalah dihapus dari keranjang.', 'info');
  };

  const handleCheckout = async (method: string, receivedCash?: number) => {
    if (!cart.length) {
      showToast('Keranjang belanja masih kosong.', 'warning');
      return;
    }

    const hasKeras = cart.some((x) => String(x.JenisObat || '').toLowerCase() === 'keras');
    if (hasKeras && jenisTransaksi !== 'Resep') {
      setJenisTransaksi('Resep');
      showToast(
        'Keranjang berisi Obat Keras. Jenis transaksi wajib Resep Dokter dan Nomor Resep harus diisi.',
        'warning',
      );
      window.setTimeout(() => noResepRef.current?.focus(), 60);
      return;
    }

    if (jenisTransaksi === 'Resep' && !noResep.trim()) {
      showToast('Nomor resep wajib diisi untuk transaksi dengan resep.', 'warning');
      noResepRef.current?.focus();
      return;
    }

    const specialZero = cart.find((x) => x.SifatHarga === 'KHUSUS' && Number(x.HargaJual) <= 0);
    if (specialZero) {
      showToast(`Harga khusus untuk ${specialZero.nama} wajib diisi lebih dari 0.`, 'warning');
      return;
    }

    const clientNoStruk = noStruk.trim();
    const fallbackNo = clientNoStruk || `OFF-${Date.now().toString(36).toUpperCase()}`;

    const receiptBase: SaleReceipt = {
      noStruk: fallbackNo,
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
      noStruk: clientNoStruk,
      customer: customer.trim() || 'Umum',
      discountPercent,
      taxPercent,
      metodePembayaran: method,
      jenisTransaksi,
      noResep: noResep.trim(),
      idempotencyKey: `SALE_${tanggal}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      items: cart.map((x) => {
        const srvProd = productById.get(x.ProdukID);
        return {
          ProdukID: x.ProdukID,
          Qty: Number(x.Qty),
          HargaJual: Number(x.HargaJual),
          SatuanID: x.SatuanID || srvProd?.SatuanID || '',
        };
      }),
      serverPriceSnapshot: cart.map((x) => ({
        ProdukID: x.ProdukID,
        HargaJual: Number(productById.get(x.ProdukID)?.HargaJual ?? x._serverPriceAtAdd ?? x.HargaJual),
      })),
    };

    if (!isOnline) {
      enqueueOfflineSale({
        id: fallbackNo,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        payload,
        receipt: {...receiptBase, offlinePending: true},
      });
      setCashModalOpen(false);
      setCart([]);
      setNoStruk('');
      setNoResep('');
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
      setActiveReceipt({...receiptBase, offlinePending: true});
      return;
    }

    // Validate local stock thresholds before posting
    for (const item of cart) {
      const srvProd = productById.get(item.ProdukID);
      if (srvProd && String(srvProd.Status || 'AKTIF').toUpperCase() !== 'AKTIF') {
        showToast(`${item.nama} sudah tidak aktif di master produk.`, 'error');
        return;
      }
      const available = Number(srvProd?.Stok ?? item.StokTersedia ?? 0);
      if (item.Qty > available) {
        showToast(`${item.nama}: diminta ${item.Qty}, stok tersedia ${available}.`, 'error');
        return;
      }
    }

    setPostingSale(true);
    try {
      const result = await apotekApi.call<SaleReceipt & {NoStruk?: string}>('saveSale', payload);

      setCashModalOpen(false);
      setCart([]);
      setNoStruk('');
      setNoResep('');
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
      setActiveReceipt({
        ...receiptBase,
        ...result,
        noStruk: result?.noStruk || result?.NoStruk || receiptBase.noStruk,
        uangDiterima: receivedCash ?? null,
        kembalian:
          receivedCash != null
            ? Math.max(0, receivedCash - Number(result?.total ?? receiptBase.total))
            : null,
      });
      showToast('Transaksi penjualan berhasil disimpan.');
      void refreshBootstrap();
      void loadRecent();
    } catch (err) {
      const issues = parseExpiredCartIssue(err);
      if (issues && issues.length) {
        setCashModalOpen(false);
        setExpiredIssues(issues);
        return;
      }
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
    if (ok) {
      setCart([]);
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
    }
  };

  const receivedNum = Math.max(0, Number(cashReceived || 0));
  const changeAmount = receivedNum - totals.total;

  if (isGudangViewOnly) {
    if (!hasFeature('kasirRecent')) {
      return (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Akses transaksi kasir terbaru belum diaktifkan untuk role Gudang.
        </section>
      );
    }
    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Pantauan Transaksi Kasir Terbaru
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mode Gudang — menampilkan alokasi batch dan lokasi penyimpanan untuk penyiapan obat.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadRecent()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${recentLoading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {recentLoading && recentGroups.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Memuat transaksi terbaru...
              </div>
            ) : recentGroups.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Belum ada transaksi penjualan yang tercatat.
              </div>
            ) : (
              recentGroups.map((g) => {
                const groupTotal = g.items.reduce(
                  (n, x) =>
                    n +
                    Number(
                      x.GrandTotal ??
                        Number(x.Subtotal || 0) - Number(x.Discount || 0) + Number(x.Tax || 0),
                    ),
                  0,
                );
                const groupQty = g.items.reduce((n, x) => n + Number(x.Qty || 0), 0);
                return (
                  <div
                    key={g.NoStruk}
                    className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-extrabold text-cyan-700 dark:text-cyan-400">
                          {g.NoStruk}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatDateID(g.Tanggal)} · {g.Customer} · {g.MetodePembayaran}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-sm font-extrabold text-emerald-600 tabular-nums">
                          {formatRupiah(groupTotal)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {g.items.length} alokasi batch · {groupQty} unit
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 divide-y divide-dashed divide-slate-200 text-xs dark:divide-slate-800">
                      {g.items.map((x, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-2 gap-2 py-2 sm:grid-cols-4"
                        >
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {String(x.NamaProduk)}
                          </span>
                          <span className="font-mono tabular-nums">{Number(x.Qty || 0)} unit</span>
                          <div>
                            <span className="font-semibold">Batch:</span>{' '}
                            <span className="font-mono">{String(x.NoBatch || '-')}</span>
                            <div className="text-[11px] text-slate-500">
                              Exp: {formatDateID(x.Expired)}
                            </div>
                          </div>
                          <div>
                            <span className="font-semibold">Lokasi:</span>{' '}
                            {String(x.LokasiDetail || '-')}
                          </div>
                        </div>
                      ))}
                    </div>
                    {canShowRecentActions && (
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailGroup(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Detail Transaksi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveReceipt(buildRecentReceipt(g))}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Cetak Ulang Struk</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {detailGroup && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Detail Transaksi · {detailGroup.NoStruk}
                </h3>
                <button
                  type="button"
                  onClick={() => setDetailGroup(null)}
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
                      <th className="py-2 pr-2 font-semibold">Batch</th>
                      <th className="py-2 pr-2 font-semibold">Exp</th>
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
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rec = buildRecentReceipt(detailGroup);
                    setDetailGroup(null);
                    setActiveReceipt(rec);
                  }}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                >
                  Cetak Ulang Struk
                </button>
              </div>
            </div>
          </div>
        )}
        <ReceiptPreviewModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pemindai Barcode &amp; Katalog Obat
                </h2>
                <p className="text-[11px] text-slate-500">
                  Mendukung scanner USB/Bluetooth dan pintasan keyboard F2 untuk kamera.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void startCameraScanner()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Pindai Kamera (F2)</span>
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
                  placeholder="Cari nama obat, kode, atau barcode..."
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
                            {prod.JenisObat ? ` · ${prod.JenisObat}` : ''}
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
                            onClick={() => void addProductToCart(prod)}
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

          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Transaksi Kasir Terakhir
              </h3>
              <button
                type="button"
                onClick={() => void loadRecent()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
              >
                <RefreshCw className={`h-3 w-3 ${recentLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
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
                          <div className="text-[11px] text-slate-500">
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
                      {canShowRecentActions && (
                        <div className="mt-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailGroup(g)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Detail</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveReceipt(buildRecentReceipt(g))}
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-800"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Cetak Ulang</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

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
                    ref={noResepRef}
                    type="text"
                    value={noResep}
                    onChange={(e) => setNoResep(e.target.value)}
                    placeholder="Masukkan nomor resep..."
                    className="mt-1 w-full rounded-lg border border-cyan-400 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-cyan-700 dark:border-cyan-700 dark:bg-slate-800"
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
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {item.SifatHarga === 'FLEKSIBEL' || item.SifatHarga === 'KHUSUS' ? (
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
                        {String(item.JenisObat || '').toLowerCase() === 'keras' && (
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            · Obat Keras
                          </span>
                        )}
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

      {detailGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Detail Transaksi Kasir · {detailGroup.NoStruk}
              </h3>
              <button
                type="button"
                onClick={() => setDetailGroup(null)}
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
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetailGroup(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  const rec = buildRecentReceipt(detailGroup);
                  setDetailGroup(null);
                  setActiveReceipt(rec);
                }}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                Cetak Ulang Struk
              </button>
            </div>
          </div>
        </div>
      )}

      {expiredIssues.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-rose-200 bg-white p-5 shadow-2xl dark:border-rose-900 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                <AlertTriangle className="h-4 w-4" />
                <h3 className="text-sm font-bold">Pemulihan Keranjang — Produk Kedaluwarsa</h3>
              </div>
              <button
                type="button"
                onClick={() => setExpiredIssues([])}
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              <p className="font-bold">Produk tidak dapat diproses karena batch kedaluwarsa.</p>
              <p className="mt-0.5">
                Hapus item terkait dari keranjang. Master Produk, stok, dan data batch tidak akan diubah.
              </p>
            </div>

            <div className="mt-3 max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-2 font-semibold">Produk</th>
                    <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                    <th className="py-2 pr-2 font-semibold">Batch Kedaluwarsa</th>
                    <th className="py-2 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {expiredIssues.map((issue) => {
                    const pid = String(issue.ProdukID);
                    const cartItem = cart.find((c) => c.ProdukID === pid);
                    return (
                      <tr key={pid}>
                        <td className="py-2 pr-2 font-semibold">
                          {cartItem?.nama || issue.NamaProduk || pid}
                        </td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">
                          {cartItem?.Qty ?? 0}
                        </td>
                        <td className="py-2 pr-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {(issue.Batches || []).length
                            ? issue.Batches!.map((b, i) => (
                                <div key={i} className="font-mono">
                                  {b.NoBatch || '-'} · Exp {formatDateID(b.Expired)} · Qty {Number(b.Qty || 0)}
                                </div>
                              ))
                            : 'Batch kedaluwarsa'}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeExpiredProduct(pid)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpiredIssues([])}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={removeAllExpiredProducts}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Hapus Semua Item Bermasalah
              </button>
            </div>
          </div>
        </div>
      )}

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
              Arahkan kamera ke barcode kemasan obat. Tekan F2 untuk menutup.
            </p>
          </div>
        </div>
      )}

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
