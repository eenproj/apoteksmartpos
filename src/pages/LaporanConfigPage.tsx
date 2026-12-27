import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Archive,
  Bluetooth,
  Cable,
  CheckCircle2,
  ChevronRight,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Globe,
  ImagePlus,
  Info,
  MonitorSmartphone,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Unplug,
  Upload,
  Usb,
  X,
} from 'lucide-react';
const ThermalReceiptSheet = lazy(() =>
  import('../components/ReceiptPreviewModal').then((m) => ({
    default: m.ThermalReceiptSheet,
  })),
);
import {AnimatedDataSheet, AnimatedSheet} from '../components/AnimatedSheet';
import {
  AuditDateRangeBar,
  AuditDeviceBadge,
  AuditExportButtons,
  exportAuditRowsCsv,
  exportAuditRowsExcel,
} from '../components/AuditLogControls';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  collectUniqueAuditDevices,
  extractDeviceFromAuditRow,
  extractIpFromAuditRow,
  filterAuditRows,
  getCurrentDeviceInfo,
} from '../services/deviceInfo';
import {
  exportRowsToCsv,
  formatNumberID,
  formatRupiah,
  sanitizeImageSrc,
} from '../services/security';
import type {ApotekProfile, ReportPreviewResponse, SaleReceipt} from '../types/apotek';

interface AuditBackupFileRow {
  id: string;
  name: string;
  created?: string;
  size?: string;
  type?: string;
}

interface AuditRetentionInfo {
  retentionDays: number;
  activeCount?: number;
  warningCount?: number;
  lastRun?: string;
  lastBackup?: string;
}

