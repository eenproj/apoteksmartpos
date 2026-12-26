import {describe, expect, it} from 'vitest';
import {
  allocateFefoBatchMargins,
  calculateBatchMargin,
  calculateCartTotals,
  calculateCashChange,
  calculatePrescriptionDiscount,
} from '../src/services/kasirCalculations';
import {
  buildFefoBatchMap,
  deductFefoBatchesLocally,
} from '../src/services/kasirSearchIndex';
import type {StockBatch} from '../src/types/apotek';

describe('Kalkulasi Transaksi Kasir', () => {
  it('menghitung subtotal barang, biaya racik, diskon persen, pajak, dan total akhir dengan tepat', () => {
    const res = calculateCartTotals(
      [
        {Qty: 2, HargaJual: 15000},
        {Qty: 1, HargaJual: 25000, biayaRacik: 5000},
      ],
      10,
      11,
    );

    expect(res.barangSubtotal).toBe(55000);
    expect(res.biayaRacikTotal).toBe(5000);
    expect(res.subtotal).toBe(60000);
    expect(res.discount).toBe(6000);
    expect(res.afterDiscount).toBe(54000);
    expect(res.tax).toBe(5940);
    expect(res.total).toBe(59940);
  });

  it('menangani keranjang kosong dan membatasi diskon/pajak ekstrem ke rentang 0-100%', () => {
    const empty = calculateCartTotals([], 15, 11);
    expect(empty.subtotal).toBe(0);
    expect(empty.total).toBe(0);

    const clampedHigh = calculateCartTotals([{Qty: 1, HargaJual: 10000}], 150, 200);
    expect(clampedHigh.discountPercentApplied).toBe(100);
    expect(clampedHigh.discount).toBe(10000);
    expect(clampedHigh.afterDiscount).toBe(0);
    expect(clampedHigh.tax).toBe(0);
    expect(clampedHigh.total).toBe(0);

    const clampedLow = calculateCartTotals([{Qty: 2, HargaJual: 10000}], -20, -5);
    expect(clampedLow.discount).toBe(0);
    expect(clampedLow.tax).toBe(0);
    expect(clampedLow.total).toBe(20000);
  });

  it('menghitung kembalian dan kekurangan pembayaran tunai dengan akurat', () => {
    const paid = calculateCashChange(47500, 50000);
    expect(paid.isSufficient).toBe(true);
    expect(paid.change).toBe(2500);
    expect(paid.shortfall).toBe(0);

    const exact = calculateCashChange(47500, 47500);
    expect(exact.isSufficient).toBe(true);
    expect(exact.change).toBe(0);

    const under = calculateCashChange(47500, 40000);
    expect(under.isSufficient).toBe(false);
    expect(under.change).toBe(0);
    expect(under.shortfall).toBe(7500);
  });
});

describe('Kalkulasi Diskon Resep', () => {
  const samplePrescriptionCart = [
    {Qty: 2, HargaJual: 20000, biayaRacik: 5000, JenisObat: 'Keras'},
    {Qty: 1, HargaJual: 10000, biayaRacik: 0, JenisObat: 'Bebas'},
  ];

  it('tidak memberikan diskon resep bila jenis transaksi Tanpa Resep', () => {
    const res = calculatePrescriptionDiscount(samplePrescriptionCart, {
      jenisTransaksi: 'Tanpa Resep',
      discountPercent: 15,
    });

    expect(res.isPrescription).toBe(false);
    expect(res.hasObatKeras).toBe(true);
    expect(res.discountAmount).toBe(0);
    expect(res.cappedByLimit).toBe(false);
  });

  it('mengecualikan biaya racik secara default dan menyertakannya saat diaktifkan', () => {
    const excludeRacik = calculatePrescriptionDiscount(samplePrescriptionCart, {
      jenisTransaksi: 'Resep',
      discountPercent: 10,
      includeBiayaRacik: false,
    });
    expect(excludeRacik.eligibleBase).toBe(50000);
    expect(excludeRacik.discountAmount).toBe(5000);

    const includeRacik = calculatePrescriptionDiscount(samplePrescriptionCart, {
      jenisTransaksi: 'Resep',
      discountPercent: 10,
      includeBiayaRacik: true,
    });
    expect(includeRacik.eligibleBase).toBe(55000);
    expect(includeRacik.discountAmount).toBe(5500);
  });

  it('membatasi nominal diskon resep dengan maxDiscountAmount dan mencegah diskon melebihi subtotal', () => {
    const capped = calculatePrescriptionDiscount(samplePrescriptionCart, {
      jenisTransaksi: 'Resep',
      discountPercent: 50,
      maxDiscountAmount: 12000,
    });
    expect(capped.rawDiscount).toBe(25000);
    expect(capped.discountAmount).toBe(12000);
    expect(capped.cappedByLimit).toBe(true);

    const overflow = calculatePrescriptionDiscount([{Qty: 1, HargaJual: 8000}], {
      jenisTransaksi: 'Resep',
      discountPercent: 140,
    });
    expect(overflow.discountPercentApplied).toBe(100);
    expect(overflow.discountAmount).toBe(8000);
  });
});

