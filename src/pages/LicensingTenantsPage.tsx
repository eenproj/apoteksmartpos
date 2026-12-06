import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  Search,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {todayInputDate} from '../services/security';
import type {LicenseRecord, TenantLicenseDetails, TenantRecord} from '../types/apotek';

interface LicensingTenantsPageProps {
  mode: 'licenses' | 'tenants';
}

function formatShortDate(raw?: string): string {
  if (!raw) return '-';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString('id-ID', {day: '2-digit', month: 'short', year: 'numeric'});
}

export const LicensingTenantsPage: React.FC<LicensingTenantsPageProps> = ({mode}) => {
  const {user, setActivePage, showToast, askConfirm} = useApotek();
  const isOwner =
    String(user?.role || '').toUpperCase() === 'ADMIN' && Boolean(user?.isLicenseOwner);

  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // License Modal State
  const [licModalOpen, setLicModalOpen] = useState(false);
  const [licEditId, setLicEditId] = useState('');
  const [licEmail, setLicEmail] = useState('');
  const [licStartDate, setLicStartDate] = useState(todayInputDate());
  const [licDurationDays, setLicDurationDays] = useState('30');
  const [licError, setLicError] = useState('');

  // Tenant Create Modal State
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [tenantName, setTenantName] = useState('');
  const [tenantAdminEmail, setTenantAdminEmail] = useState('');
  const [tenantCreateError, setTenantCreateError] = useState('');
  const [createdCreds, setCreatedCreds] = useState<{
    tenantCode: string;
    adminEmail: string;
    adminPassword: string;
  } | null>(null);
  const [showCreatedPass, setShowCreatedPass] = useState(false);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Tenant License Detail Modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [tenantDetail, setTenantDetail] = useState<TenantLicenseDetails | null>(null);

  // Tenant Delete Confirmation Modal (requires typing Tenant Code)
  const [deleteTargetCode, setDeleteTargetCode] = useState('');
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');

  const loadLicenses = useCallback(async () => {
    if (!isOwner) return;
    setLoading(true);
    try {
      const res = await apotekApi.call<LicenseRecord[]>('listLicenses');
      setLicenses(Array.isArray(res) ? res : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat daftar lisensi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isOwner, showToast]);

  const loadTenants = useCallback(async () => {
    if (!isOwner) return;
    setLoading(true);
    try {
      const res = await apotekApi.call<TenantRecord[]>('listTenants');
      setTenants(Array.isArray(res) ? res : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat daftar toko.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isOwner, showToast]);

  useEffect(() => {
    setSearchQuery('');
    if (!isOwner) return;
    if (mode === 'licenses') void loadLicenses();
    else void loadTenants();
  }, [mode, isOwner, loadLicenses, loadTenants]);

  const filteredLicenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return licenses;
    return licenses.filter((x) =>
      [x.Email, x.LicenseType, x.CreatedBy, x.StartDate, x.ExpiryDate, x.Status, x.LicenseID]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [licenses, searchQuery]);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter((t) =>
      [t.code, t.name, t.adminEmail, t.status].join(' ').toLowerCase().includes(q),
    );
  }, [tenants, searchQuery]);

  if (!isOwner) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
        Akses modul Lisensi &amp; Manajemen Toko hanya tersedia untuk Admin Pemilik Skrip.
      </div>
    );
  }

  const openCreateLicense = (prefillEmail = '', renewId = '') => {
    setLicEditId(renewId);
    setLicEmail(prefillEmail);
    setLicStartDate(todayInputDate());
    setLicDurationDays('30');
    setLicError('');
    setLicModalOpen(true);
  };

  const handleSaveLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = licEmail.trim();
    const days = Number(licDurationDays);
    if (!email || !licStartDate || !Number.isInteger(days) || days < 1 || days > 3650) {
      setLicError('Lengkapi email valid, tanggal mulai, dan durasi 1–3650 hari.');
      return;
    }
    setBusy(true);
    setLicError('');
    try {
      const res = await apotekApi.call<{ok: boolean; license?: LicenseRecord; syncedDelegatedCount?: number}>(
        'saveLicense',
        {
          LicenseID: licEditId || '',
          Email: email,
          StartDate: licStartDate,
          DurationDays: days,
          Status: 'AKTIF',
        },
      );
      setLicModalOpen(false);
      showToast(
        `Lisensi tersimpan sampai ${formatShortDate(res?.license?.ExpiryDate)}${
          res?.syncedDelegatedCount ? ` (${res.syncedDelegatedCount} delegasi disinkronkan)` : ''
        }.`,
      );
      await loadLicenses();
    } catch (err) {
      setLicError(err instanceof Error ? err.message : 'Gagal menyimpan lisensi.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLicenseStatus = async (item: LicenseRecord) => {
    const isActive = String(item.Status || '').toUpperCase() === 'AKTIF';
    const nextStatus = isActive ? 'NONAKTIF' : 'AKTIF';
    setBusy(true);
    try {
      await apotekApi.call('setLicenseStatus', item.LicenseID, nextStatus);
      showToast(`Status lisensi ${item.Email} diubah ke ${nextStatus}.`);
      await loadLicenses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status lisensi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLicense = async (item: LicenseRecord) => {
    const isChild = Boolean(String(item.ParentLicenseID || '').trim()) ||
      String(item.LicenseType || '').toUpperCase() === 'DELEGATED';
    const ok = await askConfirm({
      title: 'Hapus Permanen Lisensi',
      message: `Hapus lisensi ${item.Email} (${item.LicenseID})? ${
        isChild
          ? 'Hanya lisensi turunan ini yang akan dihapus.'
          : 'Ini adalah lisensi induk — seluruh lisensi turunannya juga akan dihapus.'
      } Akun pengguna tetap tersimpan.`,
      confirmText: 'Hapus Permanen',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await apotekApi.call<{deletedCount?: number}>('deleteLicenseRecord', item.LicenseID);
      showToast(`Lisensi dihapus (${res?.deletedCount || 1} record).`);
      await loadLicenses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus lisensi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openCreateTenant = () => {
    setTenantName('');
    setTenantAdminEmail('');
    setTenantCreateError('');
    setCreatedCreds(null);
    setShowCreatedPass(false);
    setCopiedCreds(false);
    setTenantModalOpen(true);
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = tenantName.trim();
    const cleanEmail = tenantAdminEmail.trim().toLowerCase();
    if (cleanName.length < 2 || !cleanEmail) {
      setTenantCreateError('Nama toko (min. 2 karakter) dan Email Admin Toko wajib diisi.');
      return;
    }
    setBusy(true);
    setTenantCreateError('');
    try {
      const res = await apotekApi.call<{
        tenantCode: string;
        adminEmail: string;
        adminPassword: string;
      }>('createTenant', cleanName, cleanEmail);
      setCreatedCreds({
        tenantCode: res.tenantCode,
        adminEmail: res.adminEmail,
        adminPassword: res.adminPassword,
      });
      showToast(`Database toko ${res.tenantCode} berhasil dibuat.`);
      await loadTenants();
    } catch (err) {
      setTenantCreateError(err instanceof Error ? err.message : 'Gagal membuat toko baru.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCreds) return;
    const text = `Kode Toko: ${createdCreds.tenantCode}\nEmail: ${createdCreds.adminEmail}\nPassword: ${createdCreds.adminPassword}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      showToast('Kredensial admin toko berhasil disalin.');
    } catch {
      showToast('Gagal menyalin otomatis. Salin manual dari layar.', 'warning');
    }
  };

  const handleShowTenantDetails = async (code: string) => {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setDetailError('');
    setTenantDetail(null);
    try {
      const res = await apotekApi.call<TenantLicenseDetails>('getTenantLicenseDetails', code);
      setTenantDetail(res);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Gagal memuat detail lisensi toko.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleToggleTenantStatus = async (tenant: TenantRecord) => {
    const isActive = String(tenant.status || '').toUpperCase() === 'AKTIF';
    const nextStatus = isActive ? 'NONAKTIF' : 'AKTIF';
    setBusy(true);
    try {
      await apotekApi.call('setTenantStatus', tenant.code, nextStatus);
      showToast(`Status toko ${tenant.code} diperbarui menjadi ${nextStatus}.`);
      await loadTenants();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status toko.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmInput.trim().toUpperCase() !== deleteTargetCode.toUpperCase()) {
      showToast('Kode konfirmasi tidak cocok dengan Kode Toko.', 'warning');
      return;
    }
    setBusy(true);
    try {
      await apotekApi.call('deleteTenant', deleteTargetCode, deleteConfirmInput.trim());
      showToast(`Toko ${deleteTargetCode} dihapus dan database dipindahkan ke Sampah Drive.`);
      setDeleteTargetCode('');
      setDeleteConfirmInput('');
      await loadTenants();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus toko.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActivePage('licenses')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              mode === 'licenses'
                ? 'bg-cyan-700 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <KeyRound className="h-4 w-4" />
            <span>Lisensi Penggunaan</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('tenants')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              mode === 'tenants'
                ? 'bg-cyan-700 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Store className="h-4 w-4" />
            <span>Manajemen Toko (Tenant)</span>
          </button>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void (mode === 'licenses' ? loadLicenses() : loadTenants())}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {mode === 'licenses' ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Lisensi Penggunaan
              </h2>
              <p className="text-xs text-slate-500">
                Kelola lisensi Master dan Delegated, tanggal berakhir, serta status akses pengguna.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateLicense()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-cyan-800"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah / Perpanjang Lisensi</span>
            </button>
          </div>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari email, tipe (Master/Delegated), pembuat, tanggal, atau status..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-xs outline-none focus:border-cyan-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                <tr>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Tipe</th>
                  <th className="px-4 py-3 font-semibold">Pembuat</th>
                  <th className="px-4 py-3 font-semibold">Mulai</th>
                  <th className="px-4 py-3 font-semibold">Durasi</th>
                  <th className="px-4 py-3 font-semibold">Berakhir</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading && licenses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      Memuat daftar lisensi...
                    </td>
                  </tr>
                ) : filteredLicenses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      Tidak ada data lisensi yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredLicenses.map((x) => {
                    const isMaster =
                      String(x.LicenseType || (x.ParentLicenseID ? 'DELEGATED' : 'MASTER')).toUpperCase() !==
                      'DELEGATED';
                    const isActive = String(x.Status || '').toUpperCase() === 'AKTIF';
                    return (
                      <tr key={x.LicenseID} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                          {x.Email}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              isMaster
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                            }`}
                          >
                            {isMaster ? 'Master' : 'Delegated'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{x.CreatedBy || '-'}</td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {formatShortDate(x.StartDate)}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">{x.DurationDays} hari</td>
                        <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                          {formatShortDate(x.ExpiryDate)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              isActive
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {x.Status || 'AKTIF'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              title={isActive ? 'Nonaktifkan lisensi' : 'Aktifkan lisensi'}
                              onClick={() => void handleToggleLicenseStatus(x)}
                              className={`rounded-lg border p-1.5 transition ${
                                isActive
                                  ? 'border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-300'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy || !isMaster}
                              title={
                                isMaster
                                  ? 'Perpanjang lisensi'
                                  : 'Lisensi delegasi mengikuti masa berlaku Master'
                              }
                              onClick={() => openCreateLicense(x.Email, x.LicenseID)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              title="Hapus permanen lisensi"
                              onClick={() => void handleDeleteLicense(x)}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Toko Terdaftar (Multi-Tenant)
              </h2>
              <p className="text-xs text-slate-500">
                Kelola database terpisah setiap toko, status operasional, dan detail lisensi per
                toko.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateTenant}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-cyan-800"
            >
              <Store className="h-4 w-4" />
              <span>Daftarkan Toko Baru</span>
            </button>
          </div>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode toko, nama toko, email admin, atau status..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-xs outline-none focus:border-cyan-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode Toko</th>
                  <th className="px-4 py-3 font-semibold">Nama Toko</th>
                  <th className="px-4 py-3 font-semibold">Email Admin</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading && tenants.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Memuat daftar toko...
                    </td>
                  </tr>
                ) : filteredTenants.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Tidak ada toko yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredTenants.map((t) => {
                    const isActive = String(t.status || '').toUpperCase() === 'AKTIF';
                    const isDefault = String(t.code || '').toUpperCase() === 'DEFAULT';
                    return (
                      <tr key={t.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-white">
                          {t.code}
                        </td>
                        <td className="px-4 py-3 font-semibold">{t.name}</td>
                        <td className="px-4 py-3 text-slate-500">{t.adminEmail || '-'}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              isActive
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              title="Detail lisensi toko"
                              onClick={() => void handleShowTenantDetails(t.code)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Info className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy || (isDefault && isActive)}
                              title={isActive ? 'Nonaktifkan toko' : 'Aktifkan toko'}
                              onClick={() => void handleToggleTenantStatus(t)}
                              className={`rounded-lg border p-1.5 transition disabled:opacity-40 ${
                                isActive
                                  ? 'border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-300'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy || isDefault || isActive}
                              title={
                                isDefault
                                  ? 'Database DEFAULT tidak dapat dihapus'
                                  : isActive
                                    ? 'Nonaktifkan toko sebelum menghapus'
                                    : 'Hapus toko'
                              }
                              onClick={() => {
                                setDeleteTargetCode(t.code);
                                setDeleteConfirmInput('');
                              }}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
        </section>
      )}

      {/* License Create / Renew Modal */}
      {licModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveLicense}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {licEditId ? 'Perpanjang Lisensi Master' : 'Tambah / Perpanjang Lisensi'}
              </h3>
              <button
                type="button"
                onClick={() => setLicModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Lisensi diikat ke email akun pengguna. Masa berlaku dihitung dari tanggal mulai dan
              durasi hari kalender.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Email Pengguna
                </label>
                <input
                  type="email"
                  required
                  value={licEmail}
                  onChange={(e) => setLicEmail(e.target.value)}
                  placeholder="admin@apotek.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    required
                    value={licStartDate}
                    onChange={(e) => setLicStartDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Durasi (hari)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    required
                    value={licDurationDays}
                    onChange={(e) => setLicDurationDays(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              {licError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {licError}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLicModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                {busy ? 'Menyimpan...' : 'Simpan Lisensi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tenant Create Modal */}
      {tenantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateTenant}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Daftarkan Toko Baru
              </h3>
              <button
                type="button"
                onClick={() => setTenantModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Kode Toko dan Spreadsheet/Folder Drive dibuat otomatis. Email Admin Toko harus sudah
              memiliki lisensi aktif pada menu Lisensi Penggunaan.
            </p>

            {!createdCreds ? (
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nama Toko / Apotek
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="Contoh: Apotek Sehat Sentosa"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Email Admin Toko
                  </label>
                  <input
                    type="email"
                    required
                    value={tenantAdminEmail}
                    onChange={(e) => setTenantAdminEmail(e.target.value)}
                    placeholder="admin@apotek.com"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                {tenantCreateError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                    {tenantCreateError}
                  </div>
                )}
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTenantModalOpen(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                  >
                    {busy ? 'Membuat Database...' : 'Buat Database Toko'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="font-bold text-emerald-800 dark:text-emerald-300">
                  Toko berhasil dibuat. Simpan kredensial Admin awal berikut sekarang:
                </div>
                <div className="space-y-1.5 text-slate-800 dark:text-slate-200">
                  <div>
                    Kode Toko: <span className="font-mono font-bold">{createdCreds.tenantCode}</span>
                  </div>
                  <div>
                    Email Admin: <span className="font-bold">{createdCreds.adminEmail}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span>Password Awal:</span>
                    <input
                      type={showCreatedPass ? 'text' : 'password'}
                      readOnly
                      value={createdCreds.adminPassword}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-mono text-xs font-bold dark:border-emerald-800 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCreatedPass((v) => !v)}
                      className="rounded-lg border border-emerald-300 p-1.5 hover:bg-white dark:border-emerald-800"
                    >
                      {showCreatedPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  Password hanya ditampilkan satu kali pada proses ini.
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCredentials()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    {copiedCreds ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedCreds ? 'Tersalin' : 'Salin Kredensial'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTenantModalOpen(false)}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Tenant License Details Modal */}
      {detailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Detail Lisensi Toko
                </h3>
                {tenantDetail && (
                  <p className="text-xs text-slate-500">
                    {tenantDetail.tenant.name} · {tenantDetail.tenant.code}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {detailLoading ? (
                <div className="py-10 text-center text-slate-400">Memuat detail lisensi toko...</div>
              ) : detailError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {detailError}
                </div>
              ) : tenantDetail ? (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                      <div className="text-slate-500">Sisa Masa Aktif Terdekat</div>
                      <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                        {tenantDetail.daysRemaining === null
                          ? 'Belum tersedia'
                          : `${tenantDetail.daysRemaining} hari`}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Berakhir: {formatShortDate(tenantDetail.licenseExpiry)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                      <div className="text-slate-500">Email Master</div>
                      <div className="mt-1 text-lg font-bold tabular-nums">
                        {tenantDetail.master.length}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                      <div className="text-slate-500">Email Delegated</div>
                      <div className="mt-1 text-lg font-bold tabular-nums">
                        {tenantDetail.delegated.length}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 font-bold text-slate-800 dark:text-slate-200">
                      Daftar Email Master
                    </h4>
                    {tenantDetail.master.length === 0 ? (
                      <div className="text-slate-400">Belum ada email master.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {tenantDetail.master.map((x) => (
                          <div
                            key={x.email}
                            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                          >
                            <div>
                              <div className="font-semibold">{x.email}</div>
                              <div className="text-[11px] text-slate-500">
                                {x.status} · Berakhir: {formatShortDate(x.expiryDate)}
                              </div>
                            </div>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                x.allowed
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {x.allowed ? 'Aktif' : 'Tidak Aktif'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="mb-2 font-bold text-slate-800 dark:text-slate-200">
                      Daftar Email Delegated
                    </h4>
                    {tenantDetail.delegated.length === 0 ? (
                      <div className="text-slate-400">Belum ada email delegated.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {tenantDetail.delegated.map((x) => (
                          <div
                            key={x.email}
                            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                          >
                            <div>
                              <div className="font-semibold">{x.email}</div>
                              <div className="text-[11px] text-slate-500">
                                {x.status} · Berakhir: {formatShortDate(x.expiryDate)}
                              </div>
                            </div>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                x.allowed
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {x.allowed ? 'Aktif' : 'Tidak Aktif'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {tenantDetail.unlicensed.length > 0 && (
                    <div>
                      <h4 className="mb-2 font-bold text-rose-700 dark:text-rose-400">
                        Pengguna Tanpa Lisensi
                      </h4>
                      <div className="space-y-1">
                        {tenantDetail.unlicensed.map((u) => (
                          <div
                            key={u.email}
                            className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
                          >
                            {u.email}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Delete Tenant Typed Confirmation Modal */}
      {deleteTargetCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmDeleteTenant}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-base font-bold text-rose-700 dark:text-rose-400">
              Konfirmasi Penghapusan Toko
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Database Spreadsheet dan folder Google Drive toko{' '}
              <span className="font-mono font-bold">{deleteTargetCode}</span> akan dipindahkan ke
              Sampah Google Drive. Ketik ulang Kode Toko{' '}
              <span className="font-mono font-bold">{deleteTargetCode}</span> untuk melanjutkan.
            </p>
            <input
              type="text"
              required
              value={deleteConfirmInput}
              onChange={(e) => setDeleteConfirmInput(e.target.value)}
              placeholder={`Ketik ${deleteTargetCode}`}
              className="mt-4 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetCode('')}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busy ? 'Menghapus...' : 'Hapus Toko'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
