import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  ChevronRight,
  Clock,
  FileCheck2,
  History,
  Lock,
  Printer,
  RefreshCw,
  Unlock,
  X,
} from 'lucide-react';
import {apotekApi} from '../../services/apotekApi';
import {formatDateID, formatRupiah} from '../../services/security';
import {resolveReceiptAddress} from '../../services/thermalPrinter';
import type {ApotekProfile, CashierShiftMovement, CashierShiftRecord} from '../../types/apotek';
import {AnimatedDataSheet} from '../AnimatedSheet';
import {PrintPortal} from '../PrintPortal';

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500];

const ShiftHandoverSheet: React.FC<{
  shift: CashierShiftRecord;
  profile: ApotekProfile;
  forPrint?: boolean;
}> = ({shift, profile, forPrint = false}) => {
  const address = resolveReceiptAddress(profile);
  const diff =
    shift.selisihKas !== null && shift.selisihKas !== undefined
      ? shift.selisihKas
      : (shift.kasFisik ?? 0) - shift.kasSeharusnya;

  return (
    <div
      className={`mx-auto bg-white text-slate-900 ${
        forPrint ? 'w-full max-w-[180mm] p-2 text-[11px]' : 'rounded-xl border border-slate-300 p-5 text-xs'
      }`}
    >
      <div className="border-b-2 border-slate-900 pb-3 text-center">
        <div className="text-sm font-extrabold uppercase">
          {profile.namaApotek || 'APOTEK'}
        </div>
        {address && <div className="text-[11px] text-slate-600">{address}</div>}
        <div className="mt-1.5 text-xs font-extrabold tracking-wide uppercase">
          BERITA ACARA TUTUP KASIR &amp; SERAH TERIMA SHIFT
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-[11px]">
        <div>
          No. Shift: <strong className="font-mono">{shift.noShift}</strong>
        </div>
        <div>
          Status: <strong>{shift.status === 'CLOSED' ? 'DITUTUP' : 'AKTIF'}</strong>
        </div>
        <div>
          Kasir Bertugas: <strong>{shift.kasirNama || shift.username}</strong>
        </div>
        <div>
          Diserahkan Kepada: <strong>{shift.serahTerimaKepada || '-'}</strong>
        </div>
        <div className="font-mono">Waktu Buka: {shift.waktuBuka || '-'}</div>
        <div className="font-mono">Waktu Tutup: {shift.waktuTutup || '-'}</div>
      </div>

      <table className="mt-3 w-full border-collapse text-[11px] tabular-nums">
        <thead>
          <tr className="border-y border-slate-400 bg-slate-100">
            <th className="px-2 py-1.5 text-left font-bold">Komponen Rekonsiliasi Kas</th>
            <th className="px-2 py-1.5 text-right font-bold">Nominal</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          <tr>
            <td className="px-2 py-1.5">Modal Awal Laci Kasir</td>
            <td className="px-2 py-1.5 text-right font-mono">{formatRupiah(shift.modalAwal)}</td>
          </tr>
          <tr>
            <td className="px-2 py-1.5">
              Penjualan Tunai ({shift.jumlahTransaksi} total struk)
            </td>
            <td className="px-2 py-1.5 text-right font-mono text-emerald-700">
              +{formatRupiah(shift.totalCash)}
            </td>
          </tr>
          <tr>
            <td className="px-2 py-1.5">Kas Masuk Laci Tambahan</td>
            <td className="px-2 py-1.5 text-right font-mono text-emerald-700">
              +{formatRupiah(shift.kasMasukLain)}
            </td>
          </tr>
          <tr>
            <td className="px-2 py-1.5">Kas Keluar Laci (Pengeluaran / Setoran)</td>
            <td className="px-2 py-1.5 text-right font-mono text-rose-700">
              -{formatRupiah(shift.kasKeluarLain)}
            </td>
          </tr>
          <tr>
            <td className="px-2 py-1.5">Retur Penjualan Tunai</td>
            <td className="px-2 py-1.5 text-right font-mono text-rose-700">
              -{formatRupiah(shift.totalReturCash)}
            </td>
          </tr>
          <tr className="border-t-2 border-slate-800 bg-slate-50 font-bold">
            <td className="px-2 py-1.5">Saldo Kas Tunai Seharusnya di Laci</td>
            <td className="px-2 py-1.5 text-right font-mono">
              {formatRupiah(shift.kasSeharusnya)}
            </td>
          </tr>
          <tr>
            <td className="px-2 py-1.5 font-bold">Uang Tunai Fisik Dihitung</td>
            <td className="px-2 py-1.5 text-right font-mono font-bold">
              {shift.kasFisik !== null ? formatRupiah(shift.kasFisik) : '-'}
            </td>
          </tr>
          <tr className="font-bold">
            <td className="px-2 py-1.5">Selisih Kas (Fisik - Seharusnya)</td>
            <td className="px-2 py-1.5 text-right font-mono">
              {diff === 0 ? 'Rp 0 (Sesuai)' : `${diff > 0 ? '+' : ''}${formatRupiah(diff)}`}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-3 rounded-lg border border-slate-300 p-2.5 text-[11px]">
        <div className="font-bold">Ringkasan Penjualan Non-Tunai (Tidak Masuk Laci Fisik)</div>
        <div className="mt-1 grid grid-cols-3 gap-2 font-mono tabular-nums">
          <div>QRIS: {formatRupiah(shift.paymentBreakdown?.qris || 0)}</div>
          <div>Transfer: {formatRupiah(shift.paymentBreakdown?.transfer || 0)}</div>
          <div>Debit: {formatRupiah(shift.paymentBreakdown?.debit || 0)}</div>
        </div>
        <div className="mt-1 border-t border-slate-200 pt-1 font-mono font-bold tabular-nums">
          Total Omzet Shift (Tunai + Non-Tunai): {formatRupiah(shift.totalPenjualan)}
        </div>
      </div>

      {shift.movements.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-[11px] font-bold">Rincian Mutasi Kas Laci</div>
          <table className="w-full border-collapse border border-slate-300 text-[10px] tabular-nums">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-2 py-1 text-left">Waktu</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Jenis</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Keterangan</th>
                <th className="border border-slate-300 px-2 py-1 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {shift.movements.map((m) => (
                <tr key={m.id}>
                  <td className="border border-slate-300 px-2 py-1 font-mono">{m.waktu}</td>
                  <td className="border border-slate-300 px-2 py-1 font-bold">{m.tipe}</td>
                  <td className="border border-slate-300 px-2 py-1">{m.keterangan}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {m.tipe === 'KELUAR' ? '-' : '+'}
                    {formatRupiah(m.jumlah)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(shift.catatanBuka || shift.catatanTutup) && (
        <div className="mt-3 space-y-0.5 text-[11px]">
          {shift.catatanBuka && <div>Catatan Buka: {shift.catatanBuka}</div>}
          {shift.catatanTutup && <div>Catatan Tutup: {shift.catatanTutup}</div>}
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-8 text-center text-[11px]">
        <div>
          <div>Diserahkan oleh Kasir,</div>
          <div className="mt-12 border-t border-slate-700 pt-1 font-bold">
            {shift.kasirNama || shift.username}
          </div>
        </div>
        <div>
          <div>Diterima / Diverifikasi oleh,</div>
          <div className="mt-12 border-t border-slate-700 pt-1 font-bold">
            {shift.serahTerimaKepada || 'Kepala Shift / Apoteker'}
          </div>
        </div>
      </div>
    </div>
  );
};

export const KasirShiftModal: React.FC<{
  open: boolean;
  activeShift: CashierShiftRecord | null;
  isOnline: boolean;
  cashierName: string;
  username: string;
  profile: ApotekProfile;
  suppressPrintPortal?: boolean;
  onShiftUpdated: (shift: CashierShiftRecord | null) => void;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({
  open,
  activeShift,
  isOnline,
  cashierName,
  username,
  profile,
  suppressPrintPortal = false,
  onShiftUpdated,
  onClose,
  showToast,
}) => {
  const [tab, setTab] = useState<'active' | 'history' | 'handover'>('active');
  const [busy, setBusy] = useState(false);

  // Open Shift form
  const [modalAwalInput, setModalAwalInput] = useState('200000');
  const [catatanBuka, setCatatanBuka] = useState('');

  // Cash movement form
  const [moveType, setMoveType] = useState<'MASUK' | 'KELUAR'>('KELUAR');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveNote, setMoveNote] = useState('');

  // Close Shift form
  const [kasFisikInput, setKasFisikInput] = useState('');
  const [serahTerimaKepada, setSerahTerimaKepada] = useState('');
  const [catatanTutup, setCatatanTutup] = useState('');
  const [showDenomCalc, setShowDenomCalc] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({});

  // History & Handover print state
  const [history, setHistory] = useState<CashierShiftRecord[]>([]);
  const [actionShift, setActionShift] = useState<CashierShiftRecord | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [handoverShift, setHandoverShift] = useState<CashierShiftRecord | null>(null);

  const historyLocalKey = useMemo(
    () => `apotek_kasir_shift_history_${username || 'user'}`,
    [username],
  );

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      let localList: CashierShiftRecord[] = [];
      try {
        const raw = localStorage.getItem(historyLocalKey);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) localList = parsed;
      } catch {
        localList = [];
      }

      if (!isOnline) {
        setHistory(localList);
        return;
      }
      const res = await apotekApi.callFresh<{ok?: boolean; shifts?: CashierShiftRecord[]}>(
        'getCashierShiftHistory',
        20,
      );
      const remote = Array.isArray(res?.shifts) ? res.shifts : [];
      setHistory(remote.length ? remote : localList);
    } catch {
      // Keep local list on error
    } finally {
      setHistoryLoading(false);
    }
  }, [historyLocalKey, isOnline]);

  useEffect(() => {
    if (!open) return;
    if (tab === 'history') {
      void loadHistory();
    }
  }, [open, tab, loadHistory]);

  const refreshActive = async () => {
    if (!isOnline) {
      showToast('Mode offline — menggunakan ringkasan shift lokal.', 'info');
      return;
    }
    setBusy(true);
    try {
      const res = await apotekApi.callFresh<{ok?: boolean; shift?: CashierShiftRecord | null}>(
        'getActiveCashierShift',
      );
      onShiftUpdated(res?.shift || null);
      showToast('Data shift kasir diperbarui.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat shift.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const denomTotal = DENOMINATIONS.reduce(
    (sum, d) => sum + d * Number(denomCounts[d] || 0),
    0,
  );

  const applyDenomTotal = () => {
    setKasFisikInput(String(denomTotal));
    setShowDenomCalc(false);
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const modal = Number(modalAwalInput || 0);
    if (!Number.isFinite(modal) || modal < 0) {
      showToast('Nominal modal awal harus 0 atau lebih.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (!isOnline) {
        const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const localShift: CashierShiftRecord = {
          id: `LOC_${Date.now().toString(36)}`,
          noShift: `SHF-LOC-${Date.now().toString(36).toUpperCase().slice(-5)}`,
          username,
          kasirNama: cashierName || username,
          waktuBuka: nowStr,
          waktuTutup: '',
          status: 'OPEN',
          modalAwal: modal,
          totalPenjualan: 0,
          totalCash: 0,
          totalNonCash: 0,
          totalReturCash: 0,
          kasMasukLain: 0,
          kasKeluarLain: 0,
          kasSeharusnya: modal,
          kasFisik: null,
          selisihKas: null,
          jumlahTransaksi: 0,
          catatanBuka: catatanBuka.trim(),
          catatanTutup: '',
          serahTerimaKepada: '',
          movements: [],
          paymentBreakdown: {cash: 0, qris: 0, transfer: 0, debit: 0},
          offlinePending: true,
        };
        onShiftUpdated(localShift);
        setCatatanBuka('');
        showToast('Shift lokal dibuka (mode offline).');
        return;
      }
      const res = await apotekApi.call<{ok?: boolean; shift?: CashierShiftRecord}>(
        'openCashierShift',
        {modalAwal: modal, catatanBuka: catatanBuka.trim()},
      );
      if (res?.shift) {
        onShiftUpdated(res.shift);
        setCatatanBuka('');
        showToast(`Shift ${res.shift.noShift} berhasil dibuka.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuka shift kasir.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    const amt = Number(moveAmount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Masukkan nominal kas lebih dari 0.', 'warning');
      return;
    }
    if (!moveNote.trim()) {
      showToast('Keterangan kas masuk/keluar wajib diisi.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (!isOnline || activeShift.offlinePending) {
        const mv: CashierShiftMovement = {
          id: `MV_${Date.now().toString(36)}`,
          tipe: moveType,
          jumlah: amt,
          keterangan: moveNote.trim(),
          waktu: new Date().toISOString().slice(0, 19).replace('T', ' '),
          user: username,
        };
        const nextMoves = [...activeShift.movements, mv];
        const kasMasuk = nextMoves
          .filter((m) => m.tipe === 'MASUK')
          .reduce((n, m) => n + m.jumlah, 0);
        const kasKeluar = nextMoves
          .filter((m) => m.tipe === 'KELUAR')
          .reduce((n, m) => n + m.jumlah, 0);
        const updated: CashierShiftRecord = {
          ...activeShift,
          movements: nextMoves,
          kasMasukLain: kasMasuk,
          kasKeluarLain: kasKeluar,
          kasSeharusnya:
            activeShift.modalAwal +
            activeShift.totalCash +
            kasMasuk -
            kasKeluar -
            activeShift.totalReturCash,
        };
        onShiftUpdated(updated);
        setMoveAmount('');
        setMoveNote('');
        showToast('Mutasi kas laci dicatat secara lokal.');
        return;
      }
      const res = await apotekApi.call<{ok?: boolean; shift?: CashierShiftRecord}>(
        'addShiftCashMovement',
        {
          shiftId: activeShift.id,
          tipe: moveType,
          jumlah: amt,
          keterangan: moveNote.trim(),
        },
      );
      if (res?.shift) {
        onShiftUpdated(res.shift);
        setMoveAmount('');
        setMoveNote('');
        showToast(`Kas ${moveType === 'MASUK' ? 'masuk' : 'keluar'} laci dicatat.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat kas laci.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    const fisik = Number(kasFisikInput);
    if (kasFisikInput.trim() === '' || !Number.isFinite(fisik) || fisik < 0) {
      showToast('Masukkan nominal uang tunai fisik di laci.', 'warning');
      return;
    }
    setBusy(true);
    try {
      let closedRecord: CashierShiftRecord | null = null;
      if (!isOnline || activeShift.offlinePending) {
        const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
        closedRecord = {
          ...activeShift,
          waktuTutup: nowStr,
          status: 'CLOSED',
          kasFisik: fisik,
          selisihKas: fisik - activeShift.kasSeharusnya,
          serahTerimaKepada: serahTerimaKepada.trim(),
          catatanTutup: catatanTutup.trim(),
        };
      } else {
        const res = await apotekApi.call<{ok?: boolean; shift?: CashierShiftRecord}>(
          'closeCashierShift',
          {
            shiftId: activeShift.id,
            kasFisik: fisik,
            serahTerimaKepada: serahTerimaKepada.trim(),
            catatanTutup: catatanTutup.trim(),
          },
        );
        closedRecord = res?.shift || null;
      }

      if (closedRecord) {
        try {
          const prevRaw = localStorage.getItem(historyLocalKey);
          const prev = prevRaw ? JSON.parse(prevRaw) : [];
          const merged = [
            closedRecord,
            ...(Array.isArray(prev) ? prev.filter((x) => x.id !== closedRecord!.id) : []),
          ].slice(0, 20);
          localStorage.setItem(historyLocalKey, JSON.stringify(merged));
        } catch {
          // Ignore storage errors
        }
        onShiftUpdated(null);
        setHandoverShift(closedRecord);
        setTab('handover');
        setKasFisikInput('');
        setSerahTerimaKepada('');
        setCatatanTutup('');
        showToast(`Shift ${closedRecord.noShift} ditutup & berita acara siap dicetak.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menutup shift kasir.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const kasFisikNum = kasFisikInput.trim() !== '' ? Number(kasFisikInput) : null;
  const liveDiff =
    activeShift && kasFisikNum !== null && Number.isFinite(kasFisikNum)
      ? kasFisikNum - activeShift.kasSeharusnya
      : null;

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label="Manajemen Shift Kasir & Tutup Laci"
      >
        <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          {/* Modal Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Shift Kasir &amp; Tutup Laci (Serah Terima)
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Kasir: {cashierName || username} · {activeShift ? `Shift Aktif ${activeShift.noShift}` : 'Belum ada shift terbuka'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {activeShift && tab === 'active' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void refreshActive()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  <span>Sinkronkan</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal shift kasir"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Segmented Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-slate-800 dark:bg-slate-800/40">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                tab === 'active'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {activeShift ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              <span>{activeShift ? 'Shift Aktif & Tutup Laci' : 'Buka Shift Baru'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                tab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Riwayat Shift</span>
            </button>
            {handoverShift && (
              <button
                type="button"
                onClick={() => setTab('handover')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  tab === 'handover'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                <span>Berita Acara Serah Terima</span>
              </button>
            )}
          </div>

          {/* Content Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {tab === 'active' && !activeShift && (
              <form onSubmit={handleOpenShift} className="mx-auto max-w-lg space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                  <div className="font-bold text-slate-900 dark:text-white">
                    Catat Modal Awal Laci Sebelum Melayani Transaksi
                  </div>
                  <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
                    Seluruh transaksi tunai, QRIS, transfer, debit, retur tunai, dan kas kecil akan direkonsiliasi otomatis saat shift ditutup.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Modal Awal Laci (Rp)
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[100000, 200000, 300000, 500000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setModalAwalInput(String(preset))}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {formatRupiah(preset)}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    required
                    value={modalAwalInput}
                    onChange={(e) => setModalAwalInput(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Catatan Pembukaan Shift (Opsional)
                  </label>
                  <input
                    type="text"
                    value={catatanBuka}
                    onChange={(e) => setCatatanBuka(e.target.value)}
                    placeholder="Contoh: Shift pagi · Uang pecahan kecil lengkap"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  <Unlock className="h-4 w-4" />
                  <span>{busy ? 'Membuka Shift...' : 'Buka Shift Kasir Sekarang'}</span>
                </button>
              </form>
            )}

            {tab === 'active' && activeShift && (
              <div className="space-y-5">
                {/* Summary Strip */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">Modal Awal</div>
                    <div className="mt-1 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                      {formatRupiah(activeShift.modalAwal)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">Penjualan Tunai</div>
                    <div className="mt-1 font-mono text-sm font-extrabold text-emerald-600 tabular-nums">
                      +{formatRupiah(activeShift.totalCash)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">Non-Tunai (QRIS/TF/Debit)</div>
                    <div className="mt-1 font-mono text-sm font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
                      {formatRupiah(activeShift.totalNonCash)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-cyan-600/50 bg-cyan-50/50 p-3 dark:border-cyan-700 dark:bg-cyan-950/30">
                    <div className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-300">
                      Kas Seharusnya di Laci
                    </div>
                    <div className="mt-1 font-mono text-base font-extrabold text-cyan-900 tabular-nums dark:text-white">
                      {formatRupiah(activeShift.kasSeharusnya)}
                    </div>
                  </div>
                </div>

                {/* Secondary Breakdown */}
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-[11px] tabular-nums sm:grid-cols-5 dark:bg-slate-800/50">
                  <div>
                    <span className="text-slate-500">Struk:</span>{' '}
                    <strong className="font-mono">{activeShift.jumlahTransaksi}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">QRIS:</span>{' '}
                    <strong className="font-mono">{formatRupiah(activeShift.paymentBreakdown?.qris || 0)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Transfer:</span>{' '}
                    <strong className="font-mono">{formatRupiah(activeShift.paymentBreakdown?.transfer || 0)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Debit:</span>{' '}
                    <strong className="font-mono">{formatRupiah(activeShift.paymentBreakdown?.debit || 0)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Retur Tunai:</span>{' '}
                    <strong className="font-mono text-rose-600">-{formatRupiah(activeShift.totalReturCash)}</strong>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Left: Kas Masuk / Keluar Laci */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        Mutasi Kas Laci (Kas Masuk / Keluar)
                      </h4>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        +{formatRupiah(activeShift.kasMasukLain)} / -{formatRupiah(activeShift.kasKeluarLain)}
                      </span>
                    </div>

                    <form onSubmit={handleAddMovement} className="space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setMoveType('MASUK')}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-bold ${
                            moveType === 'MASUK'
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <ArrowDownCircle className="h-3.5 w-3.5" />
                          <span>Kas Masuk Laci</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMoveType('KELUAR')}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-bold ${
                            moveType === 'KELUAR'
                              ? 'border-rose-600 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                          <span>Kas Keluar Laci</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="number"
                          min={100}
                          step={100}
                          value={moveAmount}
                          onChange={(e) => setMoveAmount(e.target.value)}
                          placeholder="Nominal (Rp)"
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <input
                          type="text"
                          value={moveNote}
                          onChange={(e) => setMoveNote(e.target.value)}
                          placeholder="Keterangan (mis: setor brankas / kantong plastik)"
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-xl border border-slate-300 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        Catat Mutasi Kas
                      </button>
                    </form>

                    {activeShift.movements.length > 0 && (
                      <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto border-t border-slate-200 pt-2 text-[11px] dark:divide-slate-800 dark:border-slate-800">
                        {activeShift.movements.map((m) => (
                          <div key={m.id} className="flex items-center justify-between gap-2 py-1.5">
                            <div className="min-w-0">
                              <span
                                className={`font-bold ${
                                  m.tipe === 'MASUK' ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {m.tipe}
                              </span>{' '}
                              · <span className="text-slate-700 dark:text-slate-200">{m.keterangan}</span>
                            </div>
                            <span className="shrink-0 font-mono font-bold tabular-nums">
                              {m.tipe === 'KELUAR' ? '-' : '+'}
                              {formatRupiah(m.jumlah)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Right: Form Tutup Laci & Hitung Uang Fisik */}
                  <form
                    onSubmit={handleCloseShift}
                    className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        Tutup Shift &amp; Hitung Uang Fisik
                      </h4>
                      <button
                        type="button"
                        onClick={() => setShowDenomCalc((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                      >
                        <Calculator className="h-3.5 w-3.5" />
                        <span>{showDenomCalc ? 'Tutup Pecahan' : 'Hitung Pecahan'}</span>
                      </button>
                    </div>

                    {showDenomCalc && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          {DENOMINATIONS.map((d) => (
                            <label key={d} className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold">{formatRupiah(d)}</span>
                              <input
                                type="number"
                                min={0}
                                value={denomCounts[d] || ''}
                                onChange={(e) =>
                                  setDenomCounts((prev) => ({
                                    ...prev,
                                    [d]: Math.max(0, Number(e.target.value) || 0),
                                  }))
                                }
                                placeholder="0"
                                className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono dark:border-slate-600 dark:bg-slate-900"
                              />
                            </label>
                          ))}
                        </div>
                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
                          <span className="font-bold">Total: {formatRupiah(denomTotal)}</span>
                          <button
                            type="button"
                            onClick={applyDenomTotal}
                            className="rounded-lg bg-cyan-700 px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Gunakan Nominal
                          </button>
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-semibold text-slate-700 dark:text-slate-300">
                          Uang Tunai Fisik di Laci (Rp)
                        </label>
                        <button
                          type="button"
                          onClick={() => setKasFisikInput(String(Math.round(activeShift.kasSeharusnya)))}
                          className="text-[11px] font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                        >
                          Isi Sesuai Sistem
                        </button>
                      </div>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        required
                        value={kasFisikInput}
                        onChange={(e) => setKasFisikInput(e.target.value)}
                        placeholder="Masukkan jumlah uang fisik..."
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                      />
                      {liveDiff !== null && (
                        <div
                          className={`mt-1.5 text-xs font-bold tabular-nums ${
                            liveDiff === 0
                              ? 'text-emerald-600'
                              : liveDiff > 0
                                ? 'text-amber-600'
                                : 'text-rose-600'
                          }`}
                        >
                          {liveDiff === 0
                            ? 'Selisih: Rp 0 (Sesuai Laci)'
                            : liveDiff > 0
                              ? `Selisih Lebih: +${formatRupiah(liveDiff)}`
                              : `Selisih Kurang: ${formatRupiah(liveDiff)}`}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          Serah Terima Kepada
                        </label>
                        <input
                          type="text"
                          value={serahTerimaKepada}
                          onChange={(e) => setSerahTerimaKepada(e.target.value)}
                          placeholder="Kepala Shift / Kasir Berikutnya"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          Catatan Penutupan
                        </label>
                        <input
                          type="text"
                          value={catatanTutup}
                          onChange={(e) => setCatatanTutup(e.target.value)}
                          placeholder="Keterangan selisih / kondisi laci"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-cyan-700 dark:hover:bg-cyan-800"
                    >
                      <Lock className="h-4 w-4" />
                      <span>{busy ? 'Menutup Shift...' : 'Tutup Shift & Buat Berita Acara'}</span>
                    </button>
                  </form>
                </div>
              </div>
            )}

            {tab === 'history' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Clock className="h-4 w-4 text-cyan-700" />
                    <span>Riwayat Shift Kasir Terakhir</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadHistory()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                    <span>Muat Ulang</span>
                  </button>
                </div>

                {/* Mobile cards */}
                <div className="space-y-2 md:hidden">
                  {historyLoading && history.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                      Memuat riwayat shift...
                    </div>
                  ) : history.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700">
                      Belum ada riwayat shift kasir tercatat.
                    </div>
                  ) : (
                    history.map((s) => (
                      <div
                        key={`m-sh-${s.id}`}
                        onClick={() => setActionShift(s)}
                        className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/40 p-3 text-xs active:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-mono font-bold text-cyan-700 dark:text-cyan-400">
                              {s.noShift}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                              {s.kasirNama || s.username}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Aksi shift ${s.noShift}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActionShift(s);
                            }}
                            className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <span>Aksi</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-1.5 font-mono text-[10px] text-slate-500">
                          Buka: {s.waktuBuka} · Tutup: {s.waktuTutup || 'Masih Aktif'}
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2 tabular-nums dark:border-slate-700/70">
                          <div>
                            <div className="text-[10px] text-slate-500">Omzet</div>
                            <div className="font-mono font-semibold text-slate-900 dark:text-white">
                              {formatRupiah(s.totalPenjualan)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500">Kas Fisik</div>
                            <div className="font-mono text-slate-800 dark:text-slate-200">
                              {s.kasFisik !== null ? formatRupiah(s.kasFisik) : '-'}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500">Selisih</div>
                            <div className="font-mono font-bold">
                              {s.selisihKas === null ? (
                                '-'
                              ) : (
                                <span
                                  className={
                                    s.selisihKas === 0
                                      ? 'text-emerald-600'
                                      : s.selisihKas > 0
                                        ? 'text-amber-600'
                                        : 'text-rose-600'
                                  }
                                >
                                  {s.selisihKas > 0 ? '+' : ''}
                                  {formatRupiah(s.selisihKas)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">No. Shift</th>
                        <th className="px-3 py-2.5 font-semibold">Kasir</th>
                        <th className="px-3 py-2.5 font-semibold">Buka / Tutup</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Omzet</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Kas Fisik</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Selisih</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {historyLoading && history.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-500">
                            Memuat riwayat shift...
                          </td>
                        </tr>
                      ) : history.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-500">
                            Belum ada riwayat shift kasir tercatat.
                          </td>
                        </tr>
                      ) : (
                        history.map((s) => (
                          <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2 font-mono font-bold text-cyan-700 dark:text-cyan-400">
                              {s.noShift}
                            </td>
                            <td className="px-3 py-2">{s.kasirNama || s.username}</td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                              <div>Buka: {s.waktuBuka}</div>
                              <div>Tutup: {s.waktuTutup || 'Masih Aktif'}</div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold">
                              {formatRupiah(s.totalPenjualan)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {s.kasFisik !== null ? formatRupiah(s.kasFisik) : '-'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold">
                              {s.selisihKas === null ? (
                                '-'
                              ) : (
                                <span
                                  className={
                                    s.selisihKas === 0
                                      ? 'text-emerald-600'
                                      : s.selisihKas > 0
                                        ? 'text-amber-600'
                                        : 'text-rose-600'
                                  }
                                >
                                  {s.selisihKas > 0 ? '+' : ''}
                                  {formatRupiah(s.selisihKas)}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setHandoverShift(s);
                                  setTab('handover');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200"
                              >
                                <Printer className="h-3 w-3" />
                                <span>Berita Acara</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'handover' && handoverShift && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Berita Acara Shift <strong className="font-mono">{handoverShift.noShift}</strong> ·{' '}
                    {formatDateID(handoverShift.waktuTutup || handoverShift.waktuBuka)}
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800 whitespace-nowrap shrink-0"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Cetak Berita Acara</span>
                  </button>
                </div>
                <div className="overflow-x-auto bg-slate-100 p-3 dark:bg-slate-950 rounded-xl">
                  <ShiftHandoverSheet shift={handoverShift} profile={profile} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <AnimatedDataSheet data={actionShift}>
        {(s, anim) => (
          <div
            onClick={() => setActionShift(null)}
            className={`${anim.backdropClass} fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4`}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`${anim.panelClass} w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="truncate font-mono text-sm font-bold text-cyan-700 dark:text-cyan-400">
                    {s.noShift}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                    {s.kasirNama || s.username}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActionShift(null)}
                  aria-label="Tutup aksi"
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] tabular-nums dark:border-slate-800 dark:bg-slate-800/40">
                  <div>
                    <div className="text-[10px] text-slate-500">Omzet</div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {formatRupiah(s.totalPenjualan)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-500">Kas Fisik</div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {s.kasFisik !== null ? formatRupiah(s.kasFisik) : '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Buka</div>
                    <div className="font-mono text-slate-700 dark:text-slate-300">{s.waktuBuka}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-500">Tutup</div>
                    <div className="font-mono text-slate-700 dark:text-slate-300">
                      {s.waktuTutup || 'Masih Aktif'}
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActionShift(null);
                      setHandoverShift(s);
                      setTab('handover');
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 text-xs font-bold text-white hover:bg-cyan-800"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Lihat &amp; Cetak Berita Acara</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionShift(null)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      {!suppressPrintPortal && tab === 'handover' && handoverShift && (
        <PrintPortal pageCss="@page { size: A4 portrait; margin: 12mm; }">
          <ShiftHandoverSheet shift={handoverShift} profile={profile} forPrint />
        </PrintPortal>
      )}
    </>
  );
};
