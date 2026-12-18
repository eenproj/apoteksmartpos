import type {
  ApotekProfile,
  ReceiptPrefs,
  SaleReceipt,
  ThermalPrinterState,
} from '../types/apotek';

// Minimal structural types for Web Bluetooth, WebUSB, and Web Serial
interface BleCharacteristicLike {
  uuid: string;
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  uuid: string;
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleServerLike {
  connected: boolean;
  connect: () => Promise<BleServerLike>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<BleServiceLike[]>;
}

interface BleDeviceLike {
  id?: string;
  name?: string;
  gatt?: BleServerLike;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface UsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

interface UsbAlternateLike {
  interfaceClass: number;
  endpoints: UsbEndpointLike[];
}

interface UsbInterfaceLike {
  interfaceNumber: number;
  alternates: UsbAlternateLike[];
  alternate?: UsbAlternateLike;
}

interface UsbDeviceLike {
  opened: boolean;
  productName?: string;
  manufacturerName?: string;
  configuration?: {
    interfaces: UsbInterfaceLike[];
  } | null;
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  releaseInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<{status: string}>;
}

interface SerialPortLike {
  readable?: unknown;
  writable?: {
    getWriter: () => {
      write: (chunk: Uint8Array) => Promise<void>;
      releaseLock: () => void;
    };
  };
  open: (options: {baudRate: number; dataBits?: number; stopBits?: number; parity?: string}) => Promise<void>;
  close: () => Promise<void>;
  getInfo?: () => {usbVendorId?: number; usbProductId?: number};
}

interface NavigatorWithHardware extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BleDeviceLike>;
  };
  usb?: {
    requestDevice: (options: {filters: Array<Record<string, unknown>>}) => Promise<UsbDeviceLike>;
    getDevices?: () => Promise<UsbDeviceLike[]>;
  };
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
    getPorts?: () => Promise<SerialPortLike[]>;
  };
}

const KNOWN_BLE_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '00001800-0000-1000-8000-00805f9b34fb',
  '0000180a-0000-1000-8000-00805f9b34fb',
];

const PREFERRED_BLE_CHAR_UUIDS = new Set([
  '00002af1-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000ae01-0000-1000-8000-00805f9b34fb',
]);

export function getThermalPrinterSupport(): ThermalPrinterState['supported'] {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {bluetooth: false, usb: false, serial: false, secureContext: false};
  }
  const nav = navigator as NavigatorWithHardware;
  return {
    bluetooth: Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function'),
    usb: Boolean(nav.usb && typeof nav.usb.requestDevice === 'function'),
    serial: Boolean(nav.serial && typeof nav.serial.requestPort === 'function'),
    secureContext: window.isSecureContext !== false,
  };
}

