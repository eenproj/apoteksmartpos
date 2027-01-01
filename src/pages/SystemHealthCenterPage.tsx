import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  Archive,
  ChevronDown,
  ChevronRight,
  Database,
  FileCheck,
  HeartPulse,
  Info,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {AnimatedDataSheet} from '../components/AnimatedSheet';

const PwaSyncAndLogsPanel = lazy(() =>
  import('../components/PwaSyncAndLogsPanel').then((m) => ({default: m.PwaSyncAndLogsPanel})),
);
const WebVitalsPanel = lazy(() =>
  import('../components/WebVitalsPanel').then((m) => ({default: m.WebVitalsPanel})),
);
import {apotekApi} from '../services/apotekApi';
import type {
  AppPageId,
  SystemHealthCheckItem,
  SystemHealthHistoryItem,
  SystemHealthReport,
  TenantRecord,
} from '../types/apotek';

interface SystemHealthCenterPageProps {
  mode:
    | 'systemHealthDashboard'
    | 'systemHealth'
    | 'dataIntegrity'
    | 'pwaOfflineSync'
    | 'realtimeLogs'
    | 'dataArchiving';
}

type IntegrityTab = 'scan' | 'diagnosis' | 'stockReconciliation' | 'recovery' | 'prevention';
type DiagnosisSubTab = 'analysis' | 'controlledRepair' | 'monitoring';
type StockReconSubTab = 'stockCore' | 'stockTransactions' | 'stockOrphans' | 'stockRecoveryPreview' | 'stockSafety';
type RecoverySubTab = 'backupStatus' | 'backupNow' | 'backupValidate' | 'backupDryRun' | 'pitr';
type PreventionSubTab = 'spreadsheetHealth' | 'stressTest' | 'failureInjection' | 'postTxReport' | 'recoveryAudit';

type KpiKey = 'system' | 'integrity' | 'stock' | 'performance' | 'capacity';

interface RepairRowInput {
  id: string;
  sheet: 'BATCH' | 'KARTU_STOK';
  row: string;
  field: 'Qty' | 'QtyMasuk' | 'QtyKeluar';
  before: string;
  after: string;
  evidence: string;
}

interface ArchiveSourceItem {
  source: string;
  archive: string;
  activeRows: number;
  archivedRows: number;
}

interface ArchiveStatusPayload {
  enabled: boolean;
  retentionDays: number;
  scheduled?: boolean;
  lastRun?: string;
  lastResult?: string;
  sources?: ArchiveSourceItem[];
}

interface EngineTenantResult {
  tenantCode: string;
  tenantName?: string;
  data?: Record<string, unknown> | null;
  error?: string;
  summary?: string;
}

const ARCHIVE_RETENTION_OPTIONS = [
  {days: 180, label: '6 Bulan (180 hari)'},
  {days: 365, label: '1 Tahun (365 hari)'},
  {days: 730, label: '2 Tahun (730 hari)'},
  {days: 1095, label: '3 Tahun (1095 hari)'},
  {days: 1460, label: '4 Tahun (1460 hari)'},
  {days: 1825, label: '5 Tahun (1825 hari)'},
  {days: 2555, label: '7 Tahun (2555 hari)'},
  {days: 3650, label: '10 Tahun (3650 hari)'},
];

