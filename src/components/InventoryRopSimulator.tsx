import React, {useMemo, useState} from 'react';
import {RotateCcw} from 'lucide-react';
import {formatNumberID} from '../services/security';
import type {InventoryControlItem} from '../types/apotek';

type AbcClass = 'A' | 'B' | 'C';

interface SimulatorState {
  kelasABC: AbcClass;
  avgDailyUsage: number;
  leadTimeDays: number;
  safetyDays: number;
  orderCycleDays: number;
  totalStock: number;
  nonUsableStock: number;
  unitLabel: string;
}

const DEFAULT_SAFETY_DAYS: Record<AbcClass, number> = {
  A: 7,
  B: 5,
  C: 3,
};

interface PresetItem {
  id: string;
  label: string;
  state: SimulatorState;
}

const PRESETS: PresetItem[] = [
  {
    id: 'case-a',
    label: 'Contoh Kelas A',
    state: {
      kelasABC: 'A',
      avgDailyUsage: 10,
      leadTimeDays: 3,
      safetyDays: 7,
      orderCycleDays: 14,
      totalStock: 110,
      nonUsableStock: 30,
      unitLabel: 'strip',
    },
  },
  {
    id: 'critical',
    label: 'Stok Kritis',
    state: {
      kelasABC: 'A',
      avgDailyUsage: 8,
      leadTimeDays: 4,
      safetyDays: 7,
      orderCycleDays: 14,
      totalStock: 30,
      nonUsableStock: 5,
      unitLabel: 'strip',
    },
  },
  {
    id: 'class-c',
    label: 'Kelas C (Slow)',
    state: {
      kelasABC: 'C',
      avgDailyUsage: 1,
      leadTimeDays: 3,
      safetyDays: 3,
      orderCycleDays: 14,
      totalStock: 16,
      nonUsableStock: 0,
      unitLabel: 'botol',
    },
  },
  {
    id: 'overstock',
    label: 'Overstock',
    state: {
      kelasABC: 'B',
      avgDailyUsage: 4,
      leadTimeDays: 3,
      safetyDays: 5,
      orderCycleDays: 14,
      totalStock: 120,
      nonUsableStock: 0,
      unitLabel: 'strip',
    },
  },
];

interface InventoryRopSimulatorProps {
  products?: InventoryControlItem[];
  defaultCycleDays?: number;
  defaultLeadTimeDays?: number;
  safetyDaysByClass?: {A: number; B: number; C: number};
  title?: string;
  subtitle?: string;
}

