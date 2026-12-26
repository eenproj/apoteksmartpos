import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Activity,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Info,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {AnimatedDataSheet, AnimatedSheet} from '../components/AnimatedSheet';
import {useApotek} from '../context/ApotekContext';
import {
  DEFAULT_TENANT_FEATURE_CATALOG,
  FEATURE_CATALOG_CATEGORIES,
  TENANT_MODULE_PRESETS,
  applyHierarchyToggle,
  getAllKeysForModule,
  getAllKeysInCategory,
  type FeatureCategoryGroup,
} from '../constants/featureCatalog';
import {apotekApi} from '../services/apotekApi';
import {todayInputDate} from '../services/security';
import type {
  LicenseRecord,
  TenantLicenseDetails,
  TenantModuleAccessResponse,
  TenantRecord,
} from '../types/apotek';

interface LicensingTenantsPageProps {
  mode: 'licenses' | 'tenants';
}

const BACKUP_MONITORED_KEYS: Array<{key: string; label: string}> = [
  {key: 'backupRestore', label: 'Backup & Restore (Induk)'},
  {key: 'backupRestoreDatabase', label: 'Backup & Restore Database Toko'},
  {key: 'backupRestoreImport', label: 'Restore Timpa File JSON'},
  {key: 'backupRestoreMonitoring', label: 'Ketahanan Data & Monitoring (Owner)'},
];

interface ModDebugLogEntry {
  id: string;
  time: string;
  phase: 'LOAD' | 'SAVE' | 'VERIFY' | 'MISMATCH' | 'ERROR';
  message: string;
  detail?: string;
}

interface ModVerifyRow {
  key: string;
  label: string;
  requested: boolean;
  serverActive: boolean;
  supportedByServer: boolean;
  matched: boolean;
}

interface ModVerifySnapshot {
  checkedAt: string;
  tenantCode: string;
  serverMode: string;
  tenantModulesRev?: string;
  allMatched: boolean;
  rows: ModVerifyRow[];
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
  const {user, profile, setActivePage, showToast, askConfirm, refreshFeatureAccess} = useApotek();
  const orgName = profile?.namaApotek || 'Sistem Manajemen Apotek';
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

  // Mobile Bottom Sheet Detail / Action State
  const [detailLicense, setDetailLicense] = useState<LicenseRecord | null>(null);
  const [actionTenant, setActionTenant] = useState<TenantRecord | null>(null);

  // Tenant Module & Feature Access Modal
  const [modModalOpen, setModModalOpen] = useState(false);
  const [modLoading, setModLoading] = useState(false);
  const [modSaving, setModSaving] = useState(false);
  const [modError, setModError] = useState('');
  const [modSearch, setModSearch] = useState('');
  const [modData, setModData] = useState<TenantModuleAccessResponse | null>(null);
  const [modMode, setModMode] = useState<'ALL' | 'CUSTOM'>('ALL');
  const [modPresetId, setModPresetId] = useState('');
  const [modAllowedSet, setModAllowedSet] = useState<Set<string>>(new Set());
  const [modUnsupportedKeys, setModUnsupportedKeys] = useState<string[]>([]);
  const [modDebugOpen, setModDebugOpen] = useState(false);
  const [modVerifying, setModVerifying] = useState(false);
  const [modDebugLogsByTenant, setModDebugLogsByTenant] = useState<
    Record<string, ModDebugLogEntry[]>
  >({});
  const [modVerifyByTenant, setModVerifyByTenant] = useState<Record<string, ModVerifySnapshot>>({});

