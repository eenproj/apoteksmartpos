import {describe, expect, it, vi, afterEach} from 'vitest';
import {
  buildReceiptEscPosBytes,
  buildSampleReceipt,
} from '../src/services/thermalPrinter';
import {listVideoInputDevices} from '../src/services/barcodeScanner';
import {
  RECEIPT_FORMAT_PRESETS,
  applyReceiptFormatPreset,
} from '../src/pages/PrinterSettingsPage';
import {
  LABEL_PAPER_PRESETS,
  buildLabelBarcodeValue,
  sanitizeCode128,
} from '../src/components/BatchLabelPrintModal';
import type {ApotekProfile, ReceiptPrefs} from '../src/types/apotek';

function bytesContain(haystack: Uint8Array, needle: number[]): boolean {
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let ok = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

const baseProfile: ApotekProfile = {
  namaApotek: 'Apotek Uji Mandiri',
  alamat: 'Jl. Merdeka No. 10',
  kabupaten: 'Bandung',
  nomorSIA: 'SIA-001',
  nomorSIPA: 'SIPA-002',
  apotekerNama: 'Apt. Sari',
  apotekerHP: '0812-3456-7890',
};

const basePrefs: ReceiptPrefs = {
  printerName: 'POS-58D',
  preferredTransport: 'bluetooth',
  serialBaudRate: 9600,
  receiptWidth: '58',
  charsPerLine: 32,
  fontSize: '11',
  headerAlign: 'center',
  headerTitle: '',
  headerSubtitle: 'Apotek Berizin Resmi',
  headerExtraLines: '',
  showLogo: false,
  showAddress: true,
  showLicenseInfo: true,
  showReceiptNo: true,
  showCashier: true,
  showPayment: true,
  showTransactionType: true,
  showSubtotal: true,
  showDiscount: true,
  showTax: true,
  showCashInfo: true,
  showBatchInfo: true,
  showThankYou: true,
  footerText: 'Terima kasih.',
  footerNote: '',
  autoCut: true,
  autoPrintThermal: false,
};

describe('Printer thermal ESC/POS builder & format presets', () => {
  it('builds valid ESC/POS init bytes and toggles auto-cut command properly', () => {
    const receipt = buildSampleReceipt('Kasir Uji');
    const withCut = buildReceiptEscPosBytes(receipt, baseProfile, {
      ...basePrefs,
      autoCut: true,
    });
    const withoutCut = buildReceiptEscPosBytes(receipt, baseProfile, {
      ...basePrefs,
      autoCut: false,
    });

    // ESC @ initialize command at byte 0
    expect(withCut[0]).toBe(0x1b);
    expect(withCut[1]).toBe(0x40);
    // GS V auto-cut command present when enabled, absent when disabled
    expect(bytesContain(withCut, [0x1d, 0x56])).toBe(true);
    expect(bytesContain(withoutCut, [0x1d, 0x56])).toBe(false);
    expect(withCut.byteLength).toBeGreaterThan(withoutCut.byteLength);
  });

  it('uses 32-column vs 48-column divider widths based on receipt width', () => {
    const receipt = buildSampleReceipt('Kasir Uji');
    const decoded58 = new TextDecoder().decode(
      buildReceiptEscPosBytes(receipt, baseProfile, {
        ...basePrefs,
        receiptWidth: '58',
        charsPerLine: 32,
      }),
    );
    const decoded80 = new TextDecoder().decode(
      buildReceiptEscPosBytes(receipt, baseProfile, {
        ...basePrefs,
        receiptWidth: '80',
        charsPerLine: 48,
      }),
    );

    expect(decoded58).toContain('-'.repeat(32));
    expect(decoded58).not.toContain('-'.repeat(48));
    expect(decoded80).toContain('-'.repeat(48));
    expect(decoded80).toContain('STRK-TES-001');
    expect(decoded80).toContain('Paracetamol 500mg');
  });

  it('applies quick receipt format presets without wiping printer connection fields', () => {
    expect(RECEIPT_FORMAT_PRESETS.length).toBeGreaterThanOrEqual(4);
    const next = applyReceiptFormatPreset(
      {...basePrefs, printerName: 'Epson-TM-T82', preferredTransport: 'usb'},
      'standard80',
    );
    expect(next.receiptWidth).toBe('80');
    expect(next.charsPerLine).toBe(48);
    expect(next.showLicenseInfo).toBe(true);
    expect(next.printerName).toBe('Epson-TM-T82');
    expect(next.preferredTransport).toBe('usb');

    const saver = applyReceiptFormatPreset(next, 'paperSaver');
    expect(saver.receiptWidth).toBe('58');
    expect(saver.showLogo).toBe(false);
    expect(saver.showThankYou).toBe(false);
    expect(saver.printerName).toBe('Epson-TM-T82');
  });
});

describe('Camera barcode scanner device enumeration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns an empty list gracefully when mediaDevices is unavailable', async () => {
    const orig = Object.getOwnPropertyDescriptor(globalThis.navigator, 'mediaDevices');
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      value: undefined,
      configurable: true,
    });
    try {
      const devices = await listVideoInputDevices();
      expect(devices).toEqual([]);
    } finally {
      if (orig) {
        Object.defineProperty(globalThis.navigator, 'mediaDevices', orig);
      }
    }
  });

  it('filters videoinput devices and supplies fallback labels', async () => {
    const orig = Object.getOwnPropertyDescriptor(globalThis.navigator, 'mediaDevices');
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([
          {kind: 'audioinput', deviceId: 'mic-1', label: 'Mic'},
          {kind: 'videoinput', deviceId: 'cam-1', label: 'Back Camera'},
          {kind: 'videoinput', deviceId: 'cam-2', label: '   '},
          {kind: 'videoinput', deviceId: '', label: 'Missing ID'},
        ]),
      },
      configurable: true,
    });
    try {
      const devices = await listVideoInputDevices();
      expect(devices).toEqual([
        {deviceId: 'cam-1', label: 'Back Camera'},
        {deviceId: 'cam-2', label: 'Kamera 2'},
      ]);
    } finally {
      if (orig) {
        Object.defineProperty(globalThis.navigator, 'mediaDevices', orig);
      }
    }
  });
});