export const LaporanConfigPage: React.FC<{
  mode: 'laporan' | 'profilApotek' | 'pengaturan' | 'printerStruk' | 'auditLog';
}> = ({mode}) => {
  const {
    user,
    data,
    profile,
    hasFeature,
    showToast,
    askConfirm,
    refreshBootstrap,
    refreshProfileStatus,
    receiptPrefs,
    saveReceiptPrefs,
    resetReceiptPrefs,
    printerState,
    connectThermalPrinter,
    disconnectThermalPrinter,
    testPrintThermal,
  } = useApotek();

  const isOwner = Boolean(user?.isLicenseOwner);
  const canAuditRetention = isOwner || hasFeature('auditLogRetention');

  // Laporan state
  const reportOptions = useMemo(
    () =>
      [
        {value: 'stock', label: 'Laporan Persediaan', feat: 'reportPersediaan'},
        {value: 'stockcard', label: 'Kartu Stok', feat: 'reportKartuStok'},
        {value: 'finance', label: 'Keuangan (Laba-Rugi)', feat: 'reportLabaRugi'},
        {value: 'sales', label: 'Laporan Penjualan', feat: 'reportPenjualan'},
        {value: 'purchase', label: 'Laporan Pembelian', feat: 'reportPembelian'},
        {value: 'negative', label: 'Stok Negatif', feat: 'reportStokNegatif'},
        {value: 'expired', label: 'Stok Kadaluarsa', feat: 'reportStokKadaluarsa'},
        {value: 'returns', label: 'Laporan Retur', feat: 'reportRetur'},
        {value: 'pricehistory', label: 'Riwayat Harga', feat: 'reportPriceHistory'},
      ].filter((opt) => hasFeature(opt.feat)),
    [hasFeature],
  );

  const [repType, setRepType] = useState('stock');
  const [repFrom, setRepFrom] = useState('');
  const [repTo, setRepTo] = useState('');
  const [repProduct, setRepProduct] = useState('');
  const [repPage, setRepPage] = useState(1);
  const [repData, setRepData] = useState<ReportPreviewResponse | null>(null);
  const [repLoading, setRepLoading] = useState(false);
  const [detailReportRow, setDetailReportRow] = useState<{
    row: unknown[];
    index: number;
    trend: string;
  } | null>(null);
  const [showSummarySheet, setShowSummarySheet] = useState(false);

  // Profil Apotek 3-tab state
  const [profTab, setProfTab] = useState<'basic' | 'license' | 'pharmacist'>('basic');
  const [profForm, setProfForm] = useState<ApotekProfile>({});
  const [profSaving, setProfSaving] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Pajak & Diskon state
  const [taxPercent, setTaxPercent] = useState(0);
  const [discPercent, setDiscPercent] = useState(0);
  const [cfgSaving, setCfgSaving] = useState(false);

  // Receipt prefs draft
  const [rcptDraft, setRcptDraft] = useState(receiptPrefs);

  // Reusable mobile-friendly confirmation bottom sheet
  const [confirmSheet, setConfirmSheet] = useState<{
    title: string;
    message: string;
    summary?: Array<{label: string; value: string}>;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    setRcptDraft(receiptPrefs);
  }, [receiptPrefs]);

  const [sampleReceipt, setSampleReceipt] = useState<SaleReceipt | null>(null);
  useEffect(() => {
    if (mode !== 'printerStruk') return;
    let active = true;
    const cashier = user?.nama || user?.username || 'Kasir Apotek';
    void import('../services/thermalPrinter').then((m) => {
      if (active) setSampleReceipt(m.buildSampleReceipt(cashier));
    });
    return () => {
      active = false;
    };
  }, [mode, user?.nama, user?.username]);

  // Audit Log state
  const [auditTab, setAuditTab] = useState<'logs' | 'retention'>('logs');
  const [auditRows, setAuditRows] = useState<Array<Record<string, unknown>>>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditUserFilter, setAuditUserFilter] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditDeviceFilter, setAuditDeviceFilter] = useState('');
  const [auditDateFrom, setAuditDateFrom] = useState('');
  const [auditDateTo, setAuditDateTo] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [retentionInfo, setRetentionInfo] = useState<AuditRetentionInfo | null>(null);
  const [retentionDays, setRetentionDays] = useState(90);
  const [backupFiles, setBackupFiles] = useState<AuditBackupFileRow[]>([]);
  const [retentionBusy, setRetentionBusy] = useState(false);
  const [detailAuditLog, setDetailAuditLog] = useState<Record<string, unknown> | null>(null);
  const [detailAuditBackup, setDetailAuditBackup] = useState<AuditBackupFileRow | null>(null);
  const restoreAuditRef = useRef<HTMLInputElement | null>(null);
  const currentDeviceInfo = useMemo(() => getCurrentDeviceInfo(), []);
  const uniqueAuditDevices = useMemo(() => collectUniqueAuditDevices(auditRows), [auditRows]);
  const filteredAudit = useMemo(
    () =>
      filterAuditRows(auditRows, {
        search: auditSearch,
        user: auditUserFilter,
        action: auditActionFilter,
        device: auditDeviceFilter,
        dateFrom: auditDateFrom,
        dateTo: auditDateTo,
      }),
    [auditRows, auditSearch, auditUserFilter, auditActionFilter, auditDeviceFilter, auditDateFrom, auditDateTo],
  );

  useEffect(() => {
    if (
      mode === 'laporan' &&
      reportOptions.length &&
      !reportOptions.some((o) => o.value === repType)
    ) {
      setRepType(reportOptions[0].value);
    }
  }, [mode, reportOptions, repType]);

  const loadReport = useCallback(
    async (targetPage = repPage) => {
      if (mode !== 'laporan') return;
      setRepLoading(true);
      try {
        const res = await apotekApi.call<ReportPreviewResponse>(
          'getReportPreview',
          repType,
          repFrom,
          repTo,
          repProduct,
          targetPage,
          50,
        );
        setRepData(res);
        setRepPage(Number(res?.page || targetPage));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat laporan.', 'error');
      } finally {
        setRepLoading(false);
      }
    },
    [mode, repType, repFrom, repTo, repProduct, repPage, showToast],
  );

  useEffect(() => {
    if (mode === 'auditLog' && auditTab === 'retention' && !canAuditRetention) {
      setAuditTab('logs');
    }
  }, [mode, auditTab, canAuditRetention]);

  const loadAuditAll = useCallback(async () => {
    if (mode !== 'auditLog') return;
    setAuditLoading(true);
    try {
      const [logsRes, retRes, backupsRes] = await Promise.all([
        apotekApi.call<{rows?: Array<Record<string, unknown>>}>('getAuditLogs', 500),
        canAuditRetention
          ? apotekApi.call<AuditRetentionInfo>('getAuditLogRetentionSettings').catch(() => null)
          : Promise.resolve(null),
        canAuditRetention
          ? apotekApi.call<{rows?: AuditBackupFileRow[]}>('listAuditLogBackups').catch(() => ({
              rows: [],
            }))
          : Promise.resolve({rows: []}),
      ]);
      setAuditRows(Array.isArray(logsRes?.rows) ? logsRes.rows : []);
      if (retRes) {
        setRetentionInfo(retRes);
        setRetentionDays(Number(retRes.retentionDays || 90));
      }
      setBackupFiles(Array.isArray(backupsRes?.rows) ? backupsRes.rows : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Audit log hanya untuk Admin.', 'error');
    } finally {
      setAuditLoading(false);
    }
  }, [mode, canAuditRetention, showToast]);

  useEffect(() => {
    if (mode === 'laporan') void loadReport(1);
    if (mode === 'profilApotek') {
      apotekApi
        .call<ApotekProfile>('getApotekProfile')
        .then((res) => setProfForm(res || {}))
        .catch(() => {});
    }
    if (mode === 'pengaturan') {
      apotekApi
        .call<{taxPercent?: number; defaultDiscount?: number}>('getConfig')
        .then((res) => {
          setTaxPercent(Number(res?.taxPercent || 0));
          setDiscPercent(Number(res?.defaultDiscount || 0));
        })
        .catch(() => {});
    }
    if (mode === 'auditLog') void loadAuditAll();
  }, [mode, loadReport, loadAuditAll]);

  const downloadServerReport = async (fmt: 'pdf' | 'xlsx') => {
    try {
      const res = await apotekApi.call<Record<string, {base64: string; mime: string; name: string}>>(
        'generateReport',
        repType,
        repFrom,
        repTo,
        repProduct,
        fmt,
      );
      const file = res?.[fmt];
      if (!file?.base64) throw new Error('File laporan tidak tersedia.');
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], {type: file.mime});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Laporan ${fmt.toUpperCase()} berhasil diunduh.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat file laporan.', 'error');
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      showToast('Format logo harus PNG, JPG, atau WebP.', 'warning');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran logo maksimal 2 MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (sanitizeImageSrc(dataUrl)) {
        setProfForm((prev) => ({...prev, logoData: dataUrl, logoName: file.name}));
      }
    };
    reader.readAsDataURL(file);
  };

  const executeSaveProfile = async () => {
    setProfSaving(true);
    try {
      await apotekApi.call('saveApotekProfile', profForm);
      showToast('Profil apotek berhasil disimpan.');
      await refreshBootstrap();
      await refreshProfileStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      setProfSaving(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const required: Array<{
      key: keyof ApotekProfile;
      label: string;
      tab: 'basic' | 'license' | 'pharmacist';
    }> = [
      {key: 'namaApotek', label: 'Nama Apotek', tab: 'basic'},
      {key: 'alamat', label: 'Alamat Lengkap', tab: 'basic'},
      {key: 'provinsi', label: 'Provinsi', tab: 'basic'},
      {key: 'kabupaten', label: 'Kabupaten / Kota', tab: 'basic'},
      {key: 'kecamatan', label: 'Kecamatan', tab: 'basic'},
      {key: 'kelurahan', label: 'Kelurahan', tab: 'basic'},
      {key: 'apotekerNama', label: 'Nama Apoteker Penanggung Jawab', tab: 'pharmacist'},
      {key: 'nomorSIPA', label: 'Nomor SIPA', tab: 'pharmacist'},
    ];
    const missingItem = required.find((r) => !String(profForm[r.key] || '').trim());
    if (missingItem) {
      setProfTab(missingItem.tab);
      showToast(`Kolom wajib "${missingItem.label}" belum diisi.`, 'warning');
      return;
    }

    const wilayah = [profForm.kelurahan, profForm.kecamatan, profForm.kabupaten]
      .filter(Boolean)
      .join(', ');
    setConfirmSheet({
      title: 'Konfirmasi Simpan Profil Apotek',
      message:
        'Periksa kembali identitas dan perizinan apotek sebelum menyimpan. Data ini akan tampil pada struk dan dokumen resmi.',
      summary: [
        {label: 'Nama Apotek', value: String(profForm.namaApotek || '-')},
        {label: 'Wilayah', value: wilayah || '-'},
        {label: 'No. SIA', value: String(profForm.nomorSIA || 'Belum diisi')},
        {label: 'Apoteker PJ', value: String(profForm.apotekerNama || '-')},
        {label: 'No. SIPA', value: String(profForm.nomorSIPA || '-')},
      ],
      confirmLabel: 'Ya, Simpan Profil',
      onConfirm: executeSaveProfile,
    });
  };

  const handleDownloadAuditBackup = async (file: AuditBackupFileRow) => {
    try {
      const res = await apotekApi.call<{name: string; data: unknown}>(
        'getAuditLogBackupFile',
        file.id,
      );
      const blob = new Blob([JSON.stringify(res.data, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.name || file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunduh cadangan audit.', 'error');
    }
  };

  const handleDeleteAuditBackup = async (file: AuditBackupFileRow) => {
    try {
      const preview = await apotekApi.call<{
        name: string;
        size?: string;
        created?: string;
      }>('getAuditLogBackupDeletePreview', file.id);
      const ok = await askConfirm({
        title: 'Hapus Cadangan Audit Log',
        message: `Pindahkan file "${preview.name}" (${preview.size || ''}, ${preview.created || ''}) ke Sampah Google Drive?`,
        confirmText: 'Ya, Hapus Cadangan',
        danger: true,
      });
      if (!ok) return;
      await apotekApi.call('confirmDeleteAuditLogBackup', file.id, 'YA, LANJUTKAN');
      showToast(`File cadangan ${preview.name} dipindahkan ke Sampah.`);
      void loadAuditAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus cadangan audit.', 'error');
    }
  };

  const handleRestoreAuditFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ok = await askConfirm({
        title: 'Pulihkan Audit Log',
        message: `Pulihkan log aktivitas dari file "${file.name}" ke sheet Audit Log? Duplikasi ID dilewati otomatis.`,
      });
      if (!ok) return;
      setRetentionBusy(true);
      const res = await apotekApi.call<{restored?: number; skipped?: number}>(
        'restoreAuditLogBackup',
        parsed,
      );
      showToast(
        `Pemulihan selesai: ${res.restored || 0} baris dipulihkan (${res.skipped || 0} duplikasi dilewati).`,
      );
      void loadAuditAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'File cadangan audit tidak valid.', 'error');
    } finally {
      setRetentionBusy(false);
    }
  };

  const renderConfirmSheet = () => (
    <AnimatedDataSheet data={confirmSheet}>
      {(confirmSheet, anim) => (
      <div
        className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
        onClick={() => {
          if (!confirmBusy) setConfirmSheet(null);
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={confirmSheet.title}
          onClick={(e) => e.stopPropagation()}
          className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
        >
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                {confirmSheet.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {confirmSheet.message}
              </p>
            </div>
            <button
              type="button"
              disabled={confirmBusy}
              onClick={() => setConfirmSheet(null)}
              aria-label="Tutup konfirmasi"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {confirmSheet.summary && confirmSheet.summary.length > 0 && (
            <div className="overflow-y-auto px-4 py-3 sm:px-5">
              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 text-xs dark:divide-slate-700/70 dark:border-slate-800 dark:bg-slate-800/50">
                {confirmSheet.summary.map((item, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-3 px-3 py-2">
                    <span className="shrink-0 text-slate-500 dark:text-slate-400">
                      {item.label}
                    </span>
                    <span className="min-w-0 text-right font-semibold break-words text-slate-900 dark:text-slate-100">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-2 border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:justify-end sm:px-5 sm:pb-4 dark:border-slate-800">
            <button
              type="button"
              disabled={confirmBusy}
              onClick={() => setConfirmSheet(null)}
              className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={confirmBusy}
              onClick={async () => {
                setConfirmBusy(true);
                try {
                  await confirmSheet.onConfirm();
                  setConfirmSheet(null);
                } finally {
                  setConfirmBusy(false);
                }
              }}
              className={`min-h-[42px] flex-1 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 sm:min-h-0 sm:flex-none ${
                confirmSheet.danger
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-cyan-700 hover:bg-cyan-800'
              }`}
            >
              {confirmBusy ? 'Memproses...' : confirmSheet.confirmLabel}
            </button>
          </div>
        </div>
      </div>
      )}
    </AnimatedDataSheet>
  );

  if (mode === 'laporan') {
    const rows = repData?.rows || [];
    const headers = repData?.headers || [];
    const currencyCols = new Set(repData?.currencyIndexes || []);
    const isPriceHistory = repType === 'pricehistory';

    const summaryStats: Array<{
      key: string;
      label: string;
      inlineLabel: string;
      value: string;
      toneClass: string;
      labelClass: string;
    }> = [];
    if (repData) {
      if (repData.totalProducts != null) {
        const formatted = formatNumberID(repData.totalProducts);
        summaryStats.push({
          key: 'products',
          label: 'Produk',
          inlineLabel: '',
          value: `${formatted} Produk`,
          toneClass:
            'border-slate-200 bg-slate-50 text-slate-900 sm:border-transparent sm:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100',
          labelClass: 'text-slate-500 dark:text-slate-400',
        });
      }
      if (repData.totalAssets != null) {
        summaryStats.push({
          key: 'assets',
          label: 'Total Aset',
          inlineLabel: 'Aset: ',
          value: formatRupiah(repData.totalAssets),
          toneClass:
            'border-emerald-200/80 bg-emerald-50 text-emerald-800 sm:border-transparent dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
          labelClass: 'text-emerald-700/80 dark:text-emerald-400',
        });
      }
      if (repData.totalSales != null) {
        summaryStats.push({
          key: 'sales',
          label: 'Penjualan',
          inlineLabel: 'Penjualan: ',
          value: formatRupiah(repData.totalSales),
          toneClass:
            'border-cyan-200/80 bg-cyan-50 text-cyan-900 sm:border-transparent dark:border-cyan-900/60 dark:bg-cyan-950/40 dark:text-cyan-300',
          labelClass: 'text-cyan-700/80 dark:text-cyan-400',
        });
      }
      if (repData.totalPurchase != null) {
        summaryStats.push({
          key: 'purchase',
          label: 'Pembelian',
          inlineLabel: 'Pembelian: ',
          value: formatRupiah(repData.totalPurchase),
          toneClass:
            'border-indigo-200/80 bg-indigo-50 text-indigo-900 sm:border-transparent dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300',
          labelClass: 'text-indigo-700/80 dark:text-indigo-400',
        });
      }
      if (repData.totalLoss != null) {
        summaryStats.push({
          key: 'loss',
          label: 'Kerugian',
          inlineLabel: 'Kerugian: ',
          value: formatRupiah(repData.totalLoss),
          toneClass:
            'border-rose-200/80 bg-rose-50 text-rose-800 sm:border-transparent dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300',
          labelClass: 'text-rose-700/80 dark:text-rose-400',
        });
      }
    }

    return (
      <div className="min-w-0 max-w-full space-y-3 sm:space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            <select
              value={repType}
              onChange={(e) => {
                setRepType(e.target.value);
                setRepPage(1);
              }}
              className="col-span-2 w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-800"
            >
              {reportOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Tanggal awal"
              value={repFrom}
              onChange={(e) => setRepFrom(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:px-3 dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="date"
              aria-label="Tanggal akhir"
              value={repTo}
              onChange={(e) => setRepTo(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:px-3 dark:border-slate-700 dark:bg-slate-800"
            />
            <select
              value={repProduct}
              onChange={(e) => setRepProduct(e.target.value)}
              className="col-span-2 w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Semua Produk</option>
              {(data?.master?.produk || []).map((p) => (
                <option key={String(p.ID)} value={String(p.ID)}>
                  {p.NamaProduk}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-3 flex flex-col gap-3 sm:mt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
            <div className="no-scrollbar flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap sm:gap-2">
              <button
                type="button"
                onClick={() => void downloadServerReport('pdf')}
                className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-3 py-2 text-xs font-bold whitespace-nowrap text-white sm:flex-none sm:px-4"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">PDF</span>
                <span className="hidden sm:inline">Unduh PDF</span>
              </button>
              <button
                type="button"
                onClick={() => void downloadServerReport('xlsx')}
                className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold whitespace-nowrap text-white sm:flex-none sm:px-4"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">Excel</span>
                <span className="hidden sm:inline">Unduh Excel</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    `laporan-${repType}.csv`,
                    headers,
                    rows as Array<Array<unknown>>,
                  )
                }
                className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold whitespace-nowrap sm:flex-none sm:px-4 dark:border-slate-700"
              >
                <FileDown className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">CSV</span>
                <span className="hidden sm:inline">Ekspor CSV</span>
              </button>
            </div>

            {summaryStats.length > 0 && (
              <div className="space-y-1.5 sm:space-y-0">
                <div className="flex items-center justify-between sm:hidden">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Ringkasan Laporan
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSummarySheet(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-700 dark:text-cyan-400"
                  >
                    <Info className="h-3.5 w-3.5" />
                    <span>Lihat Detail</span>
                  </button>
                </div>
                <div className="grid w-full grid-cols-2 gap-2 tabular-nums sm:flex sm:w-auto sm:flex-wrap sm:gap-2">
                  {summaryStats.map((stat, idx) => {
                    const isOrphanLast =
                      summaryStats.length % 2 === 1 && idx === summaryStats.length - 1;
                    return (
                      <button
                        type="button"
                        key={stat.key}
                        onClick={() => setShowSummarySheet(true)}
                        className={`min-w-0 rounded-xl border px-3 py-2 text-left transition active:scale-[0.99] sm:inline-flex sm:cursor-default sm:items-center sm:rounded-lg sm:border-0 sm:px-2.5 sm:py-1 sm:active:scale-100 ${stat.toneClass} ${
                          isOrphanLast ? 'col-span-2 sm:col-span-1' : ''
                        }`}
                      >
                        <div
                          className={`truncate text-[10px] font-semibold uppercase tracking-wide sm:hidden ${stat.labelClass}`}
                        >
                          {stat.label}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-xs font-extrabold sm:mt-0 sm:font-sans sm:text-xs sm:font-semibold">
                          <span className="hidden sm:inline">{stat.inlineLabel}</span>
                          {stat.key === 'products' ? (
                            <>
                              <span className="sm:hidden">
                                {formatNumberID(repData?.totalProducts ?? 0)}
                              </span>
                              <span className="hidden sm:inline">{stat.value}</span>
                            </>
                          ) : (
                            stat.value
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="mt-3 space-y-2 md:hidden">
            {!repLoading && rows.length > 0 && (
              <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-semibold">
                  Baris Data ({formatNumberID(rows.length)})
                </span>
                <span>Ketuk kartu untuk detail</span>
              </div>
            )}
            {repLoading ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Memuat pratinjau laporan...
              </div>
            ) : rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                Tidak ada baris laporan untuk filter ini.
              </div>
            ) : (
              rows.slice(0, 100).map((r, rIdx) => {
                const oldVal = Number(r[2] || 0);
                const newVal = Number(r[3] || 0);
                const trend =
                  !isPriceHistory || !Number.isFinite(oldVal) || !Number.isFinite(newVal)
                    ? ''
                    : newVal > oldVal
                      ? '↗ Naik'
                      : newVal < oldVal
                        ? '↘ Turun'
                        : '→ Tetap';
                // Prioritize currency columns plus early metadata so mobile card stays compact
                const candidateIndexes: number[] = [];
                for (let i = 1; i < r.length; i += 1) {
                  if (currencyCols.has(i)) candidateIndexes.push(i);
                }
                for (let i = 1; i < r.length; i += 1) {
                  if (!candidateIndexes.includes(i)) candidateIndexes.push(i);
                }
                const previewIndexes = candidateIndexes.slice(0, 3).sort((a, b) => a - b);
                const hiddenCount = Math.max(0, r.length - 1 - previewIndexes.length);
                return (
                  <button
                    type="button"
                    key={rIdx}
                    onClick={() => setDetailReportRow({row: r, index: rIdx, trend})}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs transition active:scale-[0.99] active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:active:bg-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-slate-200/80 pb-2 dark:border-slate-700/70">
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-medium text-slate-500">
                          {headers[0] || 'Kolom 1'}
                        </div>
                        <div className="mt-0.5 line-clamp-2 font-semibold text-slate-900 dark:text-white">
                          {currencyCols.has(0) ? formatRupiah(r[0]) : String(r[0] ?? '-')}
                        </div>
                      </div>
                      <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-slate-400" />
                    </div>

                    {previewIndexes.length > 0 && (
                      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                        {previewIndexes.map((cIdx, idx) => {
                          const label = headers[cIdx] || `Kolom ${cIdx + 1}`;
                          const isCurrency = currencyCols.has(cIdx);
                          const valStr = isCurrency ? formatRupiah(r[cIdx]) : String(r[cIdx] ?? '-');
                          const spanFull = previewIndexes.length === 3 && idx === 2;
                          return (
                            <div
                              key={cIdx}
                              className={`min-w-0 ${spanFull ? 'col-span-2 flex items-baseline justify-between gap-2 border-t border-slate-200/60 pt-1.5 dark:border-slate-700/60' : ''}`}
                            >
                              <div className="truncate text-[10px] font-medium text-slate-500">
                                {label}
                              </div>
                              <div
                                className={`truncate ${spanFull ? '' : 'mt-0.5'} ${
                                  isCurrency
                                    ? 'font-mono font-bold text-cyan-700 tabular-nums dark:text-cyan-400'
                                    : 'font-mono text-slate-700 tabular-nums dark:text-slate-200'
                                }`}
                              >
                                {valStr}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {(hiddenCount > 0 || (isPriceHistory && trend)) && (
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/60 pt-1.5 text-[10px] dark:border-slate-700/60">
                        {isPriceHistory && trend ? (
                          <span
                            className={`font-bold ${
                              trend.startsWith('↗')
                                ? 'text-rose-600'
                                : trend.startsWith('↘')
                                  ? 'text-emerald-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            Tren: {trend}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            +{hiddenCount} kolom lainnya
                          </span>
                        )}
                        <span className="font-semibold text-cyan-700 dark:text-cyan-400">
                          Detail →
                        </span>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  {headers.map((h, i) => (
                    <th key={i} className="py-2.5 pr-3 font-semibold">
                      {h}
                    </th>
                  ))}
                  {isPriceHistory && <th className="py-2.5 pr-3 font-semibold">Tren</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {repLoading ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, headers.length + (isPriceHistory ? 1 : 0))}
                      className="py-8 text-center text-slate-500"
                    >
                      Memuat pratinjau laporan...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, headers.length + (isPriceHistory ? 1 : 0))}
                      className="py-8 text-center text-slate-500"
                    >
                      Tidak ada baris laporan untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  rows.slice(0, 100).map((r, rIdx) => {
                    const oldVal = Number(r[2] || 0);
                    const newVal = Number(r[3] || 0);
                    const trend =
                      !isPriceHistory || !Number.isFinite(oldVal) || !Number.isFinite(newVal)
                        ? ''
                        : newVal > oldVal
                          ? '↗ Naik'
                          : newVal < oldVal
                            ? '↘ Turun'
                            : '→ Tetap';
                    return (
                      <tr key={rIdx}>
                        {r.map((cell, cIdx) => (
                          <td key={cIdx} className="py-2.5 pr-3 font-mono tabular-nums">
                            {currencyCols.has(cIdx) ? formatRupiah(cell) : String(cell ?? '-')}
                          </td>
                        ))}
                        {isPriceHistory && (
                          <td
                            className={`py-2.5 pr-3 font-semibold ${
                              trend.startsWith('↗')
                                ? 'text-rose-600'
                                : trend.startsWith('↘')
                                  ? 'text-emerald-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {trend}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Total {formatNumberID(repData?.totalRows ?? rows.length)} baris · Hal. {repPage} /{' '}
              {Math.max(1, Number(repData?.totalPages || 1))}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={repPage <= 1}
                onClick={() => void loadReport(repPage - 1)}
                className="min-h-[38px] flex-1 rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={repPage >= Math.max(1, Number(repData?.totalPages || 1))}
                onClick={() => void loadReport(repPage + 1)}
                className="min-h-[38px] flex-1 rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 sm:min-h-0 sm:flex-none dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        {/* Bottom Sheet: Detail Baris Laporan */}
        <AnimatedDataSheet data={detailReportRow}>
          {(detailReportRow, anim) => (
          <div
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            onClick={() => setDetailReportRow(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detail baris laporan"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[85vh] sm:max-w-lg sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                    {reportOptions.find((o) => o.value === repType)?.label || 'Laporan'} · Baris #
                    {(repPage - 1) * 50 + detailReportRow.index + 1}
                  </div>
                  <h3 className="mt-0.5 text-sm font-bold break-words text-slate-900 sm:text-base dark:text-white">
                    {currencyCols.has(0)
                      ? formatRupiah(detailReportRow.row[0])
                      : String(detailReportRow.row[0] ?? '-')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailReportRow(null)}
                  aria-label="Tutup detail baris laporan"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 text-xs dark:divide-slate-700/70 dark:border-slate-800 dark:bg-slate-800/40">
                  {detailReportRow.row.map((cell, cIdx) => {
                    const label = headers[cIdx] || `Kolom ${cIdx + 1}`;
                    const isCurrency = currencyCols.has(cIdx);
                    const valStr = isCurrency ? formatRupiah(cell) : String(cell ?? '-');
                    return (
                      <div key={cIdx} className="flex items-start justify-between gap-3 px-3 py-2.5">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">{label}</span>
                        <span
                          className={`min-w-0 text-right break-words tabular-nums ${
                            isCurrency
                              ? 'font-mono font-bold text-cyan-700 dark:text-cyan-400'
                              : cIdx === 0
                                ? 'font-semibold text-slate-900 dark:text-white'
                                : 'font-mono text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {valStr}
                        </span>
                      </div>
                    );
                  })}
                  {isPriceHistory && detailReportRow.trend && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <span className="text-slate-500 dark:text-slate-400">Tren Harga</span>
                      <span
                        className={`font-bold ${
                          detailReportRow.trend.startsWith('↗')
                            ? 'text-rose-600'
                            : detailReportRow.trend.startsWith('↘')
                              ? 'text-emerald-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {detailReportRow.trend}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDetailReportRow(null)}
                  className="min-h-[42px] w-full rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0"
                >
                  Tutup Detail
                </button>
              </div>
            </div>
          </div>
          )}
        </AnimatedDataSheet>

        {/* Bottom Sheet: Ringkasan Laporan */}
        <AnimatedSheet open={showSummarySheet}>
          {(anim) => (
          <div
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            onClick={() => setShowSummarySheet(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Ringkasan laporan"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[85vh] sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                    Ringkasan Laporan
                  </div>
                  <h3 className="mt-0.5 text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                    {reportOptions.find((o) => o.value === repType)?.label || 'Pratinjau Laporan'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSummarySheet(false)}
                  aria-label="Tutup ringkasan laporan"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:px-5">
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                  <div>
                    <div className="text-[10px] text-slate-500">Periode</div>
                    <div className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
                      {repFrom || repTo ? `${repFrom || 'Awal'} – ${repTo || 'Kini'}` : 'Semua Tanggal'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Total Baris</div>
                    <div className="mt-0.5 font-mono font-bold text-slate-800 dark:text-slate-100">
                      {formatNumberID(repData?.totalRows ?? rows.length)}
                    </div>
                  </div>
                  <div className="col-span-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                    <div className="text-[10px] text-slate-500">Filter Produk</div>
                    <div className="mt-0.5 font-semibold break-words text-slate-800 dark:text-slate-100">
                      {repProduct
                        ? (data?.master?.produk || []).find((p) => String(p.ID) === repProduct)
                            ?.NamaProduk || repProduct
                        : 'Semua Produk'}
                    </div>
                  </div>
                </div>

                {summaryStats.length > 0 && (
                  <div className="space-y-2">
                    {summaryStats.map((stat) => (
                      <div
                        key={stat.key}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${stat.toneClass}`}
                      >
                        <span className={`text-xs font-semibold ${stat.labelClass}`}>
                          {stat.label}
                        </span>
                        <span className="font-mono text-sm font-extrabold tabular-nums">
                          {stat.value}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSummarySheet(false);
                      void downloadServerReport('pdf');
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-cyan-700 px-2.5 py-2 text-xs font-bold text-white"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSummarySheet(false);
                      void downloadServerReport('xlsx');
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-2 text-xs font-bold text-white"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSummarySheet(false);
                      exportRowsToCsv(
                        `laporan-${repType}.csv`,
                        headers,
                        rows as Array<Array<unknown>>,
                      );
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold dark:border-slate-700"
                  >
                    <FileDown className="h-3.5 w-3.5 shrink-0" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowSummarySheet(false)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:text-slate-200"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
          )}
        </AnimatedSheet>
      </div>
    );
  }

  if (mode === 'profilApotek') {
    const safeLogo = sanitizeImageSrc(profForm.logoData);
    return (
      <>
        <section className="min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 sm:pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Profil &amp; Perizinan Apotek
              </h2>
              <p className="text-xs text-slate-500">
                Kolom bertanda <span className="text-rose-600">*</span> wajib dilengkapi agar transaksi
                dan dokumen resmi dapat diterbitkan.
              </p>
            </div>
            <div className="no-scrollbar flex w-full flex-nowrap gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap">
              {(
                [
                  ['basic', 'Info Dasar', 'Informasi Dasar'],
                  ['license', 'Perizinan', 'Perizinan Apotek'],
                  ['pharmacist', 'Apoteker PJ', 'Apoteker Penanggung Jawab'],
                ] as const
              ).map(([k, shortLbl, fullLbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setProfTab(k)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold whitespace-nowrap sm:px-3.5 sm:py-2 sm:text-xs ${
                    profTab === k
                      ? 'bg-cyan-700 text-white'
                      : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="sm:hidden">{shortLbl}</span>
                  <span className="hidden sm:inline">{fullLbl}</span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-3.5 space-y-3.5 sm:mt-5 sm:space-y-5">
            {profTab === 'basic' && (
              <div className="space-y-3 sm:grid sm:grid-cols-2 sm:gap-4 sm:space-y-0">
                <div className="flex flex-row items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2 sm:gap-4 sm:bg-transparent sm:p-4 dark:border-slate-800 dark:bg-slate-800/40 sm:dark:bg-transparent">
                  <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white sm:h-16 sm:w-28 dark:border-slate-700 dark:bg-slate-800">
                    {safeLogo ? (
                      <img
                        src={safeLogo}
                        alt="Logo Apotek"
                        width={112}
                        height={64}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400 sm:text-[11px]">No Logo</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 sm:w-auto sm:flex-none">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold sm:min-h-0 sm:w-auto sm:bg-transparent dark:border-slate-700 dark:bg-slate-900"
                    >
                      <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                      <span className="sm:hidden">Unggah Logo</span>
                      <span className="hidden sm:inline">Unggah Logo Apotek (Maks 2 MB)</span>
                    </button>
                    <p className="mt-1 truncate text-[10px] text-slate-500 sm:text-[11px]">
                      {profForm.logoName ? `File: ${profForm.logoName}` : 'PNG/JPG/WebP maks. 2 MB'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:col-span-2 sm:grid-cols-2 sm:gap-4 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 dark:border-slate-800 dark:bg-slate-800/30 sm:dark:bg-transparent">
                  {(
                    [
                      ['namaApotek', 'Nama Apotek', true],
                      ['provinsi', 'Provinsi', true],
                      ['kabupaten', 'Kabupaten / Kota', true],
                      ['kecamatan', 'Kecamatan', true],
                      ['kelurahan', 'Kelurahan / Desa', true],
                    ] as const
                  ).map(([key, label, req]) => (
                    <div key={key}>
                      <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                        {label} {req && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        value={String(profForm[key] || '')}
                        onChange={(e) => setProfForm({...profForm, [key]: e.target.value})}
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  ))}

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                      Alamat Lengkap <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={2}
                      value={profForm.alamat || ''}
                      onChange={(e) => setProfForm({...profForm, alamat: e.target.value})}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>
            )}

            {profTab === 'license' && (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-2 sm:gap-4 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 dark:border-slate-800 dark:bg-slate-800/30 sm:dark:bg-transparent">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                    Nomor SIA (Surat Izin Apotek) — Opsional
                  </label>
                  <input
                    value={profForm.nomorSIA || ''}
                    onChange={(e) => setProfForm({...profForm, nomorSIA: e.target.value})}
                    placeholder="Contoh: 503/SIA/2026"
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                    Masa Berlaku SIA — Opsional
                  </label>
                  <input
                    type="date"
                    value={profForm.masaBerlakuSIA || ''}
                    onChange={(e) => setProfForm({...profForm, masaBerlakuSIA: e.target.value})}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            )}

            {profTab === 'pharmacist' && (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-2 sm:gap-4 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 dark:border-slate-800 dark:bg-slate-800/30 sm:dark:bg-transparent">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                    Nama Apoteker Penanggung Jawab <span className="text-rose-600">*</span>
                  </label>
                  <input
                    value={profForm.apotekerNama || ''}
                    onChange={(e) => setProfForm({...profForm, apotekerNama: e.target.value})}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                    Nomor SIPA <span className="text-rose-600">*</span>
                  </label>
                  <input
                    value={profForm.nomorSIPA || ''}
                    onChange={(e) => setProfForm({...profForm, nomorSIPA: e.target.value})}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                    No. HP Apoteker (Opsional)
                  </label>
                  <input
                    value={profForm.apotekerHP || ''}
                    onChange={(e) => setProfForm({...profForm, apotekerHP: e.target.value})}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 sm:text-xs dark:text-slate-300">
                    Email Apoteker (Opsional)
                  </label>
                  <input
                    type="email"
                    value={profForm.apotekerEmail || ''}
                    onChange={(e) => setProfForm({...profForm, apotekerEmail: e.target.value})}
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={profSaving}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0 sm:w-auto"
              >
                <Save className="h-3.5 w-3.5 shrink-0" />
                <span>{profSaving ? 'Menyimpan...' : 'Simpan Profil Apotek'}</span>
              </button>
            </div>
          </form>
        </section>
        {renderConfirmSheet()}
      </>
    );
  }

  if (mode === 'pengaturan') {
    const executeSaveConfig = async () => {
      setCfgSaving(true);
      try {
        await apotekApi.call('saveConfig', {
          taxPercent: String(taxPercent),
          defaultDiscount: String(discPercent),
        });
        showToast('Konfigurasi pajak & diskon tersimpan.');
        await refreshBootstrap();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
      } finally {
        setCfgSaving(false);
      }
    };
    return (
      <>
        <section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Konfigurasi Pajak &amp; Diskon Default
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setConfirmSheet({
                title: 'Konfirmasi Pengaturan Pajak & Diskon',
                message: 'Simpan tarif default berikut untuk transaksi Kasir POS baru?',
                summary: [
                  {label: 'Pajak Default', value: `${taxPercent}%`},
                  {label: 'Diskon Default', value: `${discPercent}%`},
                ],
                confirmLabel: 'Ya, Simpan',
                onConfirm: executeSaveConfig,
              });
            }}
            className="mt-4 space-y-3.5 sm:space-y-4"
          >
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-1 sm:gap-4 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 dark:border-slate-800 dark:bg-slate-800/30 sm:dark:bg-transparent">
              <div>
                <label className="block text-[11px] font-semibold sm:text-xs">
                  Pajak Default (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(Number(e.target.value))}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold sm:text-xs">
                  Diskon Default (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={discPercent}
                  onChange={(e) => setDiscPercent(Number(e.target.value))}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm sm:min-h-0 sm:bg-transparent dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={cfgSaving}
              className="min-h-[42px] w-full rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0 sm:w-auto"
            >
              {cfgSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </form>
        </section>
        {renderConfirmSheet()}
      </>
    );
  }

  if (mode === 'printerStruk') {
    const selectedTransport =
      rcptDraft.preferredTransport === 'usb' || rcptDraft.preferredTransport === 'serial'
        ? rcptDraft.preferredTransport
        : 'bluetooth';
    const anyHardwareSupported =
      printerState.supported.bluetooth ||
      printerState.supported.usb ||
      printerState.supported.serial;

    return (
      <>
      <div className="grid min-w-0 max-w-full grid-cols-1 gap-3.5 sm:gap-6 xl:grid-cols-12">
        <div className="space-y-3.5 sm:space-y-5 xl:col-span-7">
          {/* Koneksi Printer Thermal */}
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Koneksi Printer Thermal (Bluetooth / USB)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Cetak struk penjualan ESC/POS langsung ke printer thermal 58 mm atau 80 mm.
                </p>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold sm:bg-transparent sm:p-0 dark:bg-slate-800/50 sm:dark:bg-transparent">
                {printerState.connected ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="break-words">Terhubung · {printerState.deviceName}</span>
                  </span>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    {rcptDraft.printerName
                      ? `Terakhir: ${rcptDraft.printerName} (Belum aktif)`
                      : 'Belum terhubung'}
                  </span>
                )}
              </div>
            </div>

            <div className="no-scrollbar mt-3.5 flex w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:mt-4 sm:gap-2 dark:bg-slate-800/80">
              {(
                [
                  {id: 'bluetooth', short: 'Bluetooth', label: 'Bluetooth (BLE)', icon: Bluetooth, ok: printerState.supported.bluetooth},
                  {id: 'usb', short: 'USB', label: 'USB (WebUSB)', icon: Usb, ok: printerState.supported.usb},
                  {id: 'serial', short: 'Serial', label: 'USB Serial (COM)', icon: Cable, ok: printerState.supported.serial},
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = selectedTransport === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRcptDraft({...rcptDraft, preferredTransport: tab.id})}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition sm:px-3 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="sm:hidden">{tab.short}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {selectedTransport === 'serial' && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Baud Rate Serial:
                </label>
                <select
                  value={rcptDraft.serialBaudRate || 9600}
                  onChange={(e) =>
                    setRcptDraft({...rcptDraft, serialBaudRate: Number(e.target.value) || 9600})
                  }
                  className="rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {[9600, 19200, 38400, 115200].map((rate) => (
                    <option key={rate} value={rate}>
                      {rate} bps
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-slate-500">
                  Gunakan 9600 bps untuk sebagian besar printer 58 mm / 80 mm atau COM Bluetooth SPP.
                </span>
              </div>
            )}

            {!anyHardwareSupported && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                Browser ini belum mendukung Web Bluetooth, WebUSB, atau Web Serial. Gunakan Chrome atau Edge pada desktop/Android (HTTPS) untuk cetak langsung, atau tetap gunakan fitur Cetak Browser.
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="button"
                disabled={
                  printerState.connecting ||
                  (selectedTransport === 'bluetooth' && !printerState.supported.bluetooth) ||
                  (selectedTransport === 'usb' && !printerState.supported.usb) ||
                  (selectedTransport === 'serial' && !printerState.supported.serial)
                }
                onClick={() => void connectThermalPrinter(selectedTransport)}
                className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-40 sm:min-h-0 sm:w-auto"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>
                  {printerState.connecting
                    ? 'Menghubungkan...'
                    : printerState.connected
                      ? 'Ganti / Hubungkan Ulang'
                      : 'Hubungkan Printer'}
                </span>
              </button>

              {printerState.connected && (
                <div className="flex w-full gap-2 sm:w-auto">
                  <button
                    type="button"
                    disabled={printerState.printing}
                    onClick={() => void testPrintThermal(rcptDraft)}
                    className="inline-flex min-h-[40px] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 disabled:opacity-40 sm:min-h-0 sm:flex-none dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/30"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>{printerState.printing ? 'Mencetak...' : 'Tes Cetak'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmSheet({
                        title: 'Putuskan Koneksi Printer',
                        message: `Putuskan sambungan dari "${printerState.deviceName || 'printer thermal'}"? Anda dapat menghubungkannya kembali kapan saja.`,
                        confirmLabel: 'Ya, Putuskan',
                        danger: true,
                        onConfirm: disconnectThermalPrinter,
                      })
                    }
                    className="inline-flex min-h-[40px] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    <span>Putuskan</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 dark:border-slate-800">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(rcptDraft.autoPrintThermal)}
                  onChange={(e) =>
                    setRcptDraft({...rcptDraft, autoPrintThermal: e.target.checked})
                  }
                />
                <span>Cetak otomatis ke thermal setelah bayar di Kasir</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(rcptDraft.autoCut)}
                  onChange={(e) => setRcptDraft({...rcptDraft, autoCut: e.target.checked})}
                />
                <span>Potong kertas otomatis (Auto-Cut ESC/POS)</span>
              </label>
            </div>
          </section>

          {/* Kustom Header & Footer Apotek */}
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Kustomisasi Header &amp; Footer Apotek
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Sesuaikan identitas kop apotek, informasi izin, serta catatan kaki atau ketentuan retur pada struk.
            </p>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Judul Header Struk (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={rcptDraft.headerTitle}
                    onChange={(e) => setRcptDraft({...rcptDraft, headerTitle: e.target.value})}
                    placeholder={profile.namaApotek || 'Otomatis memakai Nama Apotek'}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Sub-judul / Slogan Apotek
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={rcptDraft.headerSubtitle}
                    onChange={(e) => setRcptDraft({...rcptDraft, headerSubtitle: e.target.value})}
                    placeholder="Contoh: Apotek Berizin Resmi · Buka 07.00–22.00"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Baris Info Tambahan Header (Multi-baris)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={rcptDraft.headerExtraLines}
                  onChange={(e) => setRcptDraft({...rcptDraft, headerExtraLines: e.target.value})}
                  placeholder="Contoh: WhatsApp: 0812-3456-7890&#10;Instagram: @apoteksehat"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(rcptDraft.showLogo)}
                    onChange={(e) => setRcptDraft({...rcptDraft, showLogo: e.target.checked})}
                  />
                  <span>Tampilkan logo apotek (jika profil memiliki logo)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(rcptDraft.showAddress)}
                    onChange={(e) => setRcptDraft({...rcptDraft, showAddress: e.target.checked})}
                  />
                  <span>Tampilkan alamat lengkap apotek</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(rcptDraft.showLicenseInfo)}
                    onChange={(e) =>
                      setRcptDraft({...rcptDraft, showLicenseInfo: e.target.checked})
                    }
                  />
                  <span>Tampilkan No. SIA, SIPA, Apoteker &amp; Telp</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Perataan Header:</span>
                  <select
                    value={rcptDraft.headerAlign}
                    onChange={(e) =>
                      setRcptDraft({
                        ...rcptDraft,
                        headerAlign: e.target.value as 'center' | 'left',
                      })
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="center">Tengah</option>
                    <option value="left">Kiri</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(rcptDraft.showThankYou)}
                    onChange={(e) => setRcptDraft({...rcptDraft, showThankYou: e.target.checked})}
                  />
                  <span>Tampilkan Footer Penutup Struk</span>
                </label>

                {rcptDraft.showThankYou && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Pesan Utama Footer
                      </label>
                      <textarea
                        rows={2}
                        maxLength={200}
                        value={rcptDraft.footerText}
                        onChange={(e) => setRcptDraft({...rcptDraft, footerText: e.target.value})}
                        placeholder="Terima kasih telah berbelanja.&#10;Semoga lekas sehat."
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Catatan Tambahan / Syarat Retur
                      </label>
                      <textarea
                        rows={2}
                        maxLength={240}
                        value={rcptDraft.footerNote}
                        onChange={(e) => setRcptDraft({...rcptDraft, footerNote: e.target.value})}
                        placeholder="Contoh: Retur maksimal 3 hari disertai struk asli & kemasan utuh."
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Ukuran Kertas & Isi Detail Struk */}
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Ukuran Kertas &amp; Elemen Struk
            </h2>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:mt-4 sm:grid-cols-3 sm:gap-4">
              <div>
                <label className="block text-[11px] font-semibold sm:text-xs">Lebar Kertas</label>
                <select
                  value={rcptDraft.receiptWidth}
                  onChange={(e) => {
                    const nextW = e.target.value as '58' | '80';
                    setRcptDraft({
                      ...rcptDraft,
                      receiptWidth: nextW,
                      charsPerLine: nextW === '58' ? 32 : 48,
                    });
                  }}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="58">58 mm (Mini)</option>
                  <option value="80">80 mm (Standar)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold sm:text-xs">Ukuran Huruf</label>
                <select
                  value={rcptDraft.fontSize}
                  onChange={(e) => setRcptDraft({...rcptDraft, fontSize: e.target.value})}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                >
                  {['9', '10', '11', '12', '13'].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} px
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[11px] font-semibold sm:text-xs">
                  Kolom Karakter ESC/POS
                </label>
                <select
                  value={rcptDraft.charsPerLine || (rcptDraft.receiptWidth === '58' ? 32 : 48)}
                  onChange={(e) =>
                    setRcptDraft({...rcptDraft, charsPerLine: Number(e.target.value) || 32})
                  }
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value={32}>32 kolom (58 mm)</option>
                  <option value={42}>42 kolom (80 mm rapat)</option>
                  <option value={48}>48 kolom (80 mm standar)</option>
                </select>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs sm:grid-cols-2 sm:gap-2 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 dark:border-slate-800 dark:bg-slate-800/40 sm:dark:bg-transparent">
              {(
                [
                  ['showReceiptNo', 'Tampilkan nomor struk'],
                  ['showCashier', 'Tampilkan nama kasir / petugas'],
                  ['showPayment', 'Tampilkan metode pembayaran'],
                  ['showTransactionType', 'Tampilkan jenis transaksi & no. resep'],
                  ['showBatchInfo', 'Tampilkan nomor batch & tanggal kadaluarsa'],
                  ['showSubtotal', 'Tampilkan subtotal'],
                  ['showDiscount', 'Tampilkan diskon'],
                  ['showTax', 'Tampilkan pajak'],
                  ['showCashInfo', 'Tampilkan uang diterima & kembalian'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex min-h-[30px] items-center gap-2 sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={Boolean(rcptDraft[key])}
                    onChange={(e) => setRcptDraft({...rcptDraft, [key]: e.target.checked})}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  setConfirmSheet({
                    title: 'Reset Pengaturan Struk',
                    message:
                      'Kembalikan semua kustomisasi header, footer, ukuran kertas, dan elemen struk ke setelan bawaan?',
                    confirmLabel: 'Ya, Reset Default',
                    danger: true,
                    onConfirm: resetReceiptPrefs,
                  })
                }
                className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:w-auto dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Default</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmSheet({
                    title: 'Simpan Pengaturan Struk',
                    message: 'Terapkan pengaturan format struk berikut untuk cetak kasir dan thermal?',
                    summary: [
                      {label: 'Lebar Kertas', value: `${rcptDraft.receiptWidth} mm`},
                      {
                        label: 'Kolom Karakter',
                        value: `${rcptDraft.charsPerLine || (rcptDraft.receiptWidth === '58' ? 32 : 48)} kolom`,
                      },
                      {
                        label: 'Perataan Header',
                        value: rcptDraft.headerAlign === 'left' ? 'Rata Kiri' : 'Rata Tengah',
                      },
                      {
                        label: 'Cetak Otomatis',
                        value: rcptDraft.autoPrintThermal ? 'Aktif' : 'Nonaktif',
                      },
                      {
                        label: 'Auto-Cut ESC/POS',
                        value: rcptDraft.autoCut ? 'Aktif' : 'Nonaktif',
                      },
                    ],
                    confirmLabel: 'Ya, Simpan',
                    onConfirm: () => saveReceiptPrefs(rcptDraft),
                  })
                }
                className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 sm:min-h-0 sm:w-auto"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Pengaturan Struk</span>
              </button>
            </div>
          </section>
        </div>

        {/* Live Receipt Preview */}
        <aside className="xl:col-span-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 xl:sticky xl:top-20 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pratinjau Langsung Struk
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Kertas {rcptDraft.receiptWidth} mm ·{' '}
                  {rcptDraft.charsPerLine || (rcptDraft.receiptWidth === '58' ? 32 : 48)} kolom ·{' '}
                  {rcptDraft.headerAlign === 'left' ? 'Rata Kiri' : 'Rata Tengah'}
                </p>
              </div>
              {printerState.connected && (
                <button
                  type="button"
                  disabled={printerState.printing}
                  onClick={() => void testPrintThermal(rcptDraft)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-cyan-700 hover:bg-cyan-50 disabled:opacity-40 dark:border-cyan-500 dark:text-cyan-300"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Tes Cetak</span>
                </button>
              )}
            </div>

            <div className="mt-3 max-h-[70vh] overflow-y-auto rounded-xl bg-slate-100 p-2.5 sm:mt-4 sm:p-4 dark:bg-slate-950">
              {sampleReceipt ? (
                <Suspense
                  fallback={<div className="skeleton-shimmer min-h-[380px] w-full rounded-xl" />}
                >
                  <ThermalReceiptSheet
                    receipt={sampleReceipt}
                    profile={profile}
                    prefs={rcptDraft}
                    cashierName={user?.nama || user?.username}
                  />
                </Suspense>
              ) : (
                <div className="skeleton-shimmer min-h-[380px] w-full rounded-xl" />
              )}
            </div>
          </section>
        </aside>
      </div>
      {renderConfirmSheet()}
      </>
    );
  }

  // Audit Log + Retensi & Cadangan
  const uniqueUsers = Array.from(
    new Set(auditRows.map((r) => String(r.Username || r.User || r.Email || '')).filter(Boolean)),
  );
  const uniqueActions = Array.from(
    new Set(auditRows.map((r) => String(r.Aksi || r.Action || '')).filter(Boolean)),
  );
  const hasActiveAuditFilters = Boolean(
    auditSearch.trim() ||
      auditUserFilter ||
      auditActionFilter ||
      auditDeviceFilter ||
      auditDateFrom ||
      auditDateTo,
  );
  const handleResetAllAuditFilters = () => {
    setAuditSearch('');
    setAuditUserFilter('');
    setAuditActionFilter('');
    setAuditDeviceFilter('');
    setAuditDateFrom('');
    setAuditDateTo('');
  };
  const handleExportAuditCsv = () => {
    if (filteredAudit.length === 0) {
      showToast('Tidak ada data audit log untuk diekspor.', 'info');
      return;
    }
    exportAuditRowsCsv(filteredAudit, 'riwayat_audit_log');
    showToast(`${filteredAudit.length} baris audit log berhasil diekspor ke CSV.`);
  };
  const handleExportAuditExcel = async () => {
    if (filteredAudit.length === 0) {
      showToast('Tidak ada data audit log untuk diekspor.', 'info');
      return;
    }
    try {
      await exportAuditRowsExcel(filteredAudit, 'riwayat_audit_log');
      showToast(`${filteredAudit.length} baris audit log berhasil diekspor ke Excel.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengekspor Excel.', 'error');
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-3 sm:space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 border-b border-slate-200 pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 dark:border-slate-800">
          <div className="no-scrollbar flex w-full flex-nowrap gap-1.5 overflow-x-auto sm:w-auto sm:gap-2">
            <button
              type="button"
              onClick={() => setAuditTab('logs')}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold whitespace-nowrap sm:px-4 sm:py-2 sm:text-xs ${
                auditTab === 'logs'
                  ? 'bg-cyan-700 text-white'
                  : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Aktivitas Log ({filteredAudit.length})
            </button>
            {canAuditRetention && (
              <button
                type="button"
                onClick={() => setAuditTab('retention')}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold whitespace-nowrap sm:px-4 sm:py-2 sm:text-xs ${
                  auditTab === 'retention'
                    ? 'bg-cyan-700 text-white'
                    : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Retensi &amp; Cadangan
                <span className="hidden sm:inline"> Audit</span>
              </button>
            )}
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={() =>
                setConfirmSheet({
                  title: 'Rekonsiliasi Integritas Transaksi',
                  message:
                    'Jalankan pemeriksaan dan rekonsiliasi integritas transaksi pada database saat ini?',
                  confirmLabel: 'Ya, Jalankan',
                  onConfirm: async () => {
                    try {
                      await apotekApi.call('reconcileTransactionIntegrity');
                      showToast('Rekonsiliasi integritas transaksi berhasil dijalankan.');
                      void loadAuditAll();
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : 'Gagal menjalankan rekonsiliasi.',
                        'error',
                      );
                    }
                  },
                })
              }
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-700 px-3 py-1.5 text-xs font-semibold text-cyan-700 sm:min-h-0 sm:w-auto dark:border-cyan-500 dark:text-cyan-400"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Rekonsiliasi Integritas</span>
            </button>
          )}
        </div>

        {auditTab === 'logs' || !canAuditRetention ? (
          <>
            <div className="mt-3 flex flex-nowrap items-center gap-2 sm:mt-4">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Cari pengguna, aksi, perangkat..."
                className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:min-h-[34px] sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
              <AuditExportButtons
                disabled={filteredAudit.length === 0}
                onExportCsv={handleExportAuditCsv}
                onExportExcel={() => void handleExportAuditExcel()}
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5">
              <select
                value={auditUserFilter}
                onChange={(e) => setAuditUserFilter(e.target.value)}
                aria-label="Filter pengguna audit log"
                className="min-h-[38px] w-full min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Pengguna</option>
                {uniqueUsers.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                aria-label="Filter aksi audit log"
                className="min-h-[38px] w-full min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Aksi</option>
                {uniqueActions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <select
                value={auditDeviceFilter}
                onChange={(e) => setAuditDeviceFilter(e.target.value)}
                aria-label="Filter perangkat audit log"
                className="col-span-2 min-h-[38px] w-full min-w-0 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:col-span-1 sm:min-h-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Perangkat</option>
                <optgroup label="Tipe Perangkat">
                  <option value="TYPE:Desktop">Desktop</option>
                  <option value="TYPE:Mobile">Mobile</option>
                  <option value="TYPE:Tablet">Tablet</option>
                  <option value="NONE">Tanpa Info Perangkat</option>
                </optgroup>
                {uniqueAuditDevices.length > 0 && (
                  <optgroup label="Nama Perangkat / Terminal">
                    {uniqueAuditDevices.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <AuditDateRangeBar
              dateFrom={auditDateFrom}
              dateTo={auditDateTo}
              onChangeFrom={setAuditDateFrom}
              onChangeTo={setAuditDateTo}
              onReset={() => {
                setAuditDateFrom('');
                setAuditDateTo('');
              }}
              hasActiveFilters={hasActiveAuditFilters}
              onResetAll={handleResetAllAuditFilters}
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
              <MonitorSmartphone className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
              <span className="font-semibold text-slate-700 dark:text-slate-200">Perangkat ini:</span>
              <span className="break-words">
                {currentDeviceInfo.deviceType} · {currentDeviceInfo.os} · {currentDeviceInfo.browser} ·{' '}
                {currentDeviceInfo.displayMode}
              </span>
              <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-800 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-cyan-300 dark:ring-slate-700">
                {currentDeviceInfo.terminalId}
              </span>
            </div>
            <div className="mt-3 space-y-2 md:hidden">
              {!auditLoading && filteredAudit.length > 0 && (
                <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">
                    Aktivitas ({formatNumberID(filteredAudit.length)})
                  </span>
                  <span>Ketuk kartu untuk detail</span>
                </div>
              )}
              {auditLoading ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                  Memuat audit log...
                </div>
              ) : filteredAudit.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                  Tidak ada log aktivitas ditemukan.
                </div>
              ) : (
                filteredAudit.slice(0, 120).map((row, idx) => {
                  const device = extractDeviceFromAuditRow(row);
                  const ip = extractIpFromAuditRow(row);
                  return (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => setDetailAuditLog(row)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs transition active:scale-[0.99] active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:active:bg-slate-800"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-bold break-words text-slate-900 dark:text-white">
                              {String(row.Username || row.User || row.Email || '-')}
                            </span>
                            <span className="rounded-md bg-cyan-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300">
                              {String(row.Aksi || row.Action || '-')}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[10px] text-slate-500">
                            <span className="font-mono">
                              {String(row.Timestamp || row.Waktu || '-')}
                            </span>
                            <span>·</span>
                            <span className="font-mono">{String(row.Modul || '-')}</span>
                          </div>
                        </div>
                        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed break-words text-slate-600 dark:text-slate-300">
                        {String(row.Detail || row.Keterangan || '-')}
                      </p>
                      {(device || ip) && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {device && <AuditDeviceBadge device={device} compact />}
                          {ip && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-700/80 dark:text-slate-200">
                              <Globe className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-300" />
                              {ip}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Waktu</th>
                    <th className="py-2.5 pr-3 font-semibold">Pengguna</th>
                    <th className="py-2.5 pr-3 font-semibold">Aksi</th>
                    <th className="py-2.5 pr-3 font-semibold">Modul</th>
                    <th className="py-2.5 pr-3 font-semibold">Perangkat</th>
                    <th className="py-2.5 pr-3 font-semibold whitespace-nowrap">Alamat IP</th>
                    <th className="py-2.5 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLoading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        Memuat audit log...
                      </td>
                    </tr>
                  ) : filteredAudit.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        Tidak ada log aktivitas ditemukan.
                      </td>
                    </tr>
                  ) : (
                    filteredAudit.slice(0, 120).map((row, idx) => {
                      const device = extractDeviceFromAuditRow(row);
                      const ip = extractIpFromAuditRow(row);
                      return (
                        <tr key={idx}>
                          <td className="py-2.5 pr-3 font-mono text-[11px]">
                            {String(row.Timestamp || row.Waktu || '-')}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold">
                            {String(row.Username || row.User || row.Email || '-')}
                          </td>
                          <td className="py-2.5 pr-3 font-mono">
                            {String(row.Aksi || row.Action || '-')}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-slate-500">
                            {String(row.Modul || '-')}
                          </td>
                          <td className="py-2.5 pr-3 text-[11px] text-slate-600 dark:text-slate-300">
                            {device ? (
                              <AuditDeviceBadge device={device} />
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {ip || <span className="text-slate-400">—</span>}
                          </td>
                          <td className="py-2.5 text-slate-600 dark:text-slate-400">
                            {String(row.Detail || row.Keterangan || '-')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="mt-4 space-y-4 sm:space-y-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              <div className="min-w-0 rounded-xl bg-slate-50 p-3 text-xs sm:p-3.5 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Total Log Aktif</div>
                <div className="mt-1 font-mono text-base font-extrabold tabular-nums">
                  {formatNumberID(retentionInfo?.activeCount ?? auditRows.length)}
                </div>
              </div>
              <div className="min-w-0 rounded-xl bg-slate-50 p-3 text-xs sm:p-3.5 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Kedaluwarsa (&lt;3h)</div>
                <div className="mt-1 font-mono text-base font-extrabold text-amber-600 tabular-nums">
                  {formatNumberID(retentionInfo?.warningCount ?? 0)}
                </div>
              </div>
              <div className="min-w-0 rounded-xl bg-slate-50 p-3 text-xs sm:p-3.5 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Retensi Terakhir</div>
                <div className="mt-1 font-mono text-[11px] font-semibold break-words sm:text-xs">
                  {retentionInfo?.lastRun || '-'}
                </div>
              </div>
              <div className="min-w-0 rounded-xl bg-slate-50 p-3 text-xs sm:p-3.5 dark:bg-slate-800/60">
                <div className="text-[11px] text-slate-500">Backup Terakhir</div>
                <div className="mt-1 font-mono text-[11px] font-semibold break-words sm:truncate sm:text-xs">
                  {retentionInfo?.lastBackup || '-'}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 sm:flex sm:flex-wrap sm:items-end sm:gap-3 sm:space-y-0 sm:p-4 dark:border-slate-800">
              <div className="flex items-end gap-2 sm:contents">
                <div className="min-w-0 flex-1 sm:flex-none">
                  <label className="block text-xs font-semibold">Masa Simpan Log</label>
                  <select
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:w-auto dark:border-slate-700 dark:bg-slate-800"
                  >
                    {[30, 60, 90, 180, 365].map((d) => (
                      <option key={d} value={d}>
                        {d} Hari
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={retentionBusy}
                  onClick={async () => {
                    setRetentionBusy(true);
                    try {
                      await apotekApi.call('saveAuditLogRetentionSettings', retentionDays);
                      showToast('Pengaturan retensi audit log disimpan.');
                      void loadAuditAll();
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : 'Gagal menyimpan retensi.',
                        'error',
                      );
                    } finally {
                      setRetentionBusy(false);
                    }
                  }}
                  className="min-h-[38px] shrink-0 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold whitespace-nowrap text-white sm:min-h-0"
                >
                  Simpan Retensi
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:contents">
                <button
                  type="button"
                  disabled={retentionBusy}
                  onClick={async () => {
                    setRetentionBusy(true);
                    try {
                      await apotekApi.call('createAuditLogBackup');
                      showToast('Cadangan Audit Log baru dibuat di Google Drive.');
                      void loadAuditAll();
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : 'Gagal membuat cadangan audit.',
                        'error',
                      );
                    } finally {
                      setRetentionBusy(false);
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold sm:min-h-0 sm:px-3.5 dark:border-slate-700"
                >
                  <Archive className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">Buat Backup</span>
                  <span className="hidden sm:inline">Buat Cadangan Sekarang</span>
                </button>
                <button
                  type="button"
                  disabled={retentionBusy}
                  onClick={async () => {
                    setRetentionBusy(true);
                    try {
                      await apotekApi.call('processAuditLogRetentionNow');
                      showToast('Pembersihan & pengarsipan log kedaluwarsa selesai.');
                      void loadAuditAll();
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : 'Gagal menjalankan retensi.',
                        'error',
                      );
                    } finally {
                      setRetentionBusy(false);
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold sm:min-h-0 sm:px-3.5 dark:border-slate-700"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  <span>Jalankan Retensi</span>
                </button>
                <input
                  ref={restoreAuditRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleRestoreAuditFile(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={retentionBusy}
                  onClick={() => restoreAuditRef.current?.click()}
                  className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold sm:col-span-1 sm:min-h-0 dark:border-slate-700"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>Pulihkan JSON</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 md:hidden">
              {backupFiles.length > 0 && (
                <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">File Cadangan ({backupFiles.length})</span>
                  <span>Ketuk kartu untuk aksi</span>
                </div>
              )}
              {backupFiles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500 dark:border-slate-700">
                  Belum ada file cadangan Audit Log di Google Drive.
                </div>
              ) : (
                backupFiles.map((bf) => (
                  <button
                    type="button"
                    key={bf.id}
                    onClick={() => setDetailAuditBackup(bf)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs transition active:scale-[0.99] active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:active:bg-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 font-mono text-[11px] font-semibold break-all text-slate-900 dark:text-white">
                          {bf.name}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-slate-500">
                          <span>{bf.created || '-'}</span>
                          <span>·</span>
                          <span className="font-mono">{bf.size || '-'}</span>
                          {bf.type && (
                            <>
                              <span>·</span>
                              <span>{bf.type}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Nama File Cadangan</th>
                    <th className="py-2 pr-3 font-semibold">Dibuat</th>
                    <th className="py-2 pr-3 font-semibold">Ukuran</th>
                    <th className="py-2 pr-3 font-semibold">Jenis</th>
                    <th className="py-2 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {backupFiles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        Belum ada file cadangan Audit Log di Google Drive.
                      </td>
                    </tr>
                  ) : (
                    backupFiles.map((bf) => (
                      <tr key={bf.id}>
                        <td className="py-2 pr-3 font-mono">{bf.name}</td>
                        <td className="py-2 pr-3">{bf.created || '-'}</td>
                        <td className="py-2 pr-3 font-mono">{bf.size || '-'}</td>
                        <td className="py-2 pr-3">{bf.type || '-'}</td>
                        <td className="py-2 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDownloadAuditBackup(bf)}
                              title="Unduh JSON"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAuditBackup(bf)}
                              title="Hapus ke Sampah Drive"
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 dark:border-rose-900"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Bottom Sheet: Detail Log Aktivitas */}
      <AnimatedDataSheet data={detailAuditLog}>
        {(detailAuditLog, anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          onClick={() => setDetailAuditLog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detail aktivitas audit log"
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[85vh] sm:max-w-lg sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                  Detail Audit Log · {String(detailAuditLog.Modul || 'Sistem')}
                </div>
                <h3 className="mt-0.5 text-sm font-bold break-words text-slate-900 sm:text-base dark:text-white">
                  {String(detailAuditLog.Aksi || detailAuditLog.Action || '-')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailAuditLog(null)}
                aria-label="Tutup detail audit log"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-xs sm:px-5">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-500">Pengguna</div>
                  <div className="mt-0.5 font-semibold break-words text-slate-900 dark:text-white">
                    {String(
                      detailAuditLog.Username ||
                        detailAuditLog.User ||
                        detailAuditLog.Email ||
                        '-',
                    )}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-500">Modul</div>
                  <div className="mt-0.5 font-mono font-semibold break-words text-slate-900 dark:text-white">
                    {String(detailAuditLog.Modul || '-')}
                  </div>
                </div>
                <div className="col-span-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                  <div className="text-[10px] text-slate-500">Waktu</div>
                  <div className="mt-0.5 font-mono text-slate-800 dark:text-slate-100">
                    {String(detailAuditLog.Timestamp || detailAuditLog.Waktu || '-')}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Detail / Keterangan
                </div>
                <p className="mt-1 leading-relaxed break-words whitespace-pre-wrap text-slate-800 dark:text-slate-100">
                  {String(detailAuditLog.Detail || detailAuditLog.Keterangan || '-')}
                </p>
              </div>

              {(() => {
                const parsedDevice = extractDeviceFromAuditRow(detailAuditLog);
                const parsedIp = extractIpFromAuditRow(detailAuditLog);
                if (!parsedDevice && !parsedIp) return null;
                return (
                  <div className="rounded-xl border border-cyan-200/80 bg-cyan-50/50 p-3 dark:border-cyan-900/60 dark:bg-cyan-950/30">
                    {parsedDevice && (
                      <>
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-800 dark:text-cyan-300">
                          <MonitorSmartphone className="h-3.5 w-3.5 shrink-0" />
                          <span>Perangkat &amp; ID Terminal</span>
                        </div>
                        <div className="mt-1.5">
                          <AuditDeviceBadge device={parsedDevice} />
                        </div>
                      </>
                    )}
                    {parsedIp && (
                      <div
                        className={`flex items-center justify-between gap-2 ${
                          parsedDevice
                            ? 'mt-2.5 border-t border-cyan-200/70 pt-2 dark:border-cyan-800/60'
                            : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-800 dark:text-cyan-300">
                          <Globe className="h-3.5 w-3.5 shrink-0" />
                          <span>Alamat IP Sesi</span>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                          {parsedIp}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {(() => {
                const skip = new Set([
                  'Username',
                  'User',
                  'Email',
                  'Aksi',
                  'Action',
                  'Modul',
                  'Timestamp',
                  'Waktu',
                  'Detail',
                  'Keterangan',
                  'Perangkat',
                  'NamaPerangkat',
                  'Device',
                  'device',
                  'DeviceName',
                  'DeviceInfo',
                  'deviceInfo',
                  'TerminalID',
                  'TerminalId',
                  'terminalId',
                  'AlamatIP',
                  'alamatIp',
                  'SessionIP',
                  'IpAddress',
                  'ipAddress',
                  'IP',
                  'ip',
                ]);
                const extras = Object.entries(detailAuditLog).filter(
                  ([k, v]) => !skip.has(k) && v !== '' && v != null,
                );
                if (extras.length === 0) return null;
                return (
                  <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:divide-slate-700/70 dark:border-slate-800 dark:bg-slate-800/40">
                    {extras.map(([k, v]) => (
                      <div key={k} className="flex items-start justify-between gap-3 px-3 py-2">
                        <span className="shrink-0 text-slate-500">{k}</span>
                        <span className="min-w-0 text-right font-mono break-all text-slate-800 dark:text-slate-100">
                          {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            <div className="border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDetailAuditLog(null)}
                className="min-h-[42px] w-full rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 sm:min-h-0"
              >
                Tutup Detail
              </button>
            </div>
          </div>
        </div>
        )}
      </AnimatedDataSheet>

      {/* Bottom Sheet: Detail & Aksi File Cadangan Audit Log */}
      <AnimatedDataSheet data={detailAuditBackup}>
        {(detailAuditBackup, anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          onClick={() => setDetailAuditBackup(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detail file cadangan audit log"
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3 pb-3 sm:px-5 sm:pt-4 dark:border-slate-800">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                  File Cadangan Audit Log
                </div>
                <h3 className="mt-0.5 font-mono text-xs font-bold break-all text-slate-900 sm:text-sm dark:text-white">
                  {detailAuditBackup.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailAuditBackup(null)}
                aria-label="Tutup detail cadangan"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto px-4 py-3 text-xs sm:px-5">
              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:divide-slate-700/70 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-slate-500">Dibuat</span>
                  <span className="font-semibold">{detailAuditBackup.created || '-'}</span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-slate-500">Ukuran</span>
                  <span className="font-mono font-semibold">{detailAuditBackup.size || '-'}</span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-slate-500">Jenis</span>
                  <span className="font-semibold">{detailAuditBackup.type || '-'}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const f = detailAuditBackup;
                    setDetailAuditBackup(null);
                    void handleDownloadAuditBackup(f);
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-3 py-2 text-xs font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const f = detailAuditBackup;
                    setDetailAuditBackup(null);
                    void handleDeleteAuditBackup(f);
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus Drive</span>
                </button>
              </div>
            </div>

            <div className="border-t border-slate-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDetailAuditBackup(null)}
                className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 sm:min-h-0 dark:border-slate-700 dark:text-slate-200"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
        )}
      </AnimatedDataSheet>

      {renderConfirmSheet()}
    </div>
  );
};
