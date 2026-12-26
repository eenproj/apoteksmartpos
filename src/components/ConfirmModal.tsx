import React from 'react';
import {AlertTriangle, HelpCircle} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {AnimatedDataSheet} from './AnimatedSheet';

export const ConfirmModal: React.FC = () => {
  const {confirmState} = useApotek();

  return (
    <AnimatedDataSheet data={confirmState}>
      {(state, anim) => (
        <div
          className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirmDialogTitle"
          onClick={() => state.resolve(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${anim.panelClass} w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  state.danger
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                    : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-400'
                }`}
              >
                {state.danger ? (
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
                  {state.title || 'Konfirmasi Tindakan'}
                </h3>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {state.message}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-2.5">
              <button
                type="button"
                onClick={() => state.resolve(false)}
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-0 sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {state.cancelText || 'Batal'}
              </button>
              <button
                type="button"
                onClick={() => state.resolve(true)}
                className={`min-h-[42px] w-full rounded-xl px-4 py-2 text-sm font-semibold text-white transition sm:min-h-0 sm:w-auto ${
                  state.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-cyan-700 hover:bg-cyan-800'
                }`}
              >
                {state.confirmText || 'Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AnimatedDataSheet>
  );
};