describe('Shelf price-tag barcode label presets & Code128 helper', () => {
  it('defines shelf-optimized A4 and thermal paper presets with valid print CSS', () => {
    expect(LABEL_PAPER_PRESETS.a4_shelf_24.shelfOptimized).toBe(true);
    expect(LABEL_PAPER_PRESETS.a4_shelf_24.isThermal).toBe(false);
    expect(LABEL_PAPER_PRESETS.a4_shelf_24.cols).toBe(3);
    expect(LABEL_PAPER_PRESETS.a4_shelf_24.pageCss).toContain('A4');

    expect(LABEL_PAPER_PRESETS.thermal_58x30_price.shelfOptimized).toBe(true);
    expect(LABEL_PAPER_PRESETS.thermal_58x30_price.isThermal).toBe(true);
    expect(LABEL_PAPER_PRESETS.thermal_58x30_price.widthMm).toBe(58);
  });

  it('prefers barcode, falls back to SKU then product ID, and strips non-ASCII chars', () => {
    expect(sanitizeCode128('8991234\u00e9567890')).toBe('8991234567890');
    expect(
      buildLabelBarcodeValue({Barcode: '8991234567890', KodeProduk: 'OBT-01', ProdukID: '99'}),
    ).toBe('8991234567890');
    expect(buildLabelBarcodeValue({Barcode: '', KodeProduk: 'OBT-01', ProdukID: '99'})).toBe(
      'OBT-01',
    );
    expect(buildLabelBarcodeValue({Barcode: '   ', KodeProduk: '', ProdukID: '99'})).toBe('99');
  });
});
