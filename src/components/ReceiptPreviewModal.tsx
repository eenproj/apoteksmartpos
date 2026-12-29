import React from 'react';
import {Bluetooth, Cable, Printer, Tag, Usb, X} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {formatRupiah, sanitizeImageSrc} from '../services/security';
import {
  resolveReceiptAddress,
  resolveReceiptLicenseLines,
} from '../services/thermalPrinter';
import type {ApotekProfile, ReceiptPrefs, SaleReceipt} from '../types/apotek';
import {AnimatedDataSheet} from './AnimatedSheet';
import {PrintPortal} from './PrintPortal';

export const ThermalReceiptSheet: React.FC<{
  receipt: SaleReceipt;
  profile: ApotekProfile;
  prefs: ReceiptPrefs;
  cashierName?: string;
  forPrint?: boolean;
}> = ({receipt, profile, prefs, cashierName, forPrint = false}) => {
  const is58 = prefs.receiptWidth === '58';
  const fontSizePx = Number(prefs.fontSize) || 11;
  const safeLogo = prefs.showLogo ? sanitizeImageSrc(profile.logoData) : '';
  const address = resolveReceiptAddress(profile);
  const licenseLines = prefs.showLicenseInfo ? resolveReceiptLicenseLines(profile) : [];
  const headerTitle = (prefs.headerTitle || '').trim() || profile.namaApotek || 'APOTEK SMART POS';
  const headerSubtitle = (prefs.headerSubtitle || '').trim();
  const extraHeaderLines = (prefs.headerExtraLines || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const footerMainLines = (prefs.footerText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const footerNoteLines = (prefs.footerNote || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const effectiveCashier = (receipt.kasir || cashierName || '').trim();

  return (
    <div
      className={
        forPrint
          ? `mx-auto bg-white p-0 font-mono leading-snug text-black ${
              is58 ? 'w-[54mm] max-w-full' : 'w-[74mm] max-w-full'
            }`
          : `mx-auto rounded-lg border border-slate-300 bg-white p-4 font-mono text-slate-900 ${
              is58 ? 'max-w-[244px]' : 'max-w-[330px]'
            }`
      }
      style={{fontSize: `${fontSizePx}px`}}
    >
      <div className={prefs.headerAlign === 'left' ? 'text-left' : 'text-center'}>
        {safeLogo && (
          <img
            src={safeLogo}
            alt={headerTitle}
            width={160}
            height={48}
            referrerPolicy="no-referrer"
            className={`mb-1.5 max-h-12 w-auto max-w-[160px] object-contain grayscale ${
              prefs.headerAlign === 'left' ? '' : 'mx-auto'
            }`}
          />
        )}
        <div className="text-sm font-extrabold uppercase">{headerTitle}</div>
        {headerSubtitle && (
          <div
            className={`mt-0.5 text-[10px] font-medium leading-snug ${
              forPrint ? 'text-black' : 'text-slate-700'
            }`}
          >
            {headerSubtitle}
          </div>
        )}
        {prefs.showAddress && address && (
          <div
            className={`mt-0.5 text-[10px] leading-snug ${
              forPrint ? 'text-black' : 'text-slate-600'
            }`}
          >
            {address}
          </div>
        )}
        {licenseLines.length > 0 && (
          <div
            className={`mt-1 space-y-0.5 text-[10px] leading-tight ${
              forPrint ? 'text-black' : 'text-slate-600'
            }`}
          >
            {licenseLines.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}
        {extraHeaderLines.length > 0 && (
          <div
            className={`mt-1 space-y-0.5 text-[10px] leading-tight ${
              forPrint ? 'text-black' : 'text-slate-600'
            }`}
          >
            {extraHeaderLines.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}
      </div>

      {receipt.offlinePending && (
        <div
          className={`my-2 border p-1.5 text-center text-[10px] font-bold ${
            forPrint ? 'border-black' : 'border-slate-900'
          }`}
        >
          TRANSAKSI OFFLINE — MENUNGGU SINKRONISASI
        </div>
      )}

      <div
        className={`my-2.5 space-y-0.5 border-t border-dashed pt-2 text-[11px] ${
          forPrint ? 'border-black' : 'border-slate-400'
        }`}
      >
        {prefs.showReceiptNo && <div>No. Struk: {receipt.noStruk || '-'}</div>}
        <div>Tanggal: {receipt.tanggal || '-'}</div>
        {prefs.showCashier && effectiveCashier && <div>Kasir: {effectiveCashier}</div>}
        <div>Pelanggan: {receipt.customer || 'Umum'}</div>
        {prefs.showPayment && <div>Bayar: {receipt.metodePembayaran}</div>}
        {prefs.showTransactionType && (
          <div>
            Jenis: {receipt.jenisTransaksi}
            {receipt.noResep ? ` (Resep: ${receipt.noResep})` : ''}
          </div>
        )}
      </div>

      <div
        className={`space-y-1.5 border-t border-dashed py-2 ${
          forPrint ? 'border-black' : 'border-slate-400'
        }`}
      >
        {receipt.items.map((item, idx) => (
          <div key={idx} className="break-inside-avoid">
            {item.racikanNama && (
              <div className={`text-[10px] font-bold uppercase ${forPrint ? 'text-black' : 'text-cyan-800'}`}>
                [Racikan: {item.racikanNama}]
              </div>
            )}
            <div className="font-semibold">{item.nama}</div>
            <div className="flex justify-between text-[11px] tabular-nums">
              <span>
                {item.qty} x {formatRupiah(item.harga)}
                {Number(item.biayaRacik || 0) > 0 ? ` + Racik ${formatRupiah(item.biayaRacik || 0)}` : ''}
              </span>
              <span className="font-bold">{formatRupiah(item.subtotal)}</span>
            </div>
            {prefs.showBatchInfo && (item.batch || item.expired) && (
              <div className={`text-[10px] ${forPrint ? 'text-black' : 'text-slate-500'}`}>
                {item.batch ? `Batch: ${item.batch}` : ''}
                {item.batch && item.expired ? ' · ' : ''}
                {item.expired ? `Exp: ${item.expired}` : ''}
              </div>
            )}
          </div>
        ))}
      </div>

      <div
        className={`space-y-1 border-t border-dashed pt-2 text-[11px] tabular-nums break-inside-avoid ${
          forPrint ? 'border-black' : 'border-slate-400'
        }`}
      >
        {prefs.showSubtotal && (
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatRupiah(receipt.gross)}</span>
          </div>
        )}
        {prefs.showDiscount && receipt.discount > 0 && (
          <div className="flex justify-between">
            <span>Diskon</span>
            <span>-{formatRupiah(receipt.discount)}</span>
          </div>
        )}
        {prefs.showTax && receipt.tax > 0 && (
          <div className="flex justify-between">
            <span>Pajak</span>
            <span>{formatRupiah(receipt.tax)}</span>
          </div>
        )}
        <div
          className={`flex justify-between border-t pt-1 text-xs font-extrabold ${
            forPrint ? 'border-black' : 'border-slate-300'
          }`}
        >
          <span>TOTAL</span>
          <span>{formatRupiah(receipt.total)}</span>
        </div>

        {prefs.showCashInfo &&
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

      {prefs.showThankYou && (footerMainLines.length > 0 || footerNoteLines.length > 0) && (
        <div
          className={`mt-3 space-y-1 border-t border-dashed pt-2 text-center text-[10px] leading-snug break-inside-avoid ${
            forPrint ? 'border-black text-black' : 'border-slate-400 text-slate-600'
          }`}
        >
          {footerMainLines.map((line, i) => (
            <div key={`fm_${i}`} className="font-medium">
              {line}
            </div>
          ))}
          {footerNoteLines.map((line, i) => (
            <div key={`fn_${i}`} className="text-[9.5px] opacity-90">
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ReceiptPreviewModal: React.FC<{
  receipt: SaleReceipt | null;
  onClose: () => void;
  onOpenEtiket?: () => void;
  prefsOverride?: ReceiptPrefs;
}> = ({receipt, onClose, onOpenEtiket, prefsOverride}) => {
  const {
    user,
    profile,
    receiptPrefs: contextReceiptPrefs,
    printerState,
    connectThermalPrinter,
    printReceiptThermal,
  } = useApotek();

  const receiptPrefs = prefsOverride ?? contextReceiptPrefs;
  const is58 = receiptPrefs.receiptWidth === '58';
  const pageCss = is58
    ? '@page { size: 58mm auto; margin: 2mm; }'
    : '@page { size: 80mm auto; margin: 3mm; }';

  const cashierName = user?.nama || user?.username || '';

  return (
    <>
      <AnimatedDataSheet data={receipt}>
        {(activeReceipt, anim) => (
          <div
            onClick={onClose}
            className={`no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4 ${anim.backdropClass}`}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900 ${anim.panelClass}`}
            >
              <div className="flex justify-center pt-2 sm:hidden">
                <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
              </div>

              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div className="min-w-0 pr-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Pratinjau Struk Transaksi
                  </h3>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {printerState.connected
                      ? `Printer siap: ${printerState.deviceName} (${String(printerState.transport).toUpperCase()})`
                      : `Kertas ${receiptPrefs.receiptWidth} mm · Printer thermal belum terhubung`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pratinjau struk"
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="sheet-scroll-body overflow-y-auto bg-slate-100 p-4 sm:p-5 dark:bg-slate-950">
                <ThermalReceiptSheet
                  receipt={activeReceipt}
                  profile={profile}
                  prefs={receiptPrefs}
                  cashierName={cashierName}
                />
              </div>

              <div className="space-y-2.5 border-t border-slate-200 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5 dark:border-slate-800">
                {!printerState.connected && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <span>Hubungkan printer langsung:</span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={printerState.connecting || !printerState.supported.bluetooth}
                        onClick={() => void connectThermalPrinter('bluetooth')}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Bluetooth className="h-3 w-3" />
                        <span>Bluetooth</span>
                      </button>
                      <button
                        type="button"
                        disabled={printerState.connecting || !printerState.supported.usb}
                        onClick={() => void connectThermalPrinter('usb')}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Usb className="h-3 w-3" />
                        <span>USB</span>
                      </button>
                      <button
                        type="button"
                        disabled={printerState.connecting || !printerState.supported.serial}
                        onClick={() => void connectThermalPrinter('serial')}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Cable className="h-3 w-3" />
                        <span>Serial COM</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-semibold text-slate-700 sm:py-2 dark:border-slate-700 dark:text-slate-300"
                  >
                    Tutup
                  </button>
                  {onOpenEtiket && (
                    <button
                      type="button"
                      onClick={onOpenEtiket}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-600/40 bg-cyan-50/70 px-3.5 py-2.5 text-xs font-bold text-cyan-800 hover:bg-cyan-100 sm:py-2 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-200"
                    >
                      <Tag className="h-3.5 w-3.5" />
                      <span>Etiket Obat</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:py-2 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Cetak Browser</span>
                  </button>
                  {printerState.connected ? (
                    <button
                      type="button"
                      disabled={printerState.printing}
                      onClick={() => void printReceiptThermal(activeReceipt, receiptPrefs)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:py-2"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>{printerState.printing ? 'Mencetak...' : 'Cetak Thermal'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        printerState.connecting ||
                        (!printerState.supported.bluetooth &&
                          !printerState.supported.usb &&
                          !printerState.supported.serial)
                      }
                      onClick={async () => {
                        const target =
                          receiptPrefs.preferredTransport === 'usb' && printerState.supported.usb
                            ? 'usb'
                            : receiptPrefs.preferredTransport === 'serial' &&
                                printerState.supported.serial
                              ? 'serial'
                              : printerState.supported.bluetooth
                                ? 'bluetooth'
                                : printerState.supported.usb
                                  ? 'usb'
                                  : 'serial';
                        const ok = await connectThermalPrinter(target);
                        if (ok) {
                          await printReceiptThermal(activeReceipt, receiptPrefs);
                        }
                      }}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-cyan-800 disabled:opacity-50 sm:py-2"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>
                        {printerState.connecting ? 'Menghubungkan...' : 'Hubungkan & Cetak'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </AnimatedDataSheet>

      {receipt && (
        <PrintPortal pageCss={pageCss}>
          <ThermalReceiptSheet
            receipt={receipt}
            profile={profile}
            prefs={receiptPrefs}
            cashierName={cashierName}
            forPrint
          />
        </PrintPortal>
      )}
    </>
  );
};
