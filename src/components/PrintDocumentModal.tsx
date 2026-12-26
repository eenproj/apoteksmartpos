import React from 'react';
import {Printer, X} from 'lucide-react';
import {formatDateID, formatRupiah, sanitizeImageSrc} from '../services/security';
import type {PurchaseOrderPrintData, PurchaseReturnPrintData} from '../types/apotek';
import {PrintPortal} from './PrintPortal';

export const PrintDocumentModal: React.FC<{
  poData?: PurchaseOrderPrintData | null;
  returnData?: PurchaseReturnPrintData | null;
  onClose: () => void;
}> = ({poData, returnData, onClose}) => {
  if (!poData && !returnData) return null;

  const isPo = Boolean(poData);
  const title = isPo
    ? `Surat Pesanan Obat — ${poData?.NoPesanan}`
    : `Blanko Retur Pembelian — ${returnData?.NoRetur}`;

  const poLogo = poData?.Config?.logoData ? sanitizeImageSrc(poData.Config.logoData) : '';
  const retLogo = returnData?.profile?.logoData
    ? sanitizeImageSrc(returnData.profile.logoData)
    : '';

  const renderDocumentContent = (forPrint: boolean) => (
    <>
      {poData && (
        <div
          className={
            forPrint
              ? 'mx-auto w-full bg-white p-0 text-slate-900'
              : 'mx-auto max-w-[760px] rounded-xl border border-slate-300 bg-white p-6 text-slate-900 shadow-xs sm:p-8'
          }
        >
              {poLogo && (
                <div className="mb-4 flex justify-center">
                  <img
                    src={poLogo}
                    alt="Logo Apotek"
                    width={220}
                    height={56}
                    className="max-h-14 max-w-[220px] object-contain"
                  />
                </div>
              )}

              <h2 className="text-center text-lg font-extrabold tracking-wide uppercase">
                SURAT PESANAN OBAT
              </h2>
              <p className="mt-1 text-center font-mono text-xs font-semibold text-slate-700">
                Nomor: {poData.NoPesanan}
              </p>

              <div className="mt-5 space-y-1 text-xs leading-relaxed">
                <p>Yang bertanda tangan di bawah ini:</p>
                <div className="grid grid-cols-[140px_1fr] gap-y-0.5 pl-2">
                  <span className="text-slate-600">Nama</span>
                  <span className="font-semibold">: {poData.Config?.apotekerNama || '-'}</span>
                  <span className="text-slate-600">Jabatan</span>
                  <span>: Apoteker Penanggung Jawab Apotek</span>
                </div>
              </div>

              <div className="mt-4 space-y-1 text-xs leading-relaxed">
                <p>Mengajukan pesanan obat kepada:</p>
                <div className="grid grid-cols-[140px_1fr] gap-y-0.5 pl-2">
                  <span className="text-slate-600">Nama Supplier / PBF</span>
                  <span className="font-semibold">: {poData.Supplier?.Nama || '-'}</span>
                  <span className="text-slate-600">Alamat</span>
                  <span>: {poData.Supplier?.Alamat || '-'}</span>
                  <span className="text-slate-600">Telepon</span>
                  <span>: {poData.Supplier?.Telepon || '-'}</span>
                </div>
              </div>

              <p className="mt-4 text-xs">Dengan rincian obat yang dipesan adalah:</p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse border border-slate-800 text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="w-10 border border-slate-800 px-2 py-1.5 text-center font-bold">
                        No
                      </th>
                      <th className="border border-slate-800 px-2.5 py-1.5 text-left font-bold">
                        Nama Obat / Produk
                      </th>
                      <th className="w-24 border border-slate-800 px-2 py-1.5 text-center font-bold">
                        Satuan
                      </th>
                      <th className="w-20 border border-slate-800 px-2 py-1.5 text-center font-bold">
                        Jumlah
                      </th>
                      <th className="w-36 border border-slate-800 px-2.5 py-1.5 text-left font-bold">
                        Keterangan
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(poData.Items || []).map((item, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-800 px-2 py-1.5 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-800 px-2.5 py-1.5 font-medium">
                          {item.NamaProduk}
                        </td>
                        <td className="border border-slate-800 px-2 py-1.5 text-center">
                          {item.Satuan || '-'}
                        </td>
                        <td className="border border-slate-800 px-2 py-1.5 text-center font-mono font-bold tabular-nums">
                          {item.Qty}
                        </td>
                        <td className="border border-slate-800 px-2.5 py-1.5">
                          {item.Keterangan || ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 space-y-1 text-xs leading-relaxed">
                <p>Obat farmasi tersebut akan dipergunakan untuk:</p>
                <div className="grid grid-cols-[140px_1fr] gap-y-0.5 pl-2">
                  <span className="text-slate-600">Nama Sarana</span>
                  <span className="font-semibold">
                    : {poData.Config?.namaSarana || '-'}
                  </span>
                  <span className="text-slate-600">Alamat Sarana</span>
                  <span>
                    :{' '}
                    {[
                      poData.Config?.alamatApotek,
                      poData.Config?.kelurahan,
                      poData.Config?.kecamatan,
                      poData.Config?.kabupaten,
                      poData.Config?.provinsi,
                    ]
                      .filter(Boolean)
                      .join(', ') || '-'}
                  </span>
                  <span className="text-slate-600">Nomor SIA</span>
                  <span className="font-mono">: {poData.Config?.nomorSIA || '-'}</span>
                </div>
              </div>

              <div className="mt-8 flex justify-end">
                <div className="min-w-[230px] text-center text-xs">
                  <p>
                    {poData.Config?.kotaSurat || 'Indonesia'}, {formatDateID(poData.Tanggal)}
                  </p>
                  <p className="mt-0.5">Apoteker Penanggung Jawab Apotek</p>
                  <div className="h-14" />
                  <p className="font-bold underline">{poData.Config?.apotekerNama || '-'}</p>
                  <p className="font-mono text-[11px] text-slate-600">
                    SIPA. {poData.Config?.nomorSIPA || '-'}
                  </p>
                </div>
              </div>
        </div>
      )}

      {returnData && (
        <div
          className={
            forPrint
              ? 'mx-auto w-full bg-white p-0 text-slate-900'
              : 'mx-auto max-w-[760px] rounded-xl border border-slate-300 bg-white p-6 text-slate-900 shadow-xs sm:p-8'
          }
        >
              <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3">
                <div>
                  <h2 className="text-lg font-extrabold tracking-wide uppercase">
                    RETUR PEMBELIAN
                  </h2>
                  <p className="text-xs text-slate-600">
                    {returnData.profile?.namaApotek || 'Apotek'}
                  </p>
                </div>
                {retLogo && (
                  <img
                    src={retLogo}
                    alt="Logo Apotek"
                    width={140}
                    height={56}
                    className="max-h-14 max-w-[140px] object-contain"
                  />
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="grid grid-cols-[110px_1fr]">
                    <span className="text-slate-600">Nomor Retur</span>
                    <span className="font-mono font-bold">: {returnData.NoRetur}</span>
                  </div>
                  <div className="grid grid-cols-[110px_1fr]">
                    <span className="text-slate-600">Tanggal</span>
                    <span className="font-mono">: {formatDateID(returnData.Tanggal)}</span>
                  </div>
                  <div className="grid grid-cols-[110px_1fr]">
                    <span className="text-slate-600">Kepada</span>
                    <span className="font-semibold">: {returnData.Supplier || '-'}</span>
                  </div>
                  <div className="grid grid-cols-[110px_1fr]">
                    <span className="text-slate-600">Up.</span>
                    <span>: {returnData.Kontak || returnData.Telepon || '-'}</span>
                  </div>
                  <div className="grid grid-cols-[110px_1fr]">
                    <span className="text-slate-600">Alamat</span>
                    <span>: {returnData.AlamatSupplier || '-'}</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="grid grid-cols-[115px_1fr]">
                    <span className="text-slate-600">Nomor Faktur</span>
                    <span className="font-mono font-semibold">: {returnData.NoFaktur || '-'}</span>
                  </div>
                  <div className="grid grid-cols-[115px_1fr]">
                    <span className="text-slate-600">Tanggal Faktur</span>
                    <span className="font-mono">: {formatDateID(returnData.TanggalFaktur)}</span>
                  </div>
                  <div className="grid grid-cols-[115px_1fr]">
                    <span className="text-slate-600">Term</span>
                    <span>: Cash / Tunai</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse border border-slate-700 text-xs">
                  <thead>
                    <tr className="bg-cyan-800 text-white">
                      <th className="border border-slate-700 px-2.5 py-1.5 text-left font-bold">
                        Produk
                      </th>
                      <th className="w-16 border border-slate-700 px-2 py-1.5 text-right font-bold">
                        Qty
                      </th>
                      <th className="w-24 border border-slate-700 px-2 py-1.5 text-left font-bold">
                        Satuan
                      </th>
                      <th className="w-28 border border-slate-700 px-2.5 py-1.5 text-right font-bold">
                        Harga @
                      </th>
                      <th className="w-28 border border-slate-700 px-2.5 py-1.5 text-right font-bold">
                        Sub Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(returnData.items || []).map((item, idx) => {
                      const rawItem = item as unknown as Record<string, unknown>;
                      const nama = String(rawItem.Produk || item.NamaProduk || '-');
                      const harga = Number(rawItem.Harga ?? item.HargaBeli ?? 0);
                      return (
                        <tr key={idx} className="even:bg-slate-50">
                          <td className="border border-slate-700 px-2.5 py-1.5">
                            <div className="font-medium">{nama}</div>
                            {item.NoBatch && (
                              <div className="font-mono text-[10px] text-slate-500">
                                Batch: {item.NoBatch}
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums">
                            {item.Qty}
                          </td>
                          <td className="border border-slate-700 px-2 py-1.5">
                            {item.Satuan || '-'}
                          </td>
                          <td className="border border-slate-700 px-2.5 py-1.5 text-right font-mono tabular-nums">
                            {formatRupiah(harga)}
                          </td>
                          <td className="border border-slate-700 px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                            {formatRupiah(item.Subtotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="space-y-2 text-xs sm:max-w-sm">
                  {returnData.Terbilang && (
                    <p>
                      <span className="font-bold">Terbilang:</span> {returnData.Terbilang}
                    </p>
                  )}
                  <p className="text-slate-700">
                    <span className="font-bold">Catatan:</span> Barang dikembalikan karena{' '}
                    {returnData.Alasan || '-'}
                  </p>
                </div>

                <div className="w-full space-y-1 border border-slate-300 p-3 text-xs tabular-nums sm:w-64">
                  <div className="flex justify-between">
                    <span>Total</span>
                    <span className="font-mono font-bold">{formatRupiah(returnData.total)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Pajak ({returnData.taxPercent ?? 0}%)</span>
                    <span className="font-mono font-bold">
                      {formatRupiah(returnData.totalPajak)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t-2 border-slate-800 pt-1.5 font-extrabold">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatRupiah(returnData.grandTotal)}</span>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex justify-end">
                <div className="min-w-[220px] text-center text-xs">
                  <p className="font-bold">{returnData.profile?.namaApotek || 'Apotek'}</p>
                  <div className="h-14" />
                  <p className="font-bold underline">
                    {returnData.profile?.apotekerNama || '-'}
                  </p>
                  <p className="text-slate-600">Penanggung Jawab Apotek</p>
                </div>
              </div>
        </div>
      )}
    </>
  );

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau cetak"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-y-auto bg-slate-100 p-4 sm:p-6 dark:bg-slate-950">
            {renderDocumentContent(false)}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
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
              <span>Cetak Dokumen</span>
            </button>
          </div>
        </div>
      </div>

      <PrintPortal pageCss="@page { size: A4 portrait; margin: 12mm; }">
        {renderDocumentContent(true)}
      </PrintPortal>
    </>
  );
};
