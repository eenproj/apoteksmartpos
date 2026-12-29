import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  GitMerge,
  Globe,
  HardDrive,
  MonitorSmartphone,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {
  clearInventorySwrCaches,
  SW_RUNTIME_CACHE_RULES_SUMMARY,
} from '../constants/swRuntimeCache';
import {AnimatedDataSheet} from './AnimatedSheet';
import {OfflineConflictCompareModal} from './OfflineConflictCompareModal';
import {
  AuditDateRangeBar,
  AuditDeviceBadge,
  AuditExportButtons,
  exportAuditRowsCsv,
  exportAuditRowsExcel,
} from './AuditLogControls';
import {
  apotekApi,
  type ApiDiagnosticLogEntry,
  type CacheTelemetryStats,
} from '../services/apotekApi';
import {
  collectUniqueAuditDevices,
  extractDeviceFromAuditRow,
  extractIpFromAuditRow,
  filterAuditRows,
} from '../services/deviceInfo';
import {
  clearReadSnapshots,
  getReadSnapshotStats,
  type ReadSnapshotStats,
} from '../services/readSnapshotCache';
import {
  DEFAULT_MAX_AUTO_RETRIES,
  DEFAULT_OFFLINE_RETRY_POLICY,
  detectLocalQueueConflicts,
  formatDurationCompactId,
  normalizeRetryPolicy,
  previewRetrySchedule,
} from '../services/offlineQueue';
import type {
  OfflineConflictType,
  OfflineMutationKind,
  OfflineMutationQueueItem,
  OfflineQueueStatus,
  OfflineRetryPolicy,
  OfflineSaleQueueItem,
} from '../types/apotek';

type QueueStatusTab = 'all' | 'pending' | 'conflict' | 'failed' | 'synced';
type QueueKindFilter = 'all' | 'sale' | OfflineMutationKind;

interface UnifiedQueueEntry {
  key: string;
  id: string;
  source: 'sale' | 'mutation';
  kind: 'sale' | OfflineMutationKind;
  label: string;
  subtitle: string;
  itemCountLabel: string;
  amountLabel: string;
  status: OfflineQueueStatus;
  error: string;
  attempts: number;
  maxAutoRetries: number;
  nextRetryAt?: string;
  conflictType?: OfflineConflictType;
  conflictReason?: string;
  createdAt: string;
  rawSale?: OfflineSaleQueueItem;
  rawMutation?: OfflineMutationQueueItem;
}

const QUEUE_STATUS_TABS: Array<{id: QueueStatusTab; label: string}> = [
  {id: 'all', label: 'Semua'},
  {id: 'pending', label: 'Tertunda'},
  {id: 'conflict', label: 'Konflik'},
  {id: 'failed', label: 'Gagal'},
  {id: 'synced', label: 'Tersinkron'},
];

const QUEUE_KIND_OPTIONS: Array<{id: QueueKindFilter; label: string}> = [
  {id: 'all', label: 'Semua Jenis'},
  {id: 'sale', label: 'Kasir'},
  {id: 'stockOpname', label: 'Stok Opname'},
  {id: 'saleReturn', label: 'Retur Jual'},
  {id: 'purchase', label: 'Faktur Pembelian'},
  {id: 'purchaseReturn', label: 'Retur Pembelian'},
];

function entryMatchesQueueSearch(entry: UnifiedQueueEntry, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const payload = (
    entry.source === 'sale' ? entry.rawSale?.payload : entry.rawMutation?.payload
  ) as Record<string, unknown> | undefined;

  const chunks: string[] = [
    entry.id,
    entry.label,
    entry.subtitle,
    entry.amountLabel,
    entry.status,
    entry.error,
    entry.conflictReason || '',
  ];

  if (payload && typeof payload === 'object') {
    for (const field of [
      'idempotencyKey',
      'noFaktur',
      'noRetur',
      'noStruk',
      'noPesanan',
      'noResep',
      'customer',
      'supplier',
      'supplierNama',
      'NoBatch',
      'ProdukID',
      'NamaProduk',
      'alasan',
      'catatan',
    ]) {
      const val = payload[field];
      if (val !== undefined && val !== null && val !== '') chunks.push(String(val));
    }
    if (Array.isArray(payload.items)) {
      for (const it of payload.items) {
        if (!it || typeof it !== 'object') continue;
        const obj = it as Record<string, unknown>;
        for (const sub of ['nama', 'NamaProduk', 'ProdukID', 'NoBatch', 'batch', 'KodeProduk']) {
          const val = obj[sub];
          if (val !== undefined && val !== null && val !== '') chunks.push(String(val));
        }
      }
    }
  }

  return chunks.join(' ').toLowerCase().includes(q);
}

function formatRetryCountdown(nextRetryAt: string | undefined, nowMs: number): string {
  if (!nextRetryAt) return '';
  const target = Date.parse(nextRetryAt);
  if (Number.isNaN(target)) return '';
  const diffSec = Math.ceil((target - nowMs) / 1000);
  if (diffSec <= 0) return 'Siap dicoba ulang';
  if (diffSec < 60) return `Otomatis ${diffSec} dtk lagi`;
  const min = Math.floor(diffSec / 60);
  const sec = diffSec % 60;
  return `Otomatis ${min}m ${sec}d lagi`;
}

interface PwaSyncAndLogsPanelProps {
  mode: 'pwaOfflineSync' | 'realtimeLogs';
  isOwner: boolean;
}

interface SwDiagnosticsInfo {
  supported: boolean;
  controllerState: string;
  registrations: Array<{
    scope: string;
    activeState: string;
    waitingState: string;
  }>;
  cacheBuckets: Array<{name: string; entryCount: number}>;
  checkedAt: number;
}

interface LocalStorageEntryInfo {
  key: string;
  bytes: number;
  storage: 'localStorage' | 'sessionStorage';
}

const REVISION_DOMAIN_LABELS: Record<string, string> = {
  master: 'Master Data',
  product: 'Produk',
  masterProduct: 'Master Produk',
  kategori: 'Kategori',
  satuan: 'Satuan',
  rak: 'Rak',
  supplier: 'Supplier',
  stock: 'Stok',
  sales: 'Penjualan',
  purchase: 'Pembelian',
  salesReturn: 'Retur Penjualan',
  purchaseReturn: 'Retur Pembelian',
  plan: 'Rencana Pembelian',
  stockCard: 'Kartu Stok',
  dashboard: 'Dashboard',
  priceHistory: 'Riwayat Harga',
  archive: 'Arsip',
  global: 'Global',
  tenantModules: 'Modul Tenant',
  auth: 'Autentikasi',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestampMs(ts?: number | string): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDateTimeFull(ts?: number | string): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('id-ID');
}

function levelTextClass(level: ApiDiagnosticLogEntry['level']): string {
  switch (level) {
    case 'ERROR':
      return 'text-rose-700 dark:text-rose-400';
    case 'WARN':
      return 'text-amber-700 dark:text-amber-400';
    case 'SUCCESS':
      return 'text-emerald-700 dark:text-emerald-400';
    default:
      return 'text-cyan-700 dark:text-cyan-400';
  }
}

