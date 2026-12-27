import React from 'react';
import {
  Calendar,
  FileDown,
  FileSpreadsheet,
  Monitor,
  MonitorSmartphone,
  RotateCcw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import {
  extractDeviceFromAuditRow,
  extractIpFromAuditRow,
  type DeviceCategory,
  type ParsedAuditDevice,
} from '../services/deviceInfo';
import {exportRowsToCsv, todayInputDate} from '../services/security';

function getDeviceBadgeStyle(deviceType?: DeviceCategory): {
  label: string;
  className: string;
  Icon: React.ComponentType<{className?: string}>;
} {
  if (deviceType === 'Desktop') {
    return {
      label: 'Desktop',
      className:
        'bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800/70',
      Icon: Monitor,
    };
  }
  if (deviceType === 'Mobile') {
    return {
      label: 'Mobile',
      className:
        'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70',
      Icon: Smartphone,
    };
  }
  if (deviceType === 'Tablet') {
    return {
      label: 'Tablet',
      className:
        'bg-amber-50 text-amber-800 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70',
      Icon: Tablet,
    };
  }
  return {
    label: 'Perangkat',
    className:
      'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    Icon: MonitorSmartphone,
  };
}

export const AuditDeviceBadge: React.FC<{
  device: ParsedAuditDevice;
  compact?: boolean;
}> = ({device, compact = false}) => {
  const {label: typeLabel, className, Icon} = getDeviceBadgeStyle(device.deviceType);
  const showTerminal = Boolean(device.terminalId && !device.label.includes(device.terminalId));

  if (compact) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${className}`}
        >
          <Icon className="h-3 w-3 shrink-0" />
          <span>{typeLabel}</span>
        </span>
        <span className="min-w-0 truncate" title={device.label}>
          {device.label}
        </span>
        {showTerminal && (
          <span className="shrink-0 font-mono font-semibold text-cyan-700 dark:text-cyan-300">
            {device.terminalId}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[240px] space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${className}`}
        >
          <Icon className="h-3 w-3 shrink-0" />
          <span>{typeLabel}</span>
        </span>
        {showTerminal && (
          <span className="rounded-md bg-cyan-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300">
            {device.terminalId}
          </span>
        )}
      </div>
      <div className="truncate text-[11px] font-medium text-slate-700 dark:text-slate-200" title={device.label}>
        {device.label}
      </div>
    </div>
  );
};

