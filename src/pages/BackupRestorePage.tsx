import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Activity,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileCheck,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {todayInputDate} from '../services/security';
import type {BackupStatusInfo} from '../types/apotek';

export const BackupRestorePage: React.FC = () => {
  const {user, hasFeature, showToast, askConfirm, refreshBootstrap} = useApotek();
  const isAdmin = String(user?.role || '').toUpperCase() === 'ADMIN';
  const isOwner = isAdmin && Boolean(user?.isLicenseOwner);
  const canBackupRestore = isOwner || hasFeature('backupRestore');
  const canImportBackup = isOwner || hasFeature('backupRestoreImport');

  const [busy, setBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<BackupStatusInfo | null>(null);
  const [diagResult, setDiagResult] = useState<{title: string; data: unknown} | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const dryRunInputRef = useRef<HTMLInputElement | null>(null);

  const loadBackupStatus = useCallback(async () => {
    if (!canBackupRestore) return;
    try {
      const st = await apotekApi.call<BackupStatusInfo>('getBackupStatus');
      setBackupStatus(st);
    } catch {
      // Optional depending on tenant permissions
    }
  }, [canBackupRestore]);

  useEffect(() => {
    void loadBackupStatus();
  }, [loadBackupStatus]);

  const handleExportFull = async () => {
    setBusy(true);
    try {
      const payload = await apotekApi.call<unknown>('exportFullBackup');
      const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apotek_full_backup_${todayInputDate()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Backup penuh JSON berhasil diunduh.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengekspor backup penuh.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ok = await askConfirm({
        title: 'Konfirmasi Restore Backup Penuh',
        message: `Menjalankan restore dari "${file.name}" akan menimpa data toko saat ini sesuai isi file cadangan. Lanjutkan?`,
        confirmText: 'Ya, Restore Sekarang',
        danger: true,
      });
      if (!ok) return;
      setBusy(true);
      const res = await apotekApi.call<unknown>('importFullBackup', parsed);
      setDiagResult({title: 'Hasil Restore Backup', data: res});
      showToast('Restore backup penuh berhasil diselesaikan.');
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'File backup tidak valid atau gagal restore.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDryRunFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      const res = await apotekApi.call<unknown>('validateBackupDryRun', parsed);
      setDiagResult({title: `Dry-Run Validasi (${file.name})`, data: res});
      showToast('Validasi dry-run file backup selesai.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memvalidasi file backup.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const runOwnerAction = async (
    title: string,
    method: string,
    args: unknown[] = [],
    dangerConfirm?: string,
  ) => {
    if (dangerConfirm) {
      const ok = await askConfirm({
        title,
        message: dangerConfirm,
        confirmText: 'Jalankan',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await apotekApi.call<unknown>(method, ...args);
      setDiagResult({title, data: res});
      showToast(`${title} selesai.`);
      void loadBackupStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Gagal menjalankan ${title}.`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <DatabaseBackup className="h-5 w-5 text-cyan-700" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Backup &amp; Restore Database Toko
            </h2>
            <p className="text-xs text-slate-500">
              Ekspor seluruh sheet dan pengaturan toko ke format JSON tervalidasi atau pulihkan dari
              file cadangan lokal.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportFull()}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>Ekspor Full Backup (.json)</span>
          </button>

          {canImportBackup ? (
            <>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleRestoreFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
              >
                <Upload className="h-4 w-4" />
                <span>Restore dari File JSON</span>
              </button>
            </>
          ) : (
            <span className="inline-flex items-center rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              Fitur Restore dari File JSON tidak diaktifkan untuk peran atau toko Anda.
            </span>
          )}
        </div>

        {backupStatus && (
          <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-4 dark:bg-slate-800/60">
            <div>
              <div className="text-slate-500">Backup Otomatis Drive</div>
              <div className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {backupStatus.scheduled ? 'AKTIF (Terjadwal)' : 'BELUM AKTIF'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Folder Google Drive</div>
              <div className="mt-0.5 truncate font-semibold">
                {backupStatus.folderName || (backupStatus.folderConfigured ? 'Terkonfigurasi' : '-')}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Sukses Terakhir</div>
              <div className="mt-0.5 font-mono">{backupStatus.lastSuccess || '-'}</div>
            </div>
            <div>
              <div className="text-slate-500">Durasi Terakhir</div>
              <div className="mt-0.5 font-mono">
                {backupStatus.lastDurationMs ? `${backupStatus.lastDurationMs} ms` : '-'}
              </div>
            </div>
          </div>
        )}
      </section>

      {isOwner && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-cyan-700" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Ketahanan Data &amp; Monitoring (Owner)
              </h3>
              <p className="text-xs text-slate-500">
                Kelola jadwal backup otomatis Drive, validasi cadangan, dan pengujian ketahanan
                spreadsheet.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runOwnerAction('Aktifkan Backup Otomatis Drive', 'configureAutomaticBackup')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span>Jadwalkan Backup Otomatis</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runOwnerAction('Backup Otomatis Drive Sekarang', 'runAutomaticBackupNow')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Backup Drive Sekarang</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runOwnerAction('Integritas Stok Batch', 'getBatchStockIntegrity')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <Activity className="h-3.5 w-3.5 text-cyan-700" />
              <span>Cek Integritas Stok Batch</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runOwnerAction('Kesehatan Spreadsheet', 'getSpreadsheetHealth')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <Activity className="h-3.5 w-3.5 text-indigo-600" />
              <span>Kesehatan Spreadsheet</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runOwnerAction('Validasi File Backup Drive', 'validateBackupFile')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <FileCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Validasi Backup Drive</span>
            </button>
            <input
              ref={dryRunInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleDryRunFile(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => dryRunInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <FileCheck className="h-3.5 w-3.5" />
              <span>Dry-Run File Backup</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runOwnerAction('Stress Test Read-Only (5x)', 'runTahap4DReadOnlyStressTest', [5])
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <span>Read-Only Stress Test</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runOwnerAction(
                  'Failure Injection Test Suite',
                  'runTahap4DFailureInjectionSuite',
                  [],
                  'Jalankan simulasi Failure Injection Suite pada sandbox transaksi?',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:text-rose-300"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Failure Injection Suite</span>
            </button>
          </div>
        </section>
      )}

      {diagResult && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">{diagResult.title}</h4>
            <button
              type="button"
              onClick={() => setDiagResult(null)}
              className="text-xs font-semibold text-slate-500 hover:underline"
            >
              Tutup Hasil
            </button>
          </div>
          <pre className="mt-3 max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-[11px] text-emerald-300">
            {JSON.stringify(diagResult.data, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
};
