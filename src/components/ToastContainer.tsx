import React from 'react';
import {AlertCircle, CheckCircle2, Info, X} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';

export const ToastContainer: React.FC = () => {
  const {toasts, dismissToast} = useApotek();
  if (!toasts.length) return null;

  return (
    <div
      className="no-print fixed right-4 bottom-20 z-50 flex w-full max-w-sm flex-col gap-2 lg:bottom-5"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const icon =
          toast.kind === 'error' || toast.kind === 'warning' ? (
            <AlertCircle
              className={`h-4 w-4 shrink-0 ${
                toast.kind === 'error' ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
          ) : toast.kind === 'info' ? (
            <Info className="h-4 w-4 shrink-0 text-cyan-600" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          );

        return (
          <div
            key={toast.id}
            className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-800 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <span className="mt-0.5">{icon}</span>
            <p className="flex-1 text-xs leading-relaxed font-medium">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
