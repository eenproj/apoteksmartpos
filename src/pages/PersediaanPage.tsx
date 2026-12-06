import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  FileSpreadsheet,
  MapPin,
  PowerOff,
  Search,
  ShoppingBag,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {exportRowsToCsv, formatDateID, formatRupiah, todayInputDate} from '../services/security';
import type {PaginatedResult, StockBatch} from '../types/apotek';

interface OpnameImportRow {
  ProdukID: string;
  KodeProduk: string;
  NamaProduk: string;
  NoBatch: string;
  QtyFisik: number;
  Expired: string;
  Catatan: string;
}

export const PersediaanPage: React.FC<{mode: 'stok' | 'opname' | 'kartuStok'}> = ({mode}) => {
  const {
    data,
    hasFeature,
    stockPreset,
    clearStockPreset,
    setActivePage,
    showToast,
    askConfirm,
    refreshBootstrap,
  } = useApotek();

  const canBatchActions = hasFeature('stokKebabAction');
  const canKartuActions = hasFeature('kartuStokKebabAction');

  // Stok & Batch state
  const [search, setSearch] = useState('');
  const [expiryFilter, setExpiryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [showConditionSummary, setShowConditionSummary] = useState(true);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StockBatch[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);
  const [locModal, setLocModal] = useState<{batchId: string; detail: string} | null>(null);
  const [locSaving, setLocSaving] = useState(false);

  // Quick Opname from Stock modal
  const [quickOpModal, setQuickOpModal] = useState<{
    ProdukID: string;
    NamaProduk: string;
    NoBatch: string;
    QtyFisik: string;
    Expired: string;
    Catatan: string;
  } | null>(null);
  const [quickOpSaving, setQuickOpSaving] = useState(false);

  // Opname state
  const [opDate, setOpDate] = useState(todayInputDate());
  const [opProdId, setOpProdId] = useState('');
  const [opBatch, setOpBatch] = useState('');
  const [opQty, setOpQty] = useState('');
  const [opExpired, setOpExpired] = useState('');
  const [opNote, setOpNote] = useState('');
  const [opBusy, setOpBusy] = useState(false);
  const [importRows, setImportRows] = useState<OpnameImportRow[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Opname history
  const [showOpHistory, setShowOpHistory] = useState(true);
  const [opHistory, setOpHistory] = useState<Array<Record<string, unknown>>>([]);
  const [opHistLoading, setOpHistLoading] = useState(false);
  const [opHistSearch, setOpHistSearch] = useState('');

  // Kartu Stok state
  const [ksProdSearch, setKsProdSearch] = useState('');
  const [ksProdId, setKsProdId] = useState('');
  const [ksFrom, setKsFrom] = useState('');
  const [ksTo, setKsTo] = useState('');
  const [ksRows, setKsRows] = useState<Array<Record<string, unknown>>>([]);
  const [ksLoading, setKsLoading] = useState(false);
  const [ksPage, setKsPage] = useState(1);
  const ksPageSize = 50;

  useEffect(() => {
    if (mode === 'stok' && stockPreset) {
      if (stockPreset.search !== undefined) setSearch(stockPreset.search);
      if (stockPreset.expiry !== undefined) setExpiryFilter(stockPreset.expiry);
      if (stockPreset.status !== undefined) setStatusFilter(stockPreset.status);
      if (stockPreset.lowStock !== undefined) setLowStockOnly(stockPreset.lowStock);
      clearStockPreset();
    }
  }, [mode, stockPreset, clearStockPreset]);

  const conditionStats = useMemo(() => {
    const prods = data?.master?.produk || [];
    let sellable = 0;
    let inactive = 0;
    let potentialLoss = 0;
    let negativeStock = 0;
    prods.forEach((p) => {
      const st = String(p.Status || 'AKTIF').toUpperCase();
      const stok = Number(p.Stok ?? 0);
      if (st !== 'AKTIF') inactive += 1;
      else if (stok > 0) sellable += 1;
      if (Number(p.HargaJual || 0) < Number(p.HargaBeli || 0)) potentialLoss += 1;
      if (stok < 0) negativeStock += 1;
    });
    return {sellable, inactive, potentialLoss, negativeStock};
  }, [data]);

  const loadInventory = useCallback(
    async (targetPage = 1) => {
      if (mode !== 'stok') return;
      setLoading(true);
      try {
        const res = await apotekApi.call<PaginatedResult<StockBatch>>(
          'getInventoryPage',
          targetPage,
          25,
          {
            q: search,
            expiry: expiryFilter,
            status: statusFilter,
            lowStock: lowStockOnly,
          },
        );
        setRows(Array.isArray(res?.rows) ? res.rows : []);
        setPage(Number(res?.page || targetPage));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
        setTotalRecords(Number(res?.totalRecords || 0));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat stok batch.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [mode, search, expiryFilter, statusFilter, lowStockOnly, showToast],
  );

  useEffect(() => {
    if (mode === 'stok') void loadInventory(1);
  }, [mode, loadInventory]);

  const loadOpnameHistory = useCallback(async () => {
    if (mode !== 'opname') return;
    setOpHistLoading(true);
    try {
      const res = await apotekApi.call<Array<Record<string, unknown>>>('getStockHistory');
      setOpHistory(Array.isArray(res) ? res : []);
    } catch {
      // Optional permission (ADMIN/GUDANG)
    } finally {
      setOpHistLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    if (mode === 'opname') void loadOpnameHistory();
  }, [mode, loadOpnameHistory]);

  const loadStockCard = useCallback(async () => {
    if (mode !== 'kartuStok') return;
    setKsLoading(true);
    setKsPage(1);
    try {
      const res = await apotekApi.call<Array<Record<string, unknown>>>(
        'getStockCard',
        ksProdId,
        ksFrom,
        ksTo,
      );
      setKsRows(Array.isArray(res) ? res : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat kartu stok.', 'error');
    } finally {
      setKsLoading(false);
    }
  }, [mode, ksProdId, ksFrom, ksTo, showToast]);

  useEffect(() => {
    if (mode === 'kartuStok') void loadStockCard();
  }, [mode, loadStockCard]);

  const saveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locModal) return;
    setLocSaving(true);
    try {
      await apotekApi.call('updateBatchLocation', locModal.batchId, locModal.detail.trim());
      showToast('Lokasi penyimpanan batch diperbarui.');
      setLocModal(null);
      void loadInventory(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui lokasi.', 'error');
    } finally {
      setLocSaving(false);
    }
  };

  const submitQuickOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickOpModal) return;
    setQuickOpSaving(true);
    try {
      await apotekApi.call('saveStockOpname', {
        tanggal: todayInputDate(),
        ProdukID: quickOpModal.ProdukID,
        NoBatch: quickOpModal.NoBatch,
        QtyFisik: Number(quickOpModal.QtyFisik),
        Expired: quickOpModal.Expired,
        Catatan: quickOpModal.Catatan.trim() || 'Opname cepat dari tabel stok',
      });
      showToast(`Opname batch ${quickOpModal.NoBatch} berhasil disimpan.`);
      setQuickOpModal(null);
      await refreshBootstrap();
      void loadInventory(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan opname cepat.', 'error');
    } finally {
      setQuickOpSaving(false);
    }
  };

  const handleDeactivateProduct = async (batch: StockBatch) => {
    const ok = await askConfirm({
      title: 'Nonaktifkan Produk',
      message: `Nonaktifkan produk "${batch.NamaProduk}" dari katalog penjualan aktif?`,
      confirmText: 'Nonaktifkan',
      danger: true,
    });
    if (!ok) return;
    try {
      await apotekApi.call('deleteMaster', 'produk', batch.ProdukID);
      showToast(`${batch.NamaProduk} dinonaktifkan.`);
      await refreshBootstrap();
      void loadInventory(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menonaktifkan produk.', 'error');
    }
  };

  const submitOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opProdId || !opBatch.trim() || opQty === '') {
      showToast('Produk, nomor batch, dan kuantitas fisik wajib diisi.', 'warning');
      return;
    }
    setOpBusy(true);
    try {
      await apotekApi.call('saveStockOpname', {
        tanggal: opDate,
        ProdukID: opProdId,
        NoBatch: opBatch.trim(),
        QtyFisik: Number(opQty),
        Expired: opExpired,
        Catatan: opNote.trim(),
      });
      showToast('Stok opname berhasil disimpan.');
      setOpBatch('');
      setOpQty('');
      setOpNote('');
      await refreshBootstrap();
      void loadOpnameHistory();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan stok opname.', 'error');
    } finally {
      setOpBusy(false);
    }
  };

  const downloadOpnameTemplate = () => {
    const sampleRows = (data?.master?.produk || []).slice(0, 30).map((p) => ({
      ProdukID: String(p.ID),
      KodeProduk: p.KodeProduk,
      NamaProduk: p.NamaProduk,
      NoBatch: '',
      QtyFisik: p.Stok ?? 0,
      Expired: '',
      Catatan: 'Stok Awal / Opname',
    }));
    const ws = XLSX.utils.json_to_sheet(
      sampleRows.length
        ? sampleRows
        : [
            {
              ProdukID: '',
              KodeProduk: 'OBT-001',
              NamaProduk: 'Contoh Produk',
              NoBatch: 'B2026A',
              QtyFisik: 10,
              Expired: '2027-12-31',
              Catatan: 'Opname awal',
            },
          ],
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TemplateOpname');
    XLSX.writeFile(wb, `template_stok_opname_${todayInputDate()}.xlsx`);
    showToast('Template Excel stok opname berhasil diunduh.');
  };

  const handleOpnameExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, {type: 'array'});
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {defval: ''});
      const products = data?.master?.produk || [];
      const byId = new Map(products.map((p) => [String(p.ID).trim(), p]));
      const byCode = new Map(products.map((p) => [String(p.KodeProduk || '').trim().toLowerCase(), p]));

      const mapped: OpnameImportRow[] = [];
      for (const row of raw) {
        const rawPid = String(row.ProdukID || '').trim();
        const rawCode = String(row.KodeProduk || '').trim().toLowerCase();
        const prod = byId.get(rawPid) || byCode.get(rawCode);
        const batch = String(row.NoBatch || '').trim();
        const qtyVal = Number(row.QtyFisik);
        if (!prod || !batch || !Number.isFinite(qtyVal) || qtyVal < 0) continue;
        let exp = String(row.Expired || '').trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(exp)) exp = exp.slice(0, 10);
        else exp = '';
        mapped.push({
          ProdukID: String(prod.ID),
          KodeProduk: prod.KodeProduk,
          NamaProduk: prod.NamaProduk,
          NoBatch: batch,
          QtyFisik: qtyVal,
          Expired: exp,
          Catatan: String(row.Catatan || 'Impor batch opname'),
        });
      }

      if (!mapped.length) {
        showToast(
          'Tidak ada baris valid ditemukan. Pastikan ProdukID/KodeProduk, NoBatch, dan QtyFisik terisi.',
          'warning',
        );
        return;
      }
      if (mapped.length > 200) {
        showToast('Maksimal 200 baris per impor batch. Memotong 200 baris pertama.', 'warning');
      }
      setImportRows(mapped.slice(0, 200));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file Excel.', 'error');
    }
  };

  const commitOpnameBatch = async () => {
    if (!importRows.length) return;
    setImportBusy(true);
    try {
      await apotekApi.call('saveStockOpnameBatch', {
        tanggal: opDate,
        items: importRows.map((x) => ({
          ProdukID: x.ProdukID,
          NoBatch: x.NoBatch,
          QtyFisik: x.QtyFisik,
          Expired: x.Expired,
          Catatan: x.Catatan,
        })),
        idempotencyKey: `OPNAME_BATCH_${opDate}_${Date.now()}`,
      });
      showToast(`${importRows.length} baris stok opname berhasil diposting.`);
      setImportRows([]);
      await refreshBootstrap();
      void loadOpnameHistory();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memposting batch opname.', 'error');
    } finally {
      setImportBusy(false);
    }
  };

  const filteredOpHistory = useMemo(() => {
    const q = opHistSearch.trim().toLowerCase();
    if (!q) return opHistory;
    return opHistory.filter((r) =>
      [r.NamaProduk, r.KodeProduk, r.NoBatch, r.Catatan].some((v) =>
        String(v || '').toLowerCase().includes(q),
      ),
    );
  }, [opHistory, opHistSearch]);

  const filteredKsProducts = useMemo(() => {
    const q = ksProdSearch.trim().toLowerCase();
    const list = data?.master?.produk || [];
    if (!q) return list;
    return list.filter((p) =>
      [p.NamaProduk, p.KodeProduk, p.Barcode].some((v) => String(v || '').toLowerCase().includes(q)),
    );
  }, [data, ksProdSearch]);

  const ksTotalPages = Math.max(1, Math.ceil(ksRows.length / ksPageSize));
  const ksSlice = useMemo(
    () => ksRows.slice((ksPage - 1) * ksPageSize, ksPage * ksPageSize),
    [ksRows, ksPage],
  );

  if (mode === 'opname') {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-cyan-700" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Stok Opname Persediaan
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sesuaikan stok fisik per batch secara manual atau melalui impor file Excel.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadOpnameTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Unduh Template Excel</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => void handleOpnameExcelFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Impor Batch Opname</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={submitOpname}
            className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tanggal Opname
              </label>
              <input
                type="date"
                value={opDate}
                onChange={(e) => setOpDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Pilih Produk
              </label>
              <select
                required
                value={opProdId}
                onChange={(e) => setOpProdId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Pilih produk...</option>
                {(data?.master?.produk || []).map((p) => (
                  <option key={String(p.ID)} value={String(p.ID)}>
                    {p.KodeProduk} — {p.NamaProduk}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nomor Batch
              </label>
              <input
                type="text"
                required
                value={opBatch}
                onChange={(e) => setOpBatch(e.target.value)}
                placeholder="Contoh: B2026A"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Kuantitas Fisik
              </label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={opQty}
                onChange={(e) => setOpQty(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tanggal Kedaluwarsa
              </label>
              <input
                type="date"
                value={opExpired}
                onChange={(e) => setOpExpired(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Catatan Penyesuaian
              </label>
              <input
                type="text"
                value={opNote}
                onChange={(e) => setOpNote(e.target.value)}
                placeholder="Alasan selisih stok (opsional)"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={opBusy}
                className="rounded-xl bg-cyan-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
              >
                {opBusy ? 'Menyimpan...' : 'Simpan Stok Opname'}
              </button>
            </div>
          </form>

          {importRows.length > 0 && (
            <div className="mt-6 rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 dark:border-cyan-900 dark:bg-cyan-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Pratinjau Impor Batch Opname ({importRows.length} baris)
                </h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setImportRows([])}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => void commitOpnameBatch()}
                    className="rounded-lg bg-cyan-700 px-3.5 py-1 text-xs font-bold text-white"
                  >
                    {importBusy ? 'Memposting...' : 'Posting Semua ke Server'}
                  </button>
                </div>
              </div>
              <div className="mt-3 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Produk</th>
                      <th className="px-3 py-2 font-semibold">Batch</th>
                      <th className="px-3 py-2 text-right font-semibold">Qty Fisik</th>
                      <th className="px-3 py-2 font-semibold">Expired</th>
                      <th className="px-3 py-2 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importRows.map((row, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5 font-medium">{row.NamaProduk}</td>
                        <td className="px-3 py-1.5 font-mono">{row.NoBatch}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                          {row.QtyFisik}
                        </td>
                        <td className="px-3 py-1.5 font-mono">{row.Expired || '-'}</td>
                        <td className="px-3 py-1.5 text-slate-500">{row.Catatan}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Riwayat Stok Opname
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="search"
                value={opHistSearch}
                onChange={(e) => setOpHistSearch(e.target.value)}
                placeholder="Cari produk atau batch..."
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                onClick={() => setShowOpHistory((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                {showOpHistory ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {showOpHistory && (
            <div className="mt-3 max-h-96 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Tanggal</th>
                    <th className="py-2 pr-3 font-semibold">Produk</th>
                    <th className="py-2 pr-3 font-semibold">Batch</th>
                    <th className="py-2 pr-3 text-right font-semibold">Sistem</th>
                    <th className="py-2 pr-3 text-right font-semibold">Fisik</th>
                    <th className="py-2 pr-3 text-right font-semibold">Selisih</th>
                    <th className="py-2 font-semibold">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {opHistLoading ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        Memuat riwayat opname...
                      </td>
                    </tr>
                  ) : filteredOpHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        Belum ada riwayat stok opname.
                      </td>
                    </tr>
                  ) : (
                    filteredOpHistory.slice(0, 60).map((r, i) => {
                      const adj = Number(r.Penyesuaian || 0);
                      return (
                        <tr key={i}>
                          <td className="py-2 pr-3 font-mono">{formatDateID(r.Tanggal)}</td>
                          <td className="py-2 pr-3 font-medium">
                            {String(r.NamaProduk || r.ProdukID || '-')}
                          </td>
                          <td className="py-2 pr-3 font-mono">{String(r.NoBatch || '-')}</td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {Number(r.QtySistem || 0)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono font-semibold tabular-nums">
                            {Number(r.QtyFisik || 0)}
                          </td>
                          <td
                            className={`py-2 pr-3 text-right font-mono font-bold tabular-nums ${
                              adj > 0
                                ? 'text-emerald-600'
                                : adj < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {adj > 0 ? `+${adj}` : adj}
                          </td>
                          <td className="py-2 text-slate-500">{String(r.Catatan || '-')}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (mode === 'kartuStok') {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={ksProdSearch}
              onChange={(e) => setKsProdSearch(e.target.value)}
              placeholder="Saring pilihan produk..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={ksProdId}
            onChange={(e) => setKsProdId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">Semua Produk ({filteredKsProducts.length})</option>
            {filteredKsProducts.map((p) => (
              <option key={String(p.ID)} value={String(p.ID)}>
                {p.NamaProduk} ({p.KodeProduk})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={ksFrom}
            onChange={(e) => setKsFrom(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="date"
            value={ksTo}
            onChange={(e) => setKsTo(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadStockCard()}
              className="flex-1 rounded-xl bg-cyan-700 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-800"
            >
              Muat
            </button>
            {canKartuActions && (
              <button
                type="button"
                disabled={!ksRows.length}
                onClick={() => {
                  exportRowsToCsv(
                    `kartu_stok_${todayInputDate()}.csv`,
                    ['Tanggal', 'Produk', 'Jenis Mutasi', 'Ref', 'Batch', 'Masuk', 'Keluar', 'Saldo'],
                    ksRows.map((r) => [
                      formatDateID(r.Tanggal),
                      r.NamaProduk || '-',
                      r.Jenis || r.Keterangan || '-',
                      r.Ref || '-',
                      r.NoBatch || '-',
                      Number(r.QtyMasuk ?? r.Masuk ?? 0),
                      Number(r.QtyKeluar ?? r.Keluar ?? 0),
                      Number(r.Saldo || 0),
                    ]),
                  );
                }}
                title="Ekspor CSV"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Tanggal</th>
                <th className="py-2.5 pr-3 font-semibold">Produk</th>
                <th className="py-2.5 pr-3 font-semibold">Jenis Mutasi</th>
                <th className="py-2.5 pr-3 font-semibold">Batch</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Masuk</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Keluar</th>
                <th className="py-2.5 text-right font-semibold">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ksLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Memuat mutasi stok...
                  </td>
                </tr>
              ) : ksSlice.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Tidak ada riwayat mutasi untuk filter ini.
                  </td>
                </tr>
              ) : (
                ksSlice.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-3 font-mono">{formatDateID(row.Tanggal)}</td>
                    <td className="py-2.5 pr-3 font-medium">{String(row.NamaProduk || '-')}</td>
                    <td className="py-2.5 pr-3">
                      {String(row.Jenis || row.Keterangan || '-')}
                      {row.Ref ? (
                        <span className="ml-1 font-mono text-[10px] text-slate-400">
                          ({String(row.Ref)})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{String(row.NoBatch || '-')}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-emerald-600 tabular-nums">
                      {Number(row.QtyMasuk ?? row.Masuk ?? 0)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-rose-600 tabular-nums">
                      {Number(row.QtyKeluar ?? row.Keluar ?? 0)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums">
                      {Number(row.Saldo || 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>
            Total {ksRows.length} mutasi · Halaman {ksPage} / {ksTotalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={ksPage <= 1}
              onClick={() => setKsPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={ksPage >= ksTotalPages}
              onClick={() => setKsPage((p) => Math.min(ksTotalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Ringkasan Kondisi Persediaan
          </h3>
          <button
            type="button"
            onClick={() => setShowConditionSummary((v) => !v)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            {showConditionSummary ? 'Sembunyikan' : 'Tampilkan'}
          </button>
        </div>
        {showConditionSummary && (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Produk Dijual</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-emerald-600 tabular-nums">
                {conditionStats.sellable} produk
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Produk Nonaktif</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-700 tabular-nums dark:text-slate-200">
                {conditionStats.inactive} produk
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Berpotensi Rugi (HJ &lt; HB)</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-amber-600 tabular-nums">
                {conditionStats.potentialLoss} produk
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">Stok Negatif</div>
              <div className="mt-1 font-mono text-sm font-extrabold text-rose-600 tabular-nums">
                {conditionStats.negativeStock} produk
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama obat, kode, barcode, rak..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={expiryFilter}
            onChange={(e) => setExpiryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">Semua Masa Berlaku</option>
            <option value="expired">Sudah Kadaluarsa</option>
            <option value="90d">Expired &lt; 90 Hari</option>
            <option value="3m">Expired &lt; 3 Bulan</option>
            <option value="6m">Expired &lt; 6 Bulan</option>
            <option value="1y">Expired &lt; 1 Tahun</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">Semua Status Stok</option>
            <option value="POSITIF">Positif</option>
            <option value="NORMAL">Normal</option>
            <option value="KOSONG">Kosong</option>
            <option value="NEGATIF">Negatif</option>
          </select>
          <label className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
            />
            <span>Stok Menipis</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setExpiryFilter('all');
              setStatusFilter('all');
              setLowStockOnly(false);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Reset Filter
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Produk</th>
                <th className="py-2.5 pr-3 font-semibold">Batch</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Qty</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Nilai Batch</th>
                <th className="py-2.5 pr-3 font-semibold">Status</th>
                <th className="py-2.5 pr-3 font-semibold">Kadaluarsa</th>
                <th className="py-2.5 pr-3 font-semibold">Lokasi Rak</th>
                {canBatchActions && <th className="py-2.5 text-right font-semibold">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Memuat data batch persediaan...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Tidak ada batch persediaan yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {row.NamaProduk}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {row.KodeProduk} · {row.Kategori || '-'}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{row.NoBatch || '-'}</td>
                    <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                      {row.Qty} {row.Satuan || ''}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatRupiah(Number(row.Qty || 0) * Number(row.HargaBeli || 0))}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`font-semibold ${
                          row.StatusStok === 'NEGATIF'
                            ? 'text-rose-600'
                            : row.StatusStok === 'KOSONG'
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                        }`}
                      >
                        {row.StatusStok}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{formatDateID(row.Expired)}</td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                      {[row.LokasiRak, row.LokasiDetail].filter(Boolean).join(', ') || '-'}
                    </td>
                    {canBatchActions && (
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setLocModal({
                                batchId: String(row.ID),
                                detail: row.LokasiDetail || '',
                              })
                            }
                            title="Atur lokasi rak batch"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setQuickOpModal({
                                ProdukID: String(row.ProdukID),
                                NamaProduk: row.NamaProduk,
                                NoBatch: row.NoBatch || 'DEFAULT',
                                QtyFisik: String(row.Qty ?? 0),
                                Expired: row.Expired ? String(row.Expired).slice(0, 10) : '',
                                Catatan: '',
                              })
                            }
                            title="Stok Opname Cepat"
                            className="rounded-lg border border-slate-200 p-1.5 text-cyan-700 hover:bg-cyan-50 dark:border-slate-700 dark:text-cyan-400"
                          >
                            <ClipboardList className="h-3.5 w-3.5" />
                          </button>
                          {hasFeature('rencana') && (
                            <button
                              type="button"
                              onClick={() => setActivePage('rencana')}
                              title="Buat Rencana Pembelian"
                              className="rounded-lg border border-slate-200 p-1.5 text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:text-emerald-400"
                            >
                              <ShoppingBag className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeactivateProduct(row)}
                            title="Nonaktifkan Produk"
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                          >
                            <PowerOff className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>
            Total {totalRecords} batch · Halaman {page} / {totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void loadInventory(page - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void loadInventory(page + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {locModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={saveLocation}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Atur Lokasi Batch</h3>
              <button type="button" onClick={() => setLocModal(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={120}
              value={locModal.detail}
              onChange={(e) => setLocModal({...locModal, detail: e.target.value})}
              placeholder="Contoh: Baris 2, Kotak B"
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLocModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={locSaving}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                {locSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {quickOpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={submitQuickOpname}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold">Opname Cepat · {quickOpModal.NamaProduk}</h3>
              <button type="button" onClick={() => setQuickOpModal(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <span className="text-slate-500">No. Batch:</span>{' '}
                <strong className="font-mono">{quickOpModal.NoBatch}</strong>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300">
                  Kuantitas Fisik Sebenarnya
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={quickOpModal.QtyFisik}
                  onChange={(e) => setQuickOpModal({...quickOpModal, QtyFisik: e.target.value})}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300">
                  Tanggal Kedaluwarsa
                </label>
                <input
                  type="date"
                  value={quickOpModal.Expired}
                  onChange={(e) => setQuickOpModal({...quickOpModal, Expired: e.target.value})}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300">
                  Catatan
                </label>
                <input
                  type="text"
                  value={quickOpModal.Catatan}
                  onChange={(e) => setQuickOpModal({...quickOpModal, Catatan: e.target.value})}
                  placeholder="Alasan penyesuaian..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickOpModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={quickOpSaving}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white"
              >
                {quickOpSaving ? 'Menyimpan...' : 'Simpan Penyesuaian'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