function formatRupiahPlain(val: number | string | null | undefined): string {
  const num = Math.round(Number(val || 0));
  const sign = num < 0 ? '-' : '';
  const absStr = Math.abs(num)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp ${absStr}`;
}

export function normalizeEscPosText(raw: string): string {
  return String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/[·•]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function encodeLineBytes(text: string): Uint8Array {
  const normalized = normalizeEscPosText(text);
  const out = new Uint8Array(normalized.length);
  for (let i = 0; i < normalized.length; i += 1) {
    out[i] = normalized.charCodeAt(i) & 0x7f;
  }
  return out;
}

function wrapTextLines(text: string, maxCols: number): string[] {
  const width = Math.max(16, maxCols);
  const rawParagraphs = normalizeEscPosText(text).split(/\r?\n/);
  const lines: string[] = [];

  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        if (word.length <= width) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += width) {
            const slice = word.slice(i, i + width);
            if (slice.length === width) lines.push(slice);
            else current = slice;
          }
        }
        continue;
      }
      if (current.length + 1 + word.length <= width) {
        current += ` ${word}`;
      } else {
        lines.push(current);
        if (word.length <= width) {
          current = word;
        } else {
          current = '';
          for (let i = 0; i < word.length; i += width) {
            const slice = word.slice(i, i + width);
            if (slice.length === width) lines.push(slice);
            else current = slice;
          }
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function padTwoColumn(left: string, right: string, maxCols: number): string[] {
  const l = normalizeEscPosText(left).trim();
  const r = normalizeEscPosText(right).trim();
  if (l.length + 1 + r.length <= maxCols) {
    return [`${l}${' '.repeat(maxCols - l.length - r.length)}${r}`];
  }
  const wrappedLeft = wrapTextLines(l, maxCols);
  const lastIdx = wrappedLeft.length - 1;
  if (wrappedLeft[lastIdx].length + 1 + r.length <= maxCols) {
    const lastLine = wrappedLeft[lastIdx];
    wrappedLeft[lastIdx] = `${lastLine}${' '.repeat(maxCols - lastLine.length - r.length)}${r}`;
    return wrappedLeft;
  }
  const padRight = Math.max(0, maxCols - r.length);
  return [...wrappedLeft, `${' '.repeat(padRight)}${r}`];
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export async function imageDataUrlToEscPosRaster(
  dataUrl: string,
  maxWidthPx = 192,
): Promise<Uint8Array | null> {
  if (!dataUrl || typeof document === 'undefined') return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('Logo timeout')), 2000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Logo invalid'));
      };
      el.src = dataUrl;
    });

    const naturalW = Math.max(1, img.naturalWidth || img.width || 1);
    const naturalH = Math.max(1, img.naturalHeight || img.height || 1);
    const targetMaxW = Math.max(64, Math.min(384, maxWidthPx));
    const scale = Math.min(1, targetMaxW / naturalW);
    const rawW = Math.max(8, Math.round(naturalW * scale));
    const widthPx = Math.max(8, Math.floor(rawW / 8) * 8);
    const heightPx = Math.max(8, Math.min(180, Math.round((naturalH * widthPx) / naturalW)));

    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, widthPx, heightPx);
    ctx.drawImage(img, 0, 0, widthPx, heightPx);

    const imgData = ctx.getImageData(0, 0, widthPx, heightPx).data;
    const bytesPerRow = widthPx / 8;
    const bitmap = new Uint8Array(bytesPerRow * heightPx);

    for (let y = 0; y < heightPx; y += 1) {
      for (let xByte = 0; xByte < bytesPerRow; xByte += 1) {
        let byteVal = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = xByte * 8 + bit;
          const idx = (y * widthPx + x) * 4;
          const r = imgData[idx];
          const g = imgData[idx + 1];
          const b = imgData[idx + 2];
          const a = imgData[idx + 3] / 255;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) * a + 255 * (1 - a);
          if (lum < 168) {
            byteVal |= 1 << (7 - bit);
          }
        }
        bitmap[y * bytesPerRow + xByte] = byteVal;
      }
    }

    const header = new Uint8Array([
      0x1d,
      0x76,
      0x30,
      0x00,
      bytesPerRow & 0xff,
      (bytesPerRow >> 8) & 0xff,
      heightPx & 0xff,
      (heightPx >> 8) & 0xff,
    ]);
    return concatUint8Arrays([header, bitmap, new Uint8Array([0x0a])]);
  } catch {
    return null;
  }
}

export function resolveReceiptAddress(profile: ApotekProfile): string {
  return [
    profile.alamat,
    profile.kelurahan,
    profile.kecamatan,
    profile.kabupaten,
    profile.provinsi,
  ]
    .filter(Boolean)
    .join(', ');
}

export function resolveReceiptLicenseLines(profile: ApotekProfile): string[] {
  const lines: string[] = [];
  if (profile.nomorSIA) lines.push(`SIA: ${profile.nomorSIA}`);
  if (profile.nomorSIPA) lines.push(`SIPA: ${profile.nomorSIPA}`);
  if (profile.apotekerNama) lines.push(`Apoteker: ${profile.apotekerNama}`);
  const telp = profile.teleponSarana || profile.apotekerHP;
  if (telp) lines.push(`Telp: ${telp}`);
  return lines;
}

export function buildReceiptEscPosBytes(
  receipt: SaleReceipt,
  profile: ApotekProfile,
  prefs: ReceiptPrefs,
  options?: {cashierName?: string; logoRaster?: Uint8Array | null},
): Uint8Array {
  const cols =
    prefs.charsPerLine && prefs.charsPerLine >= 24 && prefs.charsPerLine <= 64
      ? prefs.charsPerLine
      : prefs.receiptWidth === '58'
        ? 32
        : 48;
  const divider = '-'.repeat(cols);
  const chunks: Uint8Array[] = [];

  const pushCmd = (...bytes: number[]) => chunks.push(new Uint8Array(bytes));
  const pushLine = (line: string) => chunks.push(encodeLineBytes(`${line}\n`));
  const pushWrapped = (text: string, width = cols) => {
    wrapTextLines(text, width).forEach((line) => pushLine(line));
  };

  // Initialize printer
  pushCmd(0x1b, 0x40);

  // Header alignment
  pushCmd(0x1b, 0x61, prefs.headerAlign === 'left' ? 0x00 : 0x01);

  // Optional logo raster
  if (prefs.showLogo && options?.logoRaster && options.logoRaster.length > 0) {
    chunks.push(options.logoRaster);
  }

  // Custom or Profile Header Title (bold + double height)
  const title = (prefs.headerTitle || '').trim() || profile.namaApotek || 'APOTEK SMART POS';
  pushCmd(0x1b, 0x45, 0x01); // Bold on
  pushCmd(0x1d, 0x21, 0x01); // Double height
  pushWrapped(title.toUpperCase(), cols);
  pushCmd(0x1d, 0x21, 0x00); // Normal size
  pushCmd(0x1b, 0x45, 0x00); // Bold off

  if ((prefs.headerSubtitle || '').trim()) {
    pushWrapped(prefs.headerSubtitle, cols);
  }

  if (prefs.showAddress) {
    const addr = resolveReceiptAddress(profile);
    if (addr) pushWrapped(addr, cols);
  }

  if (prefs.showLicenseInfo) {
    resolveReceiptLicenseLines(profile).forEach((line) => pushWrapped(line, cols));
  }

  if ((prefs.headerExtraLines || '').trim()) {
    pushWrapped(prefs.headerExtraLines, cols);
  }

  // Switch to left alignment for receipt body
  pushCmd(0x1b, 0x61, 0x00);
  pushLine(divider);

  if (receipt.offlinePending) {
    pushCmd(0x1b, 0x61, 0x01);
    pushCmd(0x1b, 0x45, 0x01);
    pushWrapped('TRANSAKSI OFFLINE - MENUNGGU SINKRONISASI', cols);
    pushCmd(0x1b, 0x45, 0x00);
    pushCmd(0x1b, 0x61, 0x00);
    pushLine(divider);
  }

  if (prefs.showReceiptNo) {
    pushWrapped(`No. Struk : ${receipt.noStruk || '-'}`, cols);
  }
  pushWrapped(`Tanggal   : ${receipt.tanggal || '-'}`, cols);
  const kasirName = (receipt.kasir || options?.cashierName || '').trim();
  if (prefs.showCashier && kasirName) {
    pushWrapped(`Kasir     : ${kasirName}`, cols);
  }
  pushWrapped(`Pelanggan : ${receipt.customer || 'Umum'}`, cols);
  if (prefs.showPayment) {
    pushWrapped(`Bayar     : ${receipt.metodePembayaran}`, cols);
  }
  if (prefs.showTransactionType) {
    const resepInfo = receipt.noResep ? ` (Resep: ${receipt.noResep})` : '';
    pushWrapped(`Jenis     : ${receipt.jenisTransaksi}${resepInfo}`, cols);
  }

  pushLine(divider);

  // Items
  for (const item of receipt.items) {
    if (item.racikanNama) {
      pushWrapped(`[Racikan: ${item.racikanNama}]`, cols);
    }
    pushCmd(0x1b, 0x45, 0x01);
    pushWrapped(item.nama, cols);
    pushCmd(0x1b, 0x45, 0x00);
    const feeVal = Number(item.biayaRacik || 0);
    const qtyPrice = `  ${item.qty} x ${formatRupiahPlain(item.harga)}`;
    const subStr = formatRupiahPlain(item.subtotal);
    padTwoColumn(qtyPrice, subStr, cols).forEach((line) => pushLine(line));
    if (feeVal > 0) {
      padTwoColumn('  + Jasa Racik', formatRupiahPlain(feeVal), cols).forEach((line) =>
        pushLine(line),
      );
    }
    if (prefs.showBatchInfo && (item.batch || item.expired)) {
      const batchTxt = [
        item.batch ? `Batch ${item.batch}` : '',
        item.expired ? `Exp ${item.expired}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      if (batchTxt) pushWrapped(`  ${batchTxt}`, cols);
    }
  }

  pushLine(divider);

  // Totals
  if (prefs.showSubtotal) {
    padTwoColumn('Subtotal', formatRupiahPlain(receipt.gross), cols).forEach((line) =>
      pushLine(line),
    );
  }
  if (prefs.showDiscount && receipt.discount > 0) {
    padTwoColumn('Diskon', `-${formatRupiahPlain(receipt.discount)}`, cols).forEach((line) =>
      pushLine(line),
    );
  }
  if (prefs.showTax && receipt.tax > 0) {
    padTwoColumn('Pajak', formatRupiahPlain(receipt.tax), cols).forEach((line) => pushLine(line));
  }

  pushCmd(0x1b, 0x45, 0x01);
  padTwoColumn('TOTAL', formatRupiahPlain(receipt.total), cols).forEach((line) => pushLine(line));
  pushCmd(0x1b, 0x45, 0x00);

  if (
    prefs.showCashInfo &&
    receipt.metodePembayaran === 'Cash' &&
    receipt.uangDiterima != null
  ) {
    padTwoColumn('Uang Diterima', formatRupiahPlain(receipt.uangDiterima), cols).forEach((line) =>
      pushLine(line),
    );
    padTwoColumn('Kembalian', formatRupiahPlain(receipt.kembalian ?? 0), cols).forEach((line) =>
      pushLine(line),
    );
  }

  // Custom Footer
  const hasFooterMain = Boolean((prefs.footerText || '').trim());
  const hasFooterNote = Boolean((prefs.footerNote || '').trim());
  if (prefs.showThankYou && (hasFooterMain || hasFooterNote)) {
    pushLine(divider);
    pushCmd(0x1b, 0x61, 0x01);
    if (hasFooterMain) {
      pushWrapped(prefs.footerText, cols);
    }
    if (hasFooterNote) {
      pushWrapped(prefs.footerNote, cols);
    }
    pushCmd(0x1b, 0x61, 0x00);
  }

  // Feed paper & optional cut
  pushCmd(0x1b, 0x64, 0x04);
  if (prefs.autoCut) {
    pushCmd(0x1d, 0x56, 0x42, 0x00);
  }

  return concatUint8Arrays(chunks);
}

