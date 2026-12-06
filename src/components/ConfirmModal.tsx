import React from 'react';
import {AlertTriangle, HelpCircle} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';

export const ConfirmModal: React.FC = () => {
  const {confirmState} = useApotek();
  if (!confirmState) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmDialogTitle"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              confirmState.danger
                ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-400'
            }`}
          >
            {confirmState.danger ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <HelpCircle className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="confirmDialogTitle"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              {confirmState.title || 'Konfirmasi Tindakan'}
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {confirmState.message}
            </p>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => confirmState.resolve(false)}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {confirmState.cancelText || 'Batal'}
          </button>
          <button
            type="button"
            onClick={() => confirmState.resolve(true)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition ${
              confirmState.danger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-cyan-700 hover:bg-cyan-800'
            }`}
          >
            {confirmState.confirmText || 'Lanjutkan'}
          </button>
        </div>
      </div>
    </div>
  );
};
