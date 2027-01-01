import {describe, expect, it} from 'vitest';
import {
  buildLocationPayload,
  buildLocationRealtimeSummary,
  classifyBatchExpiry,
  formatLocationCode,
  matchRackFromCode,
  parseLocationScanPayload,
} from '../src/services/locationQr';
import type {MasterItem, Product, StockBatch} from '../src/types/apotek';

describe('locationQr service', () => {
  const sampleRacks: MasterItem[] = [
    {ID: '1', Nama: 'Rak A 02', Status: 'AKTIF'},
    {ID: '2', Nama: 'Etalase Depan 1', Status: 'AKTIF'},
    {ID: '3', Nama: 'Gudang Belakang #3', Status: 'NONAKTIF'},
  ];

  it('memformat kode lokasi rak dengan konsisten', () => {
    expect(formatLocationCode('Rak A 02', '1')).toBe('RAK-A-02');
    expect(formatLocationCode('Etalase Depan #1', '2')).toBe('ETALASE-DEPAN-1');
    expect(formatLocationCode('   ', '9')).toBe('RAK-9');
  });

  it('membangun payload QR untuk format LOC maupun URL aplikasi', () => {
    expect(buildLocationPayload(sampleRacks[0], 'code')).toBe('LOC:RAK-A-02');
    expect(
      buildLocationPayload(sampleRacks[0], 'url', 'https://apotek.example.com/'),
    ).toBe('https://apotek.example.com/?page=rak&loc=RAK-A-02');
  });

  it('mem-parsing berbagai format hasil pindai QR Code lokasi', () => {
    expect(parseLocationScanPayload('LOC:RAK-A-02')).toBe('RAK-A-02');
    expect(parseLocationScanPayload('loc: etalase depan 1')).toBe('etalase depan 1');
    expect(
      parseLocationScanPayload('https://apotek.example.com/?page=rak&loc=RAK-A-02'),
    ).toBe('RAK-A-02');
    expect(
      parseLocationScanPayload('https://apotek.example.com/locations/ETALASE-DEPAN-1'),
    ).toBe('ETALASE-DEPAN-1');
    expect(parseLocationScanPayload('/locations/RAK-A-02')).toBe('RAK-A-02');
    expect(parseLocationScanPayload('RAK-A-02')).toBe('RAK-A-02');
    expect(parseLocationScanPayload('   ')).toBeNull();
  });

  it('mencocokkan kode hasil pindai ke item Master Rak', () => {
    expect(matchRackFromCode(sampleRacks, 'LOC:RAK-A-02')?.ID).toBe('1');
    expect(
      matchRackFromCode(sampleRacks, 'https://apotek.example.com/locations/ETALASE-DEPAN-1')?.ID,
    ).toBe('2');
    expect(matchRackFromCode(sampleRacks, 'RAK-3')?.ID).toBe('3');
    expect(matchRackFromCode(sampleRacks, 'Rak A 02')?.ID).toBe('1');
    expect(matchRackFromCode(sampleRacks, 'TIDAK-ADA')).toBeNull();
  });

  it('mengklasifikasikan status kedaluwarsa batch dengan tepat', () => {
    expect(classifyBatchExpiry('2026-12-01', '2026-12-31').status).toBe('expired');
    expect(classifyBatchExpiry('2027-02-15', '2026-12-31').status).toBe('near');
    expect(classifyBatchExpiry('2027-08-01', '2026-12-31').status).toBe('safe');
    expect(classifyBatchExpiry('', '2026-12-31').status).toBe('none');
  });

  it('menyusun ringkasan real-time SKU, stok, batch, dan ED untuk satu rak', () => {
    const products: Product[] = [
      {
        ID: 'p1',
        KodeProduk: 'OBT-001',
        Barcode: '8991001',
        NamaProduk: 'Paracetamol 500mg',
        RakID: '1',
        RakNama: 'Rak A 02',
        Satuan: 'Strip',
        HargaBeli: 2000,
        HargaJual: 3500,
        Stok: 50,
        StokMinimal: 10,
        Status: 'AKTIF',
      },
      {
        ID: 'p2',
        KodeProduk: 'OBT-002',
        NamaProduk: 'Vitamin C 500mg',
        RakID: '1',
        Satuan: 'Botol',
        HargaBeli: 10000,
        HargaJual: 15000,
        Stok: 12,
        StokMinimal: 3,
        Status: 'AKTIF',
      },
      {
        ID: 'p3',
        KodeProduk: 'OBT-003',
        NamaProduk: 'Amoxicillin',
        RakID: '2',
        Satuan: 'Strip',
        HargaBeli: 5000,
        HargaJual: 8000,
        Stok: 20,
        StokMinimal: 5,
        Status: 'AKTIF',
      },
    ];

    const batches: StockBatch[] = [
      {
        ID: 'b1',
        ProdukID: 'p1',
        KodeProduk: 'OBT-001',
        NamaProduk: 'Paracetamol 500mg',
        NoBatch: 'BATCH-A',
        Qty: 30,
        Expired: '2027-02-01',
        LokasiRak: 'Rak A 02',
        LokasiDetail: 'Baris 1',
        StatusStok: 'POSITIF',
      },
      {
        ID: 'b2',
        ProdukID: 'p1',
        KodeProduk: 'OBT-001',
        NamaProduk: 'Paracetamol 500mg',
        NoBatch: 'BATCH-B',
        Qty: 15,
        Expired: '2026-12-01',
        LokasiRak: 'Rak A 02',
        StatusStok: 'POSITIF',
      },
      {
        ID: 'b3',
        ProdukID: 'p3',
        KodeProduk: 'OBT-003',
        NamaProduk: 'Amoxicillin',
        NoBatch: 'BATCH-OTHER',
        Qty: 20,
        Expired: '2028-01-01',
        LokasiRak: 'Etalase Depan 1',
        StatusStok: 'POSITIF',
      },
    ];

    const summary = buildLocationRealtimeSummary(sampleRacks[0], products, batches, {
      todayIso: '2026-12-31',
    });

    expect(summary.locationCode).toBe('RAK-A-02');
    expect(summary.totalSku).toBe(2);
    expect(summary.totalStok).toBe(57); // 30 + 15 (p1 batches) + 12 (p2 master fallback)
    expect(summary.totalBatches).toBe(2);
    expect(summary.expiredCount).toBe(1);
    expect(summary.nearExpiredCount).toBe(1);

    const p1 = summary.items.find((i) => i.produkId === 'p1');
    expect(p1?.batches.map((b) => b.noBatch)).toEqual(['BATCH-B', 'BATCH-A']);
    expect(p1?.hasExpired).toBe(true);
    expect(p1?.hasNearExpired).toBe(true);
  });
});