export function buildSampleReceipt(kasirName?: string): SaleReceipt {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  return {
    noStruk: 'STRK-TES-001',
    tanggal: dateStr,
    customer: 'Pasien Umum',
    metodePembayaran: 'Cash',
    jenisTransaksi: 'Tanpa Resep',
    kasir: kasirName || 'Kasir Apotek',
    items: [
      {nama: 'Paracetamol 500mg Strip 10', qty: 2, harga: 5500, subtotal: 11000, batch: 'PCT26A', expired: '2027-08-01'},
      {nama: 'Vitamin C 500mg Bottle 30', qty: 1, harga: 28000, subtotal: 28000, batch: 'VTC26B', expired: '2027-11-15'},
    ],
    gross: 39000,
    discount: 0,
    tax: 0,
    total: 39000,
    uangDiterima: 50000,
    kembalian: 11000,
  };
}

class ThermalPrinterManager {
  private state: ThermalPrinterState = {
    supported: getThermalPrinterSupport(),
    connected: false,
    transport: null,
    deviceName: '',
    connecting: false,
    printing: false,
    lastError: '',
  };

  private listeners = new Set<(state: ThermalPrinterState) => void>();

  // Active Bluetooth GATT refs
  private bleDevice: BleDeviceLike | null = null;
  private bleCharacteristic: BleCharacteristicLike | null = null;
  private bleDisconnectHandler: (() => void) | null = null;

