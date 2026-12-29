import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudOff,
  Database,
  RefreshCw,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {apotekApi} from '../services/apotekApi';
import type {CachedFallbackEvent} from '../services/readSnapshotCache';

function formatSavedTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const {
    offlineQueue,
    offlineMutationQueue,
    syncOfflineQueue,
    isSyncingOffline,
    removeOfflineQueueItem,
    removeOfflineMutationItem,
    clearSyncedOfflineQueue,
    clearSyncedOfflineMutations,
  } = useApotek();

  const [cachedFallback, setCachedFallback] = useState<CachedFallbackEvent | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    return apotekApi.subscribeCachedFallback((event) => {
      setCachedFallback(event);
    });
  }, []);

  const stats = useMemo(() => {
    const allItems = [
      ...offlineQueue.map((item) => ({
        key: `sale:${item.id}`,
        id: item.id,
        kind: 'sale' as const,
        label: 'Transaksi Kasir',
        summary: `${item.receipt?.noStruk || item.id} · Rp ${Number(item.receipt?.total || 0).toLocaleString('id-ID')}`,
        status: item.status,
        error: item.error || '',
        createdAt: item.createdAt,
      })),
      ...offlineMutationQueue.map((item) => ({
        key: `mut:${item.id}`,
        id: item.id,
        kind: 'mutation' as const,
        label: item.label,
        summary: item.summary,
        status: item.status,
        error: item.error || '',
        createdAt: item.createdAt,
      })),
    ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    const pending = allItems.filter((x) => x.status === 'PENDING' || x.status === 'SYNCING').length;
    const conflict = allItems.filter((x) => x.status === 'CONFLICT').length;
    const failed = allItems.filter((x) => x.status === 'FAILED').length;
    const synced = allItems.filter((x) => x.status === 'SYNCED').length;

    return {allItems, pending, conflict, failed, synced};
  }, [offlineMutationQueue, offlineQueue]);

  const hasQueue = stats.allItems.length > 0;
  const hasVisibleNotice = !isOnline || Boolean(cachedFallback) || hasQueue;

  if (!hasVisibleNotice) return null;

  const activeCount = stats.pending + stats.conflict + stats.failed;
  const savedTimeLabel = cachedFallback ? formatSavedTime(cachedFallback.savedAt) : '';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2"
    >
      {drawerOpen && hasQueue && (
        <div className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Antrean Sinkronisasi ({stats.allItems.length})
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {stats.pending} antre{stats.conflict > 0 ? ` · ${stats.conflict} konflik` : ''} · {stats.failed} gagal · {stats.synced} terkirim
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Tutup daftar antrean"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {stats.allItems.map((item) => (
              <div key={item.key} className="flex items-start justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {item.status === 'SYNCED' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : item.status === 'FAILED' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                    ) : item.status === 'CONFLICT' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                    ) : item.status === 'SYNCING' ? (
                      <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-500" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    )}
                    <span className="truncate text-[11px] font-bold text-slate-800 dark:text-slate-100">
                      {item.label}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {item.summary}
                  </p>
                  {(item.status === 'FAILED' || item.status === 'CONFLICT') && item.error && (
                    <p
                      className={`mt-0.5 line-clamp-2 text-[10px] font-medium ${
                        item.status === 'CONFLICT'
                          ? 'text-orange-600 dark:text-orange-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {item.error}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    item.kind === 'sale'
                      ? removeOfflineQueueItem(item.id)
                      : removeOfflineMutationItem(item.id)
                  }
                  aria-label={`Hapus ${item.label}`}
                  className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              disabled={!isOnline || isSyncingOffline || activeCount === 0}
              onClick={() => void syncOfflineQueue(stats.failed > 0 || stats.conflict > 0)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncingOffline ? 'animate-spin' : ''}`} />
              <span>{stats.failed > 0 || stats.conflict > 0 ? 'Sinkron & Ulangi' : 'Sinkronkan'}</span>
            </button>
            {stats.synced > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearSyncedOfflineQueue();
                  clearSyncedOfflineMutations();
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Bersihkan
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isOnline && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-400 bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Mode Offline</span>
          </div>
        )}

        {cachedFallback && (
          <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 shadow-md dark:border-sky-800 dark:bg-sky-950/90 dark:text-sky-100">
            <Database className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>
              Data tersimpan{savedTimeLabel ? ` · ${savedTimeLabel}` : ''}
            </span>
            <button
              type="button"
              onClick={() => apotekApi.dismissCachedFallback()}
              aria-label="Tutup pemberitahuan data tersimpan"
              className="ml-0.5 rounded p-0.5 text-sky-600/80 transition hover:bg-sky-100 hover:text-sky-900 dark:text-sky-300 dark:hover:bg-sky-900"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {hasQueue && (
          <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <CloudOff
                className={`h-3.5 w-3.5 shrink-0 ${
                  stats.failed > 0
                    ? 'text-rose-500'
                    : stats.conflict > 0
                      ? 'text-orange-500'
                      : stats.pending > 0
                        ? 'text-amber-500'
                        : 'text-emerald-500'
                }`}
              />
              <span>
                {stats.conflict > 0
                  ? `${stats.conflict} konflik · ${stats.pending + stats.failed} lain`
                  : stats.failed > 0
                    ? `${stats.failed} gagal · ${stats.pending} antre`
                    : stats.pending > 0
                      ? `${stats.pending} antrean offline`
                      : `${stats.synced} tersinkron`}
              </span>
              {drawerOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>
            {isOnline && activeCount > 0 && (
              <button
                type="button"
                disabled={isSyncingOffline}
                onClick={() => void syncOfflineQueue(stats.failed > 0 || stats.conflict > 0)}
                className="flex items-center gap-1 border-l border-slate-200 bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60 dark:border-slate-700"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncingOffline ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Sinkron</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