describe('Perhitungan Margin Batch FEFO', () => {
  const sampleBatches: StockBatch[] = [
    {
      ID: '1',
      ProdukID: 'P1',
      KodeProduk: 'OBT-01',
      NamaProduk: 'Amoxicillin 500mg',
      NoBatch: 'B-EXP',
      Expired: '2026-11-01',
      Qty: 10,
      HargaBeli: 5000,
      StatusStok: 'KADALUARSA',
    },
    {
      ID: '2',
      ProdukID: 'P1',
      KodeProduk: 'OBT-01',
      NamaProduk: 'Amoxicillin 500mg',
      NoBatch: 'B-2027-B',
      Expired: '2027-06-15',
      Qty: 8,
      HargaBeli: 7500,
      StatusStok: 'AMAN',
    },
    {
      ID: '3',
      ProdukID: 'P1',
      KodeProduk: 'OBT-01',
      NamaProduk: 'Amoxicillin 500mg',
      NoBatch: 'B-2027-A',
      Expired: '2027-02-01',
      Qty: 5,
      HargaBeli: 6000,
      StatusStok: 'MENDEKATI_ED',
    },
  ];

  it('menghitung margin per unit, margin kotor %, dan markup % termasuk deteksi rugi', () => {
    const profit = calculateBatchMargin(8000, 10000, 3);
    expect(profit.cogs).toBe(24000);
    expect(profit.revenue).toBe(30000);
    expect(profit.marginPerUnit).toBe(2000);
    expect(profit.marginTotal).toBe(6000);
    expect(profit.marginPercent).toBe(20);
    expect(profit.markupPercent).toBe(25);
    expect(profit.isLoss).toBe(false);

    const loss = calculateBatchMargin(12000, 10000, 2);
    expect(loss.marginTotal).toBe(-4000);
    expect(loss.isLoss).toBe(true);
  });

  it('mengalokasikan batch secara FEFO, melewati batch kedaluwarsa, dan menghitung HPP tertimbang', () => {
    const result = allocateFefoBatchMargins(sampleBatches, 9, 10000, '2026-12-26');

    expect(result.skippedExpiredQty).toBe(10);
    expect(result.allocatedQty).toBe(9);
    expect(result.shortfallQty).toBe(0);
    expect(result.allocations).toHaveLength(2);
    // Batch paling dekat kadaluarsa (B-2027-A) dipakai lebih dulu
    expect(result.allocations[0].noBatch).toBe('B-2027-A');
    expect(result.allocations[0].qty).toBe(5);
    expect(result.allocations[0].cogs).toBe(30000);
    // Sisanya (4 unit) diambil dari B-2027-B
    expect(result.allocations[1].noBatch).toBe('B-2027-B');
    expect(result.allocations[1].qty).toBe(4);
    expect(result.allocations[1].cogs).toBe(30000);
    // Agregat: HPP = 60.000, omzet = 90.000, margin = 30.000 (33.33%)
    expect(result.totalCogs).toBe(60000);
    expect(result.totalRevenue).toBe(90000);
    expect(result.totalMarginRp).toBe(30000);
    expect(result.totalMarginPercent).toBeCloseTo(33.33, 2);
    expect(result.weightedAvgCost).toBeCloseTo(6666.67, 2);
    expect(result.isLoss).toBe(false);
  });

  it('mendeteksi kekurangan stok dan kerugian jika harga jual lebih rendah dari HPP batch', () => {
    const result = allocateFefoBatchMargins(sampleBatches, 20, 6200, '2026-12-26');

    expect(result.allocatedQty).toBe(13);
    expect(result.shortfallQty).toBe(7);
    // HPP = 5*6000 + 8*7500 = 90.000, Omzet = 13*6200 = 80.600
    expect(result.totalCogs).toBe(90000);
    expect(result.totalRevenue).toBe(80600);
    expect(result.totalMarginRp).toBe(-9400);
    expect(result.isLoss).toBe(true);
  });

  it('selaras dengan pemetaan dan pengurangan stok FEFO di kasirSearchIndex', () => {
    const fefoMap = buildFefoBatchMap(sampleBatches, '2026-12-26');
    const initialMeta = fefoMap.get('P1');
    expect(initialMeta?.usableQty).toBe(13);
    expect(initialMeta?.expiredQty).toBe(10);
    expect(initialMeta?.nextBatch?.NoBatch).toBe('B-2027-A');

    const deducted = deductFefoBatchesLocally(
      fefoMap,
      [{ProdukID: 'P1', delta: -6}],
      '2026-12-26',
    );
    const afterMeta = deducted.get('P1');
    expect(afterMeta?.usableQty).toBe(7);
    expect(afterMeta?.nextBatch?.NoBatch).toBe('B-2027-B');
  });
});