function offsetDaysInputDate(daysBack: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysBack);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthStartInputDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export const AuditDateRangeBar: React.FC<{
  dateFrom: string;
  dateTo: string;
  onChangeFrom: (value: string) => void;
  onChangeTo: (value: string) => void;
  onReset: () => void;
  hasActiveFilters?: boolean;
  onResetAll?: () => void;
}> = ({dateFrom, dateTo, onChangeFrom, onChangeTo, onReset, hasActiveFilters, onResetAll}) => {
  const today = todayInputDate();
  const weekStart = offsetDaysInputDate(6);
  const monthStart = monthStartInputDate();

  const isAll = !dateFrom && !dateTo;
  const isToday = dateFrom === today && dateTo === today;
  const is7Days = dateFrom === weekStart && dateTo === today;
  const isMonth = dateFrom === monthStart && dateTo === today;

  const presetClass = (active: boolean) =>
    `shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap ${
      active
        ? 'bg-cyan-700 text-white shadow-xs'
        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;

  return (
    <div className="mt-2.5 flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-800/40">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
          <span>Rentang Tanggal</span>
        </span>
        <div className="flex flex-1 flex-wrap items-center gap-1.5 sm:flex-initial">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => onChangeFrom(e.target.value)}
            aria-label="Dari tanggal audit log"
            max={dateTo || undefined}
            className="min-h-[34px] min-w-[130px] flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 sm:min-h-0 sm:flex-initial dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <span className="text-[11px] text-slate-400">s/d</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => onChangeTo(e.target.value)}
            aria-label="Sampai tanggal audit log"
            min={dateFrom || undefined}
            className="min-h-[34px] min-w-[130px] flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 sm:min-h-0 sm:flex-initial dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto">
        <button type="button" onClick={onReset} className={presetClass(isAll)}>
          Semua
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeFrom(today);
            onChangeTo(today);
          }}
          className={presetClass(isToday)}
        >
          Hari Ini
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeFrom(weekStart);
            onChangeTo(today);
          }}
          className={presetClass(is7Days)}
        >
          7 Hari
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeFrom(monthStart);
            onChangeTo(today);
          }}
          className={presetClass(isMonth)}
        >
          Bulan Ini
        </button>
        {hasActiveFilters && onResetAll && (
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 whitespace-nowrap hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <RotateCcw className="h-3 w-3 shrink-0" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
};

export const AuditExportButtons: React.FC<{
  disabled?: boolean;
  onExportCsv: () => void;
  onExportExcel: () => void;
}> = ({disabled = false, onExportCsv, onExportExcel}) => (
  <div className="flex shrink-0 items-center gap-1.5">
    <button
      type="button"
      disabled={disabled}
      onClick={onExportCsv}
      aria-label="Ekspor CSV"
      className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 whitespace-nowrap transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:h-auto sm:min-h-[34px] sm:w-auto sm:px-2.5 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      title="Unduh data audit log yang sedang difilter sebagai CSV"
    >
      <FileDown className="h-4 w-4 shrink-0 text-cyan-700 sm:h-3.5 sm:w-3.5 dark:text-cyan-400" />
      <span className="hidden sm:inline">CSV</span>
    </button>
    <button
      type="button"
      disabled={disabled}
      onClick={onExportExcel}
      aria-label="Ekspor Excel"
      className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-[11px] font-semibold text-emerald-800 whitespace-nowrap transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 sm:h-auto sm:min-h-[34px] sm:w-auto sm:px-2.5 sm:py-1.5 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/80"
      title="Unduh data audit log yang sedang difilter sebagai Excel (.xlsx)"
    >
      <FileSpreadsheet className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
      <span className="hidden sm:inline">Excel</span>
    </button>
  </div>
);

const AUDIT_EXPORT_HEADERS = [
  'Waktu',
  'Pengguna',
  'Aksi',
  'Modul',
  'Tipe Perangkat',
  'Perangkat',
  'Alamat IP',
  'ID Terminal',
  'Detail',
];

function buildAuditExportMatrix(rows: Array<Record<string, unknown>>): Array<Array<string>> {
  return rows.map((row) => {
    const device = extractDeviceFromAuditRow(row);
    const ip = extractIpFromAuditRow(row);
    return [
      String(row.Timestamp || row.Waktu || ''),
      String(row.Username || row.Nama || row.User || row.Email || ''),
      String(row.Aksi || row.Action || ''),
      String(row.Modul || ''),
      device?.deviceType || '',
      device?.label || '',
      ip,
      device?.terminalId || '',
      String(row.Detail || row.Keterangan || ''),
    ];
  });
}

export function exportAuditRowsCsv(
  rows: Array<Record<string, unknown>>,
  prefix = 'riwayat_audit_log',
): void {
  exportRowsToCsv(
    `${prefix}_${todayInputDate()}.csv`,
    AUDIT_EXPORT_HEADERS,
    buildAuditExportMatrix(rows),
  );
}

export async function exportAuditRowsExcel(
  rows: Array<Record<string, unknown>>,
  prefix = 'riwayat_audit_log',
): Promise<void> {
  const XLSX = await import('xlsx');
  const matrix = buildAuditExportMatrix(rows);
  const objects = matrix.map((cols) =>
    AUDIT_EXPORT_HEADERS.reduce<Record<string, string>>((acc, header, i) => {
      acc[header] = cols[i] ?? '';
      return acc;
    }, {}),
  );
  const ws = XLSX.utils.json_to_sheet(objects);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'AuditLog');
  XLSX.writeFile(wb, `${prefix}_${todayInputDate()}.xlsx`);
}