  // Active WebUSB refs
  private usbDevice: UsbDeviceLike | null = null;
  private usbInterfaceNumber = 0;
  private usbEndpointNumber = 1;

  // Active Web Serial refs
  private serialPort: SerialPortLike | null = null;

  public getState(): ThermalPrinterState {
    return {
      ...this.state,
      supported: getThermalPrinterSupport(),
    };
  }

  public subscribe(listener: (state: ThermalPrinterState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private updateState(patch: Partial<ThermalPrinterState>): void {
    this.state = {
      ...this.state,
      ...patch,
      supported: getThermalPrinterSupport(),
    };
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private async releaseHardwareHandles(): Promise<void> {
    if (this.bleDevice) {
      try {
        if (this.bleDisconnectHandler && this.bleDevice.removeEventListener) {
          this.bleDevice.removeEventListener('gattserverdisconnected', this.bleDisconnectHandler);
        }
        this.bleDevice.gatt?.disconnect();
      } catch {
        // Ignore disconnect failures
      }
      this.bleDevice = null;
      this.bleCharacteristic = null;
      this.bleDisconnectHandler = null;
    }

    if (this.usbDevice) {
      try {
        await this.usbDevice.releaseInterface(this.usbInterfaceNumber);
      } catch {
        // Ignore
      }
      try {
        await this.usbDevice.close();
      } catch {
        // Ignore
      }
      this.usbDevice = null;
    }

    if (this.serialPort) {
      try {
        await this.serialPort.close();
      } catch {
        // Ignore
      }
      this.serialPort = null;
    }
  }

  public async disconnect(): Promise<void> {
    await this.releaseHardwareHandles();
    this.updateState({
      connected: false,
      transport: null,
      deviceName: '',
      connecting: false,
      printing: false,
      lastError: '',
    });
  }

  public async connectBluetooth(): Promise<{deviceName: string}> {
    const nav = navigator as NavigatorWithHardware;
    if (!nav.bluetooth) {
      throw new Error(
        'Browser ini belum mendukung Web Bluetooth. Gunakan Chrome atau Edge pada konteks HTTPS.',
      );
    }

    this.updateState({connecting: true, lastError: ''});
    try {
      await this.releaseHardwareHandles();
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: KNOWN_BLE_PRINTER_SERVICES,
      });

      if (!device.gatt) {
        throw new Error('Perangkat Bluetooth yang dipilih tidak menyediakan layanan GATT cetak.');
      }

      const server = await device.gatt.connect();
      const services = await server.getPrimaryServices();

      let preferredChar: BleCharacteristicLike | null = null;
      let fallbackChar: BleCharacteristicLike | null = null;

      for (const svc of services) {
        try {
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            const canWrite = Boolean(ch.properties?.writeWithoutResponse || ch.properties?.write);
            if (!canWrite) continue;
            if (PREFERRED_BLE_CHAR_UUIDS.has(String(ch.uuid || '').toLowerCase())) {
              preferredChar = ch;
              break;
            }
            if (!fallbackChar) {
              fallbackChar = ch;
            }
          }
          if (preferredChar) break;
        } catch {
          // Skip restricted service
        }
      }

      const writable = preferredChar || fallbackChar;
      if (!writable) {
        try {
          server.disconnect();
        } catch {
          // Ignore
        }
        throw new Error(
          'Printer Bluetooth terhubung tetapi tidak ditemukan karakteristik tulis ESC/POS (BLE). Jika printer memakai Bluetooth SPP/COM klasik, hubungkan melalui mode USB Serial (COM).',
        );
      }

      const name = String(device.name || 'Printer Bluetooth');
      const onDisconnect = () => {
        if (this.bleDevice === device) {
          this.bleDevice = null;
          this.bleCharacteristic = null;
          this.bleDisconnectHandler = null;
          this.updateState({
            connected: false,
            transport: null,
            deviceName: '',
            lastError: 'Koneksi printer Bluetooth terputus.',
          });
        }
      };

      if (device.addEventListener) {
        device.addEventListener('gattserverdisconnected', onDisconnect);
      }

      this.bleDevice = device;
      this.bleCharacteristic = writable;
      this.bleDisconnectHandler = onDisconnect;
      this.updateState({
        connected: true,
        transport: 'bluetooth',
        deviceName: name,
        connecting: false,
        lastError: '',
      });
      return {deviceName: name};
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotFoundError'
          ? 'Pemilihan printer Bluetooth dibatalkan.'
          : err instanceof Error
            ? err.message
            : 'Gagal menghubungkan printer Bluetooth.';
      this.updateState({
        connected: false,
        transport: null,
        deviceName: '',
        connecting: false,
        lastError: message,
      });
      throw new Error(message);
    }
  }

