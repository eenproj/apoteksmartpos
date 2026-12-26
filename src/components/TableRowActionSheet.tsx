import React from 'react';
import {MoreVertical, X} from 'lucide-react';
import {AnimatedDataSheet} from './AnimatedSheet';

export interface TableRowMetric {
  label: string;
  value: React.ReactNode;
  align?: 'left' | 'right';
  mono?: boolean;
  toneClass?: string;
}

export interface TableRowAction {
  key: string;
  label: string;
  icon?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  onClick: () => void;
}

export const TableRowActionButton: React.FC<{
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}> = ({label, onClick, className = ''}) => (
  <button
    type="button"
    aria-label={label}
    onClick={onClick}
    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 ${className}`}
  >
    <MoreVertical className="h-4 w-4" />
  </button>
);

export function TableRowActionSheet<T>({
  data,
  onClose,
  eyebrow,
  title,
  subtitle,
  metrics,
  note,
  actions,
  zIndexClass = 'z-[60]',
}: {
  data: T | null | undefined;
  onClose: () => void;
  eyebrow?: string;
  title: (item: T) => React.ReactNode;
  subtitle?: (item: T) => React.ReactNode;
  metrics?: (item: T) => TableRowMetric[];
  note?: (item: T) => React.ReactNode;
  actions?: (item: T) => TableRowAction[];
  zIndexClass?: string;
}) {
  return (
    <AnimatedDataSheet data={data} durationMs={220} variant="table-action">
      {(item, anim) => {
        const resolvedMetrics = metrics ? metrics(item) : [];
        const resolvedActions = actions ? actions(item) : [];
        const resolvedNote = note ? note(item) : null;
        return (
          <div
            onClick={onClose}
            className={`${anim.backdropClass} fixed inset-0 ${zIndexClass} flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4`}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[88dvh] w-full max-w-sm flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="min-w-0 flex-1">
                  {eyebrow && (
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {eyebrow}
                    </div>
                  )}
                  <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {title(item)}
                  </div>
                  {subtitle && (
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {subtitle(item)}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup menu aksi"
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="sheet-scroll-body flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {resolvedMetrics.length > 0 && (
                  <div className="mb-3 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-[11px] tabular-nums dark:border-slate-800 dark:bg-slate-800/40">
                    {resolvedMetrics.map((m, idx) => (
                      <div key={`${m.label}-${idx}`} className={m.align === 'right' ? 'text-right' : ''}>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {m.label}
                        </div>
                        <div
                          className={`mt-0.5 font-semibold text-slate-900 dark:text-slate-100 ${
                            m.mono ? 'font-mono' : ''
                          } ${m.toneClass || ''}`}
                        >
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {resolvedNote && (
                  <div className="mb-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-300">
                    {resolvedNote}
                  </div>
                )}

                <div className="space-y-2">
                  {resolvedActions.map((act) => {
                    const tone =
                      act.variant === 'primary'
                        ? 'bg-cyan-700 text-white hover:bg-cyan-800'
                        : act.variant === 'danger'
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700';
                    return (
                      <button
                        key={act.key}
                        type="button"
                        disabled={act.disabled}
                        onClick={act.onClick}
                        className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors disabled:opacity-45 ${tone}`}
                      >
                        {act.icon}
                        <span>{act.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-transparent px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/60"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      }}
    </AnimatedDataSheet>
  );
}