export const PwaSyncAndLogsPanel: React.FC<PwaSyncAndLogsPanelProps> = ({mode, isOwner}) => {
  const {
    isOnline,
    offlineQueue,
    offlineMutationQueue,
    syncOfflineQueue,
    removeOfflineQueueItem,
    clearSyncedOfflineQueue,
    removeOfflineMutationItem,
    clearSyncedOfflineMutations,
    retryOfflineItems,
    updateOfflineItemPayload,
    resolveOfflineConflictPair,
    markOfflineItemsResolved,
    removeOfflineItemsBatch,
    retryPolicy,
    updateRetryPolicy,
    resetRetryPolicy,
    askConfirm,
    isSyncingOffline,
    hasFeature,
    setActivePage,
    showToast,
  } = useApotek();

  const canPwaDiagnostics = isOwner || hasFeature('pwaOfflineDiagnostics');
  const canPwaQueueActions = isOwner || hasFeature('pwaOfflineQueueActions');
  const canPwaOverview = isOwner || hasFeature('pwaOfflineOverview');
  const canPwaQueueView = isOwner || hasFeature('pwaOfflineQueueView');
  const canPwaServiceWorker = isOwner || hasFeature('pwaOfflineServiceWorker');
  const canPwaBrowserStorage = isOwner || hasFeature('pwaOfflineBrowserStorage');
  const canPwaSyncButton = isOwner || hasFeature('pwaOfflineSyncButton');
  const canPwaCheckDbButton = isOwner || hasFeature('pwaOfflineCheckDbButton');
  const canPwaPingGasButton = isOwner || hasFeature('pwaOfflinePingGasButton');
  const canExportLogs = isOwner || hasFeature('realtimeLogsExport');
  const canOpenDbHealth = isOwner || hasFeature('systemHealth');
  const canViewServerAudit = isOwner || hasFeature('auditLog');

  // ================= PWA OFFLINE SYNC STATE =================
  const [pingResult, setPingResult] = useState<{
    ok: boolean;
    latencyMs: number;
    mode: 'GAS' | 'FETCH';
    checkedAt: number;
    message: string;
  } | null>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [swInfo, setSwInfo] = useState<SwDiagnosticsInfo>({
    supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    controllerState: 'Memeriksa...',
    registrations: [],
    cacheBuckets: [],
    checkedAt: 0,
  });
  const [swBusy, setSwBusy] = useState(false);
  const [cacheStats, setCacheStats] = useState<CacheTelemetryStats>(() =>
    apotekApi.getCacheTelemetryStats(),
  );
  const [selectedQueueItem, setSelectedQueueItem] = useState<UnifiedQueueEntry | null>(null);
  const [queueStatusTab, setQueueStatusTab] = useState<QueueStatusTab>('all');
  const [queueKindFilter, setQueueKindFilter] = useState<QueueKindFilter>('all');
  const [queueSearchQuery, setQueueSearchQuery] = useState('');
  const [selectedQueueKeys, setSelectedQueueKeys] = useState<string[]>([]);
  const [retryNowMs, setRetryNowMs] = useState<number>(() => Date.now());
  const [retryPanelOpen, setRetryPanelOpen] = useState(false);
  const [retryDraft, setRetryDraft] = useState<OfflineRetryPolicy>(retryPolicy);
  const [compareState, setCompareState] = useState<{
    open: boolean;
    leftKey: string | null;
    rightKey: string | null;
  }>({open: false, leftKey: null, rightKey: null});
  const [snapshotStats, setSnapshotStats] = useState<ReadSnapshotStats>(() => getReadSnapshotStats());
  const [selectedStreamLog, setSelectedStreamLog] = useState<ApiDiagnosticLogEntry | null>(null);
  const [selectedAuditRow, setSelectedAuditRow] = useState<Record<string, unknown> | null>(null);
  const [storageKeys, setStorageKeys] = useState<LocalStorageEntryInfo[]>([]);

  useEffect(() => {
    setRetryDraft(retryPolicy);
  }, [retryPolicy]);

  const normalizedDraftPolicy = useMemo(() => normalizeRetryPolicy(retryDraft), [retryDraft]);
  const draftRetrySchedule = useMemo(
    () => previewRetrySchedule(normalizedDraftPolicy),
    [normalizedDraftPolicy],
  );
  const retryPolicyDirty = useMemo(
    () => JSON.stringify(normalizedDraftPolicy) !== JSON.stringify(retryPolicy),
    [normalizedDraftPolicy, retryPolicy],
  );
  const isDefaultRetryPolicy = useMemo(
    () => JSON.stringify(retryPolicy) === JSON.stringify(DEFAULT_OFFLINE_RETRY_POLICY),
    [retryPolicy],
  );

  const openCompareForKeys = useCallback((leftKey: string, rightKey?: string | null) => {
    setCompareState({open: true, leftKey, rightKey: rightKey || null});
  }, []);

  const collectStorageAndSwInfo = useCallback(async () => {
    setCacheStats(apotekApi.getCacheTelemetryStats());
    setSnapshotStats(getReadSnapshotStats());

    const collectedKeys: LocalStorageEntryInfo[] = [];
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key) continue;
        const val = localStorage.getItem(key) || '';
        collectedKeys.push({
          key,
          bytes: new Blob([key, val]).size,
          storage: 'localStorage',
        });
      }
    } catch {
      // Ignore storage access errors
    }
    try {
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const key = sessionStorage.key(i);
        if (!key) continue;
        const val = sessionStorage.getItem(key) || '';
        collectedKeys.push({
          key,
          bytes: new Blob([key, val]).size,
          storage: 'sessionStorage',
        });
      }
    } catch {
      // Ignore storage access errors
    }
    collectedKeys.sort((a, b) => b.bytes - a.bytes);
    setStorageKeys(collectedKeys);

    const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    const registrations: SwDiagnosticsInfo['registrations'] = [];
    let controllerState = swSupported
      ? navigator.serviceWorker.controller?.state || 'Tidak aktif mengontrol tab'
      : 'Tidak didukung browser';

    if (swSupported) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        regs.forEach((r) => {
          registrations.push({
            scope: r.scope,
            activeState: r.active?.state || 'none',
            waitingState: r.waiting?.state || 'none',
          });
        });
        if (regs.length > 0 && !navigator.serviceWorker.controller) {
          controllerState = 'Terdaftar (menunggu reload)';
        }
      } catch {
        controllerState = 'Gagal membaca registrasi SW';
      }
    }

    const cacheBuckets: Array<{name: string; entryCount: number}> = [];
    if (typeof window !== 'undefined' && 'caches' in window) {
      try {
        const names = await window.caches.keys();
        for (const name of names) {
          const cache = await window.caches.open(name);
          const keys = await cache.keys();
          cacheBuckets.push({name, entryCount: keys.length});
        }
      } catch {
        // Ignore CacheStorage inspection failure
      }
    }

    setSwInfo({
      supported: swSupported,
      controllerState,
      registrations,
      cacheBuckets,
      checkedAt: Date.now(),
    });
  }, []);

  useEffect(() => {
    if (mode === 'pwaOfflineSync') {
      void collectStorageAndSwInfo();
    }
  }, [mode, collectStorageAndSwInfo, offlineQueue.length, offlineMutationQueue.length]);

  const handlePingGateway = async () => {
    setPingBusy(true);
    try {
      const res = await apotekApi.pingGatewayLatency();
      setPingResult(res);
      setCacheStats(apotekApi.getCacheTelemetryStats());
      showToast(
        res.ok ? `Gateway merespons dalam ${res.latencyMs} ms.` : res.message,
        res.ok ? 'success' : 'warning',
      );
    } finally {
      setPingBusy(false);
    }
  };

  const handleUpdateServiceWorker = async () => {
    if (!('serviceWorker' in navigator)) {
      showToast('Browser tidak mendukung Service Worker.', 'warning');
      return;
    }
    setSwBusy(true);
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      if (regs.length === 0) {
        showToast('Belum ada Service Worker terdaftar di origin ini.', 'info');
      } else {
        await Promise.all(regs.map((r) => r.update()));
        showToast('Pemeriksaan pembaruan Service Worker selesai.');
      }
      await collectStorageAndSwInfo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui Service Worker.', 'error');
    } finally {
      setSwBusy(false);
    }
  };

  const handleClearApiReadCache = async () => {
    apotekApi.invalidateCache();
    const removedBuckets = await clearInventorySwrCaches();
    await collectStorageAndSwInfo();
    showToast(
      removedBuckets > 0
        ? `Cache baca API dan ${removedBuckets} bucket SWR katalog berhasil disegarkan.`
        : 'Cache baca memori API disegarkan.',
    );
  };

  const handleClearLocalSnapshots = async () => {
    clearReadSnapshots();
    apotekApi.dismissCachedFallback();
    await collectStorageAndSwInfo();
    showToast('Cache data tersimpan (snapshot lokal) berhasil dibersihkan.');
  };

  const unifiedQueue = useMemo<UnifiedQueueEntry[]>(() => {
    const salesEntries: UnifiedQueueEntry[] = offlineQueue.map((item) => {
      const payload = (item.payload || {}) as {
        total?: number;
        customer?: string;
        metodePembayaran?: string;
        items?: Array<{harga?: number; qty?: number}>;
      };
      const payloadItems = Array.isArray(payload.items)
        ? payload.items
        : Array.isArray(item.receipt?.items)
          ? item.receipt.items
          : [];
      const total = Number(
        item.receipt?.total ??
          payload.total ??
          payloadItems.reduce((s, it) => s + Number(it.harga || 0) * Number(it.qty || 0), 0),
      );
      const customerLabel = String(item.receipt?.customer || payload.customer || 'Umum');
      const paymentLabel = String(
        item.receipt?.metodePembayaran || payload.metodePembayaran || 'TUNAI',
      );
      return {
        key: `sale:${item.id}`,
        id: item.id,
        source: 'sale',
        kind: 'sale',
        label: customerLabel,
        subtitle: `Kasir · ${paymentLabel}`,
        itemCountLabel: `${payloadItems.length} item`,
        amountLabel: `Rp ${total.toLocaleString('id-ID')}`,
        status: item.status,
        error: item.error || '',
        attempts: Number(item.attempts || 0),
        maxAutoRetries: Number(item.maxAutoRetries || DEFAULT_MAX_AUTO_RETRIES),
        nextRetryAt: item.nextRetryAt,
        conflictType: item.conflictType,
        conflictReason: item.conflictReason,
        createdAt: item.createdAt,
        rawSale: item,
      };
    });

    const mutationEntries: UnifiedQueueEntry[] = offlineMutationQueue.map((item) => {
      const itemsArr = Array.isArray(item.payload?.items) ? item.payload.items : [];
      return {
        key: `mut:${item.id}`,
        id: item.id,
        source: 'mutation',
        kind: item.kind,
        label: item.label,
        subtitle: item.summary,
        itemCountLabel: itemsArr.length > 0 ? `${itemsArr.length} item` : '1 data',
        amountLabel: item.method,
        status: item.status,
        error: item.error || '',
        attempts: Number(item.attempts || 0),
        maxAutoRetries: Number(item.maxAutoRetries || DEFAULT_MAX_AUTO_RETRIES),
        nextRetryAt: item.nextRetryAt,
        conflictType: item.conflictType,
        conflictReason: item.conflictReason,
        createdAt: item.createdAt,
        rawMutation: item,
      };
    });

    return [...salesEntries, ...mutationEntries].sort((a, b) =>
      a.createdAt < b.createdAt ? 1 : -1,
    );
  }, [offlineMutationQueue, offlineQueue]);

  const localConflictGroups = useMemo(
    () => detectLocalQueueConflicts(offlineQueue, offlineMutationQueue),
    [offlineMutationQueue, offlineQueue],
  );

  const localDuplicateKeySet = useMemo(() => {
    const s = new Set<string>();
    localConflictGroups.forEach((g) => g.keys.forEach((k) => s.add(k)));
    return s;
  }, [localConflictGroups]);

  const hasScheduledRetry = useMemo(
    () => unifiedQueue.some((entry) => entry.status === 'PENDING' && Boolean(entry.nextRetryAt)),
    [unifiedQueue],
  );

  useEffect(() => {
    if (!hasScheduledRetry) return undefined;
    setRetryNowMs(Date.now());
    const id = window.setInterval(() => setRetryNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasScheduledRetry]);

  useEffect(() => {
    const valid = new Set(unifiedQueue.map((x) => x.key));
    setSelectedQueueKeys((prev) => {
      const next = prev.filter((k) => valid.has(k));
      return next.length === prev.length ? prev : next;
    });
  }, [unifiedQueue]);

  const queueStatusCounts = useMemo(() => {
    const counts: Record<QueueStatusTab, number> = {
      all: unifiedQueue.length,
      pending: 0,
      conflict: 0,
      failed: 0,
      synced: 0,
    };
    unifiedQueue.forEach((entry) => {
      if (entry.status === 'PENDING' || entry.status === 'SYNCING') counts.pending += 1;
      if (entry.status === 'CONFLICT' || localDuplicateKeySet.has(entry.key)) counts.conflict += 1;
      if (entry.status === 'FAILED') counts.failed += 1;
      if (entry.status === 'SYNCED') counts.synced += 1;
    });
    return counts;
  }, [localDuplicateKeySet, unifiedQueue]);

  const hasActiveQueueFilters =
    queueStatusTab !== 'all' || queueKindFilter !== 'all' || queueSearchQuery.trim().length > 0;

  const filteredQueue = useMemo(() => {
    return unifiedQueue.filter((entry) => {
      if (queueStatusTab === 'pending') {
        if (entry.status !== 'PENDING' && entry.status !== 'SYNCING') return false;
      } else if (queueStatusTab === 'conflict') {
        if (entry.status !== 'CONFLICT' && !localDuplicateKeySet.has(entry.key)) return false;
      } else if (queueStatusTab === 'failed') {
        if (entry.status !== 'FAILED') return false;
      } else if (queueStatusTab === 'synced') {
        if (entry.status !== 'SYNCED') return false;
      }

      if (queueKindFilter !== 'all' && entry.kind !== queueKindFilter) return false;
      if (!entryMatchesQueueSearch(entry, queueSearchQuery)) return false;
      return true;
    });
  }, [localDuplicateKeySet, queueKindFilter, queueSearchQuery, queueStatusTab, unifiedQueue]);

  const selectedKeySet = useMemo(() => new Set(selectedQueueKeys), [selectedQueueKeys]);
  const selectedTargets = useMemo(
    () =>
      unifiedQueue
        .filter((item) => selectedKeySet.has(item.key))
        .map((item) => ({source: item.source, id: item.id})),
    [selectedKeySet, unifiedQueue],
  );
  const allFilteredSelected =
    filteredQueue.length > 0 && filteredQueue.every((item) => selectedKeySet.has(item.key));

  const toggleSelectQueueKey = (key: string) => {
    setSelectedQueueKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const removeSet = new Set(filteredQueue.map((x) => x.key));
      setSelectedQueueKeys((prev) => prev.filter((k) => !removeSet.has(k)));
    } else {
      const merged = new Set([...selectedQueueKeys, ...filteredQueue.map((x) => x.key)]);
      setSelectedQueueKeys(Array.from(merged));
    }
  };

  const handleBatchDeleteSelected = async () => {
    if (!selectedTargets.length) return;
    if (selectedTargets.length > 1) {
      const ok = await askConfirm({
        title: 'Hapus Item Antrean Terpilih',
        message: `Hapus ${selectedTargets.length} item yang dipilih dari antrean offline? Tindakan ini tidak dapat dibatalkan.`,
        confirmText: 'Hapus Semua',
        danger: true,
      });
      if (!ok) return;
    }
    removeOfflineItemsBatch(selectedTargets);
    setSelectedQueueKeys([]);
  };

  const offlineCounts = useMemo(() => {
    let pending = 0;
    let conflict = 0;
    let failed = 0;
    let synced = 0;
    unifiedQueue.forEach((x) => {
      if (x.status === 'PENDING' || x.status === 'SYNCING') pending += 1;
      else if (x.status === 'CONFLICT') conflict += 1;
      else if (x.status === 'FAILED') failed += 1;
      else synced += 1;
    });
    return {pending, conflict, failed, synced, total: unifiedQueue.length};
  }, [unifiedQueue]);

  const totalStorageBytes = useMemo(
    () => storageKeys.reduce((acc, item) => acc + item.bytes, 0),
    [storageKeys],
  );

  // ================= REAL-TIME LOG DIAGNOSTICS STATE =================
  const [logView, setLogView] = useState<'gateway' | 'serverAudit'>('gateway');
  const [liveStreamActive, setLiveStreamActive] = useState(true);
  const [streamLogs, setStreamLogs] = useState<ApiDiagnosticLogEntry[]>(() =>
    apotekApi.getDiagnosticLogs(),
  );
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'ERROR' | 'WARN' | 'SUCCESS' | 'INFO'>('ALL');
  const [logQuery, setLogQuery] = useState('');

  const [auditRows, setAuditRows] = useState<Array<Record<string, unknown>>>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [auditLastUpdatedAt, setAuditLastUpdatedAt] = useState<number>(0);
  const [auditPollSec, setAuditPollSec] = useState<0 | 5 | 10 | 30>(10);
  const [auditQuery, setAuditQuery] = useState('');
  const [auditDeviceFilter, setAuditDeviceFilter] = useState('');
  const [auditDateFrom, setAuditDateFrom] = useState('');
  const [auditDateTo, setAuditDateTo] = useState('');

  useEffect(() => {
    if (!liveStreamActive) return undefined;
    return apotekApi.subscribeDiagnosticLogs((next) => {
      setStreamLogs(next);
    });
  }, [liveStreamActive]);

  const fetchLiveAuditLogs = useCallback(async (silent = false) => {
    if (!isOnline) {
      setAuditError('Perangkat offline — Audit Log server memerlukan koneksi internet.');
      return;
    }
    if (!silent) setAuditLoading(true);
    setAuditError('');
    try {
      const res = await apotekApi.callFresh<{rows?: Array<Record<string, unknown>>}>(
        'getAuditLogs',
        100,
      );
      setAuditRows(Array.isArray(res?.rows) ? res.rows : []);
      setAuditLastUpdatedAt(Date.now());
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Gagal mengambil Audit Log server.');
    } finally {
      if (!silent) setAuditLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    if (logView === 'serverAudit' && !canViewServerAudit) {
      setLogView('gateway');
    }
  }, [logView, canViewServerAudit]);

  useEffect(() => {
    if (mode !== 'realtimeLogs' || logView !== 'serverAudit' || !canViewServerAudit) return undefined;
    void fetchLiveAuditLogs(false);
    if (auditPollSec === 0) return undefined;
    const timer = window.setInterval(() => {
      void fetchLiveAuditLogs(true);
    }, auditPollSec * 1000);
    return () => window.clearInterval(timer);
  }, [mode, logView, auditPollSec, canViewServerAudit, fetchLiveAuditLogs]);

  const filteredStreamLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return streamLogs.filter((entry) => {
      if (levelFilter !== 'ALL' && entry.level !== levelFilter) return false;
      if (!q) return true;
      return `${entry.method} ${entry.source} ${entry.message} ${entry.requestId || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [streamLogs, levelFilter, logQuery]);

  const uniqueAuditDevices = useMemo(() => collectUniqueAuditDevices(auditRows), [auditRows]);

  const filteredAuditRows = useMemo(
    () =>
      filterAuditRows(auditRows, {
        search: auditQuery,
        device: auditDeviceFilter,
        dateFrom: auditDateFrom,
        dateTo: auditDateTo,
      }),
    [auditRows, auditQuery, auditDeviceFilter, auditDateFrom, auditDateTo],
  );

  const streamStats = useMemo(() => {
    const errors = streamLogs.filter((x) => x.level === 'ERROR').length;
    const warns = streamLogs.filter((x) => x.level === 'WARN').length;
    const cached = streamLogs.filter((x) => x.source === 'CACHE').length;
    const timed = streamLogs.filter((x) => typeof x.durationMs === 'number' && x.durationMs > 0);
    const avgMs = timed.length
      ? Math.round(timed.reduce((s, x) => s + Number(x.durationMs || 0), 0) / timed.length)
      : 0;
    return {errors, warns, cached, total: streamLogs.length, avgMs};
  }, [streamLogs]);

  const handleExportDiagnosticJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      online: isOnline,
      cacheTelemetry: apotekApi.getCacheTelemetryStats(),
      offlineQueueCount: offlineCounts,
      streamLogs: filteredStreamLogs,
      serverAuditCount: auditRows.length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apotek_diagnostics_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Berkas diagnostik log berhasil diunduh.');
  };

  if (mode === 'pwaOfflineSync') {
    const showCheckDbBtn = canOpenDbHealth && canPwaCheckDbButton;
    const showPingGasBtn = canPwaPingGasButton;
    const showSyncBtn = canPwaSyncButton;
    const showHeaderActions = showCheckDbBtn || showPingGasBtn || showSyncBtn;
    const showTopSection = canPwaOverview || showHeaderActions;
    const showSwOrStorageGrid = canPwaServiceWorker || canPwaBrowserStorage;
    const hasAnyPwaSection =
      showTopSection || canPwaQueueView || showSwOrStorageGrid || canPwaDiagnostics;

    return (
      <div className="min-w-0 max-w-full space-y-4 sm:space-y-6">
        {!hasAnyPwaSection && (
          <section className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            <ShieldAlert className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Akses sub-fitur Sinkronisasi Offline PWA dibatasi
            </p>
            <p className="mt-1">
              Hubungi Admin atau Pemilik Skrip untuk mengaktifkan sub-fitur pada Manajemen Modul &amp; Fitur Tenant.
            </p>
          </section>
        )}

        {showTopSection && (
          <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              {canPwaOverview && (
                <div className="min-w-0">
                  <h2 className="break-words text-base font-bold text-slate-900 dark:text-white">
                    Sinkronisasi Offline PWA &amp; Cache Lokal
                  </h2>
                  <p className="mt-1 break-words text-xs text-slate-500 dark:text-slate-400">
                    Pantau konektivitas endpoint GAS · kelola antrean transaksi offline · periksa Service Worker dan CacheStorage.
                  </p>
                </div>
              )}
              {showHeaderActions && (
                <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto sm:gap-2">
                  {showCheckDbBtn && (
                    <button
                      type="button"
                      onClick={() => setActivePage('systemHealth')}
                      className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50 sm:flex-none sm:px-3.5 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Database className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Cek Integritas DB</span>
                    </button>
                  )}
                  {showPingGasBtn && (
                    <button
                      type="button"
                      disabled={pingBusy}
                      onClick={() => void handlePingGateway()}
                      className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50 disabled:opacity-50 sm:flex-none sm:px-3.5 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Activity className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{pingBusy ? 'Menguji...' : 'Uji Latensi GAS'}</span>
                    </button>
                  )}
                  {showSyncBtn && (
                    <button
                      type="button"
                      disabled={
                        isSyncingOffline ||
                        !isOnline ||
                        offlineCounts.pending + offlineCounts.conflict + offlineCounts.failed === 0
                      }
                      onClick={() => void syncOfflineQueue(true)}
                      className="inline-flex w-full min-w-0 items-center justify-center gap-1.5 rounded-lg bg-cyan-700 px-4 py-2 text-xs font-bold text-white whitespace-nowrap hover:bg-cyan-800 disabled:opacity-50 sm:w-auto"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isSyncingOffline ? 'animate-spin' : ''}`} />
                      <span className="truncate">
                        {isSyncingOffline
                          ? 'Menyinkronkan...'
                          : `Sinkronkan Antrean (${offlineCounts.pending + offlineCounts.conflict + offlineCounts.failed})`}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {canPwaOverview && (
              <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:mt-5 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-800">
            <div className="min-w-0 bg-white p-3 sm:p-4 dark:bg-slate-900">
              <div className="break-words text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                Status Koneksi &amp; Gateway
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-sm font-bold">
                {isOnline ? (
                  <>
                    <Wifi className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-400">Terhubung</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span className="text-amber-700 dark:text-amber-400">Mode Offline</span>
                  </>
                )}
              </div>
              <div className="mt-1 break-words font-mono text-[11px] text-slate-500 tabular-nums sm:text-xs dark:text-slate-400">
                {pingResult
                  ? `Latensi ${pingResult.latencyMs} ms (${pingResult.mode})`
                  : cacheStats.isGasHosted
                    ? 'Mode GAS HtmlService'
                    : 'Mode PWA Gateway'}
              </div>
            </div>

            <div className="min-w-0 bg-white p-3 sm:p-4 dark:bg-slate-900">
              <div className="break-words text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                Antrean Transaksi Offline
              </div>
              <div className="mt-1.5 break-words font-mono text-base font-bold text-slate-900 tabular-nums sm:text-lg dark:text-white">
                {offlineCounts.pending + offlineCounts.conflict + offlineCounts.failed} tertunda
              </div>
              <div className="mt-1 break-words font-mono text-[11px] text-slate-500 tabular-nums sm:text-xs dark:text-slate-400">
                {offlineCounts.pending} antre · {offlineCounts.conflict} konflik · {offlineCounts.failed} gagal · {offlineCounts.synced} tersinkron
              </div>
            </div>

            <div className="min-w-0 bg-white p-3 sm:p-4 dark:bg-slate-900">
              <div className="break-words text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                Service Worker &amp; CacheStorage
              </div>
              <div className="mt-1.5 break-words text-sm font-bold text-slate-900 dark:text-white">
                {swInfo.registrations.length > 0 ? 'Terdaftar' : 'Belum Terdaftar'}
              </div>
              <div className="mt-1 break-words font-mono text-[11px] text-slate-500 tabular-nums sm:text-xs dark:text-slate-400">
                {swInfo.cacheBuckets.length} bucket · {swInfo.controllerState}
              </div>
            </div>

            <div className="min-w-0 bg-white p-3 sm:p-4 dark:bg-slate-900">
              <div className="break-words text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                Memori &amp; Penyimpanan Lokal
              </div>
              <div className="mt-1.5 break-words font-mono text-base font-bold text-slate-900 tabular-nums sm:text-lg dark:text-white">
                {formatBytes(totalStorageBytes)}
              </div>
              <div className="mt-1 break-words font-mono text-[11px] text-slate-500 tabular-nums sm:text-xs dark:text-slate-400">
                {storageKeys.length} kunci browser · {cacheStats.readCacheEntries} cache API
              </div>
            </div>
              </div>
            )}
          </section>
        )}

        {/* Pengaturan Interval Retry & Exponential Backoff */}
        {canPwaQueueView && (
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setRetryPanelOpen((prev) => !prev)}
            className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-left transition hover:bg-slate-50/70 sm:px-5 dark:hover:bg-slate-800/40"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-400" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Kebijakan Retry &amp; Exponential Backoff
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {retryPolicy.autoRetryEnabled ? (
                    <>
                      Aktif · Awal{' '}
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {formatDurationCompactId(retryPolicy.baseDelayMs)}
                      </span>{' '}
                      × {retryPolicy.backoffMultiplier} · Maks{' '}
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {formatDurationCompactId(retryPolicy.maxDelayMs)}
                      </span>{' '}
                      · {retryPolicy.maxAutoRetries}x percobaan · Jitter{' '}
                      {Math.round(retryPolicy.jitterRatio * 100)}%
                    </>
                  ) : (
                    'Retry otomatis dijeda (sinkronisasi hanya manual)'
                  )}
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
              {retryPanelOpen ? 'Tutup' : 'Atur'}
            </span>
          </button>

          {retryPanelOpen && (
            <div className="border-t border-slate-200 p-3.5 sm:p-5 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    disabled={!canPwaQueueActions}
                    checked={retryDraft.autoRetryEnabled}
                    onChange={(e) =>
                      setRetryDraft((prev) => ({...prev, autoRetryEnabled: e.target.checked}))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600"
                  />
                  <span>Aktifkan retry otomatis saat server sibuk atau timeout</span>
                </label>
                {!canPwaQueueActions && (
                  <span className="text-[11px] text-slate-500">Mode lihat saja</span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Interval Awal (detik)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    step={1}
                    disabled={!canPwaQueueActions}
                    value={Math.round(retryDraft.baseDelayMs / 1000)}
                    onChange={(e) => {
                      const sec = Number(e.target.value);
                      if (Number.isFinite(sec)) {
                        setRetryDraft((prev) => ({...prev, baseDelayMs: sec * 1000}));
                      }
                    }}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <div className="mt-2 flex flex-wrap gap-1">
                    {[3, 5, 10, 15].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={!canPwaQueueActions}
                        onClick={() =>
                          setRetryDraft((prev) => ({...prev, baseDelayMs: sec * 1000}))
                        }
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          Math.round(retryDraft.baseDelayMs / 1000) === sec
                            ? 'border-cyan-700 bg-cyan-700 text-white'
                            : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {sec}d
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Faktor Backoff (×)
                    </label>
                    <span className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                      {retryDraft.backoffMultiplier.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={0.5}
                    disabled={!canPwaQueueActions}
                    value={retryDraft.backoffMultiplier}
                    onChange={(e) =>
                      setRetryDraft((prev) => ({
                        ...prev,
                        backoffMultiplier: Number(e.target.value),
                      }))
                    }
                    className="mt-2.5 w-full accent-cyan-700"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                    <span>1× (tetap)</span>
                    <span>3×</span>
                    <span>6× (agresif)</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Batas Maksimal Delay (detik)
                  </label>
                  <input
                    type="number"
                    min={Math.max(1, Math.round(retryDraft.baseDelayMs / 1000))}
                    max={600}
                    step={5}
                    disabled={!canPwaQueueActions}
                    value={Math.round(retryDraft.maxDelayMs / 1000)}
                    onChange={(e) => {
                      const sec = Number(e.target.value);
                      if (Number.isFinite(sec)) {
                        setRetryDraft((prev) => ({...prev, maxDelayMs: sec * 1000}));
                      }
                    }}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                    Maksimal jeda antar percobaan (1–600 detik).
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Jitter Acak (%)
                    </label>
                    <span className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                      +{Math.round(retryDraft.jitterRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.05}
                    disabled={!canPwaQueueActions}
                    value={retryDraft.jitterRatio}
                    onChange={(e) =>
                      setRetryDraft((prev) => ({...prev, jitterRatio: Number(e.target.value)}))
                    }
                    className="mt-2.5 w-full accent-cyan-700"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                    <span>0% (eksak)</span>
                    <span>15%</span>
                    <span>50%</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40 sm:col-span-2 lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Maksimal Percobaan Otomatis
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={12}
                        step={1}
                        disabled={!canPwaQueueActions}
                        value={retryDraft.maxAutoRetries}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isFinite(n)) {
                            setRetryDraft((prev) => ({...prev, maxAutoRetries: n}));
                          }
                        }}
                        className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <span className="text-[11px] text-slate-500">kali</span>
                    </div>
                  </div>
                  <div className="mt-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Simulasi Jadwal Percobaan
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {draftRetrySchedule.map((delayMs, idx) => (
                        <React.Fragment key={`step-${idx}`}>
                          <span className="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-800 dark:border-cyan-900 dark:bg-cyan-950/50 dark:text-cyan-300">
                            #{idx + 1}: {formatDurationCompactId(delayMs)}
                            {normalizedDraftPolicy.jitterRatio > 0 && (
                              <span className="text-[10px] opacity-75">
                                –
                                {formatDurationCompactId(
                                  Math.round(delayMs * (1 + normalizedDraftPolicy.jitterRatio)),
                                )}
                              </span>
                            )}
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {canPwaQueueActions && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isDefaultRetryPolicy && !retryPolicyDirty}
                    onClick={() => {
                      resetRetryPolicy();
                      setRetryDraft({...DEFAULT_OFFLINE_RETRY_POLICY});
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Default</span>
                  </button>
                  <div className="flex items-center gap-2">
                    {retryPolicyDirty && (
                      <button
                        type="button"
                        onClick={() => setRetryDraft(retryPolicy)}
                        className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Batalkan
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!retryPolicyDirty}
                      onClick={() => updateRetryPolicy(normalizedDraftPolicy)}
                      className="rounded-lg bg-cyan-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                    >
                      Simpan Kebijakan
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
        )}

        {/* Antrean Transaksi Offline Terpadu */}
        {canPwaQueueView && (
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="break-words text-sm font-bold text-slate-900 dark:text-white">
                Antrean Sinkronisasi Offline ({offlineCounts.total})
              </h3>
              <p className="break-words text-xs text-slate-500 dark:text-slate-400">
                Mencakup transaksi Kasir, Stok Opname cepat, Retur Penjualan, Faktur Pembelian, dan Retur Pembelian yang disimpan saat offline atau sinyal lemah.
              </p>
            </div>
            {canPwaQueueActions && offlineCounts.synced > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearSyncedOfflineQueue();
                  clearSyncedOfflineMutations();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Bersihkan Tersinkron ({offlineCounts.synced})</span>
              </button>
            )}
          </div>

          {/* Status Filter Tabs */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
            <div
              role="tablist"
              aria-label="Filter status antrean sinkronisasi"
              className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5"
            >
              {QUEUE_STATUS_TABS.map((tab) => {
                const active = queueStatusTab === tab.id;
                const count = queueStatusCounts[tab.id] || 0;
                const toneClass = active
                  ? tab.id === 'conflict'
                    ? 'border-orange-600 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-600'
                    : tab.id === 'failed'
                      ? 'border-rose-600 bg-rose-600 text-white dark:border-rose-500 dark:bg-rose-600'
                      : tab.id === 'pending'
                        ? 'border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-600'
                        : tab.id === 'synced'
                          ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-600'
                          : 'border-cyan-700 bg-cyan-700 text-white dark:border-cyan-500 dark:bg-cyan-600'
                  : tab.id === 'conflict' && count > 0
                    ? 'border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300'
                    : tab.id === 'failed' && count > 0
                      ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                      : tab.id === 'pending' && count > 0
                        ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setQueueStatusTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${toneClass}`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        active ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {canPwaQueueActions && (offlineCounts.conflict > 0 || offlineCounts.failed > 0) && (
              <button
                type="button"
                onClick={() => {
                  const issueKeys = unifiedQueue
                    .filter(
                      (x) =>
                        x.status === 'CONFLICT' ||
                        x.status === 'FAILED' ||
                        localDuplicateKeySet.has(x.key),
                    )
                    .map((x) => x.key);
                  setSelectedQueueKeys(issueKeys);
                }}
                className="shrink-0 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-[11px] font-semibold text-orange-800 whitespace-nowrap hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
              >
                Pilih Konflik/Gagal ({offlineCounts.conflict + offlineCounts.failed})
              </button>
            )}
          </div>

          {/* Search Input & Transaction Kind Filter */}
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={queueSearchQuery}
                onChange={(e) => setQueueSearchQuery(e.target.value)}
                placeholder="Cari no. batch, faktur, struk, ID, pelanggan, atau pesan error..."
                aria-label="Cari antrean sinkronisasi offline"
                className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-8 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              {queueSearchQuery && (
                <button
                  type="button"
                  onClick={() => setQueueSearchQuery('')}
                  aria-label="Bersihkan pencarian antrean"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={queueKindFilter}
                onChange={(e) => setQueueKindFilter(e.target.value as QueueKindFilter)}
                aria-label="Filter jenis transaksi antrean"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {QUEUE_KIND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {hasActiveQueueFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setQueueStatusTab('all');
                    setQueueKindFilter('all');
                    setQueueSearchQuery('');
                  }}
                  className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {hasActiveQueueFilters && (
            <div className="mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Menampilkan <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{filteredQueue.length}</span> dari{' '}
              <span className="font-mono font-semibold">{unifiedQueue.length}</span> item antrean
              {queueSearchQuery.trim() ? ` untuk "${queueSearchQuery.trim()}"` : ''}.
            </div>
          )}

          {localConflictGroups.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50/90 px-3.5 py-2.5 text-xs text-orange-900 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
              <div className="min-w-0">
                <p className="font-bold">
                  Terdeteksi {localConflictGroups.length} grup potensi duplikat di antrean lokal
                </p>
                <p className="mt-0.5 text-[11px] text-orange-800/90 dark:text-orange-300/90">
                  {localConflictGroups.map((g) => `${g.label} (${g.keys.length}x)`).join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canPwaQueueActions && (
                  <button
                    type="button"
                    onClick={() => {
                      const first = localConflictGroups[0];
                      if (first && first.keys.length >= 2) {
                        openCompareForKeys(first.keys[0], first.keys[1]);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-700"
                  >
                    <GitMerge className="h-3 w-3" />
                    <span>Bandingkan Payload</span>
                  </button>
                )}
                {canPwaQueueActions && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueueStatusTab('conflict');
                      setQueueKindFilter('all');
                      setQueueSearchQuery('');
                      setSelectedQueueKeys(Array.from(localDuplicateKeySet));
                    }}
                    className="shrink-0 rounded-lg border border-orange-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-orange-800 hover:bg-orange-100 dark:border-orange-700 dark:bg-slate-900 dark:text-orange-300"
                  >
                    Pilih Duplikat ({localDuplicateKeySet.size})
                  </button>
                )}
              </div>
            </div>
          )}

          {canPwaQueueActions && selectedTargets.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2.5 dark:border-cyan-900 dark:bg-cyan-950/40">
              <span className="text-xs font-bold text-cyan-900 dark:text-cyan-200">
                {selectedTargets.length} item dipilih
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedQueueKeys.length === 2 && (
                  <button
                    type="button"
                    onClick={() => openCompareForKeys(selectedQueueKeys[0], selectedQueueKeys[1])}
                    className="inline-flex items-center gap-1 rounded-lg border border-orange-400 bg-orange-50 px-2.5 py-1.5 text-[11px] font-bold text-orange-800 hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-300"
                  >
                    <GitMerge className="h-3 w-3" />
                    <span>Bandingkan (2)</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSyncingOffline}
                  onClick={() => {
                    void retryOfflineItems(selectedTargets, false);
                    setSelectedQueueKeys([]);
                  }}
                  className="rounded-lg bg-cyan-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  Coba Ulang
                </button>
                <button
                  type="button"
                  disabled={isSyncingOffline}
                  onClick={() => {
                    void retryOfflineItems(selectedTargets, true);
                    setSelectedQueueKeys([]);
                  }}
                  className="rounded-lg border border-orange-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-50 dark:border-orange-800 dark:bg-slate-900 dark:text-orange-300"
                >
                  Kirim ID Baru
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markOfflineItemsResolved(selectedTargets);
                    setSelectedQueueKeys([]);
                  }}
                  className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                >
                  Tandai Selesai
                </button>
                <button
                  type="button"
                  onClick={() => void handleBatchDeleteSelected()}
                  className="rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-400"
                >
                  Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedQueueKeys([])}
                  className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {/* Mobile Cards: Antrean Offline PWA */}
          <div className="mt-3 space-y-2 md:hidden">
            {filteredQueue.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <p>
                  {!hasActiveQueueFilters
                    ? 'Tidak ada data di antrean offline. Seluruh transaksi sudah tersinkron dengan server.'
                    : 'Tidak ada item antrean yang cocok dengan filter atau pencarian saat ini.'}
                </p>
                {hasActiveQueueFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueueStatusTab('all');
                      setQueueKindFilter('all');
                      setQueueSearchQuery('');
                    }}
                    className="mt-2 rounded-lg border border-slate-300 px-3 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-slate-50 dark:border-slate-700 dark:text-cyan-400 dark:hover:bg-slate-800"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              filteredQueue.map((item) => {
                const isFailed = item.status === 'FAILED';
                const isConflict = item.status === 'CONFLICT';
                const isSynced = item.status === 'SYNCED';
                const isSyncingItem = item.status === 'SYNCING';
                const isDuplicateLocal = localDuplicateKeySet.has(item.key);
                const isSelected = selectedKeySet.has(item.key);
                const retryLabel =
                  item.status === 'PENDING' ? formatRetryCountdown(item.nextRetryAt, retryNowMs) : '';
                return (
                  <div
                    key={`m-${item.key}`}
                    onClick={() => setSelectedQueueItem(item)}
                    className={`cursor-pointer rounded-xl border p-3 text-xs active:scale-[0.99] ${
                      isSelected
                        ? 'border-cyan-500 bg-cyan-50/40 dark:border-cyan-600 dark:bg-cyan-950/20'
                        : isConflict || isDuplicateLocal
                          ? 'border-orange-300 bg-orange-50/40 dark:border-orange-900 dark:bg-orange-950/20'
                          : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {canPwaQueueActions && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectQueueKey(item.key)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Pilih ${item.label}`}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-900 dark:text-white">
                              {item.label}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {item.subtitle}
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                              {formatDateTimeFull(item.createdAt)}
                              {item.attempts ? ` · ${item.attempts}/${item.maxAutoRetries}x` : ''}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 inline-flex items-center gap-1 font-mono text-[10px] font-bold ${
                              isSynced
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : isConflict
                                  ? 'text-orange-700 dark:text-orange-400'
                                  : isFailed
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : isSyncingItem
                                      ? 'text-cyan-700 dark:text-cyan-400'
                                      : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        {(retryLabel || item.conflictReason || isDuplicateLocal) && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {retryLabel && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                {retryLabel}
                              </span>
                            )}
                            {item.conflictReason && (
                              <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                                {item.conflictReason}
                              </span>
                            )}
                            {isDuplicateLocal && (
                              <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                                Duplikat Lokal
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {item.itemCountLabel} · {item.amountLabel}
                      </span>
                      {canPwaQueueActions && (
                        <div className="flex items-center gap-1">
                          {(isConflict || isDuplicateLocal) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const grp = localConflictGroups.find((g) => g.keys.includes(item.key));
                                const other = grp?.keys.find((k) => k !== item.key) || null;
                                openCompareForKeys(item.key, other);
                              }}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-400"
                            >
                              <GitMerge className="h-3 w-3" />
                              <span>Bandingkan</span>
                            </button>
                          )}
                          {(isConflict || isFailed) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void retryOfflineItems([{source: item.source, id: item.id}], false);
                              }}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-cyan-700 dark:text-cyan-400"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>Ulangi</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (item.source === 'sale') removeOfflineQueueItem(item.id);
                              else removeOfflineMutationItem(item.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-3 hidden overflow-x-auto rounded-lg border border-slate-200 md:block dark:border-slate-800">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  {canPwaQueueActions && (
                    <th className="w-10 px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        aria-label="Pilih semua item yang tampil"
                        className="h-4 w-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600"
                      />
                    </th>
                  )}
                  <th className="px-4 py-2.5 font-semibold">Waktu Simpan</th>
                  <th className="px-4 py-2.5 font-semibold">Jenis / Ringkasan</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Item</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Nilai / Metode</th>
                  <th className="px-4 py-2.5 font-semibold">Status &amp; Retry</th>
                  <th className="px-4 py-2.5 font-semibold">Keterangan</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredQueue.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canPwaQueueActions ? 8 : 7}
                      className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      <p>
                        {!hasActiveQueueFilters
                          ? 'Tidak ada data di antrean offline. Seluruh transaksi sudah tersinkron dengan server.'
                          : 'Tidak ada item antrean yang cocok dengan filter atau pencarian saat ini.'}
                      </p>
                      {hasActiveQueueFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setQueueStatusTab('all');
                            setQueueKindFilter('all');
                            setQueueSearchQuery('');
                          }}
                          className="mt-2 rounded-lg border border-slate-300 px-3 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-slate-50 dark:border-slate-700 dark:text-cyan-400 dark:hover:bg-slate-800"
                        >
                          Reset Filter
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredQueue.map((item) => {
                    const isFailed = item.status === 'FAILED';
                    const isConflict = item.status === 'CONFLICT';
                    const isSynced = item.status === 'SYNCED';
                    const isSyncingItem = item.status === 'SYNCING';
                    const isDuplicateLocal = localDuplicateKeySet.has(item.key);
                    const isSelected = selectedKeySet.has(item.key);
                    const retryLabel =
                      item.status === 'PENDING'
                        ? formatRetryCountdown(item.nextRetryAt, retryNowMs)
                        : '';
                    return (
                      <tr
                        key={item.key}
                        onClick={() => setSelectedQueueItem(item)}
                        className={`cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-50/50 dark:bg-cyan-950/20'
                            : isConflict || isDuplicateLocal
                              ? 'bg-orange-50/30 hover:bg-orange-50/60 dark:bg-orange-950/10 dark:hover:bg-orange-950/20'
                              : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        {canPwaQueueActions && (
                          <td
                            className="px-3 py-2.5 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectQueueKey(item.key)}
                              aria-label={`Pilih ${item.label}`}
                              className="h-4 w-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600"
                            />
                          </td>
                        )}
                        <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {formatDateTimeFull(item.createdAt)}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {item.label}
                            </span>
                            {isDuplicateLocal && (
                              <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                                Duplikat Lokal
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.subtitle}
                            {item.attempts ? ` · ${item.attempts}/${item.maxAutoRetries}x coba` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {item.itemCountLabel}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {item.amountLabel}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold ${
                              isSynced
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : isConflict
                                  ? 'text-orange-700 dark:text-orange-400'
                                  : isFailed
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : isSyncingItem
                                      ? 'text-cyan-700 dark:text-cyan-400'
                                      : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {isSynced ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : isConflict || isFailed ? (
                              <XCircle className="h-3.5 w-3.5" />
                            ) : (
                              <RefreshCw className={`h-3.5 w-3.5 ${isSyncingItem ? 'animate-spin' : ''}`} />
                            )}
                            <span>{item.status}</span>
                          </span>
                          {retryLabel && (
                            <div className="mt-0.5 font-mono text-[10px] text-amber-700 dark:text-amber-400">
                              {retryLabel}
                            </div>
                          )}
                          {item.conflictReason && (
                            <div className="mt-0.5 text-[10px] font-semibold text-orange-700 dark:text-orange-400">
                              {item.conflictReason}
                            </div>
                          )}
                        </td>
                        <td className="max-w-xs truncate px-4 py-2.5 text-slate-500 dark:text-slate-400">
                          {item.error ||
                            (isSynced
                              ? 'Berhasil dikirim ke backend'
                              : isSyncingItem
                                ? 'Sedang mengirim ke server...'
                                : 'Menunggu koneksi')}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {canPwaQueueActions ? (
                            <div className="inline-flex items-center gap-1">
                              {(isConflict || isDuplicateLocal) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const grp = localConflictGroups.find((g) => g.keys.includes(item.key));
                                    const other = grp?.keys.find((k) => k !== item.key) || null;
                                    openCompareForKeys(item.key, other);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-950/40"
                                >
                                  <GitMerge className="h-3.5 w-3.5" />
                                  <span>Bandingkan</span>
                                </button>
                              )}
                              {(isConflict || isFailed) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void retryOfflineItems([{source: item.source, id: item.id}], false);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-cyan-700 hover:bg-cyan-50 dark:text-cyan-400 dark:hover:bg-cyan-950/40"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                  <span>Ulangi</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (item.source === 'sale') removeOfflineQueueItem(item.id);
                                  else removeOfflineMutationItem(item.id);
                                }}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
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

        {/* Service Worker, CacheStorage & Storage Browser */}
        {showSwOrStorageGrid && (
        <div
          className={`grid min-w-0 grid-cols-1 gap-4 sm:gap-6 ${
            canPwaServiceWorker && canPwaBrowserStorage ? 'lg:grid-cols-2' : ''
          }`}
        >
          {canPwaServiceWorker && (
          <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="min-w-0 break-words text-sm font-bold text-slate-900 dark:text-white">
                Service Worker &amp; Cache API
              </h3>
              {canPwaDiagnostics && (
                <div className="flex w-full min-w-0 flex-wrap gap-1.5 sm:w-auto sm:gap-2">
                  <button
                    type="button"
                    onClick={() => void handleClearApiReadCache()}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50 sm:flex-none dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Segarkan Cache API
                  </button>
                  <button
                    type="button"
                    disabled={swBusy}
                    onClick={() => void handleUpdateServiceWorker()}
                    className="min-w-0 flex-1 rounded-lg border border-cyan-700 px-3 py-1.5 text-xs font-semibold text-cyan-700 whitespace-nowrap hover:bg-cyan-50 disabled:opacity-50 sm:flex-none dark:border-cyan-500 dark:text-cyan-300 dark:hover:bg-cyan-950/30"
                  >
                    {swBusy ? 'Memeriksa...' : 'Cek Update SW'}
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="shrink-0 text-slate-500 dark:text-slate-400">Controller Tab Saat Ini</span>
                <span className="min-w-0 break-words font-mono font-semibold text-slate-900 sm:text-right dark:text-white">
                  {swInfo.controllerState}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="shrink-0 text-slate-500 dark:text-slate-400">Endpoint Backend</span>
                <span className="min-w-0 break-all font-mono text-slate-700 sm:max-w-[60%] sm:truncate sm:text-right dark:text-slate-300">
                  {cacheStats.endpoint}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="shrink-0 text-slate-500 dark:text-slate-400">Cache Memori API / In-Flight</span>
                <span className="min-w-0 break-words font-mono font-semibold tabular-nums text-slate-900 sm:text-right dark:text-white">
                  {cacheStats.readCacheEntries} entri · {cacheStats.inflightReads} inflight
                </span>
              </div>
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="shrink-0 text-slate-500 dark:text-slate-400">Bucket CacheStorage Offline</span>
                <span className="min-w-0 break-all font-mono font-semibold tabular-nums text-slate-900 sm:text-right dark:text-white">
                  {swInfo.cacheBuckets.length > 0
                    ? swInfo.cacheBuckets.map((b) => `${b.name} (${b.entryCount})`).join(', ')
                    : 'Belum ada bucket cache statis'}
                </span>
              </div>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                Strategi Runtime Katalog (Stale-While-Revalidate)
              </div>
              <ul className="mt-2 space-y-2 text-[11px]">
                {SW_RUNTIME_CACHE_RULES_SUMMARY.map((rule) => (
                  <li
                    key={rule.id}
                    className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {rule.label}
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-400">
                        SWR · {rule.maxAgeMinutes} mnt · maks {rule.maxEntries}
                      </span>
                    </div>
                    <div className="mt-0.5 break-all font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {rule.cacheName} · {rule.matchHint}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

          </section>
          )}

          {canPwaBrowserStorage && (
          <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <HardDrive className="h-4 w-4 shrink-0 text-slate-500" />
                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  Penyimpanan Cache Browser ({storageKeys.length} kunci)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => void collectStorageAndSwInfo()}
                className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Muat Ulang
              </button>
            </div>
            <div className="mt-3 max-h-64 overflow-x-auto overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Kunci Storage</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Scope</th>
                    <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Ukuran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {storageKeys.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-slate-400">
                        Belum ada data tersimpan di browser.
                      </td>
                    </tr>
                  ) : (
                    storageKeys.map((entry) => (
                      <tr key={`${entry.storage}_${entry.key}`}>
                        <td className="max-w-[150px] truncate px-3 py-2 font-mono text-slate-800 sm:max-w-[220px] dark:text-slate-200">
                          {entry.key}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-500 dark:text-slate-400">
                          {entry.storage === 'localStorage' ? 'Lokal' : 'Sesi Tab'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {formatBytes(entry.bytes)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
          )}
        </div>
        )}

        {/* Cache Data Tersimpan (Snapshot Lokal untuk Offline/Sinyal Lemah) */}
        {canPwaBrowserStorage && (
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <h3 className="min-w-0 break-words text-sm font-bold text-slate-900 dark:text-white">
                  Cache Data Tersimpan ({snapshotStats.count} snapshot · {formatBytes(snapshotStats.totalBytes)})
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Salinan lokal data baca terakhir yang otomatis ditampilkan berlabel Data tersimpan saat perangkat offline atau jaringan sangat lemah.
              </p>
            </div>
            {canPwaDiagnostics && (
              <button
                type="button"
                disabled={snapshotStats.count === 0}
                onClick={() => void handleClearLocalSnapshots()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 whitespace-nowrap hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus Snapshot</span>
              </button>
            )}
          </div>

          {snapshotStats.entries.length === 0 ? (
            <div className="mt-3 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Belum ada snapshot baca yang tersimpan di perangkat ini.
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {snapshotStats.entries.slice(0, 12).map((snap) => (
                <div
                  key={snap.key}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono font-semibold text-slate-900 dark:text-white">
                      {snap.method}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {formatDateTimeFull(snap.savedAt)}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {formatBytes(snap.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
        )}

        {/* Token Revisi Sinkronisasi Data */}
        {canPwaOverview && Object.keys(cacheStats.revisionDomains).length > 0 && (() => {
          const revisionEntries = Object.entries(cacheStats.revisionDomains).sort(([a], [b]) =>
            a.localeCompare(b),
          );
          return (
            <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Database className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-400" />
                  <h3 className="min-w-0 break-words text-sm font-bold text-slate-900 dark:text-white">
                    Token Revisi Sinkronisasi Data
                  </h3>
                </div>
                <span className="shrink-0 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                  {revisionEntries.length} domain
                </span>
              </div>
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {revisionEntries.map(([domain, rev]) => {
                  const label = REVISION_DOMAIN_LABELS[domain];
                  return (
                    <div
                      key={domain}
                      className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="break-words font-semibold text-slate-800 dark:text-slate-100">
                          {label || domain}
                        </div>
                        {label && (
                          <div className="break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {domain}
                          </div>
                        )}
                      </div>
                      <span className="min-w-0 max-w-full break-all font-mono text-xs font-bold tabular-nums text-cyan-800 dark:text-cyan-300">
                        {rev}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {canPwaQueueView && (
          <OfflineConflictCompareModal
            open={compareState.open}
            entries={unifiedQueue}
            initialLeftKey={compareState.leftKey}
            initialRightKey={compareState.rightKey}
            canEdit={canPwaQueueActions}
            isSyncing={isSyncingOffline}
            onClose={() => setCompareState({open: false, leftKey: null, rightKey: null})}
            onResolvePair={resolveOfflineConflictPair}
            onUpdatePayload={updateOfflineItemPayload}
            onMarkResolved={markOfflineItemsResolved}
          />
        )}
      </div>
    );
  }

  // ================= REAL-TIME LOG DIAGNOSTICS VIEW =================
  return (
    <div className="min-w-0 max-w-full space-y-4 sm:space-y-6">
      <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Diagnostik Log Real-Time
              </h2>
              {((logView === 'gateway' && liveStreamActive) ||
                (logView === 'serverAudit' && auditPollSec > 0)) && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                  <span>Streaming Aktif</span>
                </span>
              )}
            </div>
            <p className="mt-1 break-words text-xs text-slate-500 dark:text-slate-400">
              Pantau lalu lintas gateway API GAS · cache hit lokal · kesalahan autentikasi · dan Audit Log server secara langsung.
            </p>
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 sm:w-auto dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setLogView('gateway')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  logView === 'gateway'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Stream Gateway &amp; API ({streamLogs.length})
              </button>
              {canViewServerAudit && (
                <button
                  type="button"
                  onClick={() => setLogView('serverAudit')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    logView === 'serverAudit'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Audit Log Server ({auditRows.length})
                </button>
              )}
            </div>

            {canExportLogs && (
              <button
                type="button"
                onClick={handleExportDiagnosticJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Ekspor JSON</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-800">
          <div className="bg-white p-3.5 dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Event Sesi</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
              {streamStats.total}
            </div>
          </div>
          <div className="bg-white p-3.5 dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Error / Peringatan</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-700 dark:text-rose-400">
              {streamStats.errors} / {streamStats.warns}
            </div>
          </div>
          <div className="bg-white p-3.5 dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Cache Hit Lokal</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-cyan-700 dark:text-cyan-400">
              {streamStats.cached}
            </div>
          </div>
          <div className="bg-white p-3.5 dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Rata-Rata Latensi API</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
              {streamStats.avgMs ? `${streamStats.avgMs} ms` : '—'}
            </div>
          </div>
        </div>
      </section>

      {logView === 'gateway' ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative w-full sm:w-auto">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Filter metode, pesan, sumber..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 sm:w-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="no-scrollbar flex w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 sm:w-auto dark:bg-slate-800">
                {(['ALL', 'ERROR', 'WARN', 'SUCCESS', 'INFO'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelFilter(lvl)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                      levelFilter === lvl
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {lvl === 'ALL' ? 'Semua' : lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pingBusy}
                onClick={() => void handlePingGateway()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>{pingBusy ? 'Menguji...' : 'Uji Ping Gateway'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!liveStreamActive) setStreamLogs(apotekApi.getDiagnosticLogs());
                  setLiveStreamActive((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {liveStreamActive ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>Jeda Stream</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    <span>Lanjutkan Stream</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => apotekApi.clearDiagnosticLogs()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-rose-600 whitespace-nowrap shrink-0 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Bersihkan</span>
              </button>
            </div>
          </div>

          {/* Mobile Cards: Log Stream Real-Time */}
          <div className="mt-4 space-y-2 md:hidden">
            {filteredStreamLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Belum ada catatan aktivitas pada filter ini.
              </div>
            ) : (
              filteredStreamLogs.map((entry) => (
                <button
                  key={`m-log-${entry.id}`}
                  type="button"
                  onClick={() => setSelectedStreamLog(entry)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-left text-xs active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-[11px] font-bold ${levelTextClass(entry.level)}`}>
                      {entry.level} · {entry.source}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatTimestampMs(entry.timestamp)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-semibold text-slate-900 dark:text-white">
                      {entry.method}
                    </span>
                    {typeof entry.durationMs === 'number' && (
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {entry.durationMs} ms
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                    {entry.message}
                  </p>
                </button>
              ))
            )}
          </div>

          <div className="mt-4 hidden overflow-x-auto rounded-lg border border-slate-200 md:block dark:border-slate-800">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Waktu</th>
                  <th className="px-3 py-2.5 font-semibold">Level</th>
                  <th className="px-3 py-2.5 font-semibold">Sumber</th>
                  <th className="px-3 py-2.5 font-semibold">Metode</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Durasi</th>
                  <th className="px-3 py-2.5 font-semibold">Pesan Diagnostik</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStreamLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      Belum ada catatan aktivitas pada filter ini. Jalankan Uji Ping Gateway atau navigasikan modul untuk merekam log real-time.
                    </td>
                  </tr>
                ) : (
                  filteredStreamLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatTimestampMs(entry.timestamp)}
                      </td>
                      <td className={`px-3 py-2 font-mono font-bold ${levelTextClass(entry.level)}`}>
                        {entry.level}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                        {entry.source}
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-white">
                        {entry.method}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {typeof entry.durationMs === 'number' ? `${entry.durationMs} ms` : '—'}
                      </td>
                      <td className="max-w-md truncate px-3 py-2 text-slate-700 dark:text-slate-200">
                        {entry.message}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
              <div className="flex w-full min-w-0 flex-nowrap items-center gap-2 sm:w-auto">
                <div className="relative min-w-0 flex-1 sm:w-60 sm:flex-initial">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder="Cari aksi, pengguna, perangkat..."
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 sm:min-h-[34px] sm:rounded-lg dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <AuditExportButtons
                  disabled={filteredAuditRows.length === 0}
                  onExportCsv={() => {
                    if (!filteredAuditRows.length) return;
                    exportAuditRowsCsv(filteredAuditRows, 'audit_log_server');
                    showToast(`${filteredAuditRows.length} baris audit log diekspor ke CSV.`);
                  }}
                  onExportExcel={() => {
                    if (!filteredAuditRows.length) return;
                    void exportAuditRowsExcel(filteredAuditRows, 'audit_log_server')
                      .then(() =>
                        showToast(`${filteredAuditRows.length} baris audit log diekspor ke Excel.`),
                      )
                      .catch((err) =>
                        showToast(
                          err instanceof Error ? err.message : 'Gagal mengekspor Excel.',
                          'error',
                        ),
                      );
                  }}
                />
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Terakhir disegarkan: <span className="font-mono tabular-nums">{formatTimestampMs(auditLastUpdatedAt)}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={auditDeviceFilter}
                onChange={(e) => setAuditDeviceFilter(e.target.value)}
                aria-label="Filter perangkat audit log server"
                className="max-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
              <select
                value={auditPollSec}
                onChange={(e) => setAuditPollSec(Number(e.target.value) as 0 | 5 | 10 | 30)}
                aria-label="Interval polling log server"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value={0}>Polling Manual</option>
                <option value={5}>Auto-Poll 5 dtk</option>
                <option value={10}>Auto-Poll 10 dtk</option>
                <option value={30}>Auto-Poll 30 dtk</option>
              </select>
              <button
                type="button"
                disabled={auditLoading}
                onClick={() => void fetchLiveAuditLogs(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-700 px-3.5 py-1.5 text-xs font-bold text-white whitespace-nowrap shrink-0 hover:bg-cyan-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
                <span>{auditLoading ? 'Memuat...' : 'Muat Ulang'}</span>
              </button>
            </div>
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
            hasActiveFilters={Boolean(
              auditQuery.trim() || auditDeviceFilter || auditDateFrom || auditDateTo,
            )}
            onResetAll={() => {
              setAuditQuery('');
              setAuditDeviceFilter('');
              setAuditDateFrom('');
              setAuditDateTo('');
            }}
          />

          {auditError && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{auditError}</span>
            </div>
          )}

          {/* Mobile Cards: Audit Log Server */}
          <div className="mt-4 space-y-2 md:hidden">
            {auditLoading && auditRows.length === 0 ? (
              Array.from({length: 3}).map((_, idx) => (
                <div key={`m-aud-sk-${idx}`} className="skeleton-shimmer h-16 rounded-xl" />
              ))
            ) : filteredAuditRows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Belum ada entri Audit Log server yang cocok.
              </div>
            ) : (
              filteredAuditRows.slice(0, 100).map((row, idx) => {
                const device = extractDeviceFromAuditRow(row);
                const ip = extractIpFromAuditRow(row);
                return (
                  <button
                    key={`m-aud-${String(row.ID || idx)}`}
                    type="button"
                    onClick={() => setSelectedAuditRow(row)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-left text-xs active:scale-[0.99] dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-bold text-cyan-700 dark:text-cyan-400">
                        {String(row.Aksi || '—')}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {formatDateTimeFull(String(row.Waktu || ''))}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-slate-900 dark:text-white">
                      {String(row.Nama || row.Username || '—')} ·{' '}
                      <span className="font-mono font-normal text-slate-500">{String(row.Modul || '—')}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                      {String(row.Detail || '—')}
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

          <div className="mt-4 hidden overflow-x-auto rounded-lg border border-slate-200 md:block dark:border-slate-800">
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Waktu</th>
                  <th className="px-3 py-2.5 font-semibold">Pengguna</th>
                  <th className="px-3 py-2.5 font-semibold">Aksi</th>
                  <th className="px-3 py-2.5 font-semibold">Modul</th>
                  <th className="px-3 py-2.5 font-semibold">Perangkat</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Alamat IP</th>
                  <th className="px-3 py-2.5 font-semibold">Detail Aktivitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLoading && auditRows.length === 0 ? (
                  Array.from({length: 5}).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={7} className="px-3 py-2.5">
                        <div className="skeleton-shimmer h-5 rounded" />
                      </td>
                    </tr>
                  ))
                ) : filteredAuditRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      Belum ada entri Audit Log server yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredAuditRows.slice(0, 100).map((row, idx) => {
                    const device = extractDeviceFromAuditRow(row);
                    const ip = extractIpFromAuditRow(row);
                    return (
                      <tr key={String(row.ID || idx)} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateTimeFull(String(row.Waktu || ''))}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">
                          {String(row.Nama || row.Username || '—')}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                          {String(row.Aksi || '—')}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                          {String(row.Modul || '—')}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {device ? (
                            <AuditDeviceBadge device={device} />
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {ip || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="max-w-md truncate px-3 py-2 text-slate-700 dark:text-slate-200">
                          {String(row.Detail || '—')}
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

      {/* Detail Bottom Sheets */}
      <AnimatedDataSheet data={selectedQueueItem}>
        {(item, anim) => {
          return (
            <div
              onClick={() => setSelectedQueueItem(null)}
              className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Detail Antrean Offline"
                onClick={(e) => e.stopPropagation()}
                className={`${anim.panelClass} w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-bold uppercase text-cyan-700 dark:text-cyan-400">
                      Antrean Offline · {item.status}
                    </div>
                    <h3 className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      {item.label}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedQueueItem(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <dl className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Waktu Simpan</dt>
                    <dd className="font-mono text-slate-900 dark:text-white">{formatDateTimeFull(item.createdAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Ringkasan</dt>
                    <dd className="text-right font-semibold text-slate-900 dark:text-white">{item.subtitle}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Jumlah Item</dt>
                    <dd className="font-mono text-slate-900 dark:text-white">{item.itemCountLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{item.source === 'sale' ? 'Total' : 'Metode API'}</dt>
                    <dd className="font-mono font-bold text-slate-900 dark:text-white">
                      {item.amountLabel}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Percobaan</dt>
                    <dd className="font-mono text-slate-900 dark:text-white">
                      {item.attempts}/{item.maxAutoRetries}x
                    </dd>
                  </div>
                  {item.conflictReason && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Jenis Konflik</dt>
                      <dd className="font-semibold text-orange-700 dark:text-orange-400">
                        {item.conflictReason}
                      </dd>
                    </div>
                  )}
                  {item.status === 'PENDING' && item.nextRetryAt && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Retry Otomatis</dt>
                      <dd className="font-mono text-amber-700 dark:text-amber-400">
                        {formatRetryCountdown(item.nextRetryAt, retryNowMs)}
                      </dd>
                    </div>
                  )}
                </dl>
                {item.error && (
                  <div
                    className={`mt-3 rounded-xl border p-3 text-xs ${
                      item.status === 'CONFLICT'
                        ? 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300'
                        : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {item.error}
                  </div>
                )}
                {canPwaQueueActions &&
                  (item.status === 'CONFLICT' ||
                    item.status === 'FAILED' ||
                    localDuplicateKeySet.has(item.key)) && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const grp = localConflictGroups.find((g) => g.keys.includes(item.key));
                          const other = grp?.keys.find((k) => k !== item.key) || null;
                          setSelectedQueueItem(null);
                          openCompareForKeys(item.key, other);
                        }}
                        className="col-span-2 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                      >
                        <GitMerge className="h-3.5 w-3.5" />
                        <span>Bandingkan / Edit Payload</span>
                      </button>
                      {(item.status === 'CONFLICT' || item.status === 'FAILED') && (
                        <>
                          <button
                            type="button"
                            disabled={isSyncingOffline}
                            onClick={() => {
                              void retryOfflineItems([{source: item.source, id: item.id}], false);
                              setSelectedQueueItem(null);
                            }}
                            className="min-h-[38px] rounded-xl bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
                          >
                            Coba Ulang
                          </button>
                          <button
                            type="button"
                            disabled={isSyncingOffline}
                            onClick={() => {
                              void retryOfflineItems([{source: item.source, id: item.id}], true);
                              setSelectedQueueItem(null);
                            }}
                            className="min-h-[38px] rounded-xl border border-orange-300 px-3 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-50 dark:border-orange-800 dark:text-orange-300"
                          >
                            Kirim ID Baru
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              markOfflineItemsResolved([{source: item.source, id: item.id}]);
                              setSelectedQueueItem(null);
                            }}
                            className="col-span-2 min-h-[38px] rounded-xl border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                          >
                            Tandai Sudah Ada di Server
                          </button>
                        </>
                      )}
                    </div>
                  )}
                <div className="mt-3 flex gap-2">
                  {canPwaQueueActions && (
                    <button
                      type="button"
                      onClick={() => {
                        if (item.source === 'sale') removeOfflineQueueItem(item.id);
                        else removeOfflineMutationItem(item.id);
                        setSelectedQueueItem(null);
                      }}
                      className="min-h-[40px] flex-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 dark:border-rose-900 dark:text-rose-400"
                    >
                      Hapus Antrean
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedQueueItem(null)}
                    className="min-h-[40px] flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          );
        }}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={selectedStreamLog}>
        {(entry, anim) => (
          <div
            onClick={() => setSelectedStreamLog(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detail Log Diagnostik"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className={`font-mono text-[10px] font-bold uppercase ${levelTextClass(entry.level)}`}>
                    {entry.level} · {entry.source}
                  </div>
                  <h3 className="mt-0.5 break-all font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {entry.method}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStreamLog(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <dl className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Waktu</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">{formatTimestampMs(entry.timestamp)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Durasi</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">
                    {typeof entry.durationMs === 'number' ? `${entry.durationMs} ms` : '—'}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs break-words text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                {entry.message}
              </div>
              <button
                type="button"
                onClick={() => setSelectedStreamLog(null)}
                className="mt-4 min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      <AnimatedDataSheet data={selectedAuditRow}>
        {(row, anim) => (
          <div
            onClick={() => setSelectedAuditRow(null)}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detail Audit Log Server"
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-bold uppercase text-cyan-700 dark:text-cyan-400">
                    Audit Log · {String(row.Modul || '—')}
                  </div>
                  <h3 className="mt-0.5 break-all font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {String(row.Aksi || '—')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAuditRow(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <dl className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Pengguna</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {String(row.Nama || row.Username || '—')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Waktu</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">
                    {formatDateTimeFull(String(row.Waktu || ''))}
                  </dd>
                </div>
                {(() => {
                  const parsedDevice = extractDeviceFromAuditRow(row);
                  const parsedIp = extractIpFromAuditRow(row);
                  return (
                    <>
                      {parsedDevice && (
                        <div className="flex justify-between gap-2 border-t border-slate-200/70 pt-1.5 dark:border-slate-700/70">
                          <dt className="shrink-0 text-slate-500">Perangkat / Terminal</dt>
                          <dd className="min-w-0 text-right text-slate-900 dark:text-white">
                            <div className="break-words font-medium">{parsedDevice.label}</div>
                            {parsedDevice.terminalId &&
                              !parsedDevice.label.includes(parsedDevice.terminalId) && (
                                <div className="font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-400">
                                  {parsedDevice.terminalId}
                                </div>
                              )}
                          </dd>
                        </div>
                      )}
                      {parsedIp && (
                        <div className="flex justify-between gap-2 border-t border-slate-200/70 pt-1.5 dark:border-slate-700/70">
                          <dt className="shrink-0 text-slate-500">Alamat IP</dt>
                          <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                            {parsedIp}
                          </dd>
                        </div>
                      )}
                    </>
                  );
                })()}
              </dl>
              <div className="mt-3 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs break-words text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                {String(row.Detail || '—')}
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditRow(null)}
                className="mt-4 min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </AnimatedDataSheet>
    </div>
  );
};