export const InventoryRopSimulator: React.FC<InventoryRopSimulatorProps> = ({
  products,
  defaultCycleDays = 14,
  defaultLeadTimeDays = 3,
  safetyDaysByClass = DEFAULT_SAFETY_DAYS,
  title = 'Simulasi Interaktif Hitung ROP & Safety Stock',
  subtitle = 'Ubah angka pemakaian harian, waktu kirim PBF, hari pengaman, atau stok fisik untuk melihat hasil perhitungan secara instan.',
}) => {
  const [sim, setSim] = useState<SimulatorState>(() => ({
    ...PRESETS[0].state,
    leadTimeDays: defaultLeadTimeDays,
    orderCycleDays: defaultCycleDays,
    safetyDays: safetyDaysByClass.A,
  }));
  const [selectedProductId, setSelectedProductId] = useState('');

  const handleSelectClass = (kelas: AbcClass) => {
    setSim((prev) => ({
      ...prev,
      kelasABC: kelas,
      safetyDays: safetyDaysByClass[kelas] ?? DEFAULT_SAFETY_DAYS[kelas],
    }));
  };

  const handleSelectProduct = (pid: string) => {
    setSelectedProductId(pid);
    if (!pid || !products) return;
    const found = products.find((p) => p.ProdukID === pid);
    if (!found) return;
    const kelas = (found.kelasABC === 'A' || found.kelasABC === 'B' || found.kelasABC === 'C'
      ? found.kelasABC
      : 'C') as AbcClass;
    setSim({
      kelasABC: kelas,
      avgDailyUsage: Number(found.avgDailyUsage || 0),
      leadTimeDays: Math.max(1, Number(found.LeadTimeHari || defaultLeadTimeDays)),
      safetyDays: safetyDaysByClass[kelas] ?? DEFAULT_SAFETY_DAYS[kelas],
      orderCycleDays: defaultCycleDays,
      totalStock: Math.max(0, Number(found.totalStok || 0)),
      nonUsableStock: Math.max(0, Number(found.expiredQty || 0) + Number(found.nearExpiryQty || 0)),
      unitLabel: found.Satuan || 'unit',
    });
  };

  const handleReset = () => {
    setSelectedProductId('');
    setSim({
      ...PRESETS[0].state,
      leadTimeDays: defaultLeadTimeDays,
      orderCycleDays: defaultCycleDays,
      safetyDays: safetyDaysByClass.A,
    });
  };

  const calc = useMemo(() => {
    const usage = Math.max(0, Number(sim.avgDailyUsage) || 0);
    const lead = Math.max(1, Math.round(Number(sim.leadTimeDays) || 1));
    const sDays = Math.max(0, Math.round(Number(sim.safetyDays) || 0));
    const cycle = Math.max(1, Math.round(Number(sim.orderCycleDays) || 1));
    const total = Math.max(0, Number(sim.totalStock) || 0);
    const nonUsable = Math.max(0, Math.min(total, Number(sim.nonUsableStock) || 0));

    const effectiveStock = Math.max(0, total - nonUsable);
    const leadDemand = usage > 0 ? Math.ceil(usage * lead) : 0;
    const safetyStock = usage > 0 ? Math.ceil(usage * sDays) : 0;
    const rop = usage > 0 ? leadDemand + safetyStock : 0;
    const maxStock = usage > 0 ? Math.max(rop, Math.ceil(rop + usage * cycle)) : 0;

    let status: 'KRITIS' | 'PERLU_ORDER' | 'OVERSTOCK' | 'AMAN' = 'AMAN';
    if (effectiveStock <= 0 || (rop > 0 && effectiveStock <= safetyStock)) {
      status = 'KRITIS';
    } else if (effectiveStock <= rop) {
      status = 'PERLU_ORDER';
    } else if (maxStock > 0 && effectiveStock > maxStock) {
      status = 'OVERSTOCK';
    }

    const suggestedOrderQty =
      status === 'KRITIS' || status === 'PERLU_ORDER'
        ? Math.max(0, Math.ceil(maxStock - effectiveStock))
        : 0;
    const daysOfCover = usage > 0 ? Math.round((effectiveStock / usage) * 10) / 10 : null;

    const scaleMax = Math.max(1, maxStock, effectiveStock, rop, 10);
    const safetyPct = Math.min(100, (safetyStock / scaleMax) * 100);
    const ropPct = Math.min(100, (rop / scaleMax) * 100);
    const maxPct = Math.min(100, (maxStock / scaleMax) * 100);
    const stockPct = Math.min(100, (effectiveStock / scaleMax) * 100);

    return {
      usage,
      lead,
      sDays,
      cycle,
      total,
      nonUsable,
      effectiveStock,
      leadDemand,
      safetyStock,
      rop,
      maxStock,
      status,
      suggestedOrderQty,
      daysOfCover,
      safetyPct,
      ropPct,
      maxPct,
      stockPct,
    };
  }, [sim]);

  const statusMeta =
    calc.status === 'KRITIS'
      ? {
          label: 'Kritis',
          tone: 'text-rose-600 dark:text-rose-400',
          bar: 'bg-rose-600 dark:bg-rose-500',
          advice: `Stok efektif (${formatNumberID(calc.effectiveStock)} ${sim.unitLabel}) sudah menyentuh atau berada di bawah Safety Stock (${formatNumberID(calc.safetyStock)} ${sim.unitLabel}). Segera lakukan pemesanan +${formatNumberID(calc.suggestedOrderQty)} ${sim.unitLabel} hari ini agar tidak kehabisan obat.`,
        }
      : calc.status === 'PERLU_ORDER'
        ? {
            label: 'Perlu Order',
            tone: 'text-amber-600 dark:text-amber-400',
            bar: 'bg-amber-500 dark:bg-amber-400',
            advice: `Stok efektif (${formatNumberID(calc.effectiveStock)} ${sim.unitLabel}) telah melewati titik ROP (${formatNumberID(calc.rop)} ${sim.unitLabel}). Disarankan membuat rencana pembelian +${formatNumberID(calc.suggestedOrderQty)} ${sim.unitLabel} untuk mengisi kembali hingga Max Stok (${formatNumberID(calc.maxStock)} ${sim.unitLabel}).`,
          }
        : calc.status === 'OVERSTOCK'
          ? {
              label: 'Overstock',
              tone: 'text-indigo-600 dark:text-indigo-400',
              bar: 'bg-indigo-600 dark:bg-indigo-400',
              advice: `Stok efektif (${formatNumberID(calc.effectiveStock)} ${sim.unitLabel}) melebihi batas Max Stok (${formatNumberID(calc.maxStock)} ${sim.unitLabel}). Tunda pembelian baru dahulu dan prioritaskan penjualan batch FEFO terdekat kedaluwarsa.`,
            }
          : {
              label: 'Aman',
              tone: 'text-emerald-600 dark:text-emerald-400',
              bar: 'bg-emerald-600 dark:bg-emerald-500',
              advice:
                calc.usage > 0
                  ? `Stok efektif (${formatNumberID(calc.effectiveStock)} ${sim.unitLabel}) berada pada posisi sehat di atas ROP (${formatNumberID(calc.rop)} ${sim.unitLabel}) dan cukup untuk sekitar ${calc.daysOfCover} hari ke depan.`
                  : 'Pemakaian harian bernilai 0 sehingga belum ada pemicu order otomatis. Masukkan rata-rata pemakaian harian untuk melihat estimasi Safety Stock dan ROP.',
            };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-800/40">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h4>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSelectedProductId('');
                setSim(preset.state);
              }}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition-colors hover:border-cyan-600 hover:text-cyan-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-cyan-500 dark:hover:text-cyan-300"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Optional product picker when used inside Persediaan */}
      {products && products.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Muat Cepat dari Produk Nyata:
          </label>
          <select
            value={selectedProductId}
            onChange={(e) => handleSelectProduct(e.target.value)}
            className="min-w-[240px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 sm:max-w-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">-- Pilih produk untuk diisi ke kalkulator --</option>
            {products.slice(0, 150).map((p) => (
              <option key={p.ProdukID} value={p.ProdukID}>
                {p.NamaProduk} (Kelas {p.kelasABC} · Pakai {p.avgDailyUsage}/hr · Stok {p.totalStok})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Inputs */}
      <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-700">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Kelas Pareto ABC
          </label>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            {(['A', 'B', 'C'] as AbcClass[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => handleSelectClass(k)}
                className={`rounded-lg py-1 text-xs font-bold whitespace-nowrap transition-colors ${
                  sim.kelasABC === k
                    ? 'bg-cyan-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Kelas {k}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>Pemakaian / Hari</span>
            <span className="font-mono text-slate-400">{sim.unitLabel}</span>
          </label>
          <input
            type="number"
            min={0}
            step={0.5}
            value={sim.avgDailyUsage}
            onChange={(e) =>
              setSim((prev) => ({
                ...prev,
                avgDailyUsage: Math.max(0, Number(e.target.value) || 0),
              }))
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Lead Time PBF (Hari)
          </label>
          <input
            type="number"
            min={1}
            max={60}
            value={sim.leadTimeDays}
            onChange={(e) =>
              setSim((prev) => ({
                ...prev,
                leadTimeDays: Math.max(1, Math.min(60, Number(e.target.value) || 1)),
              }))
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Safety Stock (Hari Pengaman)
          </label>
          <input
            type="number"
            min={0}
            max={30}
            value={sim.safetyDays}
            onChange={(e) =>
              setSim((prev) => ({
                ...prev,
                safetyDays: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
              }))
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Siklus Belanja Max (Hari)
          </label>
          <input
            type="number"
            min={1}
            max={90}
            value={sim.orderCycleDays}
            onChange={(e) =>
              setSim((prev) => ({
                ...prev,
                orderCycleDays: Math.max(1, Math.min(90, Number(e.target.value) || 1)),
              }))
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Total Stok Fisik di Rak
          </label>
          <input
            type="number"
            min={0}
            value={sim.totalStock}
            onChange={(e) =>
              setSim((prev) => ({
                ...prev,
                totalStock: Math.max(0, Number(e.target.value) || 0),
              }))
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Stok ED / Dekat ED (FEFO)
          </label>
          <input
            type="number"
            min={0}
            max={sim.totalStock}
            value={sim.nonUsableStock}
            onChange={(e) =>
              setSim((prev) => ({
                ...prev,
                nonUsableStock: Math.max(0, Math.min(prev.totalStock, Number(e.target.value) || 0)),
              }))
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Satuan Tampilan
          </label>
          <input
            type="text"
            value={sim.unitLabel}
            onChange={(e) =>
              setSim((prev) => ({
                ...prev,
                unitLabel: e.target.value.slice(0, 16) || 'unit',
              }))
            }
            placeholder="strip / tablet / botol"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Live Output Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 lg:grid-cols-4 dark:border-slate-700">
        <div>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Safety Stock (Kelas {sim.kelasABC})
          </div>
          <div className="mt-1 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {formatNumberID(calc.safetyStock)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {sim.unitLabel}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {calc.usage} &times; {calc.sDays} hari
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            ROP / Titik Pesan Ulang
          </div>
          <div className="mt-1 font-mono text-lg font-extrabold text-cyan-700 tabular-nums dark:text-cyan-400">
            {formatNumberID(calc.rop)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {sim.unitLabel}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            ({calc.usage} &times; {calc.lead}h LT) + {formatNumberID(calc.safetyStock)}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Max Stok (Siklus {calc.cycle}h)
          </div>
          <div className="mt-1 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {formatNumberID(calc.maxStock)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {sim.unitLabel}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {formatNumberID(calc.rop)} + ({calc.usage} &times; {calc.cycle}h)
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Stok Efektif FEFO &amp; Saran Order
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2 font-mono tabular-nums">
            <span className={`text-lg font-extrabold ${statusMeta.tone}`}>{statusMeta.label}</span>
            {calc.suggestedOrderQty > 0 && (
              <span className="text-xs font-bold text-cyan-700 dark:text-cyan-400">
                +{formatNumberID(calc.suggestedOrderQty)} {sim.unitLabel}
              </span>
            )}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            Efektif {formatNumberID(calc.effectiveStock)} {sim.unitLabel}
            {calc.daysOfCover !== null ? ` · ±${calc.daysOfCover} hari` : ''}
          </div>
        </div>
      </div>

      {/* Visual Threshold Gauge */}
      <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
          <span>
            Posisi Stok Efektif:{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {formatNumberID(calc.effectiveStock)} {sim.unitLabel}
            </strong>
          </span>
          <span className="font-mono">
            Safety {formatNumberID(calc.safetyStock)} · ROP {formatNumberID(calc.rop)} · Max{' '}
            {formatNumberID(calc.maxStock)}
          </span>
        </div>
        <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div
            style={{width: `${calc.stockPct}%`}}
            className={`h-full rounded-full transition-all duration-200 ${statusMeta.bar}`}
          />
          {calc.rop > 0 && (
            <>
              <div
                style={{left: `${calc.safetyPct}%`}}
                title={`Safety Stock: ${calc.safetyStock}`}
                className="absolute inset-y-0 w-0.5 bg-slate-700/70 dark:bg-white/70"
              />
              <div
                style={{left: `${calc.ropPct}%`}}
                title={`ROP: ${calc.rop}`}
                className="absolute inset-y-0 w-0.5 bg-cyan-900 dark:bg-cyan-300"
              />
              {calc.maxPct < 99.5 && (
                <div
                  style={{left: `${calc.maxPct}%`}}
                  title={`Max Stok: ${calc.maxStock}`}
                  className="absolute inset-y-0 w-0.5 bg-indigo-700 dark:bg-indigo-300"
                />
              )}
            </>
          )}
        </div>
        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <strong className={statusMeta.tone}>Kesimpulan Simulasi:</strong> {statusMeta.advice}
        </p>
      </div>
    </div>
  );
};
