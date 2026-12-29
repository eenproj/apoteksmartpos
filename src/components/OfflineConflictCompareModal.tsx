import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Code2,
  Edit3,
  GitMerge,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildMergedPayload,
  diffQueuePayloads,
  type PayloadDiffRow,
} from '../services/offlineQueue';
import type {
  OfflineConflictType,
  OfflineMutationKind,
  OfflineMutationQueueItem,
  OfflineQueueStatus,
  OfflineSaleQueueItem,
} from '../types/apotek';

export interface ComparableQueueEntry {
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
  conflictType?: OfflineConflictType;
  conflictReason?: string;
  createdAt: string;
  rawSale?: OfflineSaleQueueItem;
  rawMutation?: OfflineMutationQueueItem;
}

interface OfflineConflictCompareModalProps {
  open: boolean;
  entries: ComparableQueueEntry[];
  initialLeftKey: string | null;
  initialRightKey: string | null;
  canEdit: boolean;
  isSyncing: boolean;
  onClose: () => void;
  onResolvePair: (options: {
    keepTarget: {source: 'sale' | 'mutation'; id: string};
    removeTargets: Array<{source: 'sale' | 'mutation'; id: string}>;
    mergedPayload?: Record<string, unknown>;
    regenerateIdempotencyKey?: boolean;
    retryNow?: boolean;
  }) => Promise<void>;
  onUpdatePayload: (
    target: {source: 'sale' | 'mutation'; id: string},
    nextPayload: Record<string, unknown>,
    options?: {regenerateIdempotencyKey?: boolean; retryNow?: boolean},
  ) => Promise<void>;
  onMarkResolved: (targets: Array<{source: 'sale' | 'mutation'; id: string}>) => void;
}

type ViewTab = 'diff' | 'all' | 'json' | 'edit';

function getPayload(entry: ComparableQueueEntry | undefined): Record<string, unknown> {
  if (!entry) return {};
  if (entry.source === 'sale') return (entry.rawSale?.payload || {}) as Record<string, unknown>;
  return (entry.rawMutation?.payload || {}) as Record<string, unknown>;
}

function formatDateTime(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function statusClass(status: OfflineQueueStatus): string {
  if (status === 'SYNCED') return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
  if (status === 'CONFLICT') return 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300';
  if (status === 'FAILED') return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
  if (status === 'SYNCING') return 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300';
  return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
}

function renderReadableValue(val: unknown): React.ReactNode {
  if (val === undefined) {
    return <span className="italic text-slate-400">— tidak ada —</span>;
  }
  if (val === null) {
    return <span className="italic text-slate-400">null</span>;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return <span className="italic text-slate-400">[] (0 item)</span>;
    return (
      <div className="space-y-1">
        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          {val.length} item
        </div>
        {val.slice(0, 8).map((item, idx) => {
          if (item && typeof item === 'object') {
            const obj = item as Record<string, unknown>;
            const name = String(obj.nama || obj.NamaProduk || obj.ProdukID || `Item #${idx + 1}`);
            const batch = obj.batch ?? obj.NoBatch;
            const qty = obj.qty ?? obj.Qty ?? obj.QtyFisik;
            const price = obj.harga ?? obj.HargaBeli ?? obj.HargaJual;
            const details: string[] = [];
            if (batch !== undefined && batch !== '') details.push(`Batch ${String(batch)}`);
            if (qty !== undefined && qty !== '') details.push(`Qty ${String(qty)}`);
            if (price !== undefined && price !== '' && Number.isFinite(Number(price))) {
              details.push(`Rp ${Number(price).toLocaleString('id-ID')}`);
            }
            return (
              <div
                key={`it-${idx}`}
                className="rounded-md border border-slate-200/80 bg-white/80 px-2 py-1 text-[11px] dark:border-slate-700/80 dark:bg-slate-900/60"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">{name}</div>
                {details.length > 0 && (
                  <div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                    {details.join(' · ')}
                  </div>
                )}
              </div>
            );
          }
          return (
            <div key={`it-${idx}`} className="font-mono text-[11px]">
              {String(item)}
            </div>
          );
        })}
        {val.length > 8 && (
          <div className="text-[10px] text-slate-500">+{val.length - 8} item lainnya (lihat tab JSON)</div>
        )}
      </div>
    );
  }
  if (typeof val === 'object') {
    return (
      <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] text-slate-700 dark:text-slate-200">
        {JSON.stringify(val, null, 2)}
      </pre>
    );
  }
  if (typeof val === 'boolean') {
    return <span className="font-mono font-semibold">{val ? 'true' : 'false'}</span>;
  }
  return <span className="break-all font-mono text-[11px]">{String(val)}</span>;
}