  public async connectUsb(): Promise<{deviceName: string}> {
    const nav = navigator as NavigatorWithHardware;
    if (!nav.usb) {
      throw new Error(
        'Browser ini belum mendukung WebUSB. Gunakan Chrome atau Edge pada konteks HTTPS.',
      );
    }

    this.updateState({connecting: true, lastError: ''});
    try {
      await this.releaseHardwareHandles();
      const device = await nav.usb.requestDevice({filters: []});
      await device.open();
      if (!device.configuration) {
        await device.selectConfiguration(1);
      }

      const interfaces = device.configuration?.interfaces || [];
      let picked: {interfaceNumber: number; endpointNumber: number; priority: number} | null = null;

      for (const iface of interfaces) {
        const alternates = iface.alternates || (iface.alternate ? [iface.alternate] : []);
        for (const alt of alternates) {
          for (const ep of alt.endpoints || []) {
            if (ep.direction !== 'out') continue;
            // Class 7 = Printer USB class (highest priority)
            const priority = alt.interfaceClass === 7 ? 2 : ep.type === 'bulk' ? 1 : 0;
            if (!picked || priority > picked.priority) {
              picked = {
                interfaceNumber: iface.interfaceNumber,
                endpointNumber: ep.endpointNumber,
                priority,
              };
            }
          }
        }
      }

      if (!picked) {
        await device.close();
        throw new Error('Tidak ditemukan endpoint output USB pada perangkat yang dipilih.');
      }

      try {
        await device.claimInterface(picked.interfaceNumber);
      } catch {
        await device.close();
        throw new Error(
          'Antarmuka USB sedang dikunci oleh driver sistem operasi. Coba pilih mode "USB Serial (COM)" atau "Cetak via Browser".',
        );
      }

      const name =
        [device.manufacturerName, device.productName].filter(Boolean).join(' ').trim() ||
        'Printer Thermal USB';
      this.usbDevice = device;
      this.usbInterfaceNumber = picked.interfaceNumber;
      this.usbEndpointNumber = picked.endpointNumber;
      this.updateState({
        connected: true,
        transport: 'usb',
        deviceName: name,
        connecting: false,
        lastError: '',
      });
      return {deviceName: name};
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotFoundError'
          ? 'Pemilihan printer USB dibatalkan.'
          : err instanceof Error
            ? err.message
            : 'Gagal menghubungkan printer USB.';
      this.updateState({
        connected: false,
        transport: null,
        deviceName: '',
        connecting: false,
        lastError: message,
      });
      throw new Error(message);
    }
  }

