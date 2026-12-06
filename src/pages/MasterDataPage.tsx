import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Power,
  Search,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {exportRowsToCsv, formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {
  FeatureAccessConfig,
  LicenseRecord,
  ManagedUser,
  MyLicenseInfo,
  PaginatedResult,
  Product,
  Supplier,
} from '../types/apotek';

const DEFAULT_ROLE_FEATURES: Record<'KASIR' | 'PEMBELIAN' | 'GUDANG', string[]> = {
  KASIR: [
    'dashboard',
    'kasir',
    'penjualan',
    'returJual',
    'stok',
    'stokKebabAction',
    'kartuStok',
    'kartuStokKebabAction',
    'profilApotek',
    'kasirRecentActions',
    'salesDetailAction',
    'salesKebabAction',
  ],
  PEMBELIAN: [
    'dashboard',
    'produk',
    'kategori',
    'satuan',
    'rak',
    'supplier',
    'rencana',
    'pesanan',
    'pembelian',
    'returBeli',
    'stok',
    'stokKebabAction',
    'kartuStok',
    'kartuStokKebabAction',
    'profilApotek',
  ],
  GUDANG: [
    'dashboard',
    'produk',
    'kategori',
    'satuan',
    'rak',
    'supplier',
    'stok',
    'stokKebabAction',
    'opname',
    'kartuStok',
    'kartuStokKebabAction',
    'profilApotek',
    'kasirRecent',
    'kasirSaleNotify',
  ],
};

export const MasterDataPage: React.FC<{
  mode: 'produk' | 'kategori' | 'satuan' | 'rak' | 'supplier' | 'users';
}> = ({mode}) => {
  const {user, data, showToast, askConfirm, refreshBootstrap, refreshFeatureAccess} = useApotek();
  const isAdmin = String(user?.role || '').toUpperCase() === 'ADMIN';
  const isNonOwnerAdmin = isAdmin && !user?.isLicenseOwner;

  // Produk paginated state
  const [search, setSearch] = useState('');
  const [barcodeFilter, setBarcodeFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [products, setProducts] = useState<Product[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);

  // Import Excel product state
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreviewModal, setImportPreviewModal] = useState<{
    records: Array<Record<string, unknown>>;
    total: number;
    missing: {kategori: string[]; satuan: string[]; rak: string[]};
    createMissingMasters: boolean;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  // Product modal + camera barcode scanner inside modal
  const [prodModal, setProdModal] = useState<
    | (Partial<Product> & {
        AlasanPerubahan?: string;
        _origHargaBeli?: number;
        _origHargaJual?: number;
      })
    | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Simple master modal (kategori/satuan/rak)
  const [simpleModal, setSimpleModal] = useState<{
    ID?: string | number;
    Nama: string;
    Status: string;
  } | null>(null);

  // Supplier modal + filter
  const [supSearch, setSupSearch] = useState('');
  const [supModal, setSupModal] = useState<Partial<Supplier> | null>(null);

  // Users + RBAC + Non-owner License state
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [userModal, setUserModal] = useState<{
    ID?: string | number;
    Username: string;
    Nama: string;
    Email: string;
    Role: string;
    Status: string;
    Password: string;
  } | null>(null);
  const [showUserPass, setShowUserPass] = useState(false);

  const [rbacOpen, setRbacOpen] = useState(false);
  const [rbacConfig, setRbacConfig] = useState<FeatureAccessConfig | null>(null);
  const [rbacSaving, setRbacSaving] = useState(false);

  const [myLicense, setMyLicense] = useState<MyLicenseInfo | null>(null);
  const [delegatedUsers, setDelegatedUsers] = useState<LicenseRecord[]>([]);

  const loadProducts = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'produk') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<PaginatedResult<Product>>(
          'getBootstrapProductsPage',
          targetPage,
          pageSize,
          {q: barcodeFilter.trim() || search, category: catFilter, kind: kindFilter},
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
    [mode, pageSize, search, barcodeFilter, catFilter, kindFilter, showToast],
  );

  const loadUsers = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'users') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<{
          rows?: ManagedUser[];
          page?: number;
          totalPages?: number;
        }>('getUsersPage', userSearch.trim(), targetPage, 25);
        setUsers(Array.isArray(res?.rows) ? res.rows : []);
        setUserPage(Number(res?.page || targetPage));
        setUserTotalPages(Math.max(1, Number(res?.totalPages || 1)));

        if (isNonOwnerAdmin) {
          void Promise.all([
            apotekApi.call<MyLicenseInfo>('getMyLicenseInfo').catch(() => null),
            apotekApi.call<LicenseRecord[]>('listMyDelegatedUsers').catch(() => []),
          ]).then(([lic, del]) => {
            if (lic) setMyLicense(lic);
            if (Array.isArray(del)) setDelegatedUsers(del);
          });
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat pengguna.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, userSearch, isNonOwnerAdmin, showToast],
  );

  useEffect(() => {
    if (mode === 'produk') void loadProducts(1);
    if (mode === 'users') void loadUsers(1);
  }, [mode, loadProducts, loadUsers]);

  const stopScanCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanModalOpen(false);
  }, []);

  useEffect(() => () => stopScanCamera(), [stopScanCamera]);

  const startBarcodeScanForProduct = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Browser tidak mendukung akses kamera.', 'error');
      return;
    }
    setScanModalOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}});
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
        showToast('Kamera aktif, gunakan scanner USB atau ketik barcode manual.', 'warning');
        return;
      }
      const detector = new Detector({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a'],
      });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const hits = await detector.detect(videoRef.current);
          if (hits.length && hits[0].rawValue) {
            const val = hits[0].rawValue;
            stopScanCamera();
            setProdModal((prev) => (prev ? {...prev, Barcode: val} : prev));
            showToast(`Barcode ${val} terisi otomatis.`);
            return;
          }
        } catch {
          // Keep scanning
        }
        window.requestAnimationFrame(() => void tick());
      };
      window.requestAnimationFrame(() => void tick());
    } catch (err) {
      stopScanCamera();
      showToast(err instanceof Error ? err.message : 'Izin kamera ditolak.', 'error');
    }
  };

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
    const hb = Number(prodModal.HargaBeli || 0);
    const hj = Number(prodModal.HargaJual || 0);
    const priceChanged =
      Boolean(prodModal.ID) &&
      (hb !== Number(prodModal._origHargaBeli ?? hb) ||
        hj !== Number(prodModal._origHargaJual ?? hj));

    if (priceChanged && !String(prodModal.AlasanPerubahan || '').trim()) {
      showToast('Alasan Perubahan Harga wajib diisi saat mengubah Harga Beli atau Harga Jual.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await apotekApi.call('saveMaster', 'produk', {
        ID: prodModal.ID,
        KodeProduk: prodModal.KodeProduk || '',
        Barcode: prodModal.Barcode || '',
        NamaProduk: prodModal.NamaProduk || '',
        KategoriID: prodModal.KategoriID || '',
        SatuanID: prodModal.SatuanID || '',
        HargaBeli: hb,
        HargaJual: hj,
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

  const handleDownloadTemplate = async () => {
    try {
      const res = await apotekApi.call<{name: string; base64: string}>('downloadProductTemplate');
      if (!res?.base64) throw new Error('File template kosong.');
      const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.name || 'Template_Master_Produk.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Template Master Produk berhasil diunduh.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunduh template.', 'error');
    }
  };

  const handleExportProductsXlsx = () => {
    const rows = (data?.master?.produk || products).map((p) => ({
      KodeProduk: p.KodeProduk,
      Barcode: p.Barcode || '',
      NamaProduk: p.NamaProduk,
      Kategori: p.KategoriNama || catMap[String(p.KategoriID)] || '',
      Satuan: unitMap[String(p.SatuanID)] || '',
      JenisObat: p.JenisObat || 'Bebas',
      HargaBeli: p.HargaBeli,
      HargaJual: p.HargaJual,
      SifatHarga: p.SifatHarga || 'FLEKSIBEL',
      Stok: p.Stok ?? 0,
      StokMinimal: p.StokMinimal,
      Rak: p.RakNama || rackMap[String(p.RakID)] || '',
      Status: p.Status || 'AKTIF',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MasterProduk');
    XLSX.writeFile(wb, `master_produk_${todayInputDate()}.xlsx`);
    showToast('Master produk diekspor ke Excel.');
  };

  const handleImportProductsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, {type: 'array'});
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {defval: ''});
      if (!records.length) {
        showToast('File Excel kosong.', 'warning');
        return;
      }
      const prev = await apotekApi.call<{
        total: number;
        missing: {kategori: string[]; satuan: string[]; rak: string[]};
      }>('previewProductTemplateImport', records);
      setImportPreviewModal({
        records,
        total: prev.total || records.length,
        missing: prev.missing || {kategori: [], satuan: [], rak: []},
        createMissingMasters: false,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file Excel.', 'error');
    }
  };

  const confirmUploadProducts = async () => {
    if (!importPreviewModal) return;
    setImportBusy(true);
    try {
      const res = await apotekApi.call<{success: number; failed: number; errors?: string[]}>(
        'uploadProductTemplate',
        importPreviewModal.records,
        {createMissingMasters: importPreviewModal.createMissingMasters},
      );
      showToast(
        `Impor selesai: ${res.success || 0} berhasil${res.failed ? `, ${res.failed} gagal` : ''}.`,
        res.failed ? 'warning' : 'success',
      );
      setImportPreviewModal(null);
      await refreshBootstrap();
      void loadProducts(1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengimpor produk.', 'error');
    } finally {
      setImportBusy(false);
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

  const toggleSimpleStatus = async (
    masterType: 'kategori' | 'satuan' | 'rak' | 'supplier',
    id: string | number,
    name: string,
    currentStatus?: string,
  ) => {
    const next = String(currentStatus || 'AKTIF').toUpperCase() === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: `${next === 'NONAKTIF' ? 'Nonaktifkan' : 'Aktifkan'} ${name}`,
      message: `Ubah status ${name} menjadi ${next}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteMaster', masterType, id, next);
      showToast(`${name} diperbarui menjadi ${next}.`);
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supModal) return;
    setSaving(true);
    try {
      await apotekApi.call('saveMaster', 'supplier', {
        ID: supModal.ID || '',
        IDSupplier: supModal.IDSupplier || '',
        Nama: String(supModal.Nama || '').trim(),
        Kontak: String(supModal.Kontak || '').trim(),
        Telepon: String(supModal.Telepon || '').trim(),
        Email: String(supModal.Email || '').trim(),
        Alamat: String(supModal.Alamat || '').trim(),
        Status: supModal.Status || 'AKTIF',
      });
      showToast('Data supplier tersimpan.');
      setSupModal(null);
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan supplier.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userModal) return;
    if (!userModal.ID && userModal.Password.length < 8) {
      showToast('Password pengguna baru minimal 8 karakter.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await apotekApi.call('saveUser', userModal);
      showToast('Data pengguna berhasil disimpan.');
      setUserModal(null);
      void loadUsers(userPage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengguna.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleUserStatus = async (u: ManagedUser) => {
    const next = String(u.Status || 'AKTIF').toUpperCase() === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: next === 'NONAKTIF' ? 'Nonaktifkan Pengguna' : 'Aktifkan Pengguna',
      message: `Ubah status akun "${u.Nama}" menjadi ${next}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteUser', String(u.ID), next);
      showToast(`Status pengguna ${u.Nama} diubah menjadi ${next}.`);
      void loadUsers(userPage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status pengguna.', 'error');
    }
  };

  const handleDeleteManagedUser = async (u: ManagedUser) => {
    const ok = await askConfirm({
      title: 'Hapus Pengguna Permanen',
      message: `Hapus akun "${u.Nama}" (${u.Email}) secara permanen? Tindakan ini tidak dapat dibatalkan.`,
      confirmText: 'Hapus Permanen',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteManagedUser', String(u.ID));
      showToast(`Pengguna ${u.Nama} dihapus.`);
      void loadUsers(userPage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus pengguna.', 'error');
    }
  };

  const openRbacModal = async () => {
    setRbacOpen(true);
    try {
      const cfg = await apotekApi.call<FeatureAccessConfig>('getFeatureAccess');
      setRbacConfig(cfg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat matriks akses fitur.', 'error');
      setRbacOpen(false);
    }
  };

  const toggleRbacFeature = (roleKey: 'KASIR' | 'PEMBELIAN' | 'GUDANG', featKey: string) => {
    if (!rbacConfig) return;
    const current = rbacConfig.roles[roleKey] || [];
    const next = current.includes(featKey)
      ? current.filter((x) => x !== featKey)
      : [...current, featKey];
    setRbacConfig({
      ...rbacConfig,
      roles: {...rbacConfig.roles, [roleKey]: next},
    });
  };

  const saveRbac = async () => {
    if (!rbacConfig) return;
    setRbacSaving(true);
    try {
      await apotekApi.call('saveFeatureAccess', {
        roles: {
          KASIR: rbacConfig.roles.KASIR || [],
          PEMBELIAN: rbacConfig.roles.PEMBELIAN || [],
          GUDANG: rbacConfig.roles.GUDANG || [],
        },
      });
      showToast('Konfigurasi hak akses peran berhasil disimpan.');
      setRbacOpen(false);
      await refreshFeatureAccess();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan hak akses.', 'error');
    } finally {
      setRbacSaving(false);
    }
  };

  const toggleDelegatedLicense = async (lic: LicenseRecord) => {
    const next = String(lic.Status || 'AKTIF').toUpperCase() === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    const ok = await askConfirm({
      title: 'Ubah Status Lisensi Pengguna',
      message: `Ubah status lisensi ${lic.Email} menjadi ${next}?`,
      danger: next === 'NONAKTIF',
    });
    if (!ok) return;
    try {
      await apotekApi.call('setDelegatedLicenseStatus', lic.LicenseID, next);
      showToast(`Status lisensi ${lic.Email} diubah menjadi ${next}.`);
      const refreshed = await apotekApi.call<LicenseRecord[]>('listMyDelegatedUsers');
      setDelegatedUsers(Array.isArray(refreshed) ? refreshed : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status lisensi.', 'error');
    }
  };

  if (mode === 'produk') {
    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kode atau nama..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <input
                type="text"
                value={barcodeFilter}
                onChange={(e) => setBarcodeFilter(e.target.value)}
                placeholder="Filter cepat barcode..."
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
              />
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadTemplate()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Template Excel</span>
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => void handleImportProductsFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Impor Excel</span>
              </button>
              <button
                type="button"
                onClick={handleExportProductsXlsx}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Ekspor Excel</span>
              </button>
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
                <span>CSV</span>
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
                            {p.JenisObat || 'Bebas'} · {unitMap[String(p.SatuanID)] || '-'} ·{' '}
                            {p.SifatHarga || 'FLEKSIBEL'}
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
                              onClick={() =>
                                setProdModal({
                                  ...p,
                                  AlasanPerubahan: '',
                                  _origHargaBeli: Number(p.HargaBeli || 0),
                                  _origHargaJual: Number(p.HargaJual || 0),
                                })
                              }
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

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span>
                Total {totalRecords} produk · Halaman {page} / {totalPages}
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {[10, 25, 50, 100].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} / hal
                  </option>
                ))}
              </select>
            </div>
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
                  <label className="block text-xs font-semibold">Kode Produk *</label>
                  <input
                    required
                    value={prodModal.KodeProduk || ''}
                    onChange={(e) => setProdModal({...prodModal, KodeProduk: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Barcode</label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={prodModal.Barcode || ''}
                      onChange={(e) => setProdModal({...prodModal, Barcode: e.target.value})}
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => void startBarcodeScanForProduct()}
                      title="Scan Barcode Kamera"
                      className="rounded-xl border border-slate-300 px-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold">Nama Produk *</label>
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
                  <label className="block text-xs font-semibold">Jenis Obat</label>
                  <select
                    value={String(prodModal.JenisObat || 'Bebas')}
                    onChange={(e) => setProdModal({...prodModal, JenisObat: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    {['Bebas', 'Bebas Terbatas', 'Keras', 'Narkotika', 'Psikotropika'].map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Lokasi Rak</label>
                  <select
                    value={String(prodModal.RakID || '')}
                    onChange={(e) => setProdModal({...prodModal, RakID: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Pilih rak...</option>
                    {(data?.master?.rak || []).map((r) => (
                      <option key={String(r.ID)} value={String(r.ID)}>
                        {r.Nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Sifat Harga</label>
                  <select
                    value={String(prodModal.SifatHarga || 'FLEKSIBEL')}
                    onChange={(e) => setProdModal({...prodModal, SifatHarga: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="FLEKSIBEL">FLEKSIBEL (Bisa ubah di kasir)</option>
                    <option value="TETAP">TETAP (Mengikuti master)</option>
                    <option value="KHUSUS">KHUSUS (Input wajib saat transaksi)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Stok Minimal</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(prodModal.StokMinimal || 0)}
                    onChange={(e) =>
                      setProdModal({...prodModal, StokMinimal: Number(e.target.value)})
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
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
                      Alasan Perubahan Harga (wajib bila harga beli/jual berubah)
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

        {scanModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Scan Barcode Produk</h3>
                <button type="button" onClick={stopScanCamera} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <video
                ref={videoRef}
                playsInline
                muted
                className="mt-3 aspect-video w-full rounded-xl bg-slate-950 object-cover"
              />
            </div>
          </div>
        )}

        {importPreviewModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-base font-bold">Pratinjau Impor Master Produk</h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                Total baris ditemukan: <strong>{importPreviewModal.total}</strong> produk.
              </p>
              {(importPreviewModal.missing.kategori.length > 0 ||
                importPreviewModal.missing.satuan.length > 0 ||
                importPreviewModal.missing.rak.length > 0) && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <p className="font-bold">Ditemukan master baru yang belum terdaftar:</p>
                  {importPreviewModal.missing.kategori.length > 0 && (
                    <p className="mt-1">
                      Kategori: {importPreviewModal.missing.kategori.join(', ')}
                    </p>
                  )}
                  {importPreviewModal.missing.satuan.length > 0 && (
                    <p>Satuan: {importPreviewModal.missing.satuan.join(', ')}</p>
                  )}
                  {importPreviewModal.missing.rak.length > 0 && (
                    <p>Rak: {importPreviewModal.missing.rak.join(', ')}</p>
                  )}
                  <label className="mt-2.5 flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={importPreviewModal.createMissingMasters}
                      onChange={(e) =>
                        setImportPreviewModal({
                          ...importPreviewModal,
                          createMissingMasters: e.target.checked,
                        })
                      }
                    />
                    <span>Buat master Kategori/Satuan/Rak baru secara otomatis</span>
                  </label>
                </div>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportPreviewModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => void confirmUploadProducts()}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                >
                  {importBusy ? 'Mengimpor...' : 'Mulai Impor Produk'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'users') {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Pengguna &amp; Hak Akses
              </h2>
              <p className="text-xs text-slate-500">
                Kelola akun pegawai apotek dan matriks akses per peran.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama/email/username..."
                  className="rounded-xl border border-slate-300 py-1.5 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => void openRbacModal()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
                  >
                    <Shield className="h-3.5 w-3.5 text-cyan-700" />
                    <span>Manajemen Akses</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setUserModal({
                        Username: '',
                        Nama: '',
                        Email: '',
                        Role: 'KASIR',
                        Status: 'AKTIF',
                        Password: '',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Pengguna</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Username</th>
                  <th className="py-2.5 pr-3 font-semibold">Nama</th>
                  <th className="py-2.5 pr-3 font-semibold">Email</th>
                  <th className="py-2.5 pr-3 font-semibold">Peran</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  {isAdmin && <th className="py-2.5 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Memuat pengguna...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Data pengguna tidak ditemukan atau hanya dapat diakses oleh Admin.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={String(u.ID)}>
                      <td className="py-2.5 pr-3 font-mono">{u.Username || '-'}</td>
                      <td className="py-2.5 pr-3 font-semibold">{u.Nama}</td>
                      <td className="py-2.5 pr-3">{u.Email}</td>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{u.Role}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`font-semibold ${
                            String(u.Status || 'AKTIF').toUpperCase() === 'AKTIF'
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                          }`}
                        >
                          {u.Status || 'AKTIF'}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setUserModal({
                                  ID: u.ID,
                                  Username: u.Username || '',
                                  Nama: u.Nama,
                                  Email: u.Email,
                                  Role: u.Role,
                                  Status: u.Status || 'AKTIF',
                                  Password: '',
                                })
                              }
                              title="Edit Pengguna"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleUserStatus(u)}
                              title="Ubah Status Aktif"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteManagedUser(u)}
                              title="Hapus Pengguna Permanen"
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 dark:border-rose-900"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
            <span>
              Halaman {userPage} / {userTotalPages}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={userPage <= 1}
                onClick={() => void loadUsers(userPage - 1)}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={userPage >= userTotalPages}
                onClick={() => void loadUsers(userPage + 1)}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        {isNonOwnerAdmin && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-cyan-700" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Informasi Lisensi Toko &amp; Delegasi Pengguna
              </h3>
            </div>
            {myLicense && (
              <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-4 dark:bg-slate-800/60">
                <div>
                  <div className="text-slate-500">Email Admin</div>
                  <div className="mt-0.5 font-semibold">{myLicense.Email || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Status Lisensi</div>
                  <div
                    className={`mt-0.5 font-bold ${
                      myLicense.IsValid ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {myLicense.Status || (myLicense.IsValid ? 'AKTIF' : 'NONAKTIF')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Mulai Berlaku</div>
                  <div className="mt-0.5 font-mono">{formatDateID(myLicense.StartDate)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Kedaluwarsa</div>
                  <div className="mt-0.5 font-mono font-bold">
                    {formatDateID(myLicense.ExpiryDate)}
                  </div>
                </div>
              </div>
            )}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Email Pengguna Delegasi</th>
                    <th className="py-2 pr-3 font-semibold">Berlaku Hingga</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {delegatedUsers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-500">
                        Belum ada lisensi pengguna bawahan yang didelegasikan.
                      </td>
                    </tr>
                  ) : (
                    delegatedUsers.map((lic) => (
                      <tr key={lic.LicenseID}>
                        <td className="py-2 pr-3 font-medium">{lic.Email}</td>
                        <td className="py-2 pr-3 font-mono">{formatDateID(lic.ExpiryDate)}</td>
                        <td className="py-2 pr-3 font-semibold">{lic.Status}</td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void toggleDelegatedLicense(lic)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                          >
                            {lic.Status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {userModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleSaveUser}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {userModal.ID ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
                </h3>
                <button type="button" onClick={() => setUserModal(null)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="block font-semibold">Username *</label>
                  <input
                    required
                    maxLength={50}
                    value={userModal.Username}
                    onChange={(e) => setUserModal({...userModal, Username: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nama Lengkap *</label>
                  <input
                    required
                    value={userModal.Nama}
                    onChange={(e) => setUserModal({...userModal, Nama: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Email (Lisensi) *</label>
                  <input
                    type="email"
                    required
                    value={userModal.Email}
                    onChange={(e) => setUserModal({...userModal, Email: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold">Peran (Role) *</label>
                    <select
                      value={userModal.Role}
                      onChange={(e) => setUserModal({...userModal, Role: e.target.value})}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="ADMIN">ADMIN</option>
                      <option value="KASIR">KASIR</option>
                      <option value="PEMBELIAN">PEMBELIAN</option>
                      <option value="GUDANG">GUDANG</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold">Status</label>
                    <select
                      value={userModal.Status}
                      onChange={(e) => setUserModal({...userModal, Status: e.target.value})}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="AKTIF">AKTIF</option>
                      <option value="NONAKTIF">NONAKTIF</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold">
                    Password {userModal.ID ? '(Kosongkan jika tidak diubah)' : '* (Min. 8 karakter)'}
                  </label>
                  <div className="relative mt-1">
                    <input
                      type={showUserPass ? 'text' : 'password'}
                      required={!userModal.ID}
                      value={userModal.Password}
                      onChange={(e) => setUserModal({...userModal, Password: e.target.value})}
                      className="w-full rounded-xl border border-slate-300 py-2 pr-9 pl-3 dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUserPass((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400"
                    >
                      {showUserPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUserModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pengguna'}
                </button>
              </div>
            </form>
          </div>
        )}

        {rbacOpen && rbacConfig && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
                <h3 className="text-base font-bold">Manajemen Hak Akses Fitur per Peran</h3>
                <button type="button" onClick={() => setRbacOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="overflow-y-auto p-6">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Fitur / Menu</th>
                      <th className="py-2 text-center font-semibold">KASIR</th>
                      <th className="py-2 text-center font-semibold">PEMBELIAN</th>
                      <th className="py-2 text-center font-semibold">GUDANG</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {Object.entries(rbacConfig.features || {}).map(([featKey, label]) => (
                      <tr key={featKey}>
                        <td className="py-2 pr-3 font-medium">
                          {label}{' '}
                          <span className="font-mono text-[10px] text-slate-400">({featKey})</span>
                        </td>
                        {(['KASIR', 'PEMBELIAN', 'GUDANG'] as const).map((r) => (
                          <td key={r} className="py-2 text-center">
                            <input
                              type="checkbox"
                              checked={(rbacConfig.roles[r] || []).includes(featKey)}
                              onChange={() => toggleRbacFeature(r, featKey)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setRbacConfig({
                      ...rbacConfig,
                      roles: {...rbacConfig.roles, ...DEFAULT_ROLE_FEATURES},
                    })
                  }
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
                >
                  Reset ke Default
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRbacOpen(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={rbacSaving}
                    onClick={() => void saveRbac()}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                  >
                    {rbacSaving ? 'Menyimpan...' : 'Simpan Hak Akses'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'supplier') {
    const q = supSearch.trim().toLowerCase();
    const suppliers = (data?.master?.supplier || []).filter((s) =>
      q
        ? [s.Nama, s.IDSupplier, s.Kontak, s.Telepon, s.Email].some((v) =>
            String(v || '').toLowerCase().includes(q),
          )
        : true,
    );
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Master Supplier ({suppliers.length})
          </h2>
          <div className="flex gap-2">
            <input
              type="search"
              value={supSearch}
              onChange={(e) => setSupSearch(e.target.value)}
              placeholder="Cari supplier..."
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={() =>
                setSupModal({
                  IDSupplier: '',
                  Nama: '',
                  Kontak: '',
                  Telepon: '',
                  Email: '',
                  Alamat: '',
                  Status: 'AKTIF',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Supplier</span>
            </button>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Kode</th>
                <th className="py-2.5 pr-3 font-semibold">Nama Supplier</th>
                <th className="py-2.5 pr-3 font-semibold">Kontak / Telepon</th>
                <th className="py-2.5 pr-3 font-semibold">Alamat</th>
                <th className="py-2.5 pr-3 font-semibold">Status</th>
                <th className="py-2.5 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {suppliers.map((s) => (
                <tr key={String(s.ID)}>
                  <td className="py-2.5 pr-3 font-mono">{s.IDSupplier || s.ID}</td>
                  <td className="py-2.5 pr-3 font-semibold">{s.Nama}</td>
                  <td className="py-2.5 pr-3">
                    {[s.Kontak, s.Telepon].filter(Boolean).join(' · ') || '-'}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-500">{s.Alamat || '-'}</td>
                  <td className="py-2.5 pr-3 font-semibold">{s.Status || 'AKTIF'}</td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex gap-1">
                      <button
                        type="button"
                        onClick={() => setSupModal({...s})}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleSimpleStatus('supplier', s.ID, s.Nama, s.Status)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {supModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <form
              onSubmit={handleSaveSupplier}
              className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {supModal.ID ? 'Edit Supplier' : 'Tambah Supplier Baru'}
                </h3>
                <button type="button" onClick={() => setSupModal(null)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <label className="block font-semibold">Kode / ID Supplier</label>
                  <input
                    value={supModal.IDSupplier || ''}
                    onChange={(e) => setSupModal({...supModal, IDSupplier: e.target.value})}
                    placeholder="Otomatis jika kosong"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nama Supplier *</label>
                  <input
                    required
                    value={supModal.Nama || ''}
                    onChange={(e) => setSupModal({...supModal, Nama: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nama Kontak / Sales</label>
                  <input
                    value={supModal.Kontak || ''}
                    onChange={(e) => setSupModal({...supModal, Kontak: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Nomor Telepon</label>
                  <input
                    value={supModal.Telepon || ''}
                    onChange={(e) => setSupModal({...supModal, Telepon: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Email</label>
                  <input
                    type="email"
                    value={supModal.Email || ''}
                    onChange={(e) => setSupModal({...supModal, Email: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Status</label>
                  <select
                    value={supModal.Status || 'AKTIF'}
                    onChange={(e) => setSupModal({...supModal, Status: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="AKTIF">AKTIF</option>
                    <option value="NONAKTIF">NONAKTIF</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold">Alamat Lengkap</label>
                  <textarea
                    rows={2}
                    value={supModal.Alamat || ''}
                    onChange={(e) => setSupModal({...supModal, Alamat: e.target.value})}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSupModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Supplier'}
                </button>
              </div>
            </form>
          </div>
        )}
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
                  <div className="inline-flex gap-1">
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
                    <button
                      type="button"
                      onClick={() =>
                        void toggleSimpleStatus(mode, item.ID, item.Nama, item.Status)
                      }
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>
                  </div>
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
