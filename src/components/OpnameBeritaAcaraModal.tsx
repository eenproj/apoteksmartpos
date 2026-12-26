import React, {useMemo, useState} from 'react';
import {FileText, Printer, Share2, X} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {downloadOpnamePdf, shareOpnamePdf} from '../services/opnamePdf';
import {formatDateID, formatNumberID, formatRupiah, sanitizeImageSrc} from '../services/security';
import type {StockOpnameRecord} from '../types/apotek';
import {PrintPortal} from './PrintPortal';
import {useAnimatedSheetPresence} from './AnimatedSheet';

export interface OpnameBeritaAcaraPayload {
  title: string;
  noOpname?: string;
  tanggal: string;
  petugas?: string;
  rows: StockOpnameRecord[];
}

export const OpnameBeritaAcaraModal: React.FC<{
  payload: OpnameBeritaAcaraPayload | null;
  onClose: () => void;
}> = ({payload, onClose}) => {
  const {data, showToast} = useApotek();
  const [onlyDiscrepancies, setOnlyDiscrepancies] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const lastPayloadRef = React.useRef<OpnameBeritaAcaraPayload | null>(null);
  if (payload) lastPayloadRef.current = payload;
  const activePayload = payload || lastPayloadRef.current;
  const sheetAnim = useAnimatedSheetPresence(Boolean(payload));

  const visibleRows = useMemo(() => {
    if (!activePayload) return [];
    return onlyDiscrepancies
      ? activePayload.rows.filter((r) => Number(r.Penyesuaian || 0) !== 0)
      : activePayload.rows;
  }, [activePayload, onlyDiscrepancies]);

  const totals = useMemo(() => {
    let matchCount = 0;
    let surplusCount = 0;
    let shortageCount = 0;
    let surplusQty = 0;
    let shortageQty = 0;
    let sysValue = 0;
    let physValue = 0;
    let diffValue = 0;

    for (const r of visibleRows) {
      const qSys = Number(r.QtySistem || 0);
      const qPhys = Number(r.QtyFisik || 0);
      const adj = Number(r.Penyesuaian ?? qPhys - qSys);
      const cost = Number(r.HargaBeli || 0);
      const vSys = Number(r.NilaiSistem ?? cost * qSys);
      const vPhys = Number(r.NilaiFisik ?? cost * qPhys);
      const vDiff = Number(r.HargaPenyesuaian ?? vPhys - vSys);

      sysValue += vSys;
      physValue += vPhys;
      diffValue += vDiff;
      if (adj > 0) {
        surplusCount += 1;
        surplusQty += adj;
      } else if (adj < 0) {
        shortageCount += 1;
        shortageQty += Math.abs(adj);
      } else {
        matchCount += 1;
      }
    }

    return {
      totalItems: visibleRows.length,
      matchCount,
      surplusCount,
      shortageCount,
      surplusQty,
      shortageQty,
      sysValue,
      physValue,
      diffValue,
    };
  }, [visibleRows]);

  if (!sheetAnim.mounted || !activePayload) return null;
  const displayPayload = activePayload;

  const apotek = data?.apotek;
  const logoSrc = sanitizeImageSrc(apotek?.logoData);

  const renderPrintableBody = () => (
    <div className="space-y-4 text-slate-900">
      <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
        <div className="flex items-start gap-3">
          {logoSrc && (
            <img
              src={logoSrc}
              alt="Logo Apotek"
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-contain"
            />
          )}
          <div>
            <h1 className="text-base font-extrabold uppercase tracking-tight">
              {apotek?.namaApotek || 'APOTEK'}
            </h1>
            <p className="text-[11px] text-slate-600">{apotek?.alamat || '-'}</p>
            <p className="text-[11px] text-slate-600">
              {apotek?.teleponSarana ? `Telp: ${apotek.teleponSarana}` : ''}
              {apotek?.nomorSIA ? ` · SIA: ${apotek.nomorSIA}` : ''}
              {apotek?.nomorSIPA ? ` · SIPA: ${apotek.nomorSIPA}` : ''}
            </p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
            Berita Acara Stok Opname
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-slate-700">
            {displayPayload.noOpname || 'REKAP PERIODE'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Tanggal: <span className="font-mono font-semibold">{formatDateID(displayPayload.tanggal)}</span>
          </div>
          {displayPayload.petugas && (
            <div className="text-[11px] text-slate-600">Petugas: {displayPayload.petugas}</div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-300 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Batch Diperiksa</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums">
            {formatNumberID(totals.totalItems)} baris
          </div>
          <div className="text-[10px] text-slate-600">
            Cocok: {totals.matchCount} · Lebih: {totals.surplusCount} · Kurang: {totals.shortageCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-300 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Nilai Stok Sistem</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums">
            {formatRupiah(totals.sysValue)}
          </div>
          <div className="text-[10px] text-slate-500">Berdasarkan HPP batch</div>
        </div>
        <div className="rounded-lg border border-slate-300 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Nilai Stok Fisik</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums">
            {formatRupiah(totals.physValue)}
          </div>
          <div className="text-[10px] text-slate-500">Hasil hitung fisik riil</div>
        </div>
        <div className="rounded-lg border border-slate-300 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Selisih Netto (Rp)</div>
          <div
            className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
              totals.diffValue > 0
                ? 'text-emerald-700'
                : totals.diffValue < 0
                  ? 'text-rose-700'
                  : 'text-slate-800'
            }`}
          >
            {totals.diffValue > 0 ? '+' : ''}
            {formatRupiah(totals.diffValue)}
          </div>
          <div className="text-[10px] text-slate-600">
            +{formatNumberID(totals.surplusQty)} / -{formatNumberID(totals.shortageQty)} unit
          </div>
        </div>
      </div>

      <table className="w-full border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-y border-slate-400 bg-slate-100 text-slate-700">
            <th className="px-2 py-1.5 font-semibold">No</th>
            <th className="px-2 py-1.5 font-semibold">Produk / Kode</th>
            <th className="px-2 py-1.5 font-semibold">Batch &amp; Exp</th>
            <th className="px-2 py-1.5 text-right font-semibold">Sistem</th>
            <th className="px-2 py-1.5 text-right font-semibold">Fisik</th>
            <th className="px-2 py-1.5 text-right font-semibold">Selisih</th>
            <th className="px-2 py-1.5 text-right font-semibold">Selisih Rp</th>
            <th className="px-2 py-1.5 font-semibold">Alasan &amp; Catatan</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {visibleRows.length === 0 ? (
            <tr>
              <td colSpan={8} className="px-2 py-6 text-center text-slate-500">
                Tidak ada baris pada filter berita acara ini.
              </td>
            </tr>
          ) : (
            visibleRows.map((row, idx) => {
              const qSys = Number(row.QtySistem || 0);
              const qPhys = Number(row.QtyFisik || 0);
              const adj = Number(row.Penyesuaian ?? qPhys - qSys);
              const cost = Number(row.HargaBeli || 0);
              const valDiff = Number(row.HargaPenyesuaian ?? cost * adj);
              return (
                <tr key={String(row.ID || `${row.ProdukID}-${row.NoBatch}-${idx}`)}>
                  <td className="px-2 py-1.5 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                  <td className="px-2 py-1.5">
                    <div className="font-semibold text-slate-900">
                      {row.NamaProduk || String(row.ProdukID)}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {row.KodeProduk || '-'}
                      {row.LokasiRak ? ` · Rak ${row.LokasiRak}` : ''}
                    </div>
                  </td>
                  <td className="px-2 py-1.5 font-mono">
                    <div>{row.NoBatch || '-'}</div>
                    <div className="text-[10px] text-slate-500">
                      {row.Expired ? `Exp ${formatDateID(row.Expired)}` : '-'}
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                    {formatNumberID(qSys)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums">
                    {formatNumberID(qPhys)}
                  </td>
                  <td
                    className={`px-2 py-1.5 text-right font-mono font-bold tabular-nums ${
                      adj > 0 ? 'text-emerald-700' : adj < 0 ? 'text-rose-700' : 'text-slate-600'
                    }`}
                  >
                    {adj > 0 ? `+${formatNumberID(adj)}` : formatNumberID(adj)}
                  </td>
                  <td
                    className={`px-2 py-1.5 text-right font-mono tabular-nums ${
                      valDiff > 0 ? 'text-emerald-700' : valDiff < 0 ? 'text-rose-700' : 'text-slate-600'
                    }`}
                  >
                    {valDiff > 0 ? '+' : ''}
                    {formatRupiah(valDiff)}
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="font-medium text-slate-800">{row.AlasanSelisih || '-'}</div>
                    {row.Catatan && (
                      <div className="text-[10px] text-slate-500">{row.Catatan}</div>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
        <div>
          <p className="text-slate-600">Petugas Pelaksana Opname,</p>
          <div className="mt-12 border-t border-slate-400 pt-1 font-semibold text-slate-900">
            {displayPayload.petugas || '______________________'}
          </div>
        </div>
        <div>
          <p className="text-slate-600">Mengetahui / Apoteker Penanggung Jawab,</p>
          <div className="mt-12 border-t border-slate-400 pt-1 font-semibold text-slate-900">
            {apotek?.apotekerNama || '______________________'}
          </div>
          {apotek?.nomorSIPA && (
            <p className="text-[10px] text-slate-500">SIPA: {apotek.nomorSIPA}</p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div
        className={`${sheetAnim.backdropClass} fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4 print:hidden`}
        role="dialog"
        aria-modal="true"
        aria-label="Pratinjau Berita Acara Stok Opname"
      >
        <div className={`${sheetAnim.panelClass} flex h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900`}>
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 px-4 py-3 sm:gap-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <FileText className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {displayPayload.title}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {displayPayload.noOpname || 'Rekap Dokumen'} · {visibleRows.length} baris ditampilkan
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={onlyDiscrepancies}
                  onChange={(e) => setOnlyDiscrepancies(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-cyan-700"
                />
                <span>Hanya Item Selisih</span>
              </label>
              <button
                type="button"
                disabled={visibleRows.length === 0 || pdfBusy}
                onClick={() => {
                  try {
                    const filename = downloadOpnamePdf({
                      title: displayPayload.title,
                      noOpname: displayPayload.noOpname,
                      tanggal: displayPayload.tanggal,
                      petugas: displayPayload.petugas,
                      apotek,
                      rows: displayPayload.rows,
                      onlyDiscrepancies,
                    });
                    showToast(`PDF "${filename}" berhasil diunduh.`);
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : 'Gagal membuat file PDF opname.',
                      'error',
                    );
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-700 bg-white px-3 py-1.5 text-xs font-bold whitespace-nowrap text-cyan-800 hover:bg-cyan-50 disabled:opacity-40 dark:border-cyan-500 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-cyan-950/40"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                disabled={visibleRows.length === 0 || pdfBusy}
                onClick={async () => {
                  setPdfBusy(true);
                  try {
                    const res = await shareOpnamePdf({
                      title: displayPayload.title,
                      noOpname: displayPayload.noOpname,
                      tanggal: displayPayload.tanggal,
                      petugas: displayPayload.petugas,
                      apotek,
                      rows: displayPayload.rows,
                      onlyDiscrepancies,
                    });
                    showToast(res.message, res.mode === 'shared' ? 'success' : 'info');
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : 'Gagal membagikan PDF opname.',
                      'error',
                    );
                  } finally {
                    setPdfBusy(false);
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Bagikan PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-1.5 text-xs font-bold whitespace-nowrap text-white hover:bg-cyan-800"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup berita acara"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto bg-slate-100 p-4 sm:p-6 dark:bg-slate-950">
            <div className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              {renderPrintableBody()}
            </div>
          </div>
        </div>
      </div>

      <PrintPortal pageCss="@page { size: A4 portrait; margin: 12mm; }">
        {renderPrintableBody()}
      </PrintPortal>
    </>
  );
};