  public async connectSerial(baudRate = 9600): Promise<{deviceName: string}> {
    const nav = navigator as NavigatorWithHardware;
    if (!nav.serial) {
      throw new Error(
        'Browser ini belum mendukung Web Serial. Gunakan Chrome atau Edge pada desktop.',
      );
    }

    this.updateState({connecting: true, lastError: ''});
    try {
      await this.releaseHardwareHandles();
      const port = await nav.serial.requestPort();
      await port.open({
        baudRate: Number(baudRate) || 9600,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
      });
      if (!port.writable) {
        await port.close();
        throw new Error('Port serial tidak memiliki jalur tulis (writable).');
      }

      const info = port.getInfo?.();
      const name = info?.usbProductId
        ? `Printer Serial (${Number(baudRate) || 9600} bps)`
        : `Port Serial COM (${Number(baudRate) || 9600} bps)`;

      this.serialPort = port;
      this.updateState({
        connected: true,
        transport: 'serial',
        deviceName: name,
        connecting: false,
        lastError: '',
      });
      return {deviceName: name};
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotFoundError'
          ? 'Pemilihan port serial dibatalkan.'
          : err instanceof Error
            ? err.message
            : 'Gagal membuka port serial printer.';
      this.updateState({
        connected: false,
        transport: null,
        deviceName: '',
        connecting: false,
        lastError: message,
      });
      throw new Error(message);
    }
  }

