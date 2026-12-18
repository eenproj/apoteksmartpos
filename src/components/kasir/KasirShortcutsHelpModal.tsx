import React from 'react';
import {Keyboard, X} from 'lucide-react';

interface ShortcutEntry {
  keys: string;
  label: string;
  note?: string;
}

const KASIR_SHORTCUTS: ShortcutEntry[] = [
  {keys: 'F1', label: 'Buka / Tutup Bantuan Pintasan Keyboard'},
  {keys: 'F2', label: 'Buka / Tutup Pemindai Barcode Kamera'},
  {keys: 'F3  atau  /', label: 'Fokus Kolom Cari Obat / Kode / Rak'},
  {keys: 'Panah Atas / Bawah + Enter', label: 'Pilih & Tambah Obat dari Daftar Pencarian'},
  {keys: 'F4', label: 'Tahan Keranjang Aktif (Hold Transaksi)'},
  {keys: 'Shift + F4', label: 'Panggil Ulang Daftar Keranjang Tertahan'},
  {keys: 'F6', label: 'Buat Obat Racikan Baru (Komposisi FEFO)'},
  {keys: 'F7', label: 'Ganti Tampilan Ringkas Tablet / Standar'},
  {keys: 'F8', label: 'Checkout Tunai (Buka Modal Nominal Cash)'},
  {keys: 'F9', label: 'Checkout Non-Tunai (QRIS / Transfer / Debit)'},
  {keys: 'F10', label: 'Ubah Jenis Transaksi (Tanpa Resep / Resep)'},
  {keys: 'Alt + S', label: 'Buka / Tutup Shift Kasir & Rekonsiliasi Laci'},
  {keys: 'Alt + E', label: 'Cetak / Lihat Etiket Obat Transaksi Terakhir'},
  {keys: 'Alt + Backspace', label: 'Kosongkan Keranjang (Konfirmasi)'},
  {keys: 'Esc', label: 'Tutup Modal yang Sedang Terbuka'},
];

export const KasirShortcutsHelpModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({open, onClose}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Daftar Pintasan Keyboard Kasir"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-4 w-4 text-cyan-700 dark:text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pintasan Keyboard Kasir
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Navigasi cepat tanpa mouse untuk operasional antrean ramai
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup daftar pintasan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-100 overflow-y-auto px-5 py-2 dark:divide-slate-800">
          {KASIR_SHORTCUTS.map((item) => (
            <div key={item.keys} className="flex items-center justify-between gap-4 py-2.5 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
              <kbd className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <span>Scanner barcode USB/Bluetooth tetap aktif otomatis di luar kolom input.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-cyan-700 dark:hover:bg-cyan-800"
          >
            Tutup (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
