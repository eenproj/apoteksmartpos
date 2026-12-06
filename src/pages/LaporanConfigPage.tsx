import React, {useCallback, useEffect, useState} from 'react';
import {Download, Printer, Save} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {exportRowsToCsv, formatRupiah} from '../services/security';
import type {ApotekProfile, ReportPreviewResponse} from '../types/apotek';

export const LaporanConfigPage: React.FC<{
  mode: 'laporan' | 'profilApotek' | 'pengaturan' | 'printerStruk' | 'auditLog';
}> = ({mode}) => {
  const {data, showToast, refreshBootstrap, receiptPrefs, saveReceiptPrefs} = useApotek();

  // Laporan state
  const [repType, setRepType] = useState('stock');
  const [repFrom, setRepFrom] = useState('');
  const [repTo, setRepTo] = useState('');
  const [repProduct, setRepProduct] = useState('');
  const [repData, setRepData] = useState<ReportPreviewResponse | null>(null);
  const [repLoading, setRepLoading] = useState(false);

  // Profil Apotek state
  const [profForm, setProfForm] = useState<ApotekProfile>({});
  const [profSaving, setProfSaving] = useState(false);

  // Pajak & Diskon state
  const [taxPercent, setTaxPercent] = useState(0);
  const [discPercent, setDiscPercent] = useState(0);
  const [cfgSaving, setCfgSaving] = useState(false);

  // Receipt prefs draft
  const [rcptDraft, setRcptDraft] = useState(receiptPrefs);

  // Audit Log state
  const [auditRows, setAuditRows] = useState<Array<Record<string, unknown>>>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);

  const loadReport = useCallback(async () => {
    if (mode !== 'laporan') return;
    setRepLoading(true);
    try {
      const res = await apotekApi.call<ReportPreviewResponse>(
        'getReportPreview',
        repType,
        repFrom,
        repTo,
        repProduct,
        1,
        50,
      );
      setRepData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat laporan.', 'error');
    } finally {
      setRepLoading(false);
    }
  }, [mode, repType, repFrom, repTo, repProduct, showToast]);

  useEffect(() => {
    if (mode === 'laporan') void loadReport();
    if (mode === 'profilApotek') {
      apotekApi
        .call<ApotekProfile>('getApotekProfile')
        .then((res) => setProfForm(res || {}))
        .catch(() => {});
    }
    if (mode === 'pengaturan') {
      apotekApi
        .call<{taxPercent?: number; defaultDiscount?: number}>('getConfig')
        .then((res) => {
          setTaxPercent(Number(res?.taxPercent || 0));
          setDiscPercent(Number(res?.defaultDiscount || 0));
        })
        .catch(() => {});
    }
    if (mode === 'auditLog') {
      setAuditLoading(true);
      apotekApi
        .call<{rows?: Array<Record<string, unknown>>}>('getAuditLogs', 500)
        .then((res) => setAuditRows(Array.isArray(res?.rows) ? res.rows : []))
        .catch((err) =>
          showToast(err instanceof Error ? err.message : 'Audit log hanya untuk Admin.', 'error'),
        )
        .finally(() => setAuditLoading(false));
    }
  }, [mode, loadReport, showToast]);

  const downloadServerReport = async (fmt: 'pdf' | 'xlsx') => {
    try {
      const res = await apotekApi.call<Record<string, {base64: string; mime: string; name: string}>>(
        'generateReport',
        repType,
        repFrom,
        repTo,
        repProduct,
        fmt,
      );
      const file = res?.[fmt];
      if (!file?.base64) throw new Error('File laporan tidak tersedia.');
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], {type: file.mime});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Laporan ${fmt.toUpperCase()} berhasil diunduh.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat file laporan.', 'error');
    }
  };

  if (mode === 'laporan') {
    const rows = repData?.rows || [];
    const headers = repData?.headers || [];
    const currencyCols = new Set(repData?.currencyIndexes || []);

    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={repType}
              onChange={(e) => setRepType(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="stock">Laporan Persediaan</option>
              <option value="stockcard">Kartu Stok</option>
              <option value="finance">Keuangan (Laba-Rugi)</option>
              <option value="sales">Laporan Penjualan</option>
              <option value="purchase">Laporan Pembelian</option>
              <option value="negative">Stok Negatif</option>
              <option value="expired">Stok Kadaluarsa</option>
              <option value="returns">Laporan Retur</option>
              <option value="pricehistory">Riwayat Harga</option>
            </select>
            <input
              type="date"
              value={repFrom}
              onChange={(e) => setRepFrom(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="date"
              value={repTo}
              onChange={(e) => setRepTo(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <select
              value={repProduct}
              onChange={(e) => setRepProduct(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Semua Produk</option>
              {(data?.master?.produk || []).map((p) => (
                <option key={String(p.ID)} value={String(p.ID)}>
                  {p.NamaProduk}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void downloadServerReport('pdf')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void downloadServerReport('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Unduh Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  `laporan-${repType}.csv`,
                  headers,
                  rows as Array<Array<unknown>>,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <span>Ekspor CSV</span>
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  {headers.map((h, i) => (
                    <th key={i} className="py-2.5 pr-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {repLoading ? (
                  <tr>
                    <td colSpan={Math.max(1, headers.length)} className="py-8 text-center text-slate-500">
                      Memuat pratinjau laporan...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={Math.max(1, headers.length)} className="py-8 text-center text-slate-500">
                      Tidak ada baris laporan untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  rows.slice(0, 100).map((r, rIdx) => (
                    <tr key={rIdx}>
                      {r.map((cell, cIdx) => (
                        <td key={cIdx} className="py-2.5 pr-3 font-mono tabular-nums">
                          {currencyCols.has(cIdx) ? formatRupiah(cell) : String(cell ?? '-')}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  if (mode === 'profilApotek') {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Profil &amp; Perizinan Apotek
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setProfSaving(true);
            try {
              await apotekApi.call('saveApotekProfile', profForm);
              showToast('Profil apotek berhasil disimpan.');
              await refreshBootstrap();
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
            } finally {
              setProfSaving(false);
            }
          }}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          {[
            ['namaApotek', 'Nama Apotek *'],
            ['provinsi', 'Provinsi *'],
            ['kabupaten', 'Kabupaten / Kota *'],
            ['kecamatan', 'Kecamatan *'],
            ['kelurahan', 'Kelurahan *'],
            ['nomorSIA', 'Nomor SIA (Opsional)'],
            ['apotekerNama', 'Apoteker Penanggung Jawab *'],
            ['nomorSIPA', 'Nomor SIPA *'],
          ].map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {label}
              </label>
              <input
                value={String(profForm[key as keyof ApotekProfile] || '')}
                onChange={(e) => setProfForm({...profForm, [key]: e.target.value})}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          ))}
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Alamat Lengkap *
            </label>
            <textarea
              rows={2}
              value={profForm.alamat || ''}
              onChange={(e) => setProfForm({...profForm, alamat: e.target.value})}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={profSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{profSaving ? 'Menyimpan...' : 'Simpan Profil Apotek'}</span>
            </button>
          </div>
        </form>
      </section>
    );
  }

  if (mode === 'pengaturan') {
    return (
      <section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Konfigurasi Pajak &amp; Diskon Default
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setCfgSaving(true);
            try {
              await apotekApi.call('saveConfig', {
                taxPercent: String(taxPercent),
                defaultDiscount: String(discPercent),
              });
              showToast('Konfigurasi pajak & diskon tersimpan.');
              await refreshBootstrap();
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
            } finally {
              setCfgSaving(false);
            }
          }}
          className="mt-4 space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold">Pajak Default (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={taxPercent}
              onChange={(e) => setTaxPercent(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Diskon Default (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={discPercent}
              onChange={(e) => setDiscPercent(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <button
            type="submit"
            disabled={cfgSaving}
            className="rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white"
          >
            {cfgSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </form>
      </section>
    );
  }

  if (mode === 'printerStruk') {
    return (
      <section className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Printer className="h-4 w-4 text-cyan-700" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Pengaturan Struk Thermal
          </h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold">Lebar Kertas</label>
            <select
              value={rcptDraft.receiptWidth}
              onChange={(e) =>
                setRcptDraft({...rcptDraft, receiptWidth: e.target.value as '58' | '80'})
              }
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="58">58 mm</option>
              <option value="80">80 mm</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold">Ukuran Huruf (px)</label>
            <select
              value={rcptDraft.fontSize}
              onChange={(e) => setRcptDraft({...rcptDraft, fontSize: e.target.value})}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              {['9', '10', '11', '12', '13'].map((sz) => (
                <option key={sz} value={sz}>
                  {sz} px
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold">Perataan Header</label>
            <select
              value={rcptDraft.headerAlign}
              onChange={(e) =>
                setRcptDraft({...rcptDraft, headerAlign: e.target.value as 'center' | 'left'})
              }
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="center">Tengah</option>
              <option value="left">Kiri</option>
            </select>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
          {(
            [
              ['showAddress', 'Tampilkan alamat apotek'],
              ['showReceiptNo', 'Tampilkan nomor struk'],
              ['showPayment', 'Tampilkan metode pembayaran'],
              ['showTransactionType', 'Tampilkan jenis transaksi & no. resep'],
              ['showSubtotal', 'Tampilkan subtotal'],
              ['showDiscount', 'Tampilkan diskon'],
              ['showTax', 'Tampilkan pajak'],
              ['showCashInfo', 'Tampilkan uang diterima & kembalian'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(rcptDraft[key])}
                onChange={(e) => setRcptDraft({...rcptDraft, [key]: e.target.checked})}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <div className="mt-4">
          <label className="block text-xs font-semibold">Catatan Penutup Struk</label>
          <input
            type="text"
            maxLength={180}
            value={rcptDraft.footerText}
            onChange={(e) => setRcptDraft({...rcptDraft, footerText: e.target.value})}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <div className="mt-5">
          <button
            type="button"
            onClick={() => saveReceiptPrefs(rcptDraft)}
            className="rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white"
          >
            Simpan Pengaturan Struk
          </button>
        </div>
      </section>
    );
  }

  // Audit Log
  const filteredAudit = auditRows.filter((row) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return JSON.stringify(row).toLowerCase().includes(q);
  });

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Audit Log Aktivitas Sistem
        </h2>
        <input
          type="search"
          value={auditSearch}
          onChange={(e) => setAuditSearch(e.target.value)}
          placeholder="Filter pengguna, aksi, modul..."
          className="w-64 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="py-2.5 pr-3 font-semibold">Waktu</th>
              <th className="py-2.5 pr-3 font-semibold">Pengguna</th>
              <th className="py-2.5 pr-3 font-semibold">Aksi</th>
              <th className="py-2.5 font-semibold">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {auditLoading ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-500">
                  Memuat audit log...
                </td>
              </tr>
            ) : filteredAudit.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-500">
                  Tidak ada log aktivitas ditemukan.
                </td>
              </tr>
            ) : (
              filteredAudit.slice(0, 100).map((row, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 pr-3 font-mono text-[11px]">
                    {String(row.Timestamp || row.Waktu || '-')}
                  </td>
                  <td className="py-2.5 pr-3 font-semibold">
                    {String(row.User || row.Email || '-')}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">{String(row.Action || row.Aksi || '-')}</td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-400">
                    {String(row.Detail || row.Keterangan || '-')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