function rowToneClass(status: PayloadDiffRow['status']): string {
  switch (status) {
    case 'changed':
      return 'bg-orange-50/70 border-orange-200 dark:bg-orange-950/25 dark:border-orange-900/70';
    case 'only_left':
      return 'bg-cyan-50/70 border-cyan-200 dark:bg-cyan-950/25 dark:border-cyan-900/70';
    case 'only_right':
      return 'bg-indigo-50/70 border-indigo-200 dark:bg-indigo-950/25 dark:border-indigo-900/70';
    default:
      return 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800';
  }
}

export const OfflineConflictCompareModal: React.FC<OfflineConflictCompareModalProps> = ({
  open,
  entries,
  initialLeftKey,
  initialRightKey,
  canEdit,
  isSyncing,
  onClose,
  onResolvePair,
  onUpdatePayload,
  onMarkResolved,
}) => {
  const [leftKey, setLeftKey] = useState<string>('');
  const [rightKey, setRightKey] = useState<string>('');
  const [viewTab, setViewTab] = useState<ViewTab>('diff');
  const [fieldChoices, setFieldChoices] = useState<Record<string, 'left' | 'right'>>({});
  const [regenerateId, setRegenerateId] = useState(false);
  const [editTargetSide, setEditTargetSide] = useState<'left' | 'right'>('left');
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState('');

  useEffect(() => {
    if (!open) return;
    const defaultLeft = initialLeftKey || entries[0]?.key || '';
    const defaultRight =
      initialRightKey && initialRightKey !== defaultLeft
        ? initialRightKey
        : entries.find((e) => e.key !== defaultLeft)?.key || '';
    setLeftKey(defaultLeft);
    setRightKey(defaultRight);
    setFieldChoices({});
    setRegenerateId(false);
    setEditTargetSide('left');
    setJsonError('');
    setViewTab(defaultRight ? 'diff' : 'edit');
  }, [open, initialLeftKey, initialRightKey, entries]);

  const leftEntry = useMemo(
    () => entries.find((e) => e.key === leftKey),
    [entries, leftKey],
  );
  const rightEntry = useMemo(
    () => (rightKey && rightKey !== leftKey ? entries.find((e) => e.key === rightKey) : undefined),
    [entries, leftKey, rightKey],
  );

  const leftPayload = useMemo(() => getPayload(leftEntry), [leftEntry]);
  const rightPayload = useMemo(() => getPayload(rightEntry), [rightEntry]);

  const diff = useMemo(
    () => diffQueuePayloads(leftPayload, rightPayload),
    [leftPayload, rightPayload],
  );

  useEffect(() => {
    const target = editTargetSide === 'right' && rightEntry ? rightPayload : leftPayload;
    setJsonDraft(JSON.stringify(target, null, 2));
    setJsonError('');
  }, [editTargetSide, leftPayload, rightPayload, rightEntry]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !leftEntry) return null;

  const isPairMode = Boolean(rightEntry);
  const visibleRows =
    viewTab === 'diff' && diff.counts.totalDiffs > 0
      ? diff.rows.filter((r) => r.status !== 'same')
      : diff.rows;

  const handleSwapSides = () => {
    if (!rightEntry) return;
    setLeftKey(rightEntry.key);
    setRightKey(leftEntry.key);
    setFieldChoices({});
  };

  const handleSelectAllSide = (side: 'left' | 'right') => {
    const next: Record<string, 'left' | 'right'> = {};
    diff.rows.forEach((row) => {
      next[row.path] = side;
    });
    setFieldChoices(next);
  };

  const handleResolveMerge = async (baseSide: 'left' | 'right') => {
    if (!rightEntry) return;
    const keepEntry = baseSide === 'left' ? leftEntry : rightEntry;
    const removeEntry = baseSide === 'left' ? rightEntry : leftEntry;
    const mergedChoices: Record<string, 'left' | 'right'> = {};
    diff.rows.forEach((row) => {
      mergedChoices[row.path] = fieldChoices[row.path] || baseSide;
    });
    const mergedPayload = buildMergedPayload(leftPayload, rightPayload, mergedChoices);
    await onResolvePair({
      keepTarget: {source: keepEntry.source, id: keepEntry.id},
      removeTargets: [{source: removeEntry.source, id: removeEntry.id}],
      mergedPayload,
      regenerateIdempotencyKey: regenerateId,
      retryNow: true,
    });
    onClose();
  };

  const handleKeepSideOnly = async (side: 'left' | 'right') => {
    if (!rightEntry) return;
    const keepEntry = side === 'left' ? leftEntry : rightEntry;
    const removeEntry = side === 'left' ? rightEntry : leftEntry;
    await onResolvePair({
      keepTarget: {source: keepEntry.source, id: keepEntry.id},
      removeTargets: [{source: removeEntry.source, id: removeEntry.id}],
      regenerateIdempotencyKey: regenerateId,
      retryNow: false,
    });
    onClose();
  };

  const handleSaveJsonEdit = async (retryNow: boolean, forceRegen = false) => {
    const targetEntry = editTargetSide === 'right' && rightEntry ? rightEntry : leftEntry;
    try {
      const parsed = JSON.parse(jsonDraft);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonError('Payload harus berupa objek JSON yang valid (contoh: { ... }).');
        return;
      }
      setJsonError('');
      await onUpdatePayload(
        {source: targetEntry.source, id: targetEntry.id},
        parsed as Record<string, unknown>,
        {
          regenerateIdempotencyKey: forceRegen || regenerateId,
          retryNow,
        },
      );
      onClose();
    } catch (err) {
      setJsonError(err instanceof Error ? `JSON tidak valid: ${err.message}` : 'JSON tidak valid.');
    }
  };

  const sameKindConflict = rightEntry ? leftEntry.kind === rightEntry.kind : true;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Perbandingan Payload Konflik"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-orange-700 dark:text-orange-400">
              <GitMerge className="h-4 w-4 shrink-0" />
              <span>Inspeksi &amp; Resolusi Konflik Payload</span>
            </div>
            <h3 className="mt-0.5 truncate text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              {isPairMode
                ? `Bandingkan: ${leftEntry.label} vs ${rightEntry?.label}`
                : `Inspeksi & Edit Payload: ${leftEntry.label}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal perbandingan"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selector bar */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-950/40">
          <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_auto_1fr]">
            <div className="min-w-0">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                Rekam Kiri (A)
              </label>
              <select
                value={leftKey}
                onChange={(e) => {
                  const next = e.target.value;
                  setLeftKey(next);
                  if (next === rightKey) setRightKey('');
                  setFieldChoices({});
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {entries.map((entry) => (
                  <option key={`l-${entry.key}`} value={entry.key}>
                    [{entry.status}] {entry.label} · {entry.subtitle}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                disabled={!isPairMode}
                onClick={handleSwapSides}
                title="Tukar sisi kiri dan kanan"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="min-w-0">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-400">
                Rekam Kanan (B)
              </label>
              <select
                value={rightKey}
                onChange={(e) => {
                  const next = e.target.value;
                  setRightKey(next);
                  setFieldChoices({});
                  if (next && viewTab === 'edit') setViewTab('diff');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">— Mode Inspeksi / Edit Tunggal —</option>
                {entries
                  .filter((e) => e.key !== leftKey)
                  .map((entry) => (
                    <option key={`r-${entry.key}`} value={entry.key}>
                      [{entry.status}] {entry.label} · {entry.subtitle}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {!sameKindConflict && (
            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Jenis transaksi kiri dan kanan berbeda. Pastikan penggabungan field sesuai sebelum dikirim ulang.</span>
            </div>
          )}

          {/* View tabs + diff summary */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
              {isPairMode && (
                <>
                  <button
                    type="button"
                    onClick={() => setViewTab('diff')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                      viewTab === 'diff'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Hanya Beda ({diff.counts.totalDiffs})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewTab('all')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                      viewTab === 'all'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Semua Field ({diff.rows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewTab('json')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                      viewTab === 'json'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Code2 className="h-3 w-3" />
                    <span>JSON</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setViewTab('edit')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  viewTab === 'edit'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Edit3 className="h-3 w-3" />
                <span>Edit JSON</span>
              </button>
            </div>

            {isPairMode && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="text-orange-700 dark:text-orange-400">
                  {diff.counts.changed} berubah
                </span>
                <span className="text-cyan-700 dark:text-cyan-400">
                  {diff.counts.onlyLeft} hanya A
                </span>
                <span className="text-indigo-700 dark:text-indigo-400">
                  {diff.counts.onlyRight} hanya B
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {diff.counts.same} sama
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {/* Metadata side-by-side summary */}
          <div className={`grid gap-3 ${isPairMode ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
            {[
              {side: 'A', entry: leftEntry, accent: 'border-cyan-200 dark:border-cyan-900'},
              ...(rightEntry
                ? [{side: 'B', entry: rightEntry, accent: 'border-indigo-200 dark:border-indigo-900'}]
                : []),
            ].map(({side, entry, accent}) => (
              <div
                key={`meta-${side}-${entry.key}`}
                className={`rounded-xl border bg-slate-50/70 p-3 text-xs dark:bg-slate-800/40 ${accent}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-white dark:text-slate-900">
                      {side}
                    </span>
                    <span className="truncate font-bold text-slate-900 dark:text-white">
                      {entry.label}
                    </span>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${statusClass(entry.status)}`}
                  >
                    {entry.status}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <span>{entry.subtitle}</span>
                  <span className="font-mono">{formatDateTime(entry.createdAt)}</span>
                  <span className="font-mono">
                    {entry.attempts}/{entry.maxAutoRetries}x
                  </span>
                </div>
                {entry.error && (
                  <div className="mt-2 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-[11px] text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">
                    {entry.conflictReason ? <strong>{entry.conflictReason}: </strong> : null}
                    {entry.error}
                  </div>
                )}
              </div>
            ))}
          </div>

          {viewTab === 'json' && isPairMode ? (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <div className="mb-1 text-[11px] font-bold text-cyan-700 dark:text-cyan-400">
                  Payload JSON — Rekam A
                </div>
                <pre className="max-h-96 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-cyan-100 dark:border-slate-700">
                  {JSON.stringify(leftPayload, null, 2)}
                </pre>
              </div>
              <div className="min-w-0">
                <div className="mb-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-400">
                  Payload JSON — Rekam B
                </div>
                <pre className="max-h-96 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-indigo-100 dark:border-slate-700">
                  {JSON.stringify(rightPayload, null, 2)}
                </pre>
              </div>
            </div>
          ) : viewTab === 'edit' ? (
            <div className="mt-4 space-y-2.5">
              {isPairMode && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Edit payload untuk:
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditTargetSide('left')}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      editTargetSide === 'left'
                        ? 'border-cyan-600 bg-cyan-600 text-white'
                        : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Rekam A ({leftEntry.label})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTargetSide('right')}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      editTargetSide === 'right'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Rekam B ({rightEntry?.label})
                  </button>
                </div>
              )}
              <textarea
                value={jsonDraft}
                onChange={(e) => setJsonDraft(e.target.value)}
                rows={12}
                spellCheck={false}
                readOnly={!canEdit}
                className="w-full rounded-xl border border-slate-300 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-100 focus:border-cyan-500 focus:outline-none dark:border-slate-700"
              />
              {jsonError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {jsonError}
                </div>
              )}
              {canEdit && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handleSaveJsonEdit(false, false)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Simpan Saja
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handleSaveJsonEdit(true, true)}
                    className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:opacity-50 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                  >
                    Simpan + ID Baru &amp; Kirim
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handleSaveJsonEdit(true, false)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Simpan &amp; Coba Ulang</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {isPairMode && canEdit && diff.counts.totalDiffs > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Pilih nilai dari kolom <strong>A</strong> atau <strong>B</strong> untuk setiap field yang berbeda saat menggabungkan.
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSelectAllSide('left')}
                      className="rounded-md border border-cyan-300 bg-cyan-50 px-2 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-300"
                    >
                      Pilih Semua A
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectAllSide('right')}
                      className="rounded-md border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                    >
                      Pilih Semua B
                    </button>
                  </div>
                </div>
              )}

              {viewTab === 'diff' && diff.counts.totalDiffs === 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                  Kedua payload identik pada seluruh field! Anda dapat langsung mempertahankan salah satu dan menghapus duplikatnya.
                </div>
              )}

              {visibleRows.map((row) => {
                const chosen = fieldChoices[row.path] || 'left';
                const isDiff = row.status !== 'same';
                return (
                  <div
                    key={row.path}
                    className={`overflow-hidden rounded-xl border ${rowToneClass(row.status)}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-1.5 dark:border-slate-800/70">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {row.label}
                        </span>
                        {row.label !== row.path && (
                          <span className="font-mono text-[10px] text-slate-500">{row.path}</span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                        {row.status === 'changed'
                          ? 'Berbeda'
                          : row.status === 'only_left'
                            ? 'Hanya A'
                            : row.status === 'only_right'
                              ? 'Hanya B'
                              : 'Sama'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 divide-y divide-slate-200/70 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-slate-800/70">
                      <button
                        type="button"
                        disabled={!canEdit || !isDiff}
                        onClick={() => setFieldChoices((prev) => ({...prev, [row.path]: 'left'}))}
                        className={`min-w-0 p-3 text-left text-xs transition ${
                          isDiff && chosen === 'left'
                            ? 'ring-2 ring-inset ring-cyan-500/80'
                            : 'hover:bg-white/60 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-1 text-[10px] font-bold uppercase text-cyan-700 dark:text-cyan-400">
                          <span>Nilai A</span>
                          {isDiff && chosen === 'left' && (
                            <span className="inline-flex items-center gap-0.5 text-cyan-700 dark:text-cyan-300">
                              <Check className="h-3 w-3" /> Dipilih
                            </span>
                          )}
                        </div>
                        {renderReadableValue(row.leftValue)}
                      </button>

                      <button
                        type="button"
                        disabled={!canEdit || !isDiff}
                        onClick={() => setFieldChoices((prev) => ({...prev, [row.path]: 'right'}))}
                        className={`min-w-0 p-3 text-left text-xs transition ${
                          isDiff && chosen === 'right'
                            ? 'ring-2 ring-inset ring-indigo-500/80'
                            : 'hover:bg-white/60 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-1 text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
                          <span>Nilai B</span>
                          {isDiff && chosen === 'right' && (
                            <span className="inline-flex items-center gap-0.5 text-indigo-700 dark:text-indigo-300">
                              <Check className="h-3 w-3" /> Dipilih
                            </span>
                          )}
                        </div>
                        {renderReadableValue(row.rightValue)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer resolution bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 dark:border-slate-800 dark:bg-slate-950/60">
          {canEdit ? (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={regenerateId}
                onChange={(e) => setRegenerateId(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600"
              />
              <span>Buat kunci idempotensi baru saat kirim ulang</span>
            </label>
          ) : (
            <span className="text-xs text-slate-500">Mode baca saja</span>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && isPairMode && (
              <>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void handleKeepSideOnly('left')}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-800 dark:bg-slate-900 dark:text-cyan-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Simpan A, Hapus B</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void handleKeepSideOnly('right')}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Simpan B, Hapus A</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void handleResolveMerge('left')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  <span>Gabungkan &amp; Kirim</span>
                </button>
              </>
            )}

            {canEdit && !isPairMode && (
              <button
                type="button"
                onClick={() => {
                  onMarkResolved([{source: leftEntry.source, id: leftEntry.id}]);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Tandai Selesai</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
