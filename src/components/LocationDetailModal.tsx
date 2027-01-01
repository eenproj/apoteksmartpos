import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Layers,
  Loader2,
  MapPin,
  Package,
  QrCode,
  RefreshCw,
  Search,
  WifiOff,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {
  buildLocationRealtimeSummary,
  formatLocationCode,
  type LocationExpiryStatus,
} from '../services/locationQr';
import {formatDateID, formatRupiah} from '../services/security';
import type {MasterItem, StockBatch} from '../types/apotek';
import {AnimatedDataSheet} from './AnimatedSheet';

type FilterMode = 'all' | 'expiring' | 'stocked';

const EXPIRY_BADGE: Record<LocationExpiryStatus, {label: string; cls: string}> = {
  expired: {
    label: 'Expired',
    cls: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300',
  },
  near: {
    label: 'Hampir ED',
    cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  },
  safe: {
    label: 'Aman',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  none: {
    label: 'Tanpa ED',
    cls: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

export interface LocationDetailModalProps {
  rack: MasterItem | null;
  onClose: () => void;
  onPrintQr: (rack: MasterItem) => void;
}

export const LocationDetailModal: React.FC<LocationDetailModalProps> = ({
  rack,
  onClose,
  onPrintQr,
}) => {
  const {data} = useApotek();
  const [batches, setBatches] = useState<StockBatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');

  const unitMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of data?.master?.satuan || []) {
      map[String(u.ID)] = u.Nama;
    }
    return map;
  }, [data?.master?.satuan]);

  const loadRealtimeBatches = useCallback(async (forceFresh: boolean) => {
    setLoading(true);
    setFetchError('');
    try {
      const res = forceFresh
        ? await apotekApi.callFresh<StockBatch[]>('getInventory', 'all', 'all', '')
        : await apotekApi.call<StockBatch[]>('getInventory', 'all', 'all', '');
      setBatches(Array.isArray(res) ? res : []);
      setLastUpdatedAt(new Date().toISOString());
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : 'Gagal menarik stok batch real-time. Menampilkan data master yang tersedia.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!rack) {
      setSearchTerm('');
      setFilterMode('all');
      setFetchError('');
      return;
    }
    void loadRealtimeBatches(true);
  }, [rack, loadRealtimeBatches]);

  const summary = useMemo(() => {
    if (!rack) return null;
    return buildLocationRealtimeSummary(rack, data?.master?.produk || [], batches, {unitMap});
  }, [rack, data?.master?.produk, batches, unitMap]);

  const filteredItems = useMemo(() => {
    if (!summary) return [];
    const q = searchTerm.trim().toLowerCase();
    return summary.items.filter((item) => {
      if (filterMode === 'expiring' && !item.hasExpired && !item.hasNearExpired) {
        return false;
      }
      if (filterMode === 'stocked' && item.totalQty <= 0) {
        return false;
      }
      if (!q) return true;
      return (
        item.namaProduk.toLowerCase().includes(q) ||
        item.kodeProduk.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.batches.some((b) => b.noBatch.toLowerCase().includes(q))
      );
    });
  }, [summary, searchTerm, filterMode]);

  const formatTime = (iso: string | null) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <AnimatedDataSheet data={rack}>
      {(activeRack, anim) => {
        const code = formatLocationCode(activeRack.Nama, activeRack.ID);
        const isInactive = String(activeRack.Status || 'AKTIF').toUpperCase() === 'NONAKTIF';

        return (
          <div
            onClick={onClose}
            className={`${anim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            role="dialog"
            aria-modal="true"
            aria-label={`Detail stok real-time lokasi ${code}`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200">
                      <MapPin className="h-3 w-3" />
                      {code}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                        isInactive
                          ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      {activeRack.Status || 'AKTIF'}
                    </span>
                  </div>
                  <h3 className="mt-1 truncate text-base font-bold text-slate-900 dark:text-white">
                    {activeRack.Nama}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Data real-time SKU, stok, batch &amp; ED · Update:{' '}
                    <span className="font-mono">{formatTime(lastUpdatedAt)}</span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void loadRealtimeBatches(true)}
                    title="Segarkan data real-time dari database"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup detail lokasi"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                {fetchError && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{fetchError}</span>
                  </div>
                )}

                {/* KPI summary */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                      <Package className="h-3 w-3" />
                      <span>Total SKU</span>
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {summary?.totalSku ?? 0}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                      <Layers className="h-3 w-3" />
                      <span>Total Stok</span>
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold text-cyan-700 tabular-nums dark:text-cyan-400">
                      {(summary?.totalStok ?? 0).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                      <CalendarClock className="h-3 w-3" />
                      <span>Jumlah Batch</span>
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {summary?.totalBatches ?? 0}
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border p-2.5 ${
                      (summary?.expiredCount || 0) > 0
                        ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30'
                        : (summary?.nearExpiredCount || 0) > 0
                          ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
                          : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                      <AlertTriangle className="h-3 w-3" />
                      <span>ED / Hampir</span>
                    </div>
                    <div
                      className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                        (summary?.expiredCount || 0) > 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : (summary?.nearExpiredCount || 0) > 0
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {summary?.expiredCount ?? 0} / {summary?.nearExpiredCount ?? 0}
                    </div>
                  </div>
                </div>

                {/* Search & filter */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[180px] flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Cari SKU, nama obat, atau no. batch..."
                      className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs focus:border-cyan-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        {id: 'all', label: 'Semua'},
                        {id: 'stocked', label: 'Stok > 0'},
                        {id: 'expiring', label: 'ED / Hampir'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFilterMode(opt.id)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                          filterMode === opt.id
                            ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/60 dark:text-cyan-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* SKU & Batch list */}
                {loading && batches.length === 0 ? (
                  <div className="flex items-center justify-center py-10 text-xs text-slate-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-600" />
                    Menarik data SKU, stok &amp; batch real-time...
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                    {summary?.totalSku === 0
                      ? 'Belum ada produk atau batch yang ditempatkan di lokasi rak ini.'
                      : 'Tidak ada SKU yang cocok dengan pencarian/filter.'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredItems.map((item) => (
                      <div
                        key={item.produkId || item.kodeProduk}
                        className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/50"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                {item.kodeProduk}
                              </span>
                              {item.hasExpired && (
                                <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                                  Ada Batch Expired
                                </span>
                              )}
                              {!item.hasExpired && item.hasNearExpired && (
                                <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                                  Hampir ED
                                </span>
                              )}
                            </div>
                            <h4 className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">
                              {item.namaProduk}
                            </h4>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              Harga jual: {formatRupiah(item.hargaJual)}
                              {item.source === 'master' ? ' · Ringkasan master produk' : ''}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <div
                              className={`font-mono text-sm font-black tabular-nums ${
                                item.totalQty <= 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {item.totalQty.toLocaleString('id-ID')}
                            </div>
                            <div className="text-[10px] font-medium text-slate-500">
                              {item.satuan}
                            </div>
                          </div>
                        </div>

                        {item.batches.length > 0 && (
                          <div className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                            <table className="w-full text-left text-[11px]">
                              <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                                <tr>
                                  <th className="px-2.5 py-1.5">No. Batch</th>
                                  <th className="px-2.5 py-1.5">Kedaluwarsa</th>
                                  <th className="px-2.5 py-1.5 text-right">Stok</th>
                                  <th className="px-2.5 py-1.5 text-right">Status ED</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                {item.batches.map((batch) => {
                                  const expMeta = EXPIRY_BADGE[batch.expiryStatus];
                                  return (
                                    <tr key={batch.id}>
                                      <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
                                        <div>{batch.noBatch}</div>
                                        {batch.lokasiDetail && (
                                          <div className="font-sans text-[9px] font-normal text-slate-500">
                                            Slot: {batch.lokasiDetail}
                                          </div>
                                        )}
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono text-slate-600 dark:text-slate-300">
                                        {batch.expired ? formatDateID(batch.expired) : '-'}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                                        {batch.qty.toLocaleString('id-ID')}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right">
                                        <span
                                          className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${expMeta.cls}`}
                                        >
                                          {expMeta.label}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => onPrintQr(activeRack)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3.5 text-xs font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200"
                >
                  <QrCode className="h-4 w-4" />
                  <span>Cetak Label QR</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      }}
    </AnimatedDataSheet>
  );
};