  const appendModDebugLog = useCallback(
    (tenantCode: string, phase: ModDebugLogEntry['phase'], message: string, detail?: string) => {
      const code = String(tenantCode || 'UNKNOWN').toUpperCase();
      const time = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const entry: ModDebugLogEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        time,
        phase,
        message,
        detail,
      };
      setModDebugLogsByTenant((prev) => ({
        ...prev,
        [code]: [entry, ...(prev[code] || [])].slice(0, 20),
      }));
    },
    [],
  );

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

  const openTenantModulesModal = async (tenant: TenantRecord) => {
    setModModalOpen(true);
    setModLoading(true);
    setModError('');
    setModSearch('');
    setModData(null);
    setModUnsupportedKeys([]);
    try {
      const raw = await apotekApi.call<Record<string, unknown>>('getTenantModuleAccess', tenant.code);
      const rawTenant =
        raw?.tenant && typeof raw.tenant === 'object'
          ? (raw.tenant as Record<string, unknown>)
          : null;
      const candidateFeatures =
        raw?.features && typeof raw.features === 'object'
          ? (raw.features as Record<string, string>)
          : raw?.catalog && typeof raw.catalog === 'object'
            ? (raw.catalog as Record<string, string>)
            : null;
      const unsupportedKeys =
        candidateFeatures && Object.keys(candidateFeatures).length > 0
          ? Object.keys(DEFAULT_TENANT_FEATURE_CATALOG).filter(
              (k) => !Object.prototype.hasOwnProperty.call(candidateFeatures, k),
            )
          : [];
      const featureMap =
        candidateFeatures && Object.keys(candidateFeatures).length > 0
          ? {...DEFAULT_TENANT_FEATURE_CATALOG, ...candidateFeatures}
          : DEFAULT_TENANT_FEATURE_CATALOG;
      const allKeys = Object.keys(featureMap);
      const nextMode = String(raw?.mode || 'ALL').toUpperCase() === 'CUSTOM' ? 'CUSTOM' : 'ALL';
      const normalized: TenantModuleAccessResponse = {
        tenantCode: String(raw?.tenantCode || rawTenant?.code || tenant.code),
        tenantName: String(raw?.tenantName || rawTenant?.name || tenant.name || ''),
        mode: nextMode,
        presetId: String(raw?.presetId || ''),
        allowedFeatures: Array.isArray(raw?.allowedFeatures)
          ? raw.allowedFeatures.map((x) => String(x))
          : allKeys,
        features: featureMap,
        updatedAt: raw?.updatedAt ? String(raw.updatedAt) : undefined,
        updatedBy: raw?.updatedBy ? String(raw.updatedBy) : undefined,
      };
      const initialAllowed =
        nextMode === 'CUSTOM' ? new Set(normalized.allowedFeatures) : new Set(allKeys);
      setModData(normalized);
      setModMode(nextMode);
      setModPresetId(normalized.presetId || '');
      setModAllowedSet(initialAllowed);
      setModUnsupportedKeys(unsupportedKeys);

      const serverAllowedSet = new Set(
        nextMode === 'ALL' ? Object.keys(candidateFeatures || featureMap) : normalized.allowedFeatures,
      );
      const loadRows: ModVerifyRow[] = BACKUP_MONITORED_KEYS.map(({key, label}) => {
        const supportedByServer =
          !candidateFeatures || Object.keys(candidateFeatures).length === 0
            ? true
            : Object.prototype.hasOwnProperty.call(candidateFeatures, key);
        const serverActive = serverAllowedSet.has(key);
        return {
          key,
          label,
          requested: serverActive,
          serverActive,
          supportedByServer,
          matched: supportedByServer,
        };
      });
      setModVerifyByTenant((prev) => ({
        ...prev,
        [normalized.tenantCode.toUpperCase()]: {
          checkedAt: new Date().toLocaleTimeString('id-ID'),
          tenantCode: normalized.tenantCode.toUpperCase(),
          serverMode: nextMode,
          allMatched: loadRows.every((r) => r.matched),
          rows: loadRows,
        },
      }));
      appendModDebugLog(
        normalized.tenantCode,
        unsupportedKeys.length > 0 ? 'MISMATCH' : 'LOAD',
        `Katalog dimuat (${nextMode}, ${normalized.allowedFeatures.length}/${allKeys.length} aktif).`,
        unsupportedKeys.length > 0
          ? `Belum dikenal backend: ${unsupportedKeys.join(', ')}`
          : `Backup=${serverAllowedSet.has('backupRestore') ? 'ON' : 'OFF'}, DB=${serverAllowedSet.has('backupRestoreDatabase') ? 'ON' : 'OFF'}, Import=${serverAllowedSet.has('backupRestoreImport') ? 'ON' : 'OFF'}, Monitoring=${serverAllowedSet.has('backupRestoreMonitoring') ? 'ON' : 'OFF'}`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat hak akses modul Tenant.';
      setModError(msg);
      appendModDebugLog(tenant.code, 'ERROR', 'Gagal memuat modul tenant', msg);
    } finally {
      setModLoading(false);
    }
  };

  const toggleTenantFeature = (key: string) => {
    const validSet = new Set(Object.keys(modData?.features || DEFAULT_TENANT_FEATURE_CATALOG));
    setModPresetId('custom');
    setModAllowedSet((prev) => applyHierarchyToggle(prev, key, validSet));
  };

  const toggleTenantCategoryAll = (keys: string[]) => {
    setModPresetId('custom');
    setModAllowedSet((prev) => {
      const next = new Set(prev);
      const allChecked = keys.length > 0 && keys.every((k) => next.has(k));
      if (allChecked) {
        keys.forEach((k) => next.delete(k));
      } else {
        keys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  const applyTenantModulePreset = (presetId: string, keys: string[]) => {
    if (!modData) return;
    const validSet = new Set(Object.keys(modData.features || {}));
    setModMode('CUSTOM');
    setModPresetId(presetId);
    setModAllowedSet(new Set(keys.filter((k) => validSet.has(k))));
  };

  const handleSaveTenantModules = async () => {
    if (!modData) return;
    const allKeys = Object.keys(modData.features || {});
    if (modMode === 'CUSTOM' && modAllowedSet.size === 0) {
      setModError('Pilih minimal 1 fitur (misal Dashboard) atau ubah mode ke Semua Modul.');
      return;
    }
    setModSaving(true);
    setModError('');
    try {
      const payload = {
        mode: modMode,
        presetId: modMode === 'ALL' ? '' : modPresetId || 'custom',
        allowedFeatures: modMode === 'ALL' ? allKeys : allKeys.filter((k) => modAllowedSet.has(k)),
      };
      const res = await apotekApi.call<{
        ok?: boolean;
        mode?: string;
        allowedFeatures?: string[];
        rejectedFeatures?: string[];
        tenantModulesRev?: string;
        verified?: boolean;
      }>('saveTenantModuleAccess', modData.tenantCode, payload);

      const tenantCodeUpper = modData.tenantCode.toUpperCase();
      const rejectedFromServer = Array.isArray(res?.rejectedFeatures)
        ? res.rejectedFeatures.map((x) => String(x))
        : [];
      const savedAllowed = Array.isArray(res?.allowedFeatures)
        ? res.allowedFeatures.map((x) => String(x))
        : null;
      const savedSet = savedAllowed ? new Set(savedAllowed) : null;
      const droppedKeys =
        modMode === 'CUSTOM' && savedSet
          ? payload.allowedFeatures.filter((k) => !savedSet.has(k))
          : Array.from(new Set(rejectedFromServer));

      appendModDebugLog(
        tenantCodeUpper,
        droppedKeys.length > 0 ? 'MISMATCH' : 'SAVE',
        `Simpan ${modMode}: ${(savedAllowed || payload.allowedFeatures).length}/${allKeys.length} aktif${res?.tenantModulesRev ? ` (rev ${res.tenantModulesRev})` : ''}.`,
        `Diminta Backup=${payload.allowedFeatures.includes('backupRestore') ? 'ON' : 'OFF'}, DB=${payload.allowedFeatures.includes('backupRestoreDatabase') ? 'ON' : 'OFF'}, Import=${payload.allowedFeatures.includes('backupRestoreImport') ? 'ON' : 'OFF'}, Monitoring=${payload.allowedFeatures.includes('backupRestoreMonitoring') ? 'ON' : 'OFF'}${droppedKeys.length > 0 ? ` | Ditolak server: ${droppedKeys.join(', ')}` : ''}`,
      );

      // Read-back verification directly from server (bypass client cache)
      apotekApi.invalidateCache(['tenantModules', 'auth', 'global']);
      let verifyAllMatched = droppedKeys.length === 0;
      let verifyErrorMsg = '';
      try {
        const verifyRaw = await apotekApi.call<Record<string, unknown>>(
          'getTenantModuleAccess',
          modData.tenantCode,
        );
        const verifyMode = String(verifyRaw?.mode || 'ALL').toUpperCase() === 'CUSTOM' ? 'CUSTOM' : 'ALL';
        const verifyCatalog =
          verifyRaw?.features && typeof verifyRaw.features === 'object'
            ? (verifyRaw.features as Record<string, string>)
            : null;
        const verifyAllowedSet = new Set(
          verifyMode === 'ALL'
            ? Object.keys(verifyCatalog || modData.features || DEFAULT_TENANT_FEATURE_CATALOG)
            : Array.isArray(verifyRaw?.allowedFeatures)
              ? verifyRaw.allowedFeatures.map((x) => String(x))
              : [],
        );
        const requestedSet = new Set(payload.allowedFeatures);
        const rows: ModVerifyRow[] = BACKUP_MONITORED_KEYS.map(({key, label}) => {
          const supportedByServer =
            !verifyCatalog || Object.keys(verifyCatalog).length === 0
              ? true
              : Object.prototype.hasOwnProperty.call(verifyCatalog, key);
          const requested = requestedSet.has(key);
          const serverActive = verifyAllowedSet.has(key);
          return {
            key,
            label,
            requested,
            serverActive,
            supportedByServer,
            matched: supportedByServer && requested === serverActive,
          };
        });
        verifyAllMatched = verifyMode === modMode && rows.every((r) => r.matched);
        setModVerifyByTenant((prev) => ({
          ...prev,
          [tenantCodeUpper]: {
            checkedAt: new Date().toLocaleTimeString('id-ID'),
            tenantCode: tenantCodeUpper,
            serverMode: verifyMode,
            tenantModulesRev: res?.tenantModulesRev,
            allMatched: verifyAllMatched,
            rows,
          },
        }));
        appendModDebugLog(
          tenantCodeUpper,
          verifyAllMatched ? 'VERIFY' : 'MISMATCH',
          verifyAllMatched
            ? 'Read-back server COCOK untuk seluruh fitur Backup & Restore.'
            : 'Read-back server TIDAK COCOK dengan pilihan yang diminta.',
          rows
            .map(
              (r) =>
                `${r.key}: req=${r.requested ? 'ON' : 'OFF'} srv=${r.serverActive ? 'ON' : 'OFF'}${r.supportedByServer ? '' : ' (TIDAK DIKENAL)'}`,
            )
            .join(' | '),
        );
        if (!verifyAllMatched && !droppedKeys.length) {
          verifyErrorMsg =
            'Hasil verifikasi baca-ulang server tidak cocok dengan pilihan Backup & Restore. Periksa Log Verifikasi di bawah.';
        }
      } catch (verErr) {
        appendModDebugLog(
          tenantCodeUpper,
          'ERROR',
          'Gagal membaca ulang verifikasi server',
          verErr instanceof Error ? verErr.message : String(verErr),
        );
      }

      await loadTenants();
      if (
        String(user?.tenantCode || '').trim().toUpperCase() ===
        String(modData.tenantCode || '').trim().toUpperCase()
      ) {
        await refreshFeatureAccess();
      }

      if (droppedKeys.length > 0 && savedSet) {
        setModAllowedSet(savedSet);
        setModUnsupportedKeys((prev) => Array.from(new Set([...prev, ...droppedKeys])));
        setModDebugOpen(true);
        setModError(
          `Tersimpan sebagian. Fitur berikut belum terdaftar di backend GAS yang aktif sehingga tidak dapat diterapkan: ${droppedKeys.join(', ')}. Perbarui & deploy ulang Code_Backend_Optimized.gs.`,
        );
        showToast(
          `${droppedKeys.length} sub-fitur belum didukung backend GAS aktif. Deploy ulang Code_Backend_Optimized.gs.`,
          'warning',
        );
        return;
      }

      if (verifyErrorMsg) {
        setModDebugOpen(true);
        setModError(verifyErrorMsg);
        showToast('Perubahan tersimpan, namun verifikasi read-back menemukan selisih.', 'warning');
        return;
      }

      showToast(
        modMode === 'ALL'
          ? `Akses penuh seluruh modul diaktifkan & terverifikasi untuk Tenant ${modData.tenantCode}.`
          : `Pembatasan modul Tenant ${modData.tenantCode} disimpan & terverifikasi (${(savedAllowed || payload.allowedFeatures).length}/${allKeys.length} fitur aktif).`,
      );
      setModModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan modul Tenant.';
      setModError(msg);
      appendModDebugLog(modData.tenantCode, 'ERROR', 'Gagal menyimpan modul tenant', msg);
    } finally {
      setModSaving(false);
    }
  };

  const handleVerifyTenantModulesFromServer = async () => {
    if (!modData) return;
    setModVerifying(true);
    setModDebugOpen(true);
    const tenantCodeUpper = modData.tenantCode.toUpperCase();
    try {
      apotekApi.invalidateCache(['tenantModules', 'auth', 'global']);
      const raw = await apotekApi.call<Record<string, unknown>>(
        'getTenantModuleAccess',
        modData.tenantCode,
      );
      const serverMode = String(raw?.mode || 'ALL').toUpperCase() === 'CUSTOM' ? 'CUSTOM' : 'ALL';
      const catalog =
        raw?.features && typeof raw.features === 'object'
          ? (raw.features as Record<string, string>)
          : null;
      const serverAllowedSet = new Set(
        serverMode === 'ALL'
          ? Object.keys(catalog || modData.features || DEFAULT_TENANT_FEATURE_CATALOG)
          : Array.isArray(raw?.allowedFeatures)
            ? raw.allowedFeatures.map((x) => String(x))
            : [],
      );
      const rows: ModVerifyRow[] = BACKUP_MONITORED_KEYS.map(({key, label}) => {
        const supportedByServer =
          !catalog || Object.keys(catalog).length === 0
            ? true
            : Object.prototype.hasOwnProperty.call(catalog, key);
        const requested = modMode === 'ALL' ? true : modAllowedSet.has(key);
        const serverActive = serverAllowedSet.has(key);
        return {
          key,
          label,
          requested,
          serverActive,
          supportedByServer,
          matched: supportedByServer && requested === serverActive,
        };
      });
      const allMatched = serverMode === modMode && rows.every((r) => r.matched);
      setModVerifyByTenant((prev) => ({
        ...prev,
        [tenantCodeUpper]: {
          checkedAt: new Date().toLocaleTimeString('id-ID'),
          tenantCode: tenantCodeUpper,
          serverMode,
          allMatched,
          rows,
        },
      }));
      appendModDebugLog(
        tenantCodeUpper,
        allMatched ? 'VERIFY' : 'MISMATCH',
        `Cek server manual (${serverMode}): ${allMatched ? 'COCOK' : 'ADA PERBEDAAN / BELUM DISIMPAN'}.`,
        rows
          .map(
            (r) =>
              `${r.key}: ui=${r.requested ? 'ON' : 'OFF'} srv=${r.serverActive ? 'ON' : 'OFF'}${r.supportedByServer ? '' : ' (TIDAK DIKENAL)'}`,
          )
          .join(' | '),
      );
    } catch (err) {
      appendModDebugLog(
        tenantCodeUpper,
        'ERROR',
        'Gagal verifikasi manual dari server',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      setModVerifying(false);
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
    <div className="min-w-0 max-w-full space-y-4 sm:space-y-6">
      <div className="flex flex-nowrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 sm:p-2 dark:border-slate-800 dark:bg-slate-900">
        <div
          role="tablist"
          aria-label="Navigasi Lisensi dan Tenant"
          className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto sm:gap-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'licenses'}
            onClick={() => setActivePage('licenses')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition sm:gap-2 sm:px-4 ${
              mode === 'licenses'
                ? 'bg-cyan-700 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span>Lisensi Penggunaan</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'tenants'}
            onClick={() => setActivePage('tenants')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition sm:gap-2 sm:px-4 ${
              mode === 'tenants'
                ? 'bg-cyan-700 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Store className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span>Manajemen Toko (Tenant)</span>
          </button>
        </div>

        <button
          type="button"
          title="Muat Ulang"
          aria-label="Muat Ulang"
          disabled={loading}
          onClick={() => void (mode === 'licenses' ? loadLicenses() : loadTenants())}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Muat Ulang</span>
        </button>
      </div>

      {mode === 'licenses' ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Lisensi Penggunaan
              </h2>
              <p className="text-xs text-slate-500">
                Kelola lisensi Master dan Delegated, tanggal berakhir, serta status akses pengguna.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-1.5">
                <button
                  type="button"
                  disabled={filteredLicenses.length === 0}
                  onClick={async () => {
                    try {
                      const {exportLicensesPdf} = await import('../services/tenantLicenseExport');
                      exportLicensesPdf(filteredLicenses, orgName, searchQuery.trim() || undefined);
                      showToast('Laporan PDF lisensi berhasil diunduh.');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Gagal ekspor PDF lisensi.', 'error');
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:min-h-0 sm:py-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span className="sm:hidden">PDF</span>
                  <span className="hidden sm:inline">Ekspor PDF</span>
                </button>
                <button
                  type="button"
                  disabled={filteredLicenses.length === 0}
                  onClick={async () => {
                    try {
                      const {exportLicensesExcel} = await import('../services/tenantLicenseExport');
                      exportLicensesExcel(filteredLicenses, searchQuery.trim() || undefined);
                      showToast('Laporan Excel lisensi berhasil diunduh.');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Gagal ekspor Excel lisensi.', 'error');
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 sm:min-h-0 sm:py-2.5 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">Excel</span>
                  <span className="hidden sm:inline">Ekspor Excel</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => openCreateLicense()}
                className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0 sm:w-auto sm:py-2.5"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Tambah / Perpanjang</span>
                <span className="hidden sm:inline">Tambah / Perpanjang Lisensi</span>
              </button>
            </div>
          </div>

          <div className="relative mt-3 sm:mt-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari email, tipe, pembuat, atau status..."
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-xs outline-none focus:border-cyan-600 focus:bg-white sm:min-h-0 sm:py-2.5 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          {/* Mobile Cards: Lisensi Penggunaan */}
          <div className="mt-3 space-y-2 md:hidden">
            {!(loading && licenses.length === 0) && filteredLicenses.length > 0 && (
              <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-semibold">Lisensi ({filteredLicenses.length})</span>
                <span>Ketuk kartu untuk detail</span>
              </div>
            )}
            {loading && licenses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400 dark:border-slate-700">
                Memuat daftar lisensi...
              </div>
            ) : filteredLicenses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400 dark:border-slate-700">
                Tidak ada data lisensi yang cocok.
              </div>
            ) : (
              filteredLicenses.map((x) => {
                const isMaster =
                  String(x.LicenseType || (x.ParentLicenseID ? 'DELEGATED' : 'MASTER')).toUpperCase() !==
                  'DELEGATED';
                const isActive = String(x.Status || '').toUpperCase() === 'AKTIF';
                return (
                  <button
                    type="button"
                    key={x.LicenseID}
                    onClick={() => setDetailLicense(x)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs transition active:scale-[0.99] active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:active:bg-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold break-all text-slate-900 dark:text-white">
                          {x.Email}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              isMaster
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                            }`}
                          >
                            {isMaster ? 'Master' : 'Delegated'}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              isActive
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {x.Status || 'AKTIF'}
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-1.5 text-[11px] text-slate-600 dark:border-slate-700/70 dark:text-slate-300">
                      <span className="font-mono tabular-nums">{x.DurationDays} hari</span>
                      <span className="font-mono font-semibold tabular-nums">
                        s.d. {formatShortDate(x.ExpiryDate)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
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
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Toko Terdaftar (Multi-Tenant)
              </h2>
              <p className="text-xs text-slate-500">
                Kelola database terpisah setiap toko, status operasional, dan detail lisensi per
                toko.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-1.5">
                <button
                  type="button"
                  disabled={filteredTenants.length === 0}
                  onClick={async () => {
                    try {
                      const {exportTenantsPdf} = await import('../services/tenantLicenseExport');
                      exportTenantsPdf(filteredTenants, orgName, searchQuery.trim() || undefined);
                      showToast('Laporan PDF tenant berhasil diunduh.');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Gagal ekspor PDF tenant.', 'error');
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:min-h-0 sm:py-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span className="sm:hidden">PDF</span>
                  <span className="hidden sm:inline">Ekspor PDF</span>
                </button>
                <button
                  type="button"
                  disabled={filteredTenants.length === 0}
                  onClick={async () => {
                    try {
                      const {exportTenantsExcel} = await import('../services/tenantLicenseExport');
                      exportTenantsExcel(filteredTenants, searchQuery.trim() || undefined);
                      showToast('Laporan Excel tenant berhasil diunduh.');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Gagal ekspor Excel tenant.', 'error');
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 sm:min-h-0 sm:py-2.5 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">Excel</span>
                  <span className="hidden sm:inline">Ekspor Excel</span>
                </button>
              </div>
              <button
                type="button"
                onClick={openCreateTenant}
                className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0 sm:w-auto sm:py-2.5"
              >
                <Store className="h-4 w-4 shrink-0" />
                <span>Daftarkan Toko Baru</span>
              </button>
            </div>
          </div>

          <div className="relative mt-3 sm:mt-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode toko, nama toko, email admin..."
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-xs outline-none focus:border-cyan-600 focus:bg-white sm:min-h-0 sm:py-2.5 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          {/* Mobile Cards: Daftar Toko Terdaftar */}
          <div className="mt-3 space-y-2 md:hidden">
            {!(loading && tenants.length === 0) && filteredTenants.length > 0 && (
              <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-semibold">Toko ({filteredTenants.length})</span>
                <span>Ketuk kartu untuk detail</span>
              </div>
            )}
            {loading && tenants.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400 dark:border-slate-700">
                Memuat daftar toko...
              </div>
            ) : filteredTenants.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400 dark:border-slate-700">
                Tidak ada toko yang cocok.
              </div>
            ) : (
              filteredTenants.map((t) => {
                const isActive = String(t.status || '').toUpperCase() === 'AKTIF';
                const isCustomModules = String(t.moduleMode || 'ALL').toUpperCase() === 'CUSTOM';
                const enabledCount = Number(t.enabledFeaturesCount ?? t.totalFeaturesCount ?? 0);
                const totalCount = Number(t.totalFeaturesCount ?? 0);
                return (
                  <button
                    type="button"
                    key={t.code}
                    onClick={() => setActionTenant(t)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs transition active:scale-[0.99] active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:active:bg-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-bold break-words text-slate-900 dark:text-white">
                            {t.name}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              isActive
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {t.status}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">
                          <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400">
                            {t.code}
                          </span>
                          {t.adminEmail ? ` · ${t.adminEmail}` : ''}
                        </div>
                      </div>
                      <ChevronRight className="mt-1.5 h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-1.5 text-[11px] tabular-nums dark:border-slate-700/70">
                      <span className="text-slate-500">Modul &amp; Fitur</span>
                      {isCustomModules ? (
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          Kustom · {enabledCount}/{totalCount || '-'}
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Semua{totalCount > 0 ? ` (${totalCount}/${totalCount})` : ''}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode Toko</th>
                  <th className="px-4 py-3 font-semibold">Nama Toko</th>
                  <th className="px-4 py-3 font-semibold">Email Admin</th>
                  <th className="px-4 py-3 font-semibold">Modul &amp; Fitur</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading && tenants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      Memuat daftar toko...
                    </td>
                  </tr>
                ) : filteredTenants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      Tidak ada toko yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredTenants.map((t) => {
                    const isActive = String(t.status || '').toUpperCase() === 'AKTIF';
                    const isDefault = String(t.code || '').toUpperCase() === 'DEFAULT';
                    const isCustomModules = String(t.moduleMode || 'ALL').toUpperCase() === 'CUSTOM';
                    const enabledCount = Number(t.enabledFeaturesCount ?? t.totalFeaturesCount ?? 0);
                    const totalCount = Number(t.totalFeaturesCount ?? 0);
                    return (
                      <tr key={t.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-white">
                          {t.code}
                        </td>
                        <td className="px-4 py-3 font-semibold">{t.name}</td>
                        <td className="px-4 py-3 text-slate-500">{t.adminEmail || '-'}</td>
                        <td className="px-4 py-3 font-medium tabular-nums">
                          {isCustomModules ? (
                            <span className="text-amber-700 dark:text-amber-300">
                              Kustom · {enabledCount}/{totalCount || '-'} aktif
                            </span>
                          ) : (
                            <span className="text-slate-600 dark:text-slate-300">
                              Semua{totalCount > 0 ? ` (${totalCount}/${totalCount})` : ''}
                            </span>
                          )}
                        </td>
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
                              title="Kelola modul & fitur tenant"
                              onClick={() => void openTenantModulesModal(t)}
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50/70 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 text-cyan-800 hover:bg-cyan-100 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-300 dark:hover:bg-cyan-950/70"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              <span>Modul</span>
                            </button>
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

      {/* Bottom Sheet: Detail & Aksi Lisensi Penggunaan */}
      <AnimatedDataSheet data={detailLicense}>
        {(detailLicense, anim) => {
        const isMaster =
          String(
            detailLicense.LicenseType || (detailLicense.ParentLicenseID ? 'DELEGATED' : 'MASTER'),
          ).toUpperCase() !== 'DELEGATED';
        const isActive = String(detailLicense.Status || '').toUpperCase() === 'AKTIF';
        return (
          <div
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            onClick={() => setDetailLicense(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detail lisensi penggunaan"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                    Detail Lisensi · {isMaster ? 'Master' : 'Delegated'}
                  </div>
                  <h3 className="mt-0.5 text-sm font-bold break-all text-slate-900 sm:text-base dark:text-white">
                    {detailLicense.Email}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailLicense(null)}
                  aria-label="Tutup detail lisensi"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 overflow-y-auto px-4 py-3 text-xs sm:px-5">
                <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:divide-slate-700/70 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Status</span>
                    <span className={`font-bold ${isActive ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {detailLicense.Status || 'AKTIF'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Tipe Lisensi</span>
                    <span className="font-semibold">{isMaster ? 'Master' : 'Delegated'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Mulai Berlaku</span>
                    <span className="font-mono tabular-nums">
                      {formatShortDate(detailLicense.StartDate)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Durasi</span>
                    <span className="font-mono tabular-nums">{detailLicense.DurationDays} hari</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Berakhir</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatShortDate(detailLicense.ExpiryDate)}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3 px-3 py-2">
                    <span className="shrink-0 text-slate-500">Pembuat</span>
                    <span className="min-w-0 text-right break-all">
                      {detailLicense.CreatedBy || '-'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={busy || !isMaster}
                    onClick={() => {
                      const target = detailLicense;
                      setDetailLicense(null);
                      openCreateLicense(target.Email, target.LicenseID);
                    }}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>
                      {isMaster ? 'Perpanjang Lisensi' : 'Mengikuti Masa Berlaku Master'}
                    </span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const target = detailLicense;
                        setDetailLicense(null);
                        void handleToggleLicenseStatus(target);
                      }}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-40 ${
                        isActive
                          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const target = detailLicense;
                        setDetailLicense(null);
                        void handleDeleteLicense(target);
                      }}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-40 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDetailLicense(null)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:text-slate-200"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
        }}
      </AnimatedDataSheet>

      {/* Bottom Sheet: Detail & Aksi Toko (Tenant) */}
      <AnimatedDataSheet data={actionTenant}>
        {(actionTenant, anim) => {
        const isActive = String(actionTenant.status || '').toUpperCase() === 'AKTIF';
        const isDefault = String(actionTenant.code || '').toUpperCase() === 'DEFAULT';
        const isCustomModules = String(actionTenant.moduleMode || 'ALL').toUpperCase() === 'CUSTOM';
        const enabledCount = Number(
          actionTenant.enabledFeaturesCount ?? actionTenant.totalFeaturesCount ?? 0,
        );
        const totalCount = Number(actionTenant.totalFeaturesCount ?? 0);
        return (
          <div
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            onClick={() => setActionTenant(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detail dan aksi toko"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                    Toko · {actionTenant.code}
                  </div>
                  <h3 className="mt-0.5 text-sm font-bold break-words text-slate-900 sm:text-base dark:text-white">
                    {actionTenant.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActionTenant(null)}
                  aria-label="Tutup detail toko"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 overflow-y-auto px-4 py-3 text-xs sm:px-5">
                <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:divide-slate-700/70 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Kode Toko</span>
                    <span className="font-mono font-bold">{actionTenant.code}</span>
                  </div>
                  <div className="flex items-start justify-between gap-3 px-3 py-2">
                    <span className="shrink-0 text-slate-500">Email Admin</span>
                    <span className="min-w-0 text-right break-all">
                      {actionTenant.adminEmail || '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Modul &amp; Fitur</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        isCustomModules ? 'text-amber-700 dark:text-amber-300' : ''
                      }`}
                    >
                      {isCustomModules
                        ? `Kustom · ${enabledCount}/${totalCount || '-'}`
                        : `Semua${totalCount > 0 ? ` (${totalCount}/${totalCount})` : ''}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-slate-500">Status</span>
                    <span className={`font-bold ${isActive ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {actionTenant.status}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = actionTenant;
                      setActionTenant(null);
                      void openTenantModulesModal(target);
                    }}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Kelola Modul &amp; Fitur Tenant</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const code = actionTenant.code;
                      setActionTenant(null);
                      void handleShowTenantDetails(code);
                    }}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Info className="h-3.5 w-3.5" />
                    <span>Detail Lisensi Toko</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy || (isDefault && isActive)}
                      onClick={() => {
                        const target = actionTenant;
                        setActionTenant(null);
                        void handleToggleTenantStatus(target);
                      }}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-40 ${
                        isActive
                          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || isDefault || isActive}
                      onClick={() => {
                        const code = actionTenant.code;
                        setActionTenant(null);
                        setDeleteTargetCode(code);
                        setDeleteConfirmInput('');
                      }}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-40 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Toko</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActionTenant(null)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:text-slate-200"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
        }}
      </AnimatedDataSheet>

      {/* License Create / Renew Modal */}
      <AnimatedSheet open={licModalOpen}>
        {(anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          onClick={() => setLicModalOpen(false)}
        >
          <form
            onSubmit={handleSaveLicense}
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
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
      </AnimatedSheet>

      {/* Tenant Create Modal */}
      <AnimatedSheet open={tenantModalOpen}>
        {(anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          onClick={() => setTenantModalOpen(false)}
        >
          <form
            onSubmit={handleCreateTenant}
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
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
      </AnimatedSheet>

      {/* Tenant License Details Modal */}
      <AnimatedSheet open={detailModalOpen}>
        {(anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          onClick={() => setDetailModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[85vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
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
            <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-xs sm:p-5">
              {detailLoading ? (
                <div className="py-10 text-center text-slate-400">Memuat detail lisensi toko...</div>
              ) : detailError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {detailError}
                </div>
              ) : tenantDetail ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                    <div className="col-span-2 rounded-xl bg-slate-50 p-3 sm:col-span-1 dark:bg-slate-800/60">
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
      </AnimatedSheet>

      {/* Tenant Module & Feature Management Modal */}
      <AnimatedSheet open={modModalOpen}>
        {(anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!modSaving) setModModalOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-200 px-4 pt-2.5 pb-3 sm:gap-4 sm:px-6 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Manajemen Modul &amp; Fitur Tenant
                </h3>
                {modData ? (
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 sm:text-xs">
                    {modData.tenantName || modData.tenantCode} ·{' '}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {modData.tenantCode}
                    </span>
                    {modData.updatedAt && (
                      <span className="hidden sm:inline">
                        {' '}
                        · Diperbarui {formatShortDate(modData.updatedAt)}
                        {modData.updatedBy ? ` oleh ${modData.updatedBy}` : ''}
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">
                    Tentukan modul dan fitur yang dapat diakses oleh pengguna Tenant ini.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModModalOpen(false)}
                aria-label="Tutup modal manajemen modul tenant"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modLoading ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Memuat konfigurasi modul &amp; fitur Tenant...
              </div>
            ) : !modData ? (
              <div className="p-6">
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {modError || 'Gagal memuat konfigurasi modul Tenant.'}
                </div>
              </div>
            ) : (
              (() => {
                const featureMap = modData.features || DEFAULT_TENANT_FEATURE_CATALOG;
                const featureEntries = Object.entries(featureMap);
                const allKeys = featureEntries.map(([k]) => k);
                const knownCategoryKeys = new Set(
                  FEATURE_CATALOG_CATEGORIES.flatMap((cat) => getAllKeysInCategory(cat)),
                );
                const extraKeys = allKeys.filter((k) => !knownCategoryKeys.has(k));
                const groups: Array<FeatureCategoryGroup & {keys: string[]}> = [
                  ...FEATURE_CATALOG_CATEGORIES.map((cat) => {
                    const filteredMods = cat.modules
                      .map((m) => ({
                        ...m,
                        subFeatures: (m.subFeatures || []).filter((sf) => Boolean(featureMap[sf.key])),
                      }))
                      .filter((m) => Boolean(featureMap[m.key]) || (m.subFeatures && m.subFeatures.length > 0));
                    return {
                      ...cat,
                      modules: filteredMods,
                      keys: getAllKeysInCategory({...cat, modules: filteredMods}, featureMap),
                    };
                  }),
                  ...(extraKeys.length > 0
                    ? [
                        {
                          id: 'lainnya',
                          label: 'Fitur Tambahan',
                          modules: extraKeys.map((k) => ({
                            key: k,
                            label: featureMap[k] || k,
                          })),
                          keys: extraKeys,
                        },
                      ]
                    : []),
                ].filter((g) => g.keys.length > 0);
                const q = modSearch.trim().toLowerCase();
                const activeCount = modMode === 'ALL' ? allKeys.length : modAllowedSet.size;

                return (
                  <>
                    <div className="shrink-0 space-y-2.5 border-b border-slate-100 px-4 py-3 sm:space-y-3 sm:px-6 sm:py-4 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                        <div className="no-scrollbar flex w-full flex-nowrap items-center overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex sm:w-auto dark:border-slate-800 dark:bg-slate-800/80">
                          <button
                            type="button"
                            onClick={() => {
                              setModMode('ALL');
                              setModPresetId('');
                            }}
                            className={`flex-1 shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition sm:flex-none sm:px-3.5 sm:text-xs ${
                              modMode === 'ALL'
                                ? 'bg-white text-cyan-700 shadow-xs dark:bg-slate-900 dark:text-cyan-300'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                            }`}
                          >
                            <span className="sm:hidden">Semua Modul</span>
                            <span className="hidden sm:inline">Semua Modul (Full)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (modMode !== 'CUSTOM') {
                                setModMode('CUSTOM');
                                if (modAllowedSet.size === 0) {
                                  setModAllowedSet(new Set(allKeys));
                                }
                              }
                            }}
                            className={`flex-1 shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition sm:flex-none sm:px-3.5 sm:text-xs ${
                              modMode === 'CUSTOM'
                                ? 'bg-white text-amber-700 shadow-xs dark:bg-slate-900 dark:text-amber-300'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                            }`}
                          >
                            <span className="sm:hidden">Batasi Modul</span>
                            <span className="hidden sm:inline">Batasi Modul &amp; Sub-Fitur</span>
                          </button>
                        </div>

                        <div className="w-full text-[11px] font-semibold text-slate-600 tabular-nums sm:w-auto sm:text-xs dark:text-slate-300">
                          {activeCount} / {allKeys.length} fitur &amp; sub-fitur aktif
                        </div>
                      </div>

                      <p className="hidden text-xs text-slate-500 sm:block">
                        {modMode === 'ALL'
                          ? 'Seluruh modul & sub-fitur (termasuk System Health Center terisolasi Tenant) terbuka untuk Admin toko ini. Admin Pemilik Skrip tidak pernah dibatasi.'
                          : 'Batas ini berlaku ketat per Modul dan Sub-Fitur untuk seluruh pengguna di dalam Tenant ini—termasuk Admin toko. Sub-fitur System Health Center hanya memindai database Tenant sendiri.'}
                      </p>

                      {modUnsupportedKeys.length > 0 && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          <strong>Backend GAS belum diperbarui:</strong> Sub-fitur{' '}
                          <span className="font-mono font-semibold">
                            {modUnsupportedKeys.join(', ')}
                          </span>{' '}
                          belum terdaftar di deployment Apps Script aktif. Perbarui &amp; deploy
                          ulang <span className="font-mono">Code_Backend_Optimized.gs</span> agar
                          perubahan aksesnya dapat diterapkan.
                        </div>
                      )}

                      {modMode === 'CUSTOM' && (
                        <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:pt-1">
                          {/* Mobile dropdown selector for quick presets */}
                          <div className="flex items-center gap-2 sm:hidden">
                            <label
                              htmlFor="tenant-preset-select"
                              className="shrink-0 text-[11px] font-semibold text-slate-500"
                            >
                              Paket cepat
                            </label>
                            <select
                              id="tenant-preset-select"
                              value={modPresetId}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val) return;
                                if (val === 'all_custom') {
                                  setModPresetId('all_custom');
                                  setModAllowedSet(new Set(allKeys));
                                  return;
                                }
                                if (val === 'minimal') {
                                  setModPresetId('minimal');
                                  setModAllowedSet(new Set(['dashboard']));
                                  return;
                                }
                                const found = TENANT_MODULE_PRESETS.find((p) => p.id === val);
                                if (found) applyTenantModulePreset(found.id, found.keys);
                              }}
                              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              <option value="">Pilih paket cepat...</option>
                              {TENANT_MODULE_PRESETS.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                              <option value="all_custom">Centang Semua</option>
                              <option value="minimal">Minimal (Dashboard)</option>
                            </select>
                          </div>

                          {/* Tablet/Desktop preset pill buttons */}
                          <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
                            <span className="mr-1 text-[11px] font-semibold text-slate-500">
                              Paket cepat:
                            </span>
                            {TENANT_MODULE_PRESETS.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => applyTenantModulePreset(p.id, p.keys)}
                                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                                  modPresetId === p.id
                                    ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300'
                                    : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                                }`}
                              >
                                {p.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setModPresetId('all_custom');
                                setModAllowedSet(new Set(allKeys));
                              }}
                              className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              Centang Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModPresetId('minimal');
                                setModAllowedSet(new Set(['dashboard']));
                              }}
                              className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              Minimal (Dashboard)
                            </button>
                          </div>

                          <div className="relative w-full sm:w-64">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                              type="search"
                              value={modSearch}
                              onChange={(e) => setModSearch(e.target.value)}
                              placeholder="Cari modul, sub-fitur, atau kode..."
                              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 overflow-y-auto p-3.5 sm:p-6">
                      {modMode === 'ALL' ? (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {groups.map((grp) => (
                            <div
                              key={grp.id}
                              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {grp.label}
                                </span>
                                <span className="text-[11px] font-semibold text-emerald-700 tabular-nums whitespace-nowrap dark:text-emerald-400">
                                  {grp.keys.length}/{grp.keys.length} aktif
                                </span>
                              </div>
                              <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                                {grp.modules.map((m) => (
                                  <li key={m.key} className="flex items-center justify-between gap-2">
                                    <span className="truncate">{m.label}</span>
                                    {m.subFeatures && m.subFeatures.length > 0 && (
                                      <span className="font-mono text-[10px] text-slate-400 tabular-nums whitespace-nowrap">
                                        +{m.subFeatures.length} sub
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          {groups.map((grp) => {
                            const visibleMods = grp.modules
                              .map((m) => {
                                const modMatches =
                                  !q ||
                                  grp.label.toLowerCase().includes(q) ||
                                  m.key.toLowerCase().includes(q) ||
                                  m.label.toLowerCase().includes(q) ||
                                  String(featureMap[m.key] || '').toLowerCase().includes(q);
                                const matchingSubs = (m.subFeatures || []).filter((sf) => {
                                  if (!q || modMatches) return true;
                                  return (
                                    sf.key.toLowerCase().includes(q) ||
                                    sf.label.toLowerCase().includes(q) ||
                                    String(featureMap[sf.key] || '').toLowerCase().includes(q)
                                  );
                                });
                                if (!modMatches && matchingSubs.length === 0) return null;
                                return {
                                  ...m,
                                  visibleSubFeatures: modMatches ? m.subFeatures || [] : matchingSubs,
                                };
                              })
                              .filter((x): x is NonNullable<typeof x> => Boolean(x));

                            if (visibleMods.length === 0) return null;
                            const grpCheckedCount = grp.keys.filter((k) =>
                              modAllowedSet.has(k),
                            ).length;
                            const allGrpChecked = grpCheckedCount === grp.keys.length;

                            return (
                              <div
                                key={grp.id}
                                className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-800/20"
                              >
                                <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                                  <div>
                                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                                      {grp.label}
                                    </div>
                                    <div className="text-[11px] text-slate-500 tabular-nums">
                                      {grpCheckedCount} / {grp.keys.length} aktif
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => toggleTenantCategoryAll(grp.keys)}
                                    className="text-[11px] font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                                  >
                                    {allGrpChecked ? 'Kosongkan' : 'Pilih Semua'}
                                  </button>
                                </div>

                                <div className="space-y-2.5">
                                  {visibleMods.map((mod) => {
                                    const parentChecked = modAllowedSet.has(mod.key);
                                    const modAllKeys = getAllKeysForModule(mod, featureMap);
                                    const subCheckedCount = (mod.subFeatures || []).filter((sf) =>
                                      modAllowedSet.has(sf.key),
                                    ).length;
                                    const subTotal = (mod.subFeatures || []).length;

                                    return (
                                      <div
                                        key={mod.key}
                                        className="rounded-lg border border-slate-200/80 bg-white/80 p-2.5 dark:border-slate-800 dark:bg-slate-900/60"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-xs">
                                            <input
                                              type="checkbox"
                                              checked={parentChecked}
                                              onChange={() => toggleTenantFeature(mod.key)}
                                              className="mt-0.5 shrink-0 accent-cyan-700"
                                            />
                                            <span className="min-w-0 flex-1">
                                              <span className="font-semibold text-slate-900 dark:text-white">
                                                {mod.label}
                                              </span>{' '}
                                              <span className="font-mono text-[10px] text-slate-400">
                                                ({mod.key})
                                              </span>
                                            </span>
                                          </label>
                                          {subTotal > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => toggleTenantCategoryAll(modAllKeys)}
                                              className="shrink-0 font-mono text-[10px] font-semibold text-cyan-700 tabular-nums hover:underline dark:text-cyan-400"
                                            >
                                              {subCheckedCount}/{subTotal} sub
                                            </button>
                                          )}
                                        </div>

                                        {mod.visibleSubFeatures.length > 0 && (
                                          <div className="mt-2 ml-5 space-y-1 border-l border-slate-200 pl-3 dark:border-slate-700">
                                            {mod.visibleSubFeatures.map((sub) => {
                                              const subChecked = modAllowedSet.has(sub.key);
                                              return (
                                                <label
                                                  key={sub.key}
                                                  className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800/70"
                                                >
                                                  <input
                                                    type="checkbox"
                                                    checked={subChecked}
                                                    onChange={() => toggleTenantFeature(sub.key)}
                                                    className="mt-0.5 shrink-0 accent-cyan-700"
                                                  />
                                                  <span className="min-w-0 flex-1">
                                                    <span className="text-slate-700 dark:text-slate-300">
                                                      {sub.label}
                                                    </span>{' '}
                                                    <span className="font-mono text-[10px] text-slate-400">
                                                      ({sub.key})
                                                    </span>
                                                  </span>
                                                </label>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 dark:border-slate-800 dark:bg-slate-900">
                      {modError && (
                        <div className="mb-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 sm:mb-3 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                          {modError}
                        </div>
                      )}
                      {modDebugOpen && (() => {
                        const codeUpper = modData.tenantCode.toUpperCase();
                        const snap = modVerifyByTenant[codeUpper];
                        const logs = modDebugLogsByTenant[codeUpper] || [];
                        return (
                          <div className="mb-3 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-slate-700 dark:bg-slate-950/70">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                              <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                                <Activity className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-400" />
                                <span>Verifikasi Backup &amp; Restore ({codeUpper})</span>
                              </div>
                              <div className="flex items-center gap-2">
                                {snap && (
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                      snap.allMatched
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                    }`}
                                  >
                                    {snap.allMatched ? 'COCOK' : 'BEDA / BELUM SINKRON'}
                                    {snap.checkedAt ? ` · ${snap.checkedAt}` : ''}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setModDebugOpen(false)}
                                  className="text-[10px] font-semibold text-slate-500 hover:underline"
                                >
                                  Tutup
                                </button>
                              </div>
                            </div>

                            {snap && (
                              <div className="mt-2 space-y-1">
                                {snap.rows.map((r) => (
                                  <div
                                    key={r.key}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                                        {r.label}
                                      </div>
                                      <div className="font-mono text-[10px] text-slate-400">
                                        {r.key}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                      <span className="text-slate-500">
                                        UI: <strong>{r.requested ? 'ON' : 'OFF'}</strong>
                                      </span>
                                      <span className="text-slate-400">|</span>
                                      <span className="text-slate-500">
                                        Server:{' '}
                                        <strong>
                                          {!r.supportedByServer
                                            ? 'N/A'
                                            : r.serverActive
                                              ? 'ON'
                                              : 'OFF'}
                                        </strong>
                                      </span>
                                      <span
                                        className={`rounded px-1.5 py-0.5 font-bold ${
                                          r.matched
                                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                        }`}
                                      >
                                        {!r.supportedByServer
                                          ? 'BELUM DIKENAL'
                                          : r.matched
                                            ? 'OK'
                                            : 'BEDA'}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {logs.length > 0 && (
                              <div className="mt-2.5 space-y-1 border-t border-slate-200 pt-2 dark:border-slate-800">
                                <div className="text-[10px] font-bold uppercase text-slate-500">
                                  Riwayat Log Debug ({logs.length})
                                </div>
                                {logs.slice(0, 6).map((log) => (
                                  <div
                                    key={log.id}
                                    className="rounded-md bg-white px-2 py-1 font-mono text-[10px] dark:bg-slate-900"
                                  >
                                    <span className="text-slate-400">[{log.time}]</span>{' '}
                                    <span
                                      className={`font-bold ${
                                        log.phase === 'VERIFY'
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : log.phase === 'MISMATCH' || log.phase === 'ERROR'
                                            ? 'text-rose-700 dark:text-rose-400'
                                            : 'text-cyan-700 dark:text-cyan-400'
                                      }`}
                                    >
                                      {log.phase}
                                    </span>{' '}
                                    <span className="text-slate-700 dark:text-slate-200">
                                      {log.message}
                                    </span>
                                    {log.detail && (
                                      <div className="mt-0.5 break-all text-[9px] text-slate-500">
                                        {log.detail}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={modVerifying || modSaving}
                            onClick={() => void handleVerifyTenantModulesFromServer()}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <ShieldCheck className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-400" />
                            <span>{modVerifying ? 'Memeriksa...' : 'Verifikasi Server'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setModDebugOpen((v) => !v)}
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
                          >
                            {modDebugOpen ? 'Sembunyikan Log' : 'Log Debug'}
                          </button>
                        </div>
                        <div className="flex w-full gap-2 sm:w-auto">
                          <button
                            type="button"
                            onClick={() => setModModalOpen(false)}
                            className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={modSaving}
                            onClick={() => void handleSaveTenantModules()}
                            className="min-h-[42px] flex-1 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                          >
                            {modSaving ? 'Menyimpan...' : 'Simpan Akses Modul'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()
            )}
          </div>
        </div>
        )}
      </AnimatedSheet>

      {/* Delete Tenant Typed Confirmation Modal */}
      <AnimatedDataSheet data={deleteTargetCode || null}>
        {(deleteTargetCode, anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          onClick={() => {
            if (!busy) setDeleteTargetCode('');
          }}
        >
          <form
            onSubmit={handleConfirmDeleteTenant}
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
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
              className="mt-4 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-xs uppercase sm:py-2 dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-5 flex gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteTargetCode('')}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] flex-1 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 sm:min-h-0 sm:flex-none"
              >
                {busy ? 'Menghapus...' : 'Hapus Toko'}
              </button>
            </div>
          </form>
        </div>
        )}
      </AnimatedDataSheet>
    </div>
  );
};