function statusBadgeClass(status?: string): string {
  const st = String(status || 'WARNING').toUpperCase();
  if (st === 'PASS' || st === 'COMMITTED' || st === 'APPLIED' || st === 'ROLLED_BACK') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
  if (st === 'FAIL' || st === 'BLOCKED' || st === 'FAILED' || st === 'RECOVERY_REQUIRED') {
    return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
}

function scoreChecks(checks: SystemHealthCheckItem[]) {
  const pass = checks.filter((c) => String(c.status || '').toUpperCase() === 'PASS').length;
  const warn = checks.filter((c) => String(c.status || '').toUpperCase() === 'WARNING').length;
  const fail = checks.filter((c) => String(c.status || '').toUpperCase() === 'FAIL').length;
  const score = checks.length ? Math.round(((pass + warn * 0.5) / checks.length) * 100) : null;
  const label =
    score == null
      ? 'Belum ada data'
      : score >= 90
        ? 'Sangat Baik'
        : score >= 75
          ? 'Perlu Perhatian'
          : 'Bermasalah';
  return {score, total: checks.length, pass, warn, fail, label};
}

function formatDateTime(val?: string | number | null): string {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('id-ID');
}

function makeEmptyRepairRow(): RepairRowInput {
  return {
    id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    sheet: 'BATCH',
    row: '',
    field: 'Qty',
    before: '',
    after: '',
    evidence: '',
  };
}

const ObjectDetailsView: React.FC<{data: unknown}> = ({data}) => {
  if (!data || typeof data !== 'object') {
    return <div className="text-xs text-slate-600 dark:text-slate-300">{String(data ?? '-')}</div>;
  }
  const entries = Object.entries(data as Record<string, unknown>).filter(
    ([k]) => k !== 'diagnosticOnly' && k !== 'note',
  );
  if (entries.length === 0) {
    return <div className="text-xs text-slate-400">Tidak ada rincian tambahan.</div>;
  }

  return (
    <div className="space-y-3 text-xs">
      {entries.map(([key, val]) => {
        if (Array.isArray(val)) {
          if (val.length === 0) {
            return (
              <div key={key} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
                <span className="font-semibold">{key}</span>:{' '}
                <span className="text-slate-400">0 baris</span>
              </div>
            );
          }
          const isObjArray = typeof val[0] === 'object' && val[0] !== null;
          const cols = isObjArray
            ? Array.from(
                new Set(
                  val.flatMap((row) =>
                    row && typeof row === 'object' ? Object.keys(row as Record<string, unknown>) : [],
                  ),
                ),
              ).slice(0, 10)
            : ['Nilai'];
          return (
            <div key={key} className="space-y-1.5">
              <div className="font-bold text-slate-700 dark:text-slate-200">
                {key} ({val.length} baris)
              </div>
              {/* Mobile Cards */}
              <div className="space-y-2 md:hidden">
                {val.slice(0, 100).map((row, idx) => {
                  if (!isObjArray) {
                    return (
                      <div
                        key={`m-row-${idx}`}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] break-words text-slate-800 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
                      >
                        {row === null || row === undefined || row === '' ? '—' : String(row)}
                      </div>
                    );
                  }
                  const rec = row as Record<string, unknown>;
                  const [firstCol, ...restCols] = cols;
                  const firstVal = rec?.[firstCol];
                  return (
                    <div
                      key={`m-row-${idx}`}
                      className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900/60"
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          {firstCol}
                        </span>
                        <span className="text-right font-mono text-[11px] font-bold break-words text-slate-900 dark:text-white">
                          {firstVal === null || firstVal === undefined || firstVal === ''
                            ? '—'
                            : typeof firstVal === 'object'
                              ? JSON.stringify(firstVal)
                              : String(firstVal)}
                        </span>
                      </div>
                      {restCols.length > 0 && (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                          {restCols.map((c) => {
                            const cell = rec?.[c];
                            return (
                              <div key={c} className="min-w-0">
                                <div className="truncate text-[10px] text-slate-400">{c}</div>
                                <div className="break-words text-[11px] font-medium text-slate-700 dark:text-slate-200">
                                  {cell === null || cell === undefined || cell === ''
                                    ? '—'
                                    : typeof cell === 'object'
                                      ? JSON.stringify(cell)
                                      : String(cell)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto rounded-lg border border-slate-200 md:block dark:border-slate-700">
                <table className="w-full min-w-[480px] text-left text-[11px]">
                  <thead className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      {cols.map((c) => (
                        <th key={c} className="px-2.5 py-1.5 font-semibold">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {val.slice(0, 100).map((row, idx) => (
                      <tr key={idx}>
                        {cols.map((c) => {
                          const cell = isObjArray
                            ? (row as Record<string, unknown>)?.[c]
                            : row;
                          return (
                            <td key={c} className="px-2.5 py-1.5 align-top">
                              {cell === null || cell === undefined || cell === ''
                                ? '—'
                                : typeof cell === 'object'
                                  ? JSON.stringify(cell)
                                  : String(cell)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        if (val && typeof val === 'object') {
          return (
            <div key={key} className="space-y-1.5">
              <div className="font-bold text-slate-700 dark:text-slate-200">{key}</div>
              <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-2 dark:border-slate-700 dark:bg-slate-800/50">
                {Object.entries(val as Record<string, unknown>).map(([sk, sv]) => (
                  <div key={sk} className="flex items-start justify-between gap-2 border-b border-slate-200/60 pb-1 last:border-0 dark:border-slate-700/60">
                    <span className="shrink-0 text-slate-500">{sk}</span>
                    <span className="min-w-0 break-words text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {typeof sv === 'object' ? JSON.stringify(sv) : String(sv ?? '—')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return (
          <div
            key={key}
            className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 px-3 py-1.5 dark:border-slate-700"
          >
            <span className="shrink-0 font-semibold text-slate-600 dark:text-slate-300">{key}</span>
            <span className="min-w-0 break-words text-right font-mono font-semibold text-slate-900 dark:text-white">
              {String(val)}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const SystemHealthCenterPage: React.FC<SystemHealthCenterPageProps> = ({mode}) => {
  const {user, hasFeature, setActivePage, showToast, askConfirm} = useApotek();
  const isAdmin = String(user?.role || '').toUpperCase() === 'ADMIN';
  const isOwner = isAdmin && Boolean(user?.isLicenseOwner);
  const ownTenantCode = String(user?.tenantCode || '').trim().toUpperCase();
  const ownTenantName = String(user?.tenantName || ownTenantCode || 'Toko Aktif').trim();

  const hasModeAccess = isOwner || hasFeature(mode);
  const canRunFullDashboardScan = isOwner || hasFeature('systemHealthRunFullScan');
  const canViewHealthHistory = isOwner || hasFeature('systemHealthHistory');
  const canIeScan = isOwner || hasFeature('dataIntegrityScan');
  const canIeDiagnosis = isOwner || hasFeature('dataIntegrityDiagnosis');
  const canIeStockRecon = isOwner || hasFeature('dataIntegrityStockRecon');
  const canIeRecovery = isOwner || hasFeature('dataIntegrityRecovery');
  const canIePrevention = isOwner || hasFeature('dataIntegrityPrevention');
  const canArchiveSettings = isOwner || hasFeature('dataArchivingSettings');
  const canArchiveExecute = isOwner || hasFeature('dataArchivingExecute');

  // Common Owner Tenant List
  const [tenants, setTenants] = useState<TenantRecord[]>(() =>
    ownTenantCode ? [{code: ownTenantCode, name: ownTenantName, status: 'AKTIF'}] : [],
  );
  const [tenantSearch, setTenantSearch] = useState('');
  const [selectAllTenants, setSelectAllTenants] = useState(isOwner);
  const [selectedCodes, setSelectedCodes] = useState<string[]>(() =>
    !isOwner && ownTenantCode ? [ownTenantCode] : [],
  );

  // Shared Dashboard Snapshot State
  const [dashLoading, setDashLoading] = useState(false);
  const [dashRunning, setDashRunning] = useState(false);
  const [dashHealth, setDashHealth] = useState<SystemHealthReport | null>(null);
  const [dashIntegrity, setDashIntegrity] = useState<SystemHealthReport | null>(null);
  const [dashSavedAt, setDashSavedAt] = useState<string>('');
  const [healthHistory, setHealthHistory] = useState<SystemHealthHistoryItem[]>([]);
  const [checkPage, setCheckPage] = useState(0);
  const [findingPage, setFindingPage] = useState(0);
  const [kpiModalKey, setKpiModalKey] = useState<KpiKey | null>(null);
  const [kpiTenantFilter, setKpiTenantFilter] = useState('');
  const [kpiSelectedTenant, setKpiSelectedTenant] = useState('');
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [tenantModalFilter, setTenantModalFilter] = useState('');
  const [tenantModalSelected, setTenantModalSelected] = useState('');

  // System Health Monitor Mode State
  const [shRunning, setShRunning] = useState(false);
  const [shReport, setShReport] = useState<SystemHealthReport | null>(null);
  const [expandedShTenants, setExpandedShTenants] = useState<Record<string, boolean>>({});
  const [expandedShChecks, setExpandedShChecks] = useState<Record<string, boolean>>({});
  const [shHistPage, setShHistPage] = useState(0);
  const [shHistPageSize, setShHistPageSize] = useState(10);

  // Data Integrity Engine State
  const [ieTab, setIeTab] = useState<IntegrityTab>('scan');
  const [ieBusy, setIeBusy] = useState(false);
  const [scanReport, setScanReport] = useState<SystemHealthReport | null>(null);
  const [expandedScanCheck, setExpandedScanCheck] = useState<Record<string, boolean>>({});

  // Diagnosis & Repair
  const [diagSubTab, setDiagSubTab] = useState<DiagnosisSubTab>('analysis');
  const [diagResults, setDiagResults] = useState<{action: string; results: EngineTenantResult[]} | null>(null);
  const [repairReason, setRepairReason] = useState('');
  const [repairRows, setRepairRows] = useState<RepairRowInput[]>([makeEmptyRepairRow()]);
  const [dryRunResult, setDryRunResult] = useState<Record<string, unknown> | null>(null);
  const [repairPlan, setRepairPlan] = useState<Record<string, unknown> | null>(null);
  const [repairConfirmText, setRepairConfirmText] = useState('');
  const [repairExecResult, setRepairExecResult] = useState<Record<string, unknown> | null>(null);
  const [repairHistory, setRepairHistory] = useState<Array<Record<string, unknown>>>([]);
  const [monitoringStatus, setMonitoringStatus] = useState<{
    enabled?: boolean;
    intervalHours?: number;
    triggerCount?: number;
    lastRuns?: Array<{tenantCode: string; lastRun?: unknown[] | null; error?: string}>;
  } | null>(null);
  const [monitorHours, setMonitorHours] = useState(6);

  // Stock Recon, Backup & Recovery, Prevention Subtabs
  const [stockSubTab, setStockSubTab] = useState<StockReconSubTab>('stockCore');
  const [stockActionRes, setStockActionRes] = useState<{action: string; results: EngineTenantResult[]} | null>(null);
  const [recSubTab, setRecSubTab] = useState<RecoverySubTab>('backupStatus');
  const [recActionRes, setRecActionRes] = useState<{action: string; results: EngineTenantResult[]} | null>(null);
  const dryRunFileRef = useRef<HTMLInputElement | null>(null);
  const [prevSubTab, setPrevSubTab] = useState<PreventionSubTab>('spreadsheetHealth');
  const [prevActionRes, setPrevActionRes] = useState<{action: string; results: EngineTenantResult[]} | null>(null);
  const [failureRes, setFailureRes] = useState<Record<string, unknown> | null>(null);
  const [postTxRows, setPostTxRows] = useState<Array<Record<string, unknown>>>([]);
  const [postTxTotals, setPostTxTotals] = useState({total: 0, pass: 0, fail: 0});
  const [walReport, setWalReport] = useState<Record<string, unknown> | null>(null);
  const [recoveryQueue, setRecoveryQueue] = useState<Array<Record<string, unknown>>>([]);
  const [recoveryAudit, setRecoveryAudit] = useState<Array<Record<string, unknown>>>([]);
  const [walJournalId, setWalJournalId] = useState('');
  const [walActionResult, setWalActionResult] = useState<Record<string, unknown> | null>(null);
  const [rollbackPlanId, setRollbackPlanId] = useState('');
  const [rollbackConfirm, setRollbackConfirm] = useState('');

  // Data Archiving State
  const [archLoading, setArchLoading] = useState(false);
  const [archBusy, setArchBusy] = useState(false);
  const [archStatus, setArchStatus] = useState<ArchiveStatusPayload | null>(null);
  const [archRetention, setArchRetention] = useState(730);
  const [archEnabled, setArchEnabled] = useState(false);
  const [archRunResult, setArchRunResult] = useState<Record<string, unknown> | null>(null);
  const [multiArchStatuses, setMultiArchStatuses] = useState<
    Array<{tenantCode: string; tenantName: string; status: ArchiveStatusPayload}>
  >([]);
  const [selectedHistory, setSelectedHistory] = useState<SystemHealthHistoryItem | null>(null);
  const [selectedEngineResult, setSelectedEngineResult] = useState<{
    action: string;
    result: EngineTenantResult;
  } | null>(null);
  const [selectedRepairHistory, setSelectedRepairHistory] = useState<Record<string, unknown> | null>(
    null,
  );

  const activeTenants = useMemo(
    () => tenants.filter((t) => String(t.status || 'AKTIF').toUpperCase() === 'AKTIF'),
    [tenants],
  );

  const filteredTenantsForPicker = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return activeTenants;
    return activeTenants.filter(
      (t) => t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q),
    );
  }, [activeTenants, tenantSearch]);

  const effectiveTenantCodes = useMemo(() => {
    if (!isOwner) return ownTenantCode ? [ownTenantCode] : [];
    return selectAllTenants ? [] : selectedCodes;
  }, [isOwner, ownTenantCode, selectAllTenants, selectedCodes]);

  const singleTenantCode = useMemo(() => {
    if (!isOwner) return ownTenantCode;
    if (!selectAllTenants && selectedCodes.length === 1) return selectedCodes[0];
    return '';
  }, [isOwner, ownTenantCode, selectAllTenants, selectedCodes]);

  const allowedIeTabs = useMemo<IntegrityTab[]>(() => {
    const out: IntegrityTab[] = [];
    if (canIeScan) out.push('scan');
    if (canIeDiagnosis) out.push('diagnosis');
    if (canIeStockRecon) out.push('stockReconciliation');
    if (canIeRecovery) out.push('recovery');
    if (canIePrevention) out.push('prevention');
    return out;
  }, [canIeScan, canIeDiagnosis, canIeStockRecon, canIeRecovery, canIePrevention]);

  useEffect(() => {
    if (allowedIeTabs.length > 0 && !allowedIeTabs.includes(ieTab)) {
      setIeTab(allowedIeTabs[0]);
    }
  }, [allowedIeTabs, ieTab]);

  useEffect(() => {
    if (isOwner) return;
    if (diagSubTab !== 'analysis') setDiagSubTab('analysis');
    if (stockSubTab === 'stockSafety') setStockSubTab('stockCore');
    if (recSubTab === 'backupNow') setRecSubTab('backupStatus');
    if (prevSubTab === 'failureInjection') setPrevSubTab('spreadsheetHealth');
  }, [isOwner, diagSubTab, stockSubTab, recSubTab, prevSubTab]);

  const loadTenantsList = useCallback(async () => {
    if (!isOwner) {
      if (ownTenantCode) {
        setTenants([{code: ownTenantCode, name: ownTenantName, status: 'AKTIF'}]);
        setSelectAllTenants(false);
        setSelectedCodes([ownTenantCode]);
      }
      return;
    }
    try {
      const list = await apotekApi.call<TenantRecord[]>('listTenants');
      setTenants(Array.isArray(list) ? list : []);
    } catch {
      // Non-blocking
    }
  }, [isOwner, ownTenantCode, ownTenantName]);

  const loadDashboardData = useCallback(async () => {
    if (!isOwner && !hasFeature('systemHealthDashboard')) return;
    setDashLoading(true);
    try {
      const [snapRes, histRes] = await Promise.all([
        apotekApi.call<{
          snapshot?: {
            savedAt?: string;
            health?: SystemHealthReport;
            integrity?: SystemHealthReport;
          } | null;
        }>('getSystemHealthDashboardSnapshot'),
        canViewHealthHistory
          ? apotekApi.call<{history?: SystemHealthHistoryItem[]}>('getSystemHealthHistory')
          : Promise.resolve({history: []}),
      ]);
      if (snapRes?.snapshot) {
        setDashHealth(snapRes.snapshot.health || null);
        setDashIntegrity(snapRes.snapshot.integrity || null);
        setDashSavedAt(snapRes.snapshot.savedAt || '');
      }
      setHealthHistory(Array.isArray(histRes?.history) ? histRes.history : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat snapshot kesehatan sistem.', 'error');
    } finally {
      setDashLoading(false);
    }
  }, [isOwner, hasFeature, canViewHealthHistory, showToast]);

  const loadHistoryOnly = useCallback(async () => {
    if (!canViewHealthHistory) return;
    try {
      const histRes = await apotekApi.call<{history?: SystemHealthHistoryItem[]}>('getSystemHealthHistory');
      setHealthHistory(Array.isArray(histRes?.history) ? histRes.history : []);
    } catch {
      // Optional
    }
  }, [canViewHealthHistory]);

  const loadMonitoringStatus = useCallback(async () => {
    if (!isOwner) return;
    try {
      const st = await apotekApi.call<typeof monitoringStatus>('getIntegrityMonitoringStatus');
      setMonitoringStatus(st);
    } catch {
      // Optional
    }
  }, [isOwner]);

  const loadSingleArchiveStatus = useCallback(async () => {
    if (!isOwner && !hasFeature('dataArchiving')) return;
    setArchLoading(true);
    try {
      const res = await apotekApi.call<ArchiveStatusPayload>('getDataArchiveStatus');
      setArchStatus(res);
      setArchRetention(Number(res.retentionDays) || 730);
      setArchEnabled(Boolean(res.enabled));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat status pengarsipan.', 'error');
    } finally {
      setArchLoading(false);
    }
  }, [isOwner, hasFeature, showToast]);

  useEffect(() => {
    if (!hasModeAccess) return;
    if (mode === 'systemHealthDashboard') {
      void loadDashboardData();
    } else if (mode === 'systemHealth') {
      void loadTenantsList();
      if (canViewHealthHistory) void loadHistoryOnly();
    } else if (mode === 'dataIntegrity') {
      void loadTenantsList();
      if (isOwner) void loadMonitoringStatus();
    } else if (mode === 'dataArchiving') {
      if (isOwner) void loadTenantsList();
      void loadSingleArchiveStatus();
    }
  }, [
    mode,
    hasModeAccess,
    isOwner,
    canViewHealthHistory,
    loadDashboardData,
    loadTenantsList,
    loadHistoryOnly,
    loadMonitoringStatus,
    loadSingleArchiveStatus,
  ]);

  // ============== DASHBOARD COMPUTED DATA ==============
  const allDashChecks = useMemo(() => {
    const out: Array<SystemHealthCheckItem & {tenantName: string; tenantCode: string}> = [];
    (dashHealth?.results || []).forEach((t) =>
      (t.checks || []).forEach((c) =>
        out.push({...c, tenantName: t.tenantName || t.tenantCode, tenantCode: t.tenantCode}),
      ),
    );
    (dashIntegrity?.results || []).forEach((t) =>
      (t.checks || []).forEach((c) =>
        out.push({...c, tenantName: t.tenantName || t.tenantCode, tenantCode: t.tenantCode}),
      ),
    );
    return out;
  }, [dashHealth, dashIntegrity]);

  const allDashFindings = useMemo(
    () => allDashChecks.filter((c) => String(c.status || '').toUpperCase() !== 'PASS'),
    [allDashChecks],
  );

  const dashMetrics = useMemo(() => {
    const stats = scoreChecks(allDashChecks);
    const intChecks = allDashChecks.filter((x) =>
      /integritas|jurnal|rekonsiliasi|batch|kartu stok/i.test(x.name || ''),
    );
    const stockIssues = intChecks.reduce(
      (n, x) => n + Math.max(0, Number((x.details as Record<string, unknown>)?.issueCount || 0)),
      0,
    );
    const caps = allDashChecks
      .map((x) => Number((x.details as Record<string, unknown>)?.cellUsagePct))
      .filter((v) => Number.isFinite(v));
    const intPassPct = intChecks.length
      ? `${Math.round((intChecks.filter((c) => String(c.status).toUpperCase() === 'PASS').length / intChecks.length) * 100)}%`
      : '—';
    return {
      ...stats,
      statusText: stats.fail > 0 ? 'Bermasalah' : stats.warn > 0 ? 'Perhatian' : allDashChecks.length ? 'Sehat' : 'Belum Diperiksa',
      intChecksCount: intChecks.length,
      intPassPct,
      stockIssues,
      maxCapPct: caps.length ? `${Math.max(...caps).toFixed(2)}%` : '—',
    };
  }, [allDashChecks]);

  const tenantScoreList = useMemo(() => {
    const map = new Map<
      string,
      {
        tenantCode: string;
        tenantName: string;
        health: SystemHealthCheckItem[];
        integrity: SystemHealthCheckItem[];
      }
    >();
    const add = (src: SystemHealthReport | null, kind: 'health' | 'integrity') => {
      (src?.results || []).forEach((t) => {
        const key = String(t.tenantCode || t.tenantName || 'unknown').toLowerCase();
        const existing = map.get(key) || {
          tenantCode: t.tenantCode || '—',
          tenantName: t.tenantName || t.tenantCode || 'Tenant',
          health: [],
          integrity: [],
        };
        existing[kind].push(...(t.checks || []));
        map.set(key, existing);
      });
    };
    add(dashHealth, 'health');
    add(dashIntegrity, 'integrity');
    return Array.from(map.values())
      .map((t) => {
        const all = [...t.health, ...t.integrity];
        return {
          ...t,
          all,
          healthScore: scoreChecks(t.health),
          integrityScore: scoreChecks(t.integrity),
          overall: scoreChecks(all),
        };
      })
      .sort((a, b) => (a.overall.score ?? 101) - (b.overall.score ?? 101));
  }, [dashHealth, dashIntegrity]);

  const trendDays = useMemo(() => {
    const now = new Date();
    const days: Date[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      days.push(d);
    }
    const byDay = new Map<string, {date: Date; score: number | null; status: string}>();
    healthHistory.forEach((item) => {
      const stamp = item.startedAt || item.finishedAt || item.savedAt;
      if (!stamp) return;
      const d = new Date(stamp);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const p = Number(item.counts?.PASS || 0);
      const w = Number(item.counts?.WARNING || 0);
      const f = Number(item.counts?.FAIL || 0);
      const tot = p + w + f;
      const sc = tot ? Math.round(((p + w * 0.5) / tot) * 100) : null;
      const prior = byDay.get(key);
      if (!prior || d > prior.date) {
        byDay.set(key, {date: d, score: sc, status: String(item.status || '').toUpperCase()});
      }
    });
    return days.map((d) => {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const v = byDay.get(key);
      return {
        key,
        label: d.toLocaleDateString('id-ID', {day: 'numeric', month: 'short'}),
        score: v?.score ?? null,
        status: v?.status || '',
      };
    });
  }, [healthHistory]);

  if (!hasModeAccess) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
        Anda tidak memiliki hak akses untuk modul System Health Center ini.
      </div>
    );
  }

  const handleRunFullDashboardScan = async () => {
    if (dashRunning || !canRunFullDashboardScan) return;
    const ok = await askConfirm({
      title: 'Jalankan Pemeriksaan System Health & Integritas',
      message: isOwner
        ? 'Pemeriksaan read-only akan memindai seluruh tenant aktif dan menyimpan snapshot ke database master. Lanjutkan?'
        : `Pemeriksaan read-only akan memindai database toko ${ownTenantName} (${ownTenantCode}) dan menyimpan snapshot terbaru. Lanjutkan?`,
      confirmText: 'Jalankan Sekarang',
    });
    if (!ok) return;
    setDashRunning(true);
    try {
      const scopeCodes = isOwner ? [] : effectiveTenantCodes;
      const health = await apotekApi.call<SystemHealthReport>('runSystemHealthCenter', scopeCodes);
      const integrity = await apotekApi.call<SystemHealthReport>('runDataIntegrityCenter', scopeCodes);
      const saved = await apotekApi.call<{savedAt?: string}>('saveSystemHealthDashboardSnapshot', {
        health,
        integrity,
      });
      setDashHealth(health);
      setDashIntegrity(integrity);
      setDashSavedAt(saved?.savedAt || new Date().toISOString());
      setCheckPage(0);
      setFindingPage(0);
      showToast(
        isOwner
          ? 'Hasil pemeriksaan berhasil disimpan pada database master.'
          : 'Hasil pemeriksaan berhasil disimpan untuk toko Anda.',
      );
      if (canViewHealthHistory) void loadHistoryOnly();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Pemeriksaan gagal.', 'error');
    } finally {
      setDashRunning(false);
    }
  };

  // ============== SYSTEM HEALTH MONITOR ACTIONS ==============
  const handleRunSystemHealth = async () => {
    if (!selectAllTenants && selectedCodes.length === 0) {
      showToast('Pilih minimal satu toko aktif atau pilih Semua Toko.', 'warning');
      return;
    }
    setShRunning(true);
    try {
      const res = await apotekApi.call<SystemHealthReport>(
        'runSystemHealthCenter',
        effectiveTenantCodes,
      );
      setShReport(res);
      showToast('Pemeriksaan System Health selesai.');
      void loadHistoryOnly();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Pemeriksaan System Health gagal.', 'error');
    } finally {
      setShRunning(false);
    }
  };

  // ============== DATA INTEGRITY ENGINE ACTIONS ==============
  const handleRunDataIntegrityScan = async () => {
    if (!selectAllTenants && selectedCodes.length === 0) {
      showToast('Pilih minimal satu toko/apotek.', 'warning');
      return;
    }
    const ok = await askConfirm({
      title: 'Integritas Data (Read-Only)',
      message: `Pemeriksaan akan membaca ${
        selectAllTenants ? 'seluruh toko/apotek aktif' : `${selectedCodes.length} toko terpilih`
      } tanpa mengubah data operasional. Lanjutkan?`,
      confirmText: 'Periksa Integritas',
    });
    if (!ok) return;
    setIeBusy(true);
    try {
      const res = await apotekApi.call<SystemHealthReport>(
        'runDataIntegrityCenter',
        effectiveTenantCodes,
      );
      setScanReport(res);
      showToast('Integrity Scan lintas tenant selesai.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Integrity Scan gagal.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const runEngineAction = async (
    action: string,
    payload: Record<string, unknown>,
    setter: React.Dispatch<React.SetStateAction<{action: string; results: EngineTenantResult[]} | null>>,
    titleLabel?: string,
  ) => {
    if (!selectAllTenants && selectedCodes.length === 0) {
      showToast('Pilih minimal satu toko/apotek.', 'warning');
      return;
    }
    setIeBusy(true);
    try {
      const res = await apotekApi.call<{results?: EngineTenantResult[]}>(
        'runIntegrityEngineTenantAction',
        effectiveTenantCodes,
        action,
        payload,
      );
      setter({
        action: titleLabel || action,
        results: Array.isArray(res?.results) ? res.results : [],
      });
      showToast(`Proses ${titleLabel || action} selesai.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Gagal menjalankan ${action}.`, 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const buildValidatedChanges = (): Array<{
    sheet: string;
    row: number;
    field: string;
    before: number;
    after: number;
    evidence: string;
  }> => {
    if (repairRows.length === 0) {
      throw new Error('Tambahkan minimal satu baris perubahan.');
    }
    return repairRows.map((r, idx) => {
      const rowNum = Number(r.row);
      const beforeNum = Number(r.before);
      const afterNum = Number(r.after);
      const ev = r.evidence.trim();
      if (!Number.isInteger(rowNum) || rowNum < 2) {
        throw new Error(`Baris ${idx + 1}: nomor baris harus angka bulat >= 2.`);
      }
      if (r.before === '' || !Number.isFinite(beforeNum) || beforeNum < 0) {
        throw new Error(`Baris ${idx + 1}: nilai sebelum tidak valid.`);
      }
      if (r.after === '' || !Number.isFinite(afterNum) || afterNum < 0) {
        throw new Error(`Baris ${idx + 1}: nilai sesudah tidak valid.`);
      }
      if (beforeNum === afterNum) {
        throw new Error(`Baris ${idx + 1}: nilai sebelum dan sesudah tidak boleh sama.`);
      }
      if (ev.length < 10) {
        throw new Error(`Baris ${idx + 1}: bukti transaksi sumber minimal 10 karakter.`);
      }
      return {
        sheet: r.sheet,
        row: rowNum,
        field: r.field,
        before: beforeNum,
        after: afterNum,
        evidence: ev,
      };
    });
  };

  const handleRepairDryRun = async () => {
    try {
      if (!singleTenantCode) {
        throw new Error('Pilih tepat 1 toko pada pemilih tenant untuk menjalankan Controlled Repair.');
      }
      const reason = repairReason.trim();
      if (reason.length < 20) {
        throw new Error('Alasan dan dasar koreksi minimal 20 karakter.');
      }
      const changes = buildValidatedChanges();
      setIeBusy(true);
      const res = await apotekApi.call<Record<string, unknown>>(
        'runIntegrityRepairDryRun',
        singleTenantCode,
        changes,
        reason,
      );
      setDryRunResult(res);
      showToast(
        res?.ok ? 'Dry-Run lulus tanpa mutasi data.' : 'Dry-Run menemukan blocker.',
        res?.ok ? 'success' : 'warning',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dry-Run gagal.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleCreateRepairPlan = async () => {
    try {
      if (!singleTenantCode) {
        throw new Error('Pilih tepat 1 toko pada pemilih tenant.');
      }
      const reason = repairReason.trim();
      if (reason.length < 20) {
        throw new Error('Alasan dan dasar koreksi minimal 20 karakter.');
      }
      const changes = buildValidatedChanges();
      setIeBusy(true);
      const res = await apotekApi.call<Record<string, unknown>>(
        'createDomainSpecificRepairPlan',
        singleTenantCode,
        changes,
        reason,
      );
      setRepairPlan(res);
      setRepairConfirmText('');
      setRepairExecResult(null);
      showToast(`Repair Plan ${String(res?.planId || '')} dibuat.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat Repair Plan.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleExecuteRepairPlan = async () => {
    if (!singleTenantCode || !repairPlan?.planId) {
      showToast('Buat Repair Plan terlebih dahulu.', 'warning');
      return;
    }
    const expectedConfirm = String(repairPlan.confirmation || `APPLY REPAIR ${String(repairPlan.planId)}`);
    if (repairConfirmText.trim() !== expectedConfirm) {
      showToast(`Konfirmasi harus persis: ${expectedConfirm}`, 'warning');
      return;
    }
    const ok = await askConfirm({
      title: 'Eksekusi Controlled Repair',
      message: `Sistem akan membuat backup Drive otomatis lalu menerapkan Repair Plan ${String(repairPlan.planId)} pada tenant ${singleTenantCode}. Lanjutkan?`,
      confirmText: 'Terapkan Perbaikan',
      danger: true,
    });
    if (!ok) return;
    setIeBusy(true);
    try {
      const res = await apotekApi.call<Record<string, unknown>>(
        'executeDomainSpecificRepairPlan',
        singleTenantCode,
        repairPlan.planId,
        repairConfirmText.trim(),
        repairPlan.version,
        repairPlan.planChecksum,
      );
      setRepairExecResult(res);
      setRepairPlan(null);
      showToast('Controlled Repair selesai dan terverifikasi.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Eksekusi Repair Plan gagal.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleLoadRepairHistory = async () => {
    if (!singleTenantCode) {
      showToast('Pilih tepat 1 toko terlebih dahulu.', 'warning');
      return;
    }
    setIeBusy(true);
    try {
      const res = await apotekApi.call<{rows?: Array<Record<string, unknown>>}>(
        'getIntegrityRepairHistory',
        singleTenantCode,
        50,
      );
      setRepairHistory(Array.isArray(res?.rows) ? res.rows : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat perbaikan.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleBackupDryRunFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 15 * 1024 * 1024) {
      showToast('Ukuran file melebihi batas 15 MB.', 'error');
      return;
    }
    try {
      const backup = JSON.parse(await file.text());
      await runEngineAction('backupDryRun', {backup}, setRecActionRes, 'Restore Dry-Run (JSON)');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'File JSON tidak valid.', 'error');
    }
  };

  const handleLoadPostTx = async () => {
    if (!selectAllTenants && selectedCodes.length === 0) {
      showToast('Pilih minimal satu toko.', 'warning');
      return;
    }
    setIeBusy(true);
    try {
      const res = await apotekApi.call<{results?: EngineTenantResult[]}>(
        'runIntegrityEngineTenantAction',
        effectiveTenantCodes,
        'postTxReport',
        {limit: 50},
      );
      const tenantsRes = Array.isArray(res?.results) ? res.results : [];
      const rows: Array<Record<string, unknown>> = [];
      let total = 0;
      let pass = 0;
      let fail = 0;
      tenantsRes.forEach((t) => {
        const d = t.data || {};
        total += Number(d.total || 0);
        pass += Number(d.pass || 0);
        fail += Number(d.fail || 0);
        const tRows = Array.isArray(d.rows) ? (d.rows as Array<Record<string, unknown>>) : [];
        tRows.forEach((r) => rows.push({...r, tenantCode: t.tenantCode, tenantName: t.tenantName}));
      });
      setPostTxRows(rows);
      setPostTxTotals({total, pass, fail});
      showToast('Laporan validasi pascatransaksi diperbarui.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat validasi pascatransaksi.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleLoadRecoveryAndWal = async () => {
    if (!singleTenantCode) {
      showToast('Pilih tepat 1 toko pada pemilih tenant.', 'warning');
      return;
    }
    setIeBusy(true);
    try {
      const [wal, queue, audit] = await Promise.all([
        apotekApi.call<Record<string, unknown>>('getTransactionWalReport', singleTenantCode, 100),
        apotekApi.call<{rows?: Array<Record<string, unknown>>}>('getTransactionRecoveryQueue', singleTenantCode, 100),
        apotekApi.call<{rows?: Array<Record<string, unknown>>}>('getIntegrityRecoveryAudit', singleTenantCode, 150),
      ]);
      setWalReport(wal);
      setRecoveryQueue(Array.isArray(queue?.rows) ? queue.rows : []);
      setRecoveryAudit(Array.isArray(audit?.rows) ? audit.rows : []);
      showToast(`Data WAL & Recovery Audit ${singleTenantCode} dimuat.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat WAL & Recovery Audit.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleVerifyWal = async () => {
    if (!singleTenantCode || !walJournalId.trim()) {
      showToast('Pilih 1 toko dan masukkan ID Transaction Journal.', 'warning');
      return;
    }
    setIeBusy(true);
    try {
      const res = await apotekApi.call<Record<string, unknown>>(
        'verifyTransactionWalSnapshot',
        singleTenantCode,
        walJournalId.trim(),
      );
      setWalActionResult(res);
      showToast('Snapshot WAL terverifikasi.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Verifikasi WAL gagal.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleRecoverStaleWal = async () => {
    if (!singleTenantCode || !walJournalId.trim()) {
      showToast('Pilih 1 toko dan masukkan ID Transaction Journal.', 'warning');
      return;
    }
    const ok = await askConfirm({
      title: 'Pulihkan Jurnal Terputus via WAL',
      message: `Pulihkan jurnal PREPARED/PARTIAL ${walJournalId.trim()} pada tenant ${singleTenantCode}? Hanya berjalan jika snapshot & atribusi baris valid dan sudah terputus >= 2 menit.`,
      confirmText: 'Pulihkan Sekarang',
      danger: true,
    });
    if (!ok) return;
    setIeBusy(true);
    try {
      const res = await apotekApi.call<Record<string, unknown>>(
        'recoverStaleTransactionFromWal',
        singleTenantCode,
        walJournalId.trim(),
      );
      setWalActionResult(res);
      showToast(String(res?.message || 'Jurnal terputus berhasil dipulihkan.'));
      void handleLoadRecoveryAndWal();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Recovery jurnal gagal.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  const handleManualRollbackPlan = async () => {
    const id = rollbackPlanId.trim().toUpperCase();
    const expectedConfirm = `ROLLBACK REPAIR ${id}`;
    if (!singleTenantCode || !id) {
      showToast('Pilih 1 toko dan isi Repair Plan ID.', 'warning');
      return;
    }
    if (rollbackConfirm.trim() !== expectedConfirm) {
      showToast(`Konfirmasi harus persis: ${expectedConfirm}`, 'warning');
      return;
    }
    const ok = await askConfirm({
      title: 'Rollback Repair Plan',
      message: `Kembalikan nilai BEFORE untuk Repair Plan ${id} pada tenant ${singleTenantCode}?`,
      confirmText: 'Rollback Sekarang',
      danger: true,
    });
    if (!ok) return;
    setIeBusy(true);
    try {
      const res = await apotekApi.call<Record<string, unknown>>(
        'rollbackIntegrityRepairPlan',
        singleTenantCode,
        id,
        rollbackConfirm.trim(),
      );
      setWalActionResult(res);
      showToast(String(res?.message || 'Rollback selesai.'));
      void handleLoadRecoveryAndWal();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rollback gagal.', 'error');
    } finally {
      setIeBusy(false);
    }
  };

  // ============== ARCHIVING ACTIONS ==============
  const handleSaveArchiveSettings = async () => {
    setArchBusy(true);
    try {
      const res = await apotekApi.call<ArchiveStatusPayload>(
        'saveDataArchiveSettings',
        archRetention,
        archEnabled,
      );
      setArchStatus(res);
      showToast('Pengaturan Data Archiving tersimpan.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan arsip.', 'error');
    } finally {
      setArchBusy(false);
    }
  };

  const handleRunArchiveNow = async () => {
    const ok = await askConfirm({
      title: 'Jalankan Data Archiving Sekarang',
      message:
        'Transaksi lama di luar batas retensi akan dipindahkan ke sheet arsip. Master, batch stok, kartu stok, dan jurnal tidak dipindahkan. Lanjutkan?',
      confirmText: 'Arsipkan Sekarang',
    });
    if (!ok) return;
    setArchBusy(true);
    try {
      const res = await apotekApi.call<Record<string, unknown>>('runDataArchiveNow');
      setArchRunResult(res);
      showToast('Proses Data Archiving selesai.');
      await loadSingleArchiveStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Pengarsipan gagal.', 'error');
    } finally {
      setArchBusy(false);
    }
  };

  const handleLoadMultiTenantArchives = async () => {
    const codes = selectAllTenants ? activeTenants.map((t) => t.code) : selectedCodes;
    if (codes.length === 0) {
      showToast('Pilih minimal satu toko aktif.', 'warning');
      return;
    }
    setArchBusy(true);
    try {
      const res = await apotekApi.call<
        Array<{tenantCode: string; tenantName: string; status: ArchiveStatusPayload}>
      >('getDataArchiveStatusForTenants', codes);
      setMultiArchStatuses(Array.isArray(res) ? res : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat status arsip lintas toko.', 'error');
    } finally {
      setArchBusy(false);
    }
  };

  const handleSaveTenantArchive = async (
    tenantCode: string,
    days: number,
    enabled: boolean,
  ) => {
    setArchBusy(true);
    try {
      const res = await apotekApi.call<{
        tenantCode: string;
        status: ArchiveStatusPayload;
      }>('saveDataArchiveSettingsForTenants', tenantCode, days, enabled);
      setMultiArchStatuses((prev) =>
        prev.map((x) => (x.tenantCode === tenantCode ? {...x, status: res.status} : x)),
      );
      showToast(`Pengaturan arsip ${tenantCode} disimpan.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan toko.', 'error');
    } finally {
      setArchBusy(false);
    }
  };

  const handleRunTenantArchive = async (tenantCode: string) => {
    const ok = await askConfirm({
      title: `Jalankan Arsip (${tenantCode})`,
      message: `Jalankan pengarsipan transaksi lama untuk toko ${tenantCode}?`,
      confirmText: 'Arsipkan',
    });
    if (!ok) return;
    setArchBusy(true);
    try {
      const res = await apotekApi.call<{ok?: boolean; archivedRows?: number; error?: string}>(
        'runDataArchiveForTenants',
        tenantCode,
      );
      if (res?.ok === false) throw new Error(res.error || 'Gagal menjalankan arsip.');
      showToast(`Arsip ${tenantCode} selesai (${res?.archivedRows ?? 0} baris dipindahkan).`);
      void handleLoadMultiTenantArchives();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Arsip tenant gagal.', 'error');
    } finally {
      setArchBusy(false);
    }
  };

  // ============== REUSABLE TENANT PICKER ==============
  const renderTenantPicker = () => {
    if (!isOwner) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            Scope Tenant Aktif: {ownTenantName}{' '}
            <span className="font-mono text-cyan-700 dark:text-cyan-400">({ownTenantCode})</span>
          </div>
          <div className="text-[11px] text-slate-500">
            Pemeriksaan terisolasi khusus pada database toko Anda.
          </div>
        </div>
      );
    }
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Pemilih Toko / Apotek (Scope Tenant)
            </div>
            <div className="text-[11px] text-slate-500">
              {selectAllTenants
                ? `Semua toko aktif dipilih (${activeTenants.length} toko).`
                : `${selectedCodes.length} toko terpilih: ${selectedCodes.join(', ') || '-'}`}
            </div>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-nowrap sm:items-center">
            <button
              type="button"
              onClick={() => {
                setSelectAllTenants(true);
                setSelectedCodes([]);
              }}
              className={`inline-flex min-h-[38px] items-center justify-center rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition sm:min-h-0 ${
                selectAllTenants
                  ? 'bg-cyan-700 text-white'
                  : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              Semua Toko ({activeTenants.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectAllTenants(false);
                if (selectedCodes.length === 0 && activeTenants[0]) {
                  setSelectedCodes([activeTenants[0].code]);
                }
              }}
              className={`inline-flex min-h-[38px] items-center justify-center rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition sm:min-h-0 ${
                !selectAllTenants
                  ? 'bg-cyan-700 text-white'
                  : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              Pilih Spesifik
            </button>
          </div>
        </div>

      {!selectAllTenants && (
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={tenantSearch}
              onChange={(e) => setTenantSearch(e.target.value)}
              placeholder="Cari nama atau kode toko..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            {filteredTenantsForPicker.map((t) => {
              const checked = selectedCodes.includes(t.code);
              return (
                <button
                  key={t.code}
                  type="button"
                  onClick={() =>
                    setSelectedCodes((prev) =>
                      prev.includes(t.code) ? prev.filter((c) => c !== t.code) : [...prev, t.code],
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1 text-left text-[11px] font-semibold transition ${
                    checked
                      ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/50 dark:text-cyan-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {t.name} <span className="font-mono opacity-70">({t.code})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
    );
  };

  // ============== KPI MODAL DATA ==============
  const kpiDefinitions: Record<KpiKey, {title: string; desc: string; match: (c: SystemHealthCheckItem) => boolean}> = {
    system: {
      title: 'Status Sistem',
      desc: 'Menilai seluruh pemeriksaan System Health dan Integritas Data. PASS = 1, WARNING = 0,5, FAIL = 0.',
      match: () => true,
    },
    integrity: {
      title: 'Integritas Data',
      desc: 'Menilai pemeriksaan terkait integritas, jurnal, rekonsiliasi, batch, dan kartu stok.',
      match: (c) => /integritas|jurnal|rekonsiliasi|batch|kartu stok/i.test(c.name || ''),
    },
    stock: {
      title: 'Konsistensi Stok',
      desc: 'Menampilkan pemeriksaan terkait stok, batch, saldo persediaan, kartu stok, dan rekonsiliasi.',
      match: (c) => /stok|batch|persediaan|inventory|rekonsiliasi|saldo/i.test(c.name || ''),
    },
    performance: {
      title: 'Performa',
      desc: 'Menampilkan pemeriksaan terkait performa, waktu respons, stress test, dan smoke test.',
      match: (c) => /performa|performance|stress|smoke|respons|latensi|durasi/i.test(c.name || ''),
    },
    capacity: {
      title: 'Kapasitas Spreadsheet',
      desc: 'Menampilkan pemeriksaan struktur dan kapasitas Spreadsheet, termasuk pemakaian sel.',
      match: (c) => /kapasitas|spreadsheet|pemakaian sel|struktur database|struktur sheet/i.test(c.name || ''),
    },
  };

  const renderEngineResultTable = (payload: {action: string; results: EngineTenantResult[]} | null) => {
    if (!payload) return null;
    return (
      <div className="mt-4 space-y-2">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
          Hasil: {payload.action} ({payload.results.length} tenant)
        </div>
        {/* Mobile Cards */}
        <div className="space-y-2 md:hidden">
          {payload.results.map((r) => {
            const detailCount =
              !r.error && r.data && typeof r.data === 'object'
                ? Object.entries(r.data as Record<string, unknown>).filter(
                    ([k]) => k !== 'diagnosticOnly' && k !== 'note',
                  ).length
                : 0;
            return (
              <button
                key={`m-eng-${r.tenantCode}`}
                type="button"
                onClick={() => setSelectedEngineResult({action: payload.action, result: r})}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {r.tenantName || r.tenantCode}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">{r.tenantCode}</div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(r.error ? 'FAIL' : 'PASS')}`}
                  >
                    {r.error ? 'GAGAL' : 'SELESAI'}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5 text-[11px] dark:border-slate-700/70">
                  <span className={r.error ? 'truncate text-rose-600 dark:text-rose-400' : 'text-slate-500'}>
                    {r.error ? r.error : `${detailCount} bagian rincian tersedia`}
                  </span>
                  <span className="shrink-0 font-semibold text-cyan-700 dark:text-cyan-400">
                    Detail ›
                  </span>
                </div>
              </button>
            );
          })}
        </div>
        {/* Desktop Accordions */}
        <div className="hidden space-y-2 md:block">
          {payload.results.map((r) => (
            <details
              key={r.tenantCode}
              open={payload.results.length === 1}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40"
            >
              <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold">
                <span>
                  {r.tenantName || r.tenantCode}{' '}
                  <span className="font-mono text-slate-500">({r.tenantCode})</span>
                </span>
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(r.error ? 'FAIL' : 'PASS')}`}>
                  {r.error ? 'GAGAL' : 'SELESAI'}
                </span>
              </summary>
              <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                {r.error ? (
                  <div className="text-xs text-rose-600 dark:text-rose-400">{r.error}</div>
                ) : (
                  <ObjectDetailsView data={r.data} />
                )}
              </div>
            </details>
          ))}
        </div>
      </div>
    );
  };

  const allTopTabs: Array<{
    id: AppPageId;
    label: string;
    icon: React.ComponentType<{className?: string}>;
  }> = [
    {id: 'systemHealthDashboard', label: 'Dashboard Ringkasan', icon: ShieldCheck},
    {id: 'systemHealth', label: 'Integritas & Health DB', icon: HeartPulse},
    {id: 'dataIntegrity', label: 'Data Integrity Engine', icon: ShieldAlert},
    {id: 'pwaOfflineSync', label: 'Sinkronisasi Offline PWA', icon: RefreshCw},
    {id: 'realtimeLogs', label: 'Diagnostik Log Real-Time', icon: Activity},
    {id: 'dataArchiving', label: 'Arsip & Retensi Data', icon: Archive},
  ];
  const topTabs = allTopTabs.filter((t) => isOwner || hasFeature(t.id));

  const gaugePct = Math.max(0, Math.min(100, dashMetrics.score ?? 0));
  const gaugeColor = gaugePct >= 90 ? '#16a34a' : gaugePct >= 75 ? '#f59e0b' : '#dc2626';
  const gaugeDashOffset = 251.3 - (gaugePct / 100) * 251.3;

  return (
    <div className="min-w-0 max-w-full space-y-4 sm:space-y-6">
      <div className="no-scrollbar w-full max-w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 sm:p-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex w-max min-w-full gap-1 sm:gap-1.5">
          {topTabs.map((t) => {
            const Icon = t.icon;
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActivePage(t.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-cyan-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {(mode === 'pwaOfflineSync' || mode === 'realtimeLogs') && (
        <Suspense
          fallback={
            <div className="space-y-4">
              <div className="skeleton-shimmer h-20 rounded-2xl border border-slate-200 dark:border-slate-800" />
              <div className="skeleton-shimmer h-64 rounded-2xl border border-slate-200 dark:border-slate-800" />
            </div>
          }
        >
          <PwaSyncAndLogsPanel mode={mode} isOwner={isOwner} />
        </Suspense>
      )}

      {/* ================= 1. DASHBOARD HEALTH & INTEGRITAS ================= */}
      {mode === 'systemHealthDashboard' && (
        <div className="space-y-6">
          <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isOwner
                  ? 'Pusat Kesehatan & Integritas Sistem Lintas Toko'
                  : `Pusat Kesehatan & Integritas Sistem (${ownTenantName})`}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Terakhir diperiksa:{' '}
                <span className="font-semibold">
                  {dashSavedAt ? formatDateTime(dashSavedAt) : dashLoading ? 'Memuat...' : 'Belum pernah disimpan'}
                </span>
              </p>
            </div>
            <div
              className={
                (isOwner || hasFeature('dataIntegrity')) && canRunFullDashboardScan
                  ? 'grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:flex-nowrap'
                  : 'flex w-full sm:w-auto sm:shrink-0'
              }
            >
              {(isOwner || hasFeature('dataIntegrity')) && (
                <button
                  type="button"
                  onClick={() => setActivePage('dataIntegrity')}
                  className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-slate-300 px-3 py-2 text-center text-xs font-semibold whitespace-nowrap hover:bg-slate-50 sm:min-h-0 sm:w-auto sm:px-3.5 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <span className="truncate sm:hidden">Integrity Engine</span>
                  <span className="hidden sm:inline">Buka Integrity Engine</span>
                </button>
              )}
              {canRunFullDashboardScan && (
                <button
                  type="button"
                  disabled={dashRunning}
                  onClick={() => void handleRunFullDashboardScan()}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-3 py-2 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:w-auto sm:gap-2 sm:px-4"
                >
                  <Play className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate sm:hidden">
                    {dashRunning ? 'Memeriksa...' : 'Periksa Semua'}
                  </span>
                  <span className="hidden sm:inline">
                    {dashRunning ? 'Memeriksa...' : 'Jalankan Pemeriksaan'}
                  </span>
                </button>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(
              [
                {
                  key: 'system' as KpiKey,
                  label: 'Status Sistem',
                  val: dashMetrics.statusText,
                  note: `${dashMetrics.pass} lulus · ${dashMetrics.warn} peringatan · ${dashMetrics.fail} gagal`,
                  color: 'text-emerald-700 dark:text-emerald-400',
                },
                {
                  key: 'integrity' as KpiKey,
                  label: 'Integritas Data',
                  val: dashMetrics.intPassPct,
                  note: `${dashMetrics.intChecksCount} pemeriksaan integritas`,
                  color: 'text-cyan-700 dark:text-cyan-400',
                },
                {
                  key: 'stock' as KpiKey,
                  label: 'Konsistensi Stok',
                  val: dashMetrics.stockIssues > 0 ? 'Perlu Perhatian' : allDashChecks.length ? 'Konsisten' : '—',
                  note: `${dashMetrics.stockIssues} temuan batch/kartu stok`,
                  color: 'text-indigo-700 dark:text-indigo-400',
                },
                {
                  key: 'performance' as KpiKey,
                  label: 'Performa',
                  val: dashHealth?.durationMs ? `${dashHealth.durationMs.toLocaleString('id-ID')} ms` : '—',
                  note: 'Durasi System Health',
                  color: 'text-amber-700 dark:text-amber-400',
                },
                {
                  key: 'capacity' as KpiKey,
                  label: 'Kapasitas Spreadsheet',
                  val: dashMetrics.maxCapPct,
                  note: 'Pemakaian sel tertinggi',
                  color: 'text-slate-900 dark:text-white',
                },
              ] as const
            ).map((k) => (
              <button
                key={k.key}
                type="button"
                onClick={() => {
                  setKpiModalKey(k.key);
                  setKpiTenantFilter('');
                  setKpiSelectedTenant('');
                }}
                className="group relative rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-cyan-500 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500">{k.label}</span>
                  <Info className="h-3.5 w-3.5 text-slate-400 group-hover:text-cyan-600" />
                </div>
                <div className={`mt-2 text-lg font-extrabold tabular-nums ${k.color}`}>{k.val}</div>
                <div className="mt-1 text-[11px] text-slate-500">{k.note}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ringkasan Sistem</h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {[
                  ['Tenant diperiksa', dashHealth?.tenantCount ?? 0],
                  ['Total pemeriksaan', dashMetrics.total],
                  ['PASS', dashMetrics.pass],
                  ['WARNING', dashMetrics.warn],
                  ['FAIL', dashMetrics.fail],
                  [
                    'Durasi gabungan',
                    `${((dashHealth?.durationMs || 0) + (dashIntegrity?.durationMs || 0)).toLocaleString('id-ID')} ms`,
                  ],
                ].map(([label, val]) => (
                  <div key={String(label)} className="flex items-center justify-between py-2.5">
                    <span className="text-slate-500">{label}</span>
                    <span className="font-mono font-bold tabular-nums">{String(val)}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Tren Kesehatan 7 Hari Terakhir
              </h3>
              <div className="mt-4 grid h-40 grid-cols-7 items-end gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                {trendDays.map((d) => {
                  const barColor =
                    d.status === 'FAIL'
                      ? 'bg-rose-500'
                      : d.status === 'WARNING'
                        ? 'bg-amber-500'
                        : d.score != null
                          ? 'bg-emerald-500'
                          : 'bg-slate-200 dark:bg-slate-700';
                  return (
                    <div key={d.key} className="flex h-full flex-col items-center justify-end gap-1.5">
                      <span className="font-mono text-[10px] font-semibold text-slate-500 tabular-nums">
                        {d.score == null ? '—' : `${d.score}%`}
                      </span>
                      <div className="flex h-24 w-full items-end justify-center">
                        <div
                          className={`w-full max-w-[32px] rounded-t-md ${barColor}`}
                          style={{height: d.score == null ? '4px' : `${Math.max(8, d.score)}%`}}
                        />
                      </div>
                      <span className="text-[10px] text-slate-500">{d.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="flex flex-col items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="w-full text-sm font-bold text-slate-900 dark:text-white">
                Skor Kesehatan Keseluruhan
              </h3>
              <svg viewBox="0 0 200 124" className="my-2 w-48" aria-label={`Skor ${gaugePct} dari 100`}>
                <path
                  d="M20 103 A80 80 0 0 1 180 103"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="16"
                  strokeLinecap="round"
                />
                <path
                  d="M20 103 A80 80 0 0 1 180 103"
                  fill="none"
                  stroke={gaugeColor}
                  strokeWidth="16"
                  strokeLinecap="round"
                  pathLength={251.3}
                  strokeDasharray="251.3"
                  strokeDashoffset={gaugeDashOffset}
                />
                <text x="100" y="78" textAnchor="middle" className="fill-slate-900 text-3xl font-black dark:fill-white">
                  {dashMetrics.score ?? '—'}
                </text>
                <text x="135" y="78" className="fill-slate-400 text-xs font-bold">
                  /100
                </text>
                <text x="100" y="108" textAnchor="middle" fill={gaugeColor} className="text-[11px] font-bold">
                  {dashMetrics.label}
                </text>
              </svg>
              <button
                type="button"
                onClick={() => {
                  setTenantModalOpen(true);
                  setTenantModalFilter('');
                  setTenantModalSelected('');
                }}
                className="w-full rounded-xl border border-slate-300 py-2 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Detail Skor per Toko/Apotek ({tenantScoreList.length})
              </button>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Rincian Pemeriksaan ({allDashChecks.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {allDashChecks.length === 0 ? (
                  <div className="py-6 text-center text-slate-400">
                    Belum ada pemeriksaan tersimpan.
                  </div>
                ) : (
                  allDashChecks.slice(checkPage * 5, checkPage * 5 + 5).map((c, idx) => (
                    <div key={`${c.tenantCode}-${idx}`} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900 dark:text-white">
                          {c.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {c.tenantName} ({c.tenantCode})
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(c.status)}`}>
                        {c.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
              {allDashChecks.length > 5 && (
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="text-slate-500">
                    Hal. {checkPage + 1} / {Math.ceil(allDashChecks.length / 5)}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={checkPage === 0}
                      onClick={() => setCheckPage((p) => Math.max(0, p - 1))}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={(checkPage + 1) * 5 >= allDashChecks.length}
                      onClick={() => setCheckPage((p) => p + 1)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Temuan &amp; Anomali ({allDashFindings.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {allDashFindings.length === 0 ? (
                  <div className="py-6 text-center font-semibold text-emerald-700 dark:text-emerald-400">
                    Tidak ditemukan anomali pada pemeriksaan tersimpan.
                  </div>
                ) : (
                  allDashFindings.slice(findingPage * 5, findingPage * 5 + 5).map((c, idx) => (
                    <div key={`${c.tenantCode}-f-${idx}`} className="flex items-start justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white">{c.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.tenantName} · {c.summary || 'Periksa rincian di Integrity Engine.'}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(c.status)}`}>
                        {c.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
              {allDashFindings.length > 5 && (
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="text-slate-500">
                    Hal. {findingPage + 1} / {Math.ceil(allDashFindings.length / 5)}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={findingPage === 0}
                      onClick={() => setFindingPage((p) => Math.max(0, p - 1))}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={(findingPage + 1) * 5 >= allDashFindings.length}
                      onClick={() => setFindingPage((p) => p + 1)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          <Suspense
            fallback={
              <div className="skeleton-shimmer min-h-[680px] rounded-2xl border border-slate-200 sm:min-h-[540px] md:min-h-[380px] dark:border-slate-800" />
            }
          >
            <WebVitalsPanel />
          </Suspense>
        </div>
      )}

      {/* ================= 2. SYSTEM HEALTH MONITOR ================= */}
      {mode === 'systemHealth' && (
        <div className="space-y-6">
          {renderTenantPicker()}

          <Suspense
            fallback={
              <div className="skeleton-shimmer min-h-[680px] rounded-2xl border border-slate-200 sm:min-h-[540px] md:min-h-[380px] dark:border-slate-800" />
            }
          >
            <WebVitalsPanel />
          </Suspense>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  System Health Monitor (Read-Only)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Memeriksa skema sheet wajib, kapasitas sel Spreadsheet, integritas batch/kartu stok,
                  smoke test, stress test, serta backup/PITR.
                </p>
              </div>
              <button
                type="button"
                disabled={shRunning}
                onClick={() => void handleRunSystemHealth()}
                className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                <Activity className="h-4 w-4 shrink-0" />
                <span>{shRunning ? 'Memeriksa...' : 'Periksa System Health'}</span>
              </button>
            </div>

            {shReport && (
              <div className="mt-5 space-y-3">
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                  <span className={`rounded-md px-2.5 py-1 font-bold ${statusBadgeClass(shReport.status)}`}>
                    {shReport.status}
                  </span>
                  <span>Tenant: {shReport.tenantCount}</span>
                  <span>PASS: {shReport.counts?.PASS ?? 0}</span>
                  <span>WARNING: {shReport.counts?.WARNING ?? 0}</span>
                  <span>FAIL: {shReport.counts?.FAIL ?? 0}</span>
                  <span className="font-mono text-slate-500">
                    Durasi: {(shReport.durationMs || 0).toLocaleString('id-ID')} ms
                  </span>
                </div>

                {shReport.results.map((t) => {
                  const openTenant = Boolean(expandedShTenants[t.tenantCode]);
                  return (
                    <div
                      key={t.tenantCode}
                      className="rounded-xl border border-slate-200 dark:border-slate-700"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedShTenants((prev) => ({
                            ...prev,
                            [t.tenantCode]: !prev[t.tenantCode],
                          }))
                        }
                        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <span className="flex items-center gap-2">
                          {openTenant ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                          <span>
                            {t.tenantName} ({t.tenantCode})
                          </span>
                        </span>
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(t.status)}`}>
                          {t.status}
                        </span>
                      </button>

                      {openTenant && (
                        <div className="divide-y divide-slate-100 border-t border-slate-200 px-4 py-2 dark:divide-slate-800 dark:border-slate-700">
                          {t.checks.map((c, ci) => {
                            const ckKey = `${t.tenantCode}-${ci}`;
                            const ckOpen = Boolean(expandedShChecks[ckKey]);
                            return (
                              <div key={ckKey} className="py-2.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedShChecks((prev) => ({
                                      ...prev,
                                      [ckKey]: !prev[ckKey],
                                    }))
                                  }
                                  className="flex w-full items-start justify-between gap-2 text-left"
                                >
                                  <div>
                                    <div className="font-bold text-slate-800 dark:text-slate-100">
                                      {c.name}
                                    </div>
                                    <div className="text-[11px] text-slate-500">{c.summary}</div>
                                  </div>
                                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(c.status)}`}>
                                    {c.status}
                                  </span>
                                </button>
                                {ckOpen && c.details && (
                                  <div className="mt-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                                    <ObjectDetailsView data={c.details} />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {canViewHealthHistory && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Riwayat Eksekusi System Health ({healthHistory.length})
              </h3>
              <select
                value={shHistPageSize}
                onChange={(e) => {
                  setShHistPageSize(Number(e.target.value));
                  setShHistPage(0);
                }}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n} / hal
                  </option>
                ))}
              </select>
            </div>

            {/* Mobile Cards: Riwayat Eksekusi System Health */}
            <div className="mt-3 space-y-2 md:hidden">
              {healthHistory.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
                  Belum ada riwayat eksekusi.
                </div>
              ) : (
                healthHistory
                  .slice(shHistPage * shHistPageSize, (shHistPage + 1) * shHistPageSize)
                  .map((h, i) => (
                    <button
                      key={`m-hist-${h.executionId || i}`}
                      type="button"
                      onClick={() => setSelectedHistory(h)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-left text-xs transition-colors active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                          {formatDateTime(h.startedAt || h.finishedAt || h.savedAt)}
                        </span>
                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(h.status)}`}>
                          {h.status || 'INFO'}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-4 gap-1.5 text-center font-mono text-[10px]">
                        <div className="rounded-lg bg-white px-1.5 py-1 dark:bg-slate-900">
                          <div className="text-slate-400">Toko</div>
                          <div className="font-bold text-slate-800 dark:text-slate-100">{h.tenantCount ?? 0}</div>
                        </div>
                        <div className="rounded-lg bg-white px-1.5 py-1 dark:bg-slate-900">
                          <div className="text-emerald-600 dark:text-emerald-400">PASS</div>
                          <div className="font-bold text-emerald-700 dark:text-emerald-300">{h.counts?.PASS ?? 0}</div>
                        </div>
                        <div className="rounded-lg bg-white px-1.5 py-1 dark:bg-slate-900">
                          <div className="text-amber-600 dark:text-amber-400">WARN</div>
                          <div className="font-bold text-amber-700 dark:text-amber-300">{h.counts?.WARNING ?? 0}</div>
                        </div>
                        <div className="rounded-lg bg-white px-1.5 py-1 dark:bg-slate-900">
                          <div className="text-rose-600 dark:text-rose-400">FAIL</div>
                          <div className="font-bold text-rose-700 dark:text-rose-300">{h.counts?.FAIL ?? 0}</div>
                        </div>
                      </div>
                    </button>
                  ))
              )}
            </div>

            <div className="mt-3 hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                  <tr>
                    <th className="px-4 py-2.5">Waktu</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Tenant</th>
                    <th className="px-4 py-2.5">PASS</th>
                    <th className="px-4 py-2.5">WARNING</th>
                    <th className="px-4 py-2.5">FAIL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {healthHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                        Belum ada riwayat eksekusi.
                      </td>
                    </tr>
                  ) : (
                    healthHistory
                      .slice(shHistPage * shHistPageSize, (shHistPage + 1) * shHistPageSize)
                      .map((h, i) => (
                        <tr key={h.executionId || i}>
                          <td className="px-4 py-2.5 font-mono">
                            {formatDateTime(h.startedAt || h.finishedAt || h.savedAt)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(h.status)}`}>
                              {h.status || 'INFO'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono">{h.tenantCount ?? 0}</td>
                          <td className="px-4 py-2.5 font-mono">{h.counts?.PASS ?? 0}</td>
                          <td className="px-4 py-2.5 font-mono">{h.counts?.WARNING ?? 0}</td>
                          <td className="px-4 py-2.5 font-mono">{h.counts?.FAIL ?? 0}</td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
            {healthHistory.length > shHistPageSize && (
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Hal. {shHistPage + 1} / {Math.ceil(healthHistory.length / shHistPageSize)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={shHistPage === 0}
                    onClick={() => setShHistPage((p) => Math.max(0, p - 1))}
                    className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={(shHistPage + 1) * shHistPageSize >= healthHistory.length}
                    onClick={() => setShHistPage((p) => p + 1)}
                    className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
          )}
        </div>
      )}

      {/* ================= 3. DATA INTEGRITY ENGINE ================= */}
      {mode === 'dataIntegrity' && (
        <div className="min-w-0 max-w-full space-y-4 sm:space-y-6">
          {renderTenantPicker()}

          {allowedIeTabs.length === 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-xs font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              Belum ada sub-fitur Data Integrity Engine yang diaktifkan untuk akun atau toko Anda.
            </div>
          ) : (
            <>
              <div className="no-scrollbar flex w-full max-w-full flex-nowrap gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 sm:flex-wrap sm:p-2 dark:border-slate-800 dark:bg-slate-900">
                {(
                  [
                    {id: 'scan', label: '01 · Integrity Scan', allowed: canIeScan},
                    {id: 'diagnosis', label: '02 · Diagnosis & Repair', allowed: canIeDiagnosis},
                    {id: 'stockReconciliation', label: '03 · Rekonsiliasi Stok', allowed: canIeStockRecon},
                    {id: 'recovery', label: '04 · Backup & Recovery', allowed: canIeRecovery},
                    {id: 'prevention', label: '05 · Prevention & Test', allowed: canIePrevention},
                  ] as const
                )
                  .filter((t) => t.allowed)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setIeTab(t.id)}
                      className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                        ieTab === t.id
                          ? 'bg-cyan-700 text-white'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
              </div>

              {/* Tab 1: Integrity Scan */}
              {ieTab === 'scan' && canIeScan && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Integrity Scan Lintas Tenant (Read-Only)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Memeriksa struktur inti, saldo Batch vs Kartu Stok, jurnal PARTIAL/PREPARED,
                    rekonsiliasi mutasi, kelengkapan arsip, dan metadata Backup/PITR.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={ieBusy}
                  onClick={() => void handleRunDataIntegrityScan()}
                  className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  <ShieldAlert className="h-4 w-4" />
                  <span>{ieBusy ? 'Memeriksa...' : 'Periksa Integritas'}</span>
                </button>
              </div>

              {scanReport && (
                <div className="mt-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                    <span className={`rounded-md px-2.5 py-1 font-bold ${statusBadgeClass(scanReport.status)}`}>
                      {scanReport.status}
                    </span>
                    <span>Tenant: {scanReport.tenantCount}</span>
                    <span>PASS: {scanReport.counts?.PASS ?? 0}</span>
                    <span>WARNING: {scanReport.counts?.WARNING ?? 0}</span>
                    <span>FAIL: {scanReport.counts?.FAIL ?? 0}</span>
                  </div>

                  {scanReport.results.map((t) => (
                    <div
                      key={t.tenantCode}
                      className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {t.tenantName} <span className="font-mono text-xs text-slate-500">({t.tenantCode})</span>
                          </div>
                        </div>
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(t.status)}`}>
                          {t.status}
                        </span>
                      </div>
                      <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                        {t.checks.map((c, idx) => {
                          const key = `${t.tenantCode}-${idx}`;
                          const isOpen = Boolean(expandedScanCheck[key]);
                          const isWarnOrFail = String(c.status).toUpperCase() !== 'PASS';
                          return (
                            <div key={key} className="py-2.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedScanCheck((prev) => ({...prev, [key]: !prev[key]}))
                                  }
                                  className="text-left"
                                >
                                  <div className="font-bold text-slate-800 dark:text-slate-100">
                                    {c.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500">{c.summary}</div>
                                </button>
                                <div className="flex items-center gap-2">
                                  <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(c.status)}`}>
                                    {c.status}
                                  </span>
                                  {isOwner && isWarnOrFail && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectAllTenants(false);
                                        setSelectedCodes([t.tenantCode]);
                                        setRepairReason(
                                          `Tindak lanjut Integrity Scan | Temuan: ${c.name} | Status: ${c.status} | Ringkasan: ${c.summary || '-'}. Verifikasi dokumen sumber sebelum koreksi.`,
                                        );
                                        setIeTab('diagnosis');
                                        setDiagSubTab('controlledRepair');
                                        showToast(`Konteks temuan ${t.tenantCode} dibuka di Controlled Repair.`);
                                      }}
                                      className="rounded-lg bg-cyan-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-cyan-800"
                                    >
                                      Siapkan Repair
                                    </button>
                                  )}
                                </div>
                              </div>
                              {isOpen && c.details && (
                                <div className="mt-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                                  <ObjectDetailsView data={c.details} />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Tab 2: Diagnosis & Repair */}
          {ieTab === 'diagnosis' && canIeDiagnosis && (
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="no-scrollbar flex w-full flex-nowrap gap-2 overflow-x-auto border-b border-slate-100 pb-3 sm:flex-wrap dark:border-slate-800">
                {(
                  [
                    {id: 'analysis', label: 'Root Cause & Rekomendasi', ownerOnly: false},
                    {id: 'controlledRepair', label: 'Controlled Repair Executor', ownerOnly: true},
                    {id: 'monitoring', label: 'Riwayat & Monitoring Otomatis', ownerOnly: true},
                  ] as const
                )
                  .filter((s) => !s.ownerOnly || isOwner)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setDiagSubTab(s.id)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                        diagSubTab === s.id
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
              </div>

              {diagSubTab === 'analysis' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() =>
                        void runEngineAction('rootCause', {}, setDiagResults, 'Root Cause Analysis')
                      }
                      className="min-h-[40px] rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0"
                    >
                      Jalankan Root Cause Analysis
                    </button>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() =>
                        void runEngineAction(
                          'repairRecommendations',
                          {},
                          setDiagResults,
                          'Pemetaan Rekomendasi Repair',
                        )
                      }
                      className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold hover:bg-slate-50 sm:min-h-0 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Petakan Rekomendasi Perbaikan
                    </button>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() =>
                        void runEngineAction(
                          'reconcile',
                          {},
                          setDiagResults,
                          'Rekonsiliasi Jurnal Transaksi',
                        )
                      }
                      className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold hover:bg-slate-50 sm:min-h-0 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Rekonsiliasi Transaksi Partial
                    </button>
                  </div>
                  {renderEngineResultTable(diagResults)}
                </div>
              )}

              {diagSubTab === 'controlledRepair' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    Controlled Repair wajib dijalankan untuk <b>tepat satu tenant</b>. Field yang
                    diizinkan: <span className="font-mono">BATCH.Qty</span>,{' '}
                    <span className="font-mono">KARTU_STOK.QtyMasuk</span>, atau{' '}
                    <span className="font-mono">KARTU_STOK.QtyKeluar</span>.
                    {!singleTenantCode && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="font-bold">Pilih 1 Tenant Cepat:</span>
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              setSelectAllTenants(false);
                              setSelectedCodes([e.target.value]);
                            }
                          }}
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                        >
                          <option value="">-- Pilih 1 Toko Aktif --</option>
                          {activeTenants.map((t) => (
                            <option key={t.code} value={t.code}>
                              {t.name} ({t.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Alasan &amp; Dasar Koreksi (min. 20 karakter)
                    </label>
                    <textarea
                      rows={2}
                      value={repairReason}
                      onChange={(e) => setRepairReason(e.target.value)}
                      placeholder="Jelaskan hasil pemeriksaan transaksi sumber, dokumen faktur, dan alasan perubahan..."
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  {/* Mobile Cards: Repair Rows */}
                  <div className="space-y-2.5 md:hidden">
                    {repairRows.map((row, rIdx) => (
                      <div
                        key={`m-rep-${row.id}`}
                        className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/40"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            Baris Perbaikan #{rIdx + 1}
                          </span>
                          <button
                            type="button"
                            disabled={repairRows.length <= 1}
                            onClick={() =>
                              setRepairRows((prev) => prev.filter((x) => x.id !== row.id))
                            }
                            aria-label={`Hapus baris perbaikan ${rIdx + 1}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-600 disabled:opacity-40 dark:border-rose-900 dark:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Hapus</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="text-[10px] font-semibold text-slate-500">Sheet</span>
                            <select
                              value={row.sheet}
                              onChange={(e) => {
                                const nextSheet = e.target.value as 'BATCH' | 'KARTU_STOK';
                                setRepairRows((prev) =>
                                  prev.map((x) =>
                                    x.id === row.id
                                      ? {
                                          ...x,
                                          sheet: nextSheet,
                                          field: nextSheet === 'BATCH' ? 'Qty' : 'QtyMasuk',
                                        }
                                      : x,
                                  ),
                                );
                              }}
                              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              <option value="BATCH">BATCH</option>
                              <option value="KARTU_STOK">KARTU_STOK</option>
                            </select>
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-semibold text-slate-500">Baris (&ge;2)</span>
                            <input
                              type="number"
                              min={2}
                              value={row.row}
                              onChange={(e) =>
                                setRepairRows((prev) =>
                                  prev.map((x) => (x.id === row.id ? {...x, row: e.target.value} : x)),
                                )
                              }
                              placeholder="2"
                              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                          </label>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <label className="block">
                            <span className="text-[10px] font-semibold text-slate-500">Field</span>
                            <select
                              value={row.field}
                              onChange={(e) =>
                                setRepairRows((prev) =>
                                  prev.map((x) =>
                                    x.id === row.id
                                      ? {...x, field: e.target.value as RepairRowInput['field']}
                                      : x,
                                  ),
                                )
                              }
                              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              {row.sheet === 'BATCH' ? (
                                <option value="Qty">Qty</option>
                              ) : (
                                <>
                                  <option value="QtyMasuk">QtyMasuk</option>
                                  <option value="QtyKeluar">QtyKeluar</option>
                                </>
                              )}
                            </select>
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-semibold text-slate-500">Before</span>
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={row.before}
                              onChange={(e) =>
                                setRepairRows((prev) =>
                                  prev.map((x) => (x.id === row.id ? {...x, before: e.target.value} : x)),
                                )
                              }
                              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-semibold text-slate-500">After</span>
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={row.after}
                              onChange={(e) =>
                                setRepairRows((prev) =>
                                  prev.map((x) => (x.id === row.id ? {...x, after: e.target.value} : x)),
                                )
                              }
                              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                          </label>
                        </div>
                        <label className="block">
                          <span className="text-[10px] font-semibold text-slate-500">
                            Bukti Sumber (&ge;10 karakter)
                          </span>
                          <input
                            type="text"
                            value={row.evidence}
                            onChange={(e) =>
                              setRepairRows((prev) =>
                                prev.map((x) => (x.id === row.id ? {...x, evidence: e.target.value} : x)),
                              )
                            }
                            placeholder="No. faktur/struk/opname"
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                        </label>
                      </div>
                    ))}
                  </div>

                  <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-700">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800">
                        <tr>
                          <th className="px-3 py-2">Sheet</th>
                          <th className="px-3 py-2">Baris (&ge;2)</th>
                          <th className="px-3 py-2">Field</th>
                          <th className="px-3 py-2">Before</th>
                          <th className="px-3 py-2">After</th>
                          <th className="px-3 py-2">Bukti Sumber (&ge;10 chr)</th>
                          <th className="px-3 py-2 text-right">Hapus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {repairRows.map((row) => (
                          <tr key={row.id}>
                            <td className="px-2 py-2">
                              <select
                                value={row.sheet}
                                onChange={(e) => {
                                  const nextSheet = e.target.value as 'BATCH' | 'KARTU_STOK';
                                  setRepairRows((prev) =>
                                    prev.map((x) =>
                                      x.id === row.id
                                        ? {
                                            ...x,
                                            sheet: nextSheet,
                                            field: nextSheet === 'BATCH' ? 'Qty' : 'QtyMasuk',
                                          }
                                        : x,
                                    ),
                                  );
                                }}
                                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                              >
                                <option value="BATCH">BATCH</option>
                                <option value="KARTU_STOK">KARTU_STOK</option>
                              </select>
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min={2}
                                value={row.row}
                                onChange={(e) =>
                                  setRepairRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? {...x, row: e.target.value} : x)),
                                  )
                                }
                                placeholder="2"
                                className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <select
                                value={row.field}
                                onChange={(e) =>
                                  setRepairRows((prev) =>
                                    prev.map((x) =>
                                      x.id === row.id
                                        ? {...x, field: e.target.value as RepairRowInput['field']}
                                        : x,
                                    ),
                                  )
                                }
                                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                              >
                                {row.sheet === 'BATCH' ? (
                                  <option value="Qty">Qty</option>
                                ) : (
                                  <>
                                    <option value="QtyMasuk">QtyMasuk</option>
                                    <option value="QtyKeluar">QtyKeluar</option>
                                  </>
                                )}
                              </select>
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={row.before}
                                onChange={(e) =>
                                  setRepairRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? {...x, before: e.target.value} : x)),
                                  )
                                }
                                className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={row.after}
                                onChange={(e) =>
                                  setRepairRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? {...x, after: e.target.value} : x)),
                                  )
                                }
                                className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="text"
                                value={row.evidence}
                                onChange={(e) =>
                                  setRepairRows((prev) =>
                                    prev.map((x) => (x.id === row.id ? {...x, evidence: e.target.value} : x)),
                                  )
                                }
                                placeholder="No. faktur/struk/opname"
                                className="w-full min-w-[160px] rounded-lg border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            </td>
                            <td className="px-2 py-2 text-right">
                              <button
                                type="button"
                                disabled={repairRows.length <= 1}
                                onClick={() =>
                                  setRepairRows((prev) => prev.filter((x) => x.id !== row.id))
                                }
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                    <button
                      type="button"
                      onClick={() => setRepairRows((prev) => [...prev, makeEmptyRepairRow()])}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold sm:min-h-0 dark:border-slate-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Tambah Baris</span>
                    </button>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() => void handleRepairDryRun()}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-cyan-600 px-4 py-2 text-xs font-bold text-cyan-700 hover:bg-cyan-50 sm:min-h-0 dark:text-cyan-300 dark:hover:bg-cyan-950/30"
                    >
                      <FileCheck className="h-3.5 w-3.5" />
                      <span>Simulasi Dry-Run (Read-Only)</span>
                    </button>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() => void handleCreateRepairPlan()}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:min-h-0"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      <span>Buat Repair Plan</span>
                    </button>
                  </div>

                  {dryRunResult && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4 dark:border-slate-700 dark:bg-slate-800/50">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                        <span>Hasil Automated Repair Dry-Run (Tanpa Mutasi)</span>
                        <span className={`rounded-md px-2 py-0.5 ${statusBadgeClass(String(dryRunResult.status || ''))}`}>
                          {String(dryRunResult.status || '')}
                        </span>
                      </div>
                      <ObjectDetailsView data={dryRunResult} />
                    </div>
                  )}

                  {repairPlan && (
                    <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs sm:p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
                      <div className="font-bold text-emerald-800 dark:text-emerald-300">
                        Repair Plan {String(repairPlan.planId)} Siap Dieksekusi (Versi{' '}
                        {String(repairPlan.version || 1)})
                      </div>
                      <div>
                        Domain: <span className="font-mono font-bold">{String(repairPlan.domain || '-')}</span> ·
                        Kedaluwarsa: <span className="font-mono">{formatDateTime(String(repairPlan.expiresAt || ''))}</span>
                      </div>
                      <div className="break-words">
                        Ketik konfirmasi persis:{' '}
                        <code className="rounded bg-white px-2 py-0.5 font-mono font-bold text-slate-900 dark:bg-slate-900 dark:text-white">
                          {String(repairPlan.confirmation)}
                        </code>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={repairConfirmText}
                          onChange={(e) => setRepairConfirmText(e.target.value)}
                          placeholder={String(repairPlan.confirmation)}
                          className="min-h-[40px] flex-1 rounded-xl border border-emerald-300 bg-white px-3 py-2 font-mono text-xs sm:min-h-0 dark:border-emerald-800 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          disabled={ieBusy}
                          onClick={() => void handleExecuteRepairPlan()}
                          className="min-h-[40px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 sm:min-h-0"
                        >
                          Eksekusi Repair Plan
                        </button>
                      </div>
                    </div>
                  )}

                  {repairExecResult && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4 dark:border-slate-700 dark:bg-slate-800/50">
                      <div className="mb-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        Hasil Eksekusi &amp; Post-Repair Assurance
                      </div>
                      <ObjectDetailsView data={repairExecResult} />
                    </div>
                  )}
                </div>
              )}

              {diagSubTab === 'monitoring' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:p-4 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">
                          Monitoring Integritas Otomatis Terjadwal (Global)
                        </div>
                        <div className="text-slate-500">
                          Status:{' '}
                          <span className="font-bold">
                            {monitoringStatus?.enabled ? `AKTIF (setiap ${monitoringStatus.intervalHours} jam)` : 'NONAKTIF'}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                        <select
                          value={monitorHours}
                          onChange={(e) => setMonitorHours(Number(e.target.value))}
                          className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:min-h-0 dark:border-slate-700 dark:bg-slate-900"
                        >
                          {[1, 6, 12, 24].map((h) => (
                            <option key={h} value={h}>
                              Setiap {h} Jam
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={ieBusy}
                          onClick={async () => {
                            setIeBusy(true);
                            try {
                              await apotekApi.call('installIntegrityMonitoring', monitorHours);
                              showToast(`Monitoring otomatis diaktifkan (${monitorHours} jam).`);
                              await loadMonitoringStatus();
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Gagal mengaktifkan.', 'error');
                            } finally {
                              setIeBusy(false);
                            }
                          }}
                          className="min-h-[38px] rounded-xl bg-cyan-700 px-3.5 py-1.5 font-bold text-white hover:bg-cyan-800 sm:min-h-0"
                        >
                          Aktifkan Monitoring
                        </button>
                        <button
                          type="button"
                          disabled={ieBusy}
                          onClick={async () => {
                            setIeBusy(true);
                            try {
                              await apotekApi.call('disableIntegrityMonitoring');
                              showToast('Monitoring otomatis dinonaktifkan.');
                              await loadMonitoringStatus();
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Gagal menonaktifkan.', 'error');
                            } finally {
                              setIeBusy(false);
                            }
                          }}
                          className="min-h-[38px] rounded-xl border border-rose-300 px-3.5 py-1.5 font-bold text-rose-700 hover:bg-rose-50 sm:min-h-0 dark:border-rose-900 dark:text-rose-300"
                        >
                          Matikan
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Riwayat Controlled Repair ({singleTenantCode || 'Pilih 1 Tenant'})
                    </h4>
                    <button
                      type="button"
                      disabled={ieBusy || !singleTenantCode}
                      onClick={() => void handleLoadRepairHistory()}
                      className="min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold disabled:opacity-40 sm:min-h-0 dark:border-slate-700"
                    >
                      Muat Riwayat Perbaikan
                    </button>
                  </div>

                  {repairHistory.length > 0 && (
                    <>
                      {/* Mobile Cards */}
                      <div className="space-y-2 md:hidden">
                        {repairHistory.map((row, idx) => {
                          const entries = Object.entries(row);
                          const titleVal = String(
                            row.planId ?? row.id ?? row.action ?? row.target ?? `Riwayat #${idx + 1}`,
                          );
                          const statusVal = row.status ?? row.result ?? row.hasil;
                          const timeVal = row.timestamp ?? row.createdAt ?? row.executedAt ?? row.tanggal;
                          const subtitle =
                            entries.find(([k]) => !/planId|id|status|result|hasil|timestamp|createdAt|executedAt|tanggal/i.test(k));
                          return (
                            <button
                              key={`m-rep-${idx}`}
                              type="button"
                              onClick={() => setSelectedRepairHistory(row)}
                              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800/40"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                                    {titleVal}
                                  </div>
                                  {timeVal !== undefined && timeVal !== null && timeVal !== '' && (
                                    <div className="text-[11px] text-slate-500">
                                      {formatDateTime(String(timeVal))}
                                    </div>
                                  )}
                                </div>
                                {statusVal !== undefined && statusVal !== null && statusVal !== '' && (
                                  <span
                                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(statusVal))}`}
                                  >
                                    {String(statusVal)}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5 text-[11px] dark:border-slate-700/70">
                                <span className="truncate text-slate-500">
                                  {subtitle ? `${subtitle[0]}: ${String(subtitle[1] ?? '—')}` : `${entries.length} kolom detail`}
                                </span>
                                <span className="shrink-0 font-semibold text-cyan-700 dark:text-cyan-400">
                                  Detail ›
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      {/* Desktop Table */}
                      <div className="hidden md:block">
                        <ObjectDetailsView data={{riwayat: repairHistory}} />
                      </div>
                    </>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Tab 3: Rekonsiliasi Stok */}
          {ieTab === 'stockReconciliation' && canIeStockRecon && (
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="no-scrollbar flex w-full flex-nowrap gap-2 overflow-x-auto sm:flex-wrap">
                {(
                  [
                    {id: 'stockCore', label: 'Master, Batch & Kartu Stok', ownerOnly: false},
                    {id: 'stockTransactions', label: 'Transaksi & Jurnal', ownerOnly: false},
                    {id: 'stockOrphans', label: 'Mutasi Yatim & Duplikasi', ownerOnly: false},
                    {id: 'stockRecoveryPreview', label: 'Kandidat Recovery', ownerOnly: false},
                    {id: 'stockSafety', label: 'Uji Concurrency & Isolasi', ownerOnly: true},
                  ] as const
                )
                  .filter((s) => !s.ownerOnly || isOwner)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStockSubTab(s.id)}
                      className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap ${
                        stockSubTab === s.id
                          ? 'bg-cyan-700 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800/50">
                <span>Jalankan pemeriksaan diagnostik read-only pada tenant terpilih.</span>
                <button
                  type="button"
                  disabled={ieBusy}
                  onClick={() => void runEngineAction(stockSubTab, {}, setStockActionRes)}
                  className="rounded-xl bg-cyan-700 px-4 py-2 font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  {ieBusy ? 'Memproses...' : 'Jalankan Pemeriksaan'}
                </button>
              </div>
              {renderEngineResultTable(stockActionRes)}
            </section>
          )}

          {/* Tab 4: Backup & Recovery */}
          {ieTab === 'recovery' && canIeRecovery && (
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="no-scrollbar flex w-full flex-nowrap gap-2 overflow-x-auto sm:flex-wrap">
                {(
                  [
                    {id: 'backupStatus', label: 'Status Backup', ownerOnly: false},
                    {id: 'backupNow', label: 'Backup Manual Drive', ownerOnly: true},
                    {id: 'backupValidate', label: 'Validasi Backup Drive', ownerOnly: false},
                    {id: 'backupDryRun', label: 'Restore Dry-Run (JSON)', ownerOnly: false},
                    {id: 'pitr', label: 'PITR Snapshot', ownerOnly: false},
                  ] as const
                )
                  .filter((s) => !s.ownerOnly || isOwner)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setRecSubTab(s.id)}
                      className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap ${
                        recSubTab === s.id
                          ? 'bg-cyan-700 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800/50">
                {recSubTab === 'backupDryRun' ? (
                  <>
                    <span>Validasi file JSON cadangan tanpa menulis ke database tenant terpilih.</span>
                    <input
                      ref={dryRunFileRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleBackupDryRunFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() => dryRunFileRef.current?.click()}
                      className="rounded-xl bg-cyan-700 px-4 py-2 font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                    >
                      Pilih File JSON &amp; Dry-Run
                    </button>
                  </>
                ) : recSubTab === 'pitr' ? (
                  <>
                    <span>
                      {isOwner
                        ? 'Periksa status snapshot PITR atau buat baseline snapshot baru.'
                        : 'Periksa status snapshot PITR toko aktif (Read-Only).'}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={ieBusy}
                        onClick={() =>
                          void runEngineAction('pitrStatus', {}, setRecActionRes, 'Status PITR')
                        }
                        className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-bold dark:border-slate-700 dark:bg-slate-900"
                      >
                        Status PITR
                      </button>
                      {isOwner && (
                        <button
                          type="button"
                          disabled={ieBusy}
                          onClick={() =>
                            void runEngineAction('pitrBaseline', {}, setRecActionRes, 'Baseline PITR')
                          }
                          className="rounded-xl bg-cyan-700 px-3.5 py-2 font-bold text-white hover:bg-cyan-800"
                        >
                          Buat Baseline PITR
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <span>Eksekusi operasi backup pada tenant yang dipilih.</span>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() => void runEngineAction(recSubTab, {}, setRecActionRes)}
                      className="rounded-xl bg-cyan-700 px-4 py-2 font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                    >
                      {ieBusy ? 'Memproses...' : 'Jalankan'}
                    </button>
                  </>
                )}
              </div>

              {renderEngineResultTable(recActionRes)}
            </section>
          )}

          {/* Tab 5: Prevention & Test */}
          {ieTab === 'prevention' && canIePrevention && (
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="no-scrollbar flex w-full flex-nowrap gap-2 overflow-x-auto sm:flex-wrap">
                {(
                  [
                    {id: 'spreadsheetHealth', label: 'Kapasitas Spreadsheet', ownerOnly: false},
                    {id: 'stressTest', label: 'Read-only Stress Test', ownerOnly: false},
                    {id: 'failureInjection', label: 'Failure Injection Terisolasi', ownerOnly: true},
                    {id: 'postTxReport', label: 'Post-Transaction Validation', ownerOnly: false},
                    {id: 'recoveryAudit', label: 'Recovery Audit & WAL Snapshot', ownerOnly: false},
                  ] as const
                )
                  .filter((s) => !s.ownerOnly || isOwner)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setPrevSubTab(s.id)}
                      className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap ${
                        prevSubTab === s.id
                          ? 'bg-cyan-700 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
              </div>

              {(prevSubTab === 'spreadsheetHealth' || prevSubTab === 'stressTest') && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800/50">
                    <span>
                      {prevSubTab === 'spreadsheetHealth'
                        ? 'Mengukur ukuran file, baris, dan kuota sel Spreadsheet tenant terpilih.'
                        : 'Menguji respons baca berurutan tanpa mengubah data operasional.'}
                    </span>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() => void runEngineAction(prevSubTab, {}, setPrevActionRes)}
                      className="rounded-xl bg-cyan-700 px-4 py-2 font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                    >
                      {ieBusy ? 'Memproses...' : 'Jalankan'}
                    </button>
                  </div>
                  {renderEngineResultTable(prevActionRes)}
                </div>
              )}

              {prevSubTab === 'failureInjection' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800/50">
                    <span>
                      Membuat Spreadsheet sementara terisolasi untuk menguji kegagalan parsial &amp;
                      rollback tanpa menyentuh data produksi.
                    </span>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={async () => {
                        const ok = await askConfirm({
                          title: 'Failure Injection Terisolasi',
                          message:
                            'Sistem membuat file Spreadsheet uji sementara lalu memindahkannya ke Trash setelah verifikasi. Lanjutkan?',
                          confirmText: 'Jalankan Pengujian',
                          danger: true,
                        });
                        if (!ok) return;
                        setIeBusy(true);
                        try {
                          const r = await apotekApi.call<Record<string, unknown>>(
                            'runTahap4DFailureInjectionSuite',
                          );
                          setFailureRes(r);
                          showToast('Failure Injection Suite selesai.');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Pengujian gagal.', 'error');
                        } finally {
                          setIeBusy(false);
                        }
                      }}
                      className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {ieBusy ? 'Menguji...' : 'Jalankan Failure Injection'}
                    </button>
                  </div>
                  {failureRes && (
                    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                      <ObjectDetailsView data={failureRes} />
                    </div>
                  )}
                </div>
              )}

              {prevSubTab === 'postTxReport' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex gap-3 text-xs">
                      <span className="font-bold">Total: {postTxTotals.total}</span>
                      <span className="font-bold text-emerald-700">PASS: {postTxTotals.pass}</span>
                      <span className="font-bold text-rose-700">FAIL: {postTxTotals.fail}</span>
                    </div>
                    <button
                      type="button"
                      disabled={ieBusy}
                      onClick={() => void handleLoadPostTx()}
                      className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                    >
                      Muat Hasil Validasi
                    </button>
                  </div>
                  {postTxRows.length > 0 && <ObjectDetailsView data={{validasi: postTxRows}} />}
                </div>
              )}

              {prevSubTab === 'recoveryAudit' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800/50">
                    <span>
                      Recovery &amp; WAL membutuhkan tepat 1 toko terpilih:{' '}
                      <b>{singleTenantCode || 'Belum dipilih'}</b>
                    </span>
                    <button
                      type="button"
                      disabled={ieBusy || !singleTenantCode}
                      onClick={() => void handleLoadRecoveryAndWal()}
                      className="rounded-xl bg-cyan-700 px-4 py-2 font-bold text-white hover:bg-cyan-800 disabled:opacity-40"
                    >
                      Muat WAL, Antrean &amp; Audit Trail
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-700">
                      <div className="font-bold text-slate-900 dark:text-white">
                        Verifikasi &amp; Pemulihan Jurnal WAL
                      </div>
                      <input
                        type="text"
                        value={walJournalId}
                        onChange={(e) => setWalJournalId(e.target.value)}
                        placeholder="ID Transaction Journal"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={ieBusy || !singleTenantCode}
                          onClick={() => void handleVerifyWal()}
                          className="rounded-xl border border-slate-300 px-3 py-1.5 font-bold disabled:opacity-40 dark:border-slate-700"
                        >
                          Verifikasi Snapshot WAL
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            disabled={ieBusy || !singleTenantCode}
                            onClick={() => void handleRecoverStaleWal()}
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-40"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Pulihkan Jurnal Terputus</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isOwner && (
                      <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-700">
                        <div className="font-bold text-slate-900 dark:text-white">
                          Manual Rollback Repair Plan (Status APPLIED)
                        </div>
                        <input
                          type="text"
                          value={rollbackPlanId}
                          onChange={(e) => setRollbackPlanId(e.target.value)}
                          placeholder="Repair Plan ID"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-800"
                        />
                        <input
                          type="text"
                          value={rollbackConfirm}
                          onChange={(e) => setRollbackConfirm(e.target.value)}
                          placeholder="ROLLBACK REPAIR [PLAN_ID]"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          disabled={ieBusy || !singleTenantCode}
                          onClick={() => void handleManualRollbackPlan()}
                          className="rounded-xl bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-40"
                        >
                          Rollback Repair
                        </button>
                      </div>
                    )}
                  </div>

                  {walActionResult && <ObjectDetailsView data={walActionResult} />}
                  {walReport && <ObjectDetailsView data={{walSnapshot: walReport}} />}
                  {recoveryQueue.length > 0 && <ObjectDetailsView data={{antreanPartial: recoveryQueue}} />}
                  {recoveryAudit.length > 0 && <ObjectDetailsView data={{auditTrail: recoveryAudit}} />}
                </div>
              )}
            </section>
          )}
            </>
          )}
        </div>
      )}

      {/* ================= 4. DATA ARCHIVING & RETENSI ================= */}
      {mode === 'dataArchiving' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Arsip &amp; Retensi Data (Tenant Aktif)
                </h2>
                <p className="text-xs text-slate-500">
                  Pindahkan transaksi lama (Penjualan, Pembelian, Retur, Opname) ke sheet arsip agar
                  database operasional tetap ringan.
                </p>
              </div>
              <button
                type="button"
                disabled={archLoading}
                onClick={() => void loadSingleArchiveStatus()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${archLoading ? 'animate-spin' : ''}`} />
                <span>Segarkan</span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-3 dark:bg-slate-800/60">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Periode Retensi Data Aktif
                </label>
                <select
                  value={archRetention}
                  disabled={!canArchiveSettings || archBusy}
                  onChange={(e) => setArchRetention(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
                >
                  {ARCHIVE_RETENTION_OPTIONS.map((opt) => (
                    <option key={opt.days} value={opt.days}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900">
                  <input
                    type="checkbox"
                    checked={archEnabled}
                    disabled={!canArchiveSettings || archBusy}
                    onChange={(e) => setArchEnabled(e.target.checked)}
                    className="h-4 w-4 accent-cyan-700"
                  />
                  <span>Pengarsipan Otomatis ({archEnabled ? 'Aktif' : 'Nonaktif'})</span>
                </label>
              </div>
              <div className="flex items-end gap-2">
                {canArchiveSettings && (
                  <button
                    type="button"
                    disabled={archBusy}
                    onClick={() => void handleSaveArchiveSettings()}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                  >
                    Simpan Pengaturan
                  </button>
                )}
                {canArchiveExecute && (
                  <button
                    type="button"
                    disabled={archBusy}
                    onClick={() => void handleRunArchiveNow()}
                    className="rounded-xl border border-amber-400 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                  >
                    Arsipkan Sekarang
                  </button>
                )}
              </div>
            </div>

            {archStatus && (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
                  <span>
                    Trigger Harian:{' '}
                    <b>{archStatus.scheduled ? 'Terpasang' : 'Belum terpasang'}</b>
                  </span>
                  <span>
                    Eksekusi Terakhir: <b>{archStatus.lastRun || 'Belum pernah'}</b>
                  </span>
                </div>
                {/* Mobile Cards: Status Arsip */}
                <div className="space-y-2 md:hidden">
                  {(archStatus.sources || []).map((s) => (
                    <div
                      key={`m-arch-${s.source}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {s.source}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Arsip: {s.archive}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
                        <div className="rounded-lg bg-white px-2.5 py-1.5 dark:bg-slate-900">
                          <span className="text-slate-500">Aktif:</span>{' '}
                          <strong className="text-slate-900 dark:text-white">{s.activeRows}</strong>
                        </div>
                        <div className="rounded-lg bg-white px-2.5 py-1.5 dark:bg-slate-900">
                          <span className="text-slate-500">Arsip:</span>{' '}
                          <strong className="text-cyan-700 dark:text-cyan-400">{s.archivedRows}</strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                      <tr>
                        <th className="px-4 py-2.5">Sheet Aktif</th>
                        <th className="px-4 py-2.5 text-right">Baris Aktif</th>
                        <th className="px-4 py-2.5">Sheet Arsip</th>
                        <th className="px-4 py-2.5 text-right">Baris Arsip</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(archStatus.sources || []).map((s) => (
                        <tr key={s.source}>
                          <td className="px-4 py-2.5 font-mono font-semibold">{s.source}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {s.activeRows}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-500">{s.archive}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {s.archivedRows}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {archRunResult && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                <ObjectDetailsView data={archRunResult} />
              </div>
            )}
          </section>

          {isOwner && (
            <>
              {renderTenantPicker()}

              <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Pengarsipan Lintas Toko (Owner Control)
                </h3>
                <p className="text-xs text-slate-500">
                  Muat status arsip seluruh toko terpilih dan jalankan pengarsipan per toko secara
                  eksplisit.
                </p>
              </div>
              <button
                type="button"
                disabled={archBusy}
                onClick={() => void handleLoadMultiTenantArchives()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" />
                <span>Muat Status Arsip Lintas Toko</span>
              </button>
            </div>

            {multiArchStatuses.length > 0 && (
              <>
              {/* Mobile Cards: Pengarsipan Lintas Toko */}
              <div className="mt-4 space-y-2.5 md:hidden">
                {multiArchStatuses.map((item) => (
                  <div
                    key={`m-march-${item.tenantCode}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-900 dark:text-white">
                          {item.tenantName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {item.tenantCode}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(item.status.enabled ? 'PASS' : 'WARNING')}`}>
                        {item.status.enabled ? 'AKTIF' : 'NONAKTIF'}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">Retensi: {item.status.retentionDays} hari</span>
                      <span className="truncate">{item.status.lastRun || 'Belum pernah'}</span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
                      <button
                        type="button"
                        disabled={archBusy}
                        onClick={() =>
                          void handleSaveTenantArchive(
                            item.tenantCode,
                            item.status.retentionDays || 730,
                            !item.status.enabled,
                          )
                        }
                        className="min-h-[36px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                      >
                        {item.status.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        disabled={archBusy}
                        onClick={() => void handleRunTenantArchive(item.tenantCode)}
                        className="min-h-[36px] flex-1 rounded-lg bg-cyan-700 px-2.5 py-1.5 text-[11px] font-bold text-white"
                      >
                        Arsipkan
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                    <tr>
                      <th className="px-4 py-2.5">Toko</th>
                      <th className="px-4 py-2.5">Otomatis</th>
                      <th className="px-4 py-2.5">Retensi</th>
                      <th className="px-4 py-2.5">Terakhir Jalan</th>
                      <th className="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {multiArchStatuses.map((item) => (
                      <tr key={item.tenantCode}>
                        <td className="px-4 py-2.5">
                          <div className="font-bold">{item.tenantName}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {item.tenantCode}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(item.status.enabled ? 'PASS' : 'WARNING')}`}>
                            {item.status.enabled ? 'AKTIF' : 'NONAKTIF'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono">{item.status.retentionDays} hari</td>
                        <td className="px-4 py-2.5 text-slate-500">
                          {item.status.lastRun || 'Belum pernah'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={archBusy}
                              onClick={() =>
                                void handleSaveTenantArchive(
                                  item.tenantCode,
                                  item.status.retentionDays || 730,
                                  !item.status.enabled,
                                )
                              }
                              className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                            >
                              {item.status.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              disabled={archBusy}
                              onClick={() => void handleRunTenantArchive(item.tenantCode)}
                              className="rounded-lg bg-cyan-700 px-2.5 py-1 font-bold text-white hover:bg-cyan-800"
                            >
                              Arsipkan
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
              </section>
            </>
          )}
        </div>
      )}

      {/* ================= HEALTH HISTORY DETAIL BOTTOM SHEET ================= */}
      <AnimatedDataSheet data={selectedHistory}>
        {(h, anim) => (
          <div
            onClick={() => setSelectedHistory(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detail Riwayat System Health"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                    Riwayat System Health
                  </div>
                  <h3 className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {formatDateTime(h.startedAt || h.finishedAt || h.savedAt)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHistory(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70">
                <span className="text-slate-500 dark:text-slate-400">Status Eksekusi</span>
                <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(h.status)}`}>
                  {h.status || 'INFO'}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500">Jumlah Toko</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
                    {h.tenantCount ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400">PASS</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-emerald-700 dark:text-emerald-300">
                    {h.counts?.PASS ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <div className="text-[10px] text-amber-700 dark:text-amber-400">WARNING</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-amber-700 dark:text-amber-300">
                    {h.counts?.WARNING ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-2.5 dark:border-rose-900/60 dark:bg-rose-950/20">
                  <div className="text-[10px] text-rose-700 dark:text-rose-400">FAIL</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-rose-700 dark:text-rose-300">
                    {h.counts?.FAIL ?? 0}
                  </div>
                </div>
              </div>
              {h.executionId && (
                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  ID: {h.executionId}
                </div>
              )}
              <button
                type="button"
                onClick={() => setSelectedHistory(null)}
                className="mt-4 min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      {/* ================= ENGINE RESULT DETAIL BOTTOM SHEET ================= */}
      <AnimatedDataSheet data={selectedEngineResult}>
        {(item, anim) => (
          <div
            onClick={() => setSelectedEngineResult(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {item.result.tenantName || item.result.tenantCode}
                    </h3>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(item.result.error ? 'FAIL' : 'PASS')}`}
                    >
                      {item.result.error ? 'GAGAL' : 'SELESAI'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {item.action} · <span className="font-mono">{item.result.tenantCode}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEngineResult(null)}
                  className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="sheet-scroll-body flex-1 overflow-y-auto p-4 sm:p-5">
                {item.result.error ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                    {item.result.error}
                  </div>
                ) : (
                  <ObjectDetailsView data={item.result.data} />
                )}
              </div>
              <div className="border-t border-slate-200 p-3 sm:hidden dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedEngineResult(null)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      {/* ================= REPAIR HISTORY DETAIL BOTTOM SHEET ================= */}
      <AnimatedDataSheet data={selectedRepairHistory}>
        {(row, anim) => (
          <div
            onClick={() => setSelectedRepairHistory(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Detail Riwayat Repair
                  </h3>
                  <p className="truncate font-mono text-[11px] text-slate-500">
                    {String(row.planId ?? row.id ?? singleTenantCode ?? '-')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRepairHistory(null)}
                  className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="sheet-scroll-body flex-1 space-y-2 overflow-y-auto p-4 text-xs sm:p-5">
                {Object.entries(row).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/40"
                  >
                    <span className="shrink-0 font-semibold text-slate-500">{k}</span>
                    <span className="min-w-0 break-words text-right font-mono font-semibold text-slate-900 dark:text-white">
                      {v === null || v === undefined || v === ''
                        ? '—'
                        : typeof v === 'object'
                          ? JSON.stringify(v)
                          : String(v)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-200 p-3 sm:hidden dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedRepairHistory(null)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      {/* ================= KPI DETAIL MODAL / BOTTOM SHEET ================= */}
      <AnimatedDataSheet data={kpiModalKey}>
        {(activeKpiKey, anim) => (
        <div
          onClick={() => setKpiModalKey(null)}
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:max-h-[88vh] sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Rincian Penilaian KPI: {kpiDefinitions[activeKpiKey].title}
                </h3>
                <p className="text-xs text-slate-500">{kpiDefinitions[activeKpiKey].desc}</p>
              </div>
              <button
                type="button"
                onClick={() => setKpiModalKey(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="sheet-scroll-body flex-1 space-y-4 overflow-y-auto p-4 text-xs sm:p-5">
              <input
                type="search"
                value={kpiTenantFilter}
                onChange={(e) => setKpiTenantFilter(e.target.value)}
                placeholder="Cari nama atau kode toko..."
                className="w-full max-w-sm rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              {/* Mobile Cards */}
              <div className="space-y-2 md:hidden">
                {tenantScoreList
                  .filter(
                    (t) =>
                      !kpiTenantFilter.trim() ||
                      `${t.tenantName} ${t.tenantCode}`
                        .toLowerCase()
                        .includes(kpiTenantFilter.trim().toLowerCase()),
                  )
                  .map((t) => {
                    const relevant = (activeKpiKey === 'performance' ? t.health : t.all).filter(
                      kpiDefinitions[activeKpiKey].match,
                    );
                    const sc = scoreChecks(relevant);
                    return (
                      <div
                        key={`m-kpi-${t.tenantCode}`}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900 dark:text-white">{t.tenantName}</div>
                            <div className="font-mono text-[10px] text-slate-500">{t.tenantCode}</div>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-black text-cyan-700 dark:text-cyan-400">
                            {sc.score == null ? '—' : `${sc.score}/100`}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            P:{sc.pass} · W:{sc.warn} · F:{sc.fail}
                          </span>
                          <button
                            type="button"
                            onClick={() => setKpiSelectedTenant(t.tenantCode)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-400"
                          >
                            Detail
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                <table className="w-full min-w-[580px] text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                    <tr>
                      <th className="px-4 py-2.5">Toko</th>
                      <th className="px-4 py-2.5 text-center">Skor KPI</th>
                      <th className="px-4 py-2.5 text-center">Pass</th>
                      <th className="px-4 py-2.5 text-center">Warning</th>
                      <th className="px-4 py-2.5 text-center">Fail</th>
                      <th className="px-4 py-2.5 text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tenantScoreList
                      .filter(
                        (t) =>
                          !kpiTenantFilter.trim() ||
                          `${t.tenantName} ${t.tenantCode}`
                            .toLowerCase()
                            .includes(kpiTenantFilter.trim().toLowerCase()),
                      )
                      .map((t) => {
                        const relevant = (activeKpiKey === 'performance' ? t.health : t.all).filter(
                          kpiDefinitions[activeKpiKey].match,
                        );
                        const sc = scoreChecks(relevant);
                        return (
                          <tr key={t.tenantCode}>
                            <td className="px-4 py-2.5">
                              <div className="font-bold">{t.tenantName}</div>
                              <div className="font-mono text-[10px] text-slate-500">
                                {t.tenantCode}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono font-bold">
                              {sc.score == null ? '—' : `${sc.score}/100`}
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono">{sc.pass}</td>
                            <td className="px-4 py-2.5 text-center font-mono">{sc.warn}</td>
                            <td className="px-4 py-2.5 text-center font-mono">{sc.fail}</td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => setKpiSelectedTenant(t.tenantCode)}
                                className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-cyan-700 hover:bg-cyan-50 dark:border-slate-700 dark:text-cyan-400"
                              >
                                Detail
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>

              {kpiSelectedTenant && (() => {
                const target = tenantScoreList.find((x) => x.tenantCode === kpiSelectedTenant);
                if (!target) return null;
                const checks = (activeKpiKey === 'performance' ? target.health : target.all).filter(
                  kpiDefinitions[activeKpiKey].match,
                );
                return (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        Pemeriksaan {target.tenantName} ({target.tenantCode})
                      </span>
                      <button
                        type="button"
                        onClick={() => setKpiSelectedTenant('')}
                        className="text-cyan-700 hover:underline dark:text-cyan-400"
                      >
                        Tutup
                      </button>
                    </div>
                    {checks.map((c, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-2 rounded-lg bg-white p-2.5 dark:bg-slate-900"
                      >
                        <div>
                          <div className="font-semibold">{c.name}</div>
                          <div className="text-[11px] text-slate-500">{c.summary}</div>
                        </div>
                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(c.status)}`}>
                          {c.status}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
        )}
      </AnimatedDataSheet>

      {/* ================= TENANT SCORE RECAP MODAL / BOTTOM SHEET ================= */}
      <AnimatedDataSheet data={tenantModalOpen ? true : null}>
        {(_open, anim) => (
        <div
          onClick={() => setTenantModalOpen(false)}
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:max-h-[88vh] sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Rekap Skor Kesehatan &amp; Integritas per Toko
                </h3>
                <p className="text-xs text-slate-500">
                  PASS = 1, WARNING = 0,5, FAIL = 0.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTenantModalOpen(false)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="sheet-scroll-body flex-1 space-y-4 overflow-y-auto p-4 text-xs sm:p-5">
              <input
                type="search"
                value={tenantModalFilter}
                onChange={(e) => setTenantModalFilter(e.target.value)}
                placeholder="Cari toko/apotek..."
                className="w-full max-w-sm rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              {/* Mobile Cards */}
              <div className="space-y-2 md:hidden">
                {tenantScoreList
                  .filter(
                    (t) =>
                      !tenantModalFilter.trim() ||
                      `${t.tenantName} ${t.tenantCode}`
                        .toLowerCase()
                        .includes(tenantModalFilter.trim().toLowerCase()),
                  )
                  .map((t) => (
                    <div
                      key={`m-trc-${t.tenantCode}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900 dark:text-white">{t.tenantName}</div>
                          <div className="font-mono text-[10px] text-slate-500">{t.tenantCode}</div>
                        </div>
                        <span className="shrink-0 font-mono text-sm font-black text-cyan-700 dark:text-cyan-400">
                          {t.overall.score == null ? '—' : `${t.overall.score}/100`}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          P:{t.overall.pass} · W:{t.overall.warn} · F:{t.overall.fail}
                        </span>
                        <button
                          type="button"
                          onClick={() => setTenantModalSelected(t.tenantCode)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-400"
                        >
                          Detail
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                <table className="w-full min-w-[580px] text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/70">
                    <tr>
                      <th className="px-4 py-2.5">Toko</th>
                      <th className="px-4 py-2.5 text-center">Skor Gabungan</th>
                      <th className="px-4 py-2.5 text-center">Pass</th>
                      <th className="px-4 py-2.5 text-center">Warning</th>
                      <th className="px-4 py-2.5 text-center">Fail</th>
                      <th className="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tenantScoreList
                      .filter(
                        (t) =>
                          !tenantModalFilter.trim() ||
                          `${t.tenantName} ${t.tenantCode}`
                            .toLowerCase()
                            .includes(tenantModalFilter.trim().toLowerCase()),
                      )
                      .map((t) => (
                        <tr key={t.tenantCode}>
                          <td className="px-4 py-2.5">
                            <div className="font-bold">{t.tenantName}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {t.tenantCode}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-bold">
                            {t.overall.score == null ? '—' : `${t.overall.score}/100`}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono">{t.overall.pass}</td>
                          <td className="px-4 py-2.5 text-center font-mono">{t.overall.warn}</td>
                          <td className="px-4 py-2.5 text-center font-mono">{t.overall.fail}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setTenantModalSelected(t.tenantCode)}
                              className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-cyan-700 hover:bg-cyan-50 dark:border-slate-700 dark:text-cyan-400"
                            >
                              Detail
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              {tenantModalSelected && (() => {
                const target = tenantScoreList.find((x) => x.tenantCode === tenantModalSelected);
                if (!target) return null;
                return (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        Rincian {target.tenantName} ({target.tenantCode})
                      </span>
                      <button
                        type="button"
                        onClick={() => setTenantModalSelected('')}
                        className="text-cyan-700 hover:underline dark:text-cyan-400"
                      >
                        Tutup
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                        <div className="text-[11px] text-slate-500">Gabungan</div>
                        <div className="text-base font-bold">
                          {target.overall.score ?? '—'}/100
                        </div>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                        <div className="text-[11px] text-slate-500">System Health</div>
                        <div className="text-base font-bold">
                          {target.healthScore.score ?? '—'}/100
                        </div>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                        <div className="text-[11px] text-slate-500">Integritas Data</div>
                        <div className="text-base font-bold">
                          {target.integrityScore.score ?? '—'}/100
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {target.all.map((c, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 dark:bg-slate-900"
                        >
                          <span>{c.name}</span>
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(c.status)}`}>
                            {c.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
        )}
      </AnimatedDataSheet>
    </div>
  );
};
