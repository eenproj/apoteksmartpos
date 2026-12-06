import React from 'react';
import {Printer, X} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {formatRupiah} from '../services/security';
import type {SaleReceipt} from '../types/apotek';

export const ReceiptPreviewModal: React.FC<{
  receipt: SaleReceipt | null;
  onClose: () => void;
}> = ({receipt, onClose}) => {
  const {profile, receiptPrefs} = useApotek();
  if (!receipt) return null;

  const address = [
    profile.alamat,
    profile.kelurahan,
    profile.kecamatan,
    profile.kabupaten,
    profile.provinsi,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Pratinjau Struk Transaksi
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau struk"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto bg-slate-100 p-5 dark:bg-slate-950">
          <div
            className={`mx-auto rounded-lg border border-slate-300 bg-white p-4 font-mono text-slate-900 shadow-xs ${
              receiptPrefs.receiptWidth === '58' ? 'max-w-[240px]' : 'max-w-[320px]'
            }`}
            style={{fontSize: `${Number(receiptPrefs.fontSize) || 11}px`}}
          >
            <div className={receiptPrefs.headerAlign === 'left' ? 'text-left' : 'text-center'}>
              <div className="text-sm font-extrabold uppercase">
                {profile.namaApotek || 'APOTEK · SMART POS'}
              </div>
              {receiptPrefs.showAddress && address && (
                <div className="mt-0.5 text-[10px] leading-snug text-slate-600">{address}</div>
              )}
            </div>

            {receipt.offlinePending && (
              <div className="my-2 border border-slate-900 p-1.5 text-center text-[10px] font-bold">
                TRANSAKSI OFFLINE — MENUNGGU SINKRONISASI
              </div>
            )}

            <div className="my-2.5 border-t border-dashed border-slate-400 pt-2 text-[11px] space-y-0.5">
              {receiptPrefs.showReceiptNo && <div>No. Struk: {receipt.noStruk || '-'}</div>}
              <div>Tanggal: {receipt.tanggal || '-'}</div>
              <div>Pelanggan: {receipt.customer || 'Umum'}</div>
              {receiptPrefs.showPayment && <div>Bayar: {receipt.metodePembayaran}</div>}
              {receiptPrefs.showTransactionType && (
                <div>
                  Jenis: {receipt.jenisTransaksi}
                  {receipt.noResep ? ` (Resep: ${receipt.noResep})` : ''}
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-slate-400 py-2 space-y-1.5">
              {receipt.items.map((item, idx) => (
                <div key={idx}>
                  <div className="font-semibold">{item.nama}</div>
                  <div className="flex justify-between text-[11px] tabular-nums">
                    <span>
                      {item.qty} x {formatRupiah(item.harga)}
                    </span>
                    <span className="font-bold">{formatRupiah(item.subtotal)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-slate-400 pt-2 text-[11px] space-y-1 tabular-nums">
              {receiptPrefs.showSubtotal && (
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatRupiah(receipt.gross)}</span>
                </div>
              )}
              {receiptPrefs.showDiscount && receipt.discount > 0 && (
                <div className="flex justify-between">
                  <span>Diskon</span>
                  <span>-{formatRupiah(receipt.discount)}</span>
                </div>
              )}
              {receiptPrefs.showTax && receipt.tax > 0 && (
                <div className="flex justify-between">
                  <span>Pajak</span>
                  <span>{formatRupiah(receipt.tax)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-1 text-xs font-extrabold">
                <span>TOTAL</span>
                <span>{formatRupiah(receipt.total)}</span>
              </div>

              {receiptPrefs.showCashInfo &&
                receipt.metodePembayaran === 'Cash' &&
                receipt.uangDiterima != null && (
                  <>
                    <div className="flex justify-between">
                      <span>Uang Diterima</span>
                      <span>{formatRupiah(receipt.uangDiterima)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Kembalian</span>
                      <span>{formatRupiah(receipt.kembalian ?? 0)}</span>
                    </div>
                  </>
                )}
            </div>

            {receiptPrefs.showThankYou && receiptPrefs.footerText && (
              <div className="mt-3 border-t border-dashed border-slate-400 pt-2 text-center text-[10px] text-slate-600">
                {receiptPrefs.footerText}
              </div>
            )}
          </div>
        </div>

        <div className="no-print flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak Struk</span>
          </button>
        </div>
      </div>
    </div>
  );
};