  private async writeBleBytes(data: Uint8Array): Promise<void> {
    const ch = this.bleCharacteristic;
    if (!ch || !this.bleDevice?.gatt?.connected) {
      throw new Error('Koneksi Bluetooth ke printer tidak aktif. Hubungkan ulang printer.');
    }

    const writeChunk = async (chunk: Uint8Array<ArrayBuffer>) => {
      if (ch.properties?.writeWithoutResponse && typeof ch.writeValueWithoutResponse === 'function') {
        await ch.writeValueWithoutResponse(chunk);
        return;
      }
      if (typeof ch.writeValueWithResponse === 'function') {
        await ch.writeValueWithResponse(chunk);
        return;
      }
      if (typeof ch.writeValue === 'function') {
        await ch.writeValue(chunk);
        return;
      }
      throw new Error('Karakteristik Bluetooth printer tidak mendukung penulisan data.');
    };

    let chunkSize = 100;
    let offset = 0;
    while (offset < data.length) {
      const slice = new Uint8Array(data.subarray(offset, offset + chunkSize));
      try {
        await writeChunk(slice);
        offset += slice.length;
        if (offset < data.length) {
          await new Promise((r) => window.setTimeout(r, 15));
        }
      } catch (err) {
        if (chunkSize > 20) {
          chunkSize = 20;
          continue;
        }
        throw err;
      }
    }
  }

  private async writeUsbBytes(data: Uint8Array): Promise<void> {
    const dev = this.usbDevice;
    if (!dev || !dev.opened) {
      throw new Error('Koneksi USB ke printer tidak aktif. Hubungkan ulang printer.');
    }
    const chunkSize = 4096;
    for (let offset = 0; offset < data.length; offset += chunkSize) {
      const slice = data.slice(offset, offset + chunkSize);
      const res = await dev.transferOut(this.usbEndpointNumber, slice);
      if (res && res.status && res.status !== 'ok') {
        throw new Error(`Pengiriman USB gagal dengan status ${res.status}.`);
      }
    }
  }

  private async writeSerialBytes(data: Uint8Array): Promise<void> {
    const port = this.serialPort;
    if (!port || !port.writable) {
      throw new Error('Port serial printer tidak aktif. Hubungkan ulang printer.');
    }
    const writer = port.writable.getWriter();
    try {
      const chunkSize = 1024;
      for (let offset = 0; offset < data.length; offset += chunkSize) {
        await writer.write(data.slice(offset, offset + chunkSize));
      }
    } finally {
      writer.releaseLock();
    }
  }

  public async sendBytes(data: Uint8Array): Promise<void> {
    if (!this.state.connected || !this.state.transport) {
      throw new Error('Printer thermal belum terhubung.');
    }
    this.updateState({printing: true, lastError: ''});
    try {
      if (this.state.transport === 'bluetooth') {
        await this.writeBleBytes(data);
      } else if (this.state.transport === 'usb') {
        await this.writeUsbBytes(data);
      } else if (this.state.transport === 'serial') {
        await this.writeSerialBytes(data);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mencetak ke printer thermal.';
      this.updateState({lastError: msg});
      throw new Error(msg);
    } finally {
      this.updateState({printing: false});
    }
  }

  public async printReceipt(
    receipt: SaleReceipt,
    profile: ApotekProfile,
    prefs: ReceiptPrefs,
    cashierName?: string,
  ): Promise<void> {
    let logoRaster: Uint8Array | null = null;
    if (prefs.showLogo && profile.logoData) {
      const maxWidthPx = prefs.receiptWidth === '58' ? 192 : 256;
      logoRaster = await imageDataUrlToEscPosRaster(profile.logoData, maxWidthPx);
    }
    const bytes = buildReceiptEscPosBytes(receipt, profile, prefs, {
      cashierName,
      logoRaster,
    });
    await this.sendBytes(bytes);
  }
}

export const thermalPrinter = new ThermalPrinterManager();
