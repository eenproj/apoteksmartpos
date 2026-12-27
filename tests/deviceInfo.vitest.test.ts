import {describe, expect, it} from 'vitest';
import {
  TERMINAL_ID_STORAGE_KEY,
  extractDeviceFromAuditRow,
  getOrCreateTerminalId,
  isValidTerminalId,
  parseDeviceInfoFromUserAgent,
} from '../src/services/deviceInfo';

function createMemoryStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial || {}));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('deviceInfo', () => {
  it('validates and persists terminal IDs in storage', () => {
    const storage = createMemoryStorage();
    const first = getOrCreateTerminalId(storage);
    expect(isValidTerminalId(first)).toBe(true);
    expect(first).toMatch(/^TRM-[A-Z0-9]{8}$/);
    expect(storage.getItem(TERMINAL_ID_STORAGE_KEY)).toBe(first);

    // Reuses existing ID
    const second = getOrCreateTerminalId(storage);
    expect(second).toBe(first);

    // Regenerates if stored value is corrupt
    const corruptStorage = createMemoryStorage({[TERMINAL_ID_STORAGE_KEY]: 'invalid-id'});
    const regenerated = getOrCreateTerminalId(corruptStorage);
    expect(isValidTerminalId(regenerated)).toBe(true);
    expect(regenerated).not.toBe('invalid-id');
  });

  it('detects Android mobile Chrome and PWA display mode', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.122 Mobile Safari/537.36';
    const info = parseDeviceInfoFromUserAgent(ua, {
      terminalId: 'TRM-ABCD1234',
      displayMode: 'PWA',
    });
    expect(info.deviceType).toBe('Mobile');
    expect(info.os).toBe('Android 14');
    expect(info.browser).toBe('Chrome 126');
    expect(info.displayMode).toBe('PWA');
    expect(info.terminalId).toBe('TRM-ABCD1234');
    expect(info.summary).toBe('Mobile · Android 14 · Chrome 126 · PWA · TRM-ABCD1234');
  });

  it('detects Android tablet without Mobile token', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
    const info = parseDeviceInfoFromUserAgent(ua, {terminalId: 'TRM-TAB00001'});
    expect(info.deviceType).toBe('Tablet');
    expect(info.os).toBe('Android 13');
    expect(info.browser).toBe('Chrome 125');
  });

  it('detects iPhone Safari and iPadOS masquerading as macOS', () => {
    const iphoneUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
    const iphone = parseDeviceInfoFromUserAgent(iphoneUa, {terminalId: 'TRM-IPHONE01'});
    expect(iphone.deviceType).toBe('Mobile');
    expect(iphone.os).toBe('iOS 17.5');
    expect(iphone.browser).toBe('Safari 17');

    const ipadDesktopUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
    const ipad = parseDeviceInfoFromUserAgent(ipadDesktopUa, {
      terminalId: 'TRM-IPAD0001',
      maxTouchPoints: 5,
      platform: 'MacIntel',
    });
    expect(ipad.deviceType).toBe('Tablet');
    expect(ipad.os).toBe('iPadOS');
    expect(ipad.browser).toBe('Safari 17');
  });

  it('detects desktop Edge, Chrome, Firefox, and Samsung Internet correctly', () => {
    const edgeUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.2592.87';
    const edge = parseDeviceInfoFromUserAgent(edgeUa, {terminalId: 'TRM-EDGE0001'});
    expect(edge.deviceType).toBe('Desktop');
    expect(edge.os).toBe('Windows 10/11');
    expect(edge.browser).toBe('Edge 126');

    const macChromeUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
    const mac = parseDeviceInfoFromUserAgent(macChromeUa, {terminalId: 'TRM-MAC00001'});
    expect(mac.deviceType).toBe('Desktop');
    expect(mac.os).toBe('macOS 14.5');
    expect(mac.browser).toBe('Chrome 126');

    const linuxFfUa = 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';
    const linux = parseDeviceInfoFromUserAgent(linuxFfUa, {terminalId: 'TRM-LIN00001'});
    expect(linux.deviceType).toBe('Desktop');
    expect(linux.os).toBe('Linux');
    expect(linux.browser).toBe('Firefox 127');

    const samsungUa =
      'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36';
    const samsung = parseDeviceInfoFromUserAgent(samsungUa, {terminalId: 'TRM-SAM00001'});
    expect(samsung.deviceType).toBe('Mobile');
    expect(samsung.browser).toBe('Samsung Internet 25');
  });

  it('extracts device info from explicit audit fields, JSON strings, and embedded Detail tags', () => {
    expect(
      extractDeviceFromAuditRow({
        DeviceInfo: {
          deviceType: 'Desktop',
          os: 'Windows 10/11',
          browser: 'Chrome 126',
          displayMode: 'Browser',
          terminalId: 'TRM-1111AAAA',
          summary: 'Desktop · Windows 10/11 · Chrome 126 · Browser · TRM-1111AAAA',
        },
      }),
    ).toEqual({
      label: 'Desktop · Windows 10/11 · Chrome 126 · Browser · TRM-1111AAAA',
      terminalId: 'TRM-1111AAAA',
      displayMode: 'Browser',
      deviceType: 'Desktop',
    });

    expect(
      extractDeviceFromAuditRow({
        DeviceInfo: JSON.stringify({
          deviceType: 'Mobile',
          os: 'Android 14',
          browser: 'Chrome 126',
          displayMode: 'PWA',
          terminalId: 'TRM-2222BBBB',
        }),
      }),
    ).toEqual({
      label: 'Mobile · Android 14 · Chrome 126',
      terminalId: 'TRM-2222BBBB',
      displayMode: 'PWA',
      deviceType: 'Mobile',
    });

    expect(
      extractDeviceFromAuditRow({
        Perangkat: 'Tablet · iPadOS · Safari 17',
        TerminalID: 'TRM-3333CCCC',
      }),
    ).toEqual({
      label: 'Tablet · iPadOS · Safari 17',
      terminalId: 'TRM-3333CCCC',
      deviceType: 'Tablet',
    });

    expect(
      extractDeviceFromAuditRow({
        Detail: 'Login berhasil [Perangkat: Mobile · iOS 17.5 · Safari 17 · TRM-4444DDDD]',
      }),
    ).toEqual({
      label: 'Mobile · iOS 17.5 · Safari 17 · TRM-4444DDDD',
      terminalId: 'TRM-4444DDDD',
      deviceType: 'Mobile',
    });

    expect(
      extractDeviceFromAuditRow({
        Keterangan: 'Akses dari terminal TRM-5555EEEE',
      }),
    ).toEqual({
      label: 'TRM-5555EEEE',
      terminalId: 'TRM-5555EEEE',
      deviceType: undefined,
    });

    expect(extractDeviceFromAuditRow({Detail: 'Ubah harga obat'})).toBeNull();
  });

  it('extracts date keys and filters audit rows by device type, name, and date range', async () => {
    const mod = await import('../src/services/deviceInfo');
    expect(mod.extractAuditRowDateKey({Waktu: '2026-12-27 09:15:00'})).toBe('2026-12-27');
    expect(mod.extractAuditRowDateKey({Timestamp: '2026-12-20T14:30:00Z'})).toBe('2026-12-20');
    expect(mod.extractAuditRowDateKey({Waktu: '25/12/2026 08:00'})).toBe('2026-12-25');
    expect(mod.extractAuditRowDateKey({Tanggal: '05-11-2026'})).toBe('2026-11-05');
    expect(mod.extractAuditRowDateKey({Waktu: new Date(2026, 11, 24, 10, 0)})).toBe('2026-12-24');
    expect(mod.extractAuditRowDateKey({Waktu: ''})).toBe('');

    const rows = [
      {
        Waktu: '2026-12-27 08:00:00',
        Username: 'kasir1',
        Aksi: 'LOGIN',
        Perangkat: 'Mobile · Android 14 · Chrome 126 · PWA · TRM-1111AAAA',
        TerminalID: 'TRM-1111AAAA',
      },
      {
        Waktu: '2026-12-25 10:00:00',
        Username: 'admin',
        Aksi: 'LOGIN',
        Perangkat: 'Desktop · Windows 10/11 · Edge 126 · Browser · TRM-2222BBBB',
        TerminalID: 'TRM-2222BBBB',
      },
      {
        Waktu: '2026-12-20 12:00:00',
        Username: 'owner',
        Aksi: 'UPDATE',
        Detail: 'Ubah pengaturan toko',
      },
    ];

    expect(mod.collectUniqueAuditDevices(rows)).toEqual([
      'Desktop · Windows 10/11 · Edge 126 · Browser · TRM-2222BBBB',
      'Mobile · Android 14 · Chrome 126 · PWA · TRM-1111AAAA',
    ]);
    expect(mod.filterAuditRows(rows, {device: 'TYPE:Mobile'})).toHaveLength(1);
    expect(mod.filterAuditRows(rows, {device: 'TYPE:Desktop'})).toHaveLength(1);
    expect(mod.filterAuditRows(rows, {device: 'NONE'})).toHaveLength(1);
    expect(mod.filterAuditRows(rows, {device: 'TRM-2222BBBB'})).toHaveLength(1);
    expect(mod.filterAuditRows(rows, {dateFrom: '2026-12-24', dateTo: '2026-12-27'})).toHaveLength(2);
    expect(
      mod.filterAuditRows(rows, {dateFrom: '2026-12-24', dateTo: '2026-12-27', device: 'TYPE:Mobile'}),
    ).toHaveLength(1);
  });

  it('validates, normalizes, and extracts session IP addresses from audit rows', async () => {
    const mod = await import('../src/services/deviceInfo');
    expect(mod.isValidIpAddress('103.111.22.10')).toBe(true);
    expect(mod.isValidIpAddress('2001:db8::1')).toBe(true);
    expect(mod.isValidIpAddress('999.10.10.10')).toBe(false);
    expect(mod.isValidIpAddress('not-an-ip')).toBe(false);
    expect(mod.normalizeIpAddress('  203.0.113.5 \n')).toBe('203.0.113.5');
    expect(mod.normalizeIpAddress('invalid')).toBe('');

    expect(mod.extractIpFromAuditRow({AlamatIP: '103.111.22.10'})).toBe('103.111.22.10');
    expect(mod.extractIpFromAuditRow({ipAddress: '2001:db8::1'})).toBe('2001:db8::1');
    expect(
      mod.extractIpFromAuditRow({
        DeviceInfo: JSON.stringify({terminalId: 'TRM-1111AAAA', ipAddress: '198.51.100.8'}),
      }),
    ).toBe('198.51.100.8');
    expect(
      mod.extractIpFromAuditRow({
        Detail: 'Login berhasil [IP: 192.0.2.55]',
      }),
    ).toBe('192.0.2.55');
    expect(mod.extractIpFromAuditRow({AlamatIP: '999.999.999.999', Detail: 'No IP'})).toBe('');
  });
});
