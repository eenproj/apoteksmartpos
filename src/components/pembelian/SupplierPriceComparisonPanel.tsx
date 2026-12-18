import React from 'react';
import {Check, RefreshCw} from 'lucide-react';
import {formatDateID, formatRupiah} from '../../services/security';
import type {Product} from '../../types/apotek';

export interface SupplierLastPriceOption {
  key: string;
  masterSupplierId: string;
  supplierCode: string;
  supplierName: string;
  contactInfo: string;
  isActive: boolean;
  lastPrice: number;
  minPrice: number;
  maxPrice: number;
  lastDate: string;
  lastDateKey: string;
  lastNoFaktur: string;
  lastQty: number;
  satuan: string;
  txCount: number;
  isBestPrice: boolean;
}

interface SupplierPriceComparisonPanelProps {
  product: Product;
  planSupplierId: string;
  options: SupplierLastPriceOption[];
  loading: boolean;
  loaded: boolean;
  error: string;
  onReload: () => void;
  onSelectSupplier: (opt: SupplierLastPriceOption) => void;
}

export const SupplierPriceComparisonPanel: React.FC<SupplierPriceComparisonPanelProps> = ({
  product,
  planSupplierId,
  options,
  loading,
  loaded,
  error,
  onReload,
  onSelectSupplier,
}) => {
  return (
    <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
            Informasi Supplier &amp; Harga Beli Terakhir · {product.NamaProduk}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            Harga Beli Master: {formatRupiah(product.HargaBeli || 0)}
            {' · '}
            {options.length > 0
              ? `${options.length} supplier memiliki riwayat pembelian (diurutkan dari harga terendah)`
              : 'Belum ada riwayat pembelian tercatat'}
          </p>
        </div>
        <button
          type="button"
          onClick={onReload}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang Harga</span>
        </button>
      </div>

      {loading && !loaded ? (
        <div className="mt-3 space-y-2">
          <div className="h-9 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-9 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
        </div>
      ) : error ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-rose-200 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:text-rose-400">
          <span>{error}</span>
          <button
            type="button"
            onClick={onReload}
            className="font-semibold underline underline-offset-2"
          >
            Coba Lagi
          </button>
        </div>
      ) : options.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Produk ini belum memiliki riwayat faktur pembelian. Pilih supplier secara manual di atas
          dengan acuan Harga Beli Master sebesar{' '}
          <span className="font-mono font-semibold text-slate-700 tabular-nums dark:text-slate-200">
            {formatRupiah(product.HargaBeli || 0)}
          </span>
          .
        </p>
      ) : (
        <>
          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Supplier</th>
                  <th className="py-2 pr-3 text-right font-semibold">Harga Beli Terakhir</th>
                  <th className="py-2 pr-3 font-semibold">Pembelian Terakhir</th>
                  <th className="py-2 pr-3 text-right font-semibold">Rentang Harga</th>
                  <th className="py-2 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {options.map((opt) => {
                  const isSelected =
                    Boolean(opt.masterSupplierId) && planSupplierId === opt.masterSupplierId;
                  const canSelect = Boolean(opt.masterSupplierId) && opt.isActive;
                  return (
                    <tr
                      key={opt.key}
                      className={
                        isSelected
                          ? 'bg-cyan-50/70 dark:bg-cyan-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {opt.supplierName}
                          </span>
                          {opt.isBestPrice && (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              · Harga Terendah
                            </span>
                          )}
                          {!opt.isActive && (
                            <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                              · Nonaktif
                            </span>
                          )}
                        </div>
                        {(opt.supplierCode || opt.contactInfo) && (
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {[opt.supplierCode, opt.contactInfo].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-mono font-bold tabular-nums ${
                          opt.isBestPrice
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatRupiah(opt.lastPrice)}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 tabular-nums dark:text-slate-300">
                        {opt.lastDate ? formatDateID(opt.lastDate) : '-'}
                        {' · '}
                        <span className="font-mono">{opt.lastNoFaktur}</span>
                        {' · '}
                        <span>
                          {opt.lastQty} {opt.satuan}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {opt.txCount > 1 && opt.minPrice !== opt.maxPrice
                          ? `${formatRupiah(opt.minPrice)} – ${formatRupiah(opt.maxPrice)} (${opt.txCount}x)`
                          : `${opt.txCount}x transaksi`}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={!canSelect}
                          onClick={() => onSelectSupplier(opt)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                            isSelected
                              ? 'bg-cyan-700 text-white'
                              : canSelect
                                ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                : 'cursor-not-allowed border border-slate-200 text-slate-400 dark:border-slate-800 dark:text-slate-600'
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3" />}
                          <span>
                            {isSelected ? 'Terpilih' : canSelect ? 'Pilih Supplier' : 'Tidak Aktif'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-3 divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {options.map((opt) => {
              const isSelected =
                Boolean(opt.masterSupplierId) && planSupplierId === opt.masterSupplierId;
              const canSelect = Boolean(opt.masterSupplierId) && opt.isActive;
              return (
                <div
                  key={opt.key}
                  className={`flex items-center justify-between gap-3 py-3 ${
                    isSelected ? 'bg-cyan-50/60 px-2 dark:bg-cyan-950/30' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {opt.supplierName}
                      </span>
                      {opt.isBestPrice && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          · Harga Terendah
                        </span>
                      )}
                      {!opt.isActive && (
                        <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          · Nonaktif
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
                        opt.isBestPrice
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatRupiah(opt.lastPrice)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {opt.lastDate ? formatDateID(opt.lastDate) : '-'}
                      {' · '}
                      <span className="font-mono">{opt.lastNoFaktur}</span>
                      {' · '}
                      {opt.txCount}x beli
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canSelect}
                    onClick={() => onSelectSupplier(opt)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-cyan-700 text-white'
                        : canSelect
                          ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          : 'cursor-not-allowed border border-slate-200 text-slate-400 dark:border-slate-800 dark:text-slate-600'
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                    <span>{isSelected ? 'Terpilih' : canSelect ? 'Pilih' : 'Nonaktif'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
