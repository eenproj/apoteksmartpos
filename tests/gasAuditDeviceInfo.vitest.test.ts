import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {describe, expect, it} from 'vitest';

const GS_PATH = path.resolve(process.cwd(), 'public/gas-modular/Code_Backend_Optimized.gs');
const GS_SOURCE = fs.readFileSync(GS_PATH, 'utf8');

function createMockSheet(initialRows: unknown[][], initialMaxCols?: number) {
  const rows: unknown[][] = initialRows.map((r) => [...r]);
  let maxCols = initialMaxCols ?? Math.max(0, ...rows.map((r) => r.length));
  return {
    rows,
    getMaxColumns: () => maxCols,
    insertColumnsAfter: (_after: number, howMany: number) => {
      maxCols += howMany;
    },
    getLastRow: () => rows.length,
    getLastColumn: () => (rows.length === 0 ? 0 : Math.max(...rows.map((r) => r.length))),
    getRange: (row: number, col: number, numRows = 1, numCols = 1) => ({
      getValues: () => {
        const out: unknown[][] = [];
        for (let r = 0; r < numRows; r++) {
          const src = rows[row - 1 + r] || [];
          const line: unknown[] = [];
          for (let c = 0; c < numCols; c++) {
            line.push(src[col - 1 + c] ?? '');
          }
          out.push(line);
        }
        return out;
      },
      getDisplayValues: () => {
        const out: string[][] = [];
        for (let r = 0; r < numRows; r++) {
          const src = rows[row - 1 + r] || [];
          const line: string[] = [];
          for (let c = 0; c < numCols; c++) {
            line.push(String(src[col - 1 + c] ?? ''));
          }
          out.push(line);
        }
        return out;
      },
      setValues: (vals: unknown[][]) => {
        if (col + numCols - 1 > maxCols) {
          throw new Error('Sheet column limit exceeded');
        }
        for (let r = 0; r < vals.length; r++) {
          const idx = row - 1 + r;
          if (!rows[idx]) rows[idx] = [];
          for (let c = 0; c < vals[r].length; c++) {
            rows[idx][col - 1 + c] = vals[r][c];
          }
        }
      },
      clearContent: () => {
        for (let r = 0; r < numRows; r++) {
          const idx = row - 1 + r;
          if (!rows[idx]) continue;
          for (let c = 0; c < numCols; c++) {
            rows[idx][col - 1 + c] = '';
          }
        }
      },
    }),
  };
}

function loadGasAuditContext(logSheet: ReturnType<typeof createMockSheet>) {
  const cacheMap = new Map<string, string>();
  let uidCounter = 0;

  const sandbox: Record<string, unknown> = {
    console,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    Utilities: {
      getUuid: () => `uuid-${++uidCounter}`,
      base64EncodeWebSafe: (v: string) => Buffer.from(v).toString('base64url'),
      formatDate: () => '20261227_090000',
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cacheMap.get(k) ?? null,
        put: (k: string, v: string) => {
          cacheMap.set(k, v);
        },
        putAll: (obj: Record<string, string>) => {
          for (const [k, v] of Object.entries(obj)) cacheMap.set(k, v);
        },
        remove: (k: string) => {
          cacheMap.delete(k);
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => undefined,
        releaseLock: () => undefined,
      }),
    },
    Session: {
      getScriptTimeZone: () => 'Asia/Jakarta',
    },
    APP: {
      SHEETS: {LOG: 'LOG_AKTIVITAS', USERS: 'USERS'},
      SESSION_PREFIX: 'SES_',
      SESSION_MINUTES: 60,
      LOGIN_MAX_ATTEMPTS: 5,
      LOGIN_LOCK_MINUTES: 15,
    },
    db_: () => ({
      getSheetByName: (name: string) => (name === 'LOG_AKTIVITAS' ? logSheet : null),
    }),
    cachedSheet_: (name: string) => (name === 'LOG_AKTIVITAS' ? logSheet : null),
    uid_: () => `ID-${++uidCounter}`,
    now_: () => '2026-12-27 09:00:00',
    requireSession_: () => ({
      id: 'U1',
      username: 'owner',
      nama: 'Pemilik',
      role: 'ADMIN',
      isLicenseOwner: true,
    }),
    requireAuditAdmin_: () => ({
      id: 'U1',
      username: 'owner',
      nama: 'Pemilik',
      role: 'ADMIN',
      isLicenseOwner: true,
    }),
    requireFeatureAccess_: () => undefined,
    licenseOwnerEmail_: () => '',
    isLicenseOwner_: () => true,
    rows_: () => [],
    normalizeLicenseEmail_: (v: string) => String(v || '').trim().toLowerCase(),
    safeUser_: (s: Record<string, unknown>) => ({
      id: s.id,
      username: s.username,
      nama: s.nama,
      role: s.role,
    }),
    pwaGatewayTrace_: () => undefined,
    resolveTenantForLoginWithMeta_: () => ({
      tenant: {tenantId: 'T1', code: 'DEFAULT', name: 'Apotek Pusat', status: 'AKTIF'},
      fromCache: false,
    }),
    activateTenant_: () => undefined,
    activeTenantId_: () => 'T1',
    tenantCache_: () => ({
      get: () => null,
      put: () => undefined,
      remove: () => undefined,
    }),
    getCodeCachedAuthUserForEmail_: () => ({
      ID: 'U1',
      Username: 'kasir1',
      Nama: 'Kasir Satu',
      Email: 'kasir1@apotek.id',
      Role: 'KASIR',
      Status: 'AKTIF',
      PasswordHash: '$pbkdf2$valid',
    }),
    verifyPassword_: () => true,
    licenseForEmail_: () => ({allowed: true}),
    getCodeCachedLoginMeta_: () => ({
      profileStatus: {complete: true, missing: []},
      features: ['kasir'],
      permissions: [],
      settings: {},
    }),
    getDataRevision_: () => ({global: '1'}),
    tenantRows_: () => [{tenantId: 'T1', code: 'DEFAULT', name: 'Apotek Pusat', status: 'AKTIF'}],
    session_: (token: string) => {
      const raw = cacheMap.get(`SES_${token}`);
      return raw ? JSON.parse(raw) : null;
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: () => null,
        setProperty: () => undefined,
      }),
    },
    _cacheMap: cacheMap,
  };

  vm.createContext(sandbox);
  vm.runInContext(GS_SOURCE, sandbox, {filename: 'Code_Backend_Optimized.gs'});

  // Override hoisted GAS functions after evaluating the script
  Object.assign(sandbox, {
    db_: () => ({
      getSheetByName: (name: string) => (name === 'LOG_AKTIVITAS' ? logSheet : null),
    }),
    cachedSheet_: (name: string) => (name === 'LOG_AKTIVITAS' ? logSheet : null),
    uid_: () => `ID-${++uidCounter}`,
    now_: () => '2026-12-27 09:00:00',
    requireSession_: () => ({
      id: 'U1',
      username: 'owner',
      nama: 'Pemilik',
      role: 'ADMIN',
      isLicenseOwner: true,
    }),
    requireAuditAdmin_: () => ({
      id: 'U1',
      username: 'owner',
      nama: 'Pemilik',
      role: 'ADMIN',
      isLicenseOwner: true,
    }),
    requireFeatureAccess_: () => undefined,
    licenseOwnerEmail_: () => '',
    isLicenseOwner_: () => true,
    rows_: () => [],
    normalizeLicenseEmail_: (v: string) => String(v || '').trim().toLowerCase(),
    safeUser_: (s: Record<string, unknown>) => ({
      id: s.id,
      username: s.username,
      nama: s.nama,
      role: s.role,
    }),
    pwaGatewayTrace_: () => undefined,
    resolveTenantForLoginWithMeta_: () => ({
      tenant: {tenantId: 'T1', code: 'DEFAULT', name: 'Apotek Pusat', status: 'AKTIF'},
      fromCache: false,
    }),
    activateTenant_: () => undefined,
    activeTenantId_: () => 'T1',
    tenantCache_: () => ({
      get: () => null,
      put: () => undefined,
      remove: () => undefined,
    }),
    getCodeCachedAuthUserForEmail_: () => ({
      ID: 'U1',
      Username: 'kasir1',
      Nama: 'Kasir Satu',
      Email: 'kasir1@apotek.id',
      Role: 'KASIR',
      Status: 'AKTIF',
      PasswordHash: '$pbkdf2$valid',
    }),
    verifyPassword_: () => true,
    licenseForEmail_: () => ({allowed: true}),
    getCodeCachedLoginMeta_: () => ({
      profileStatus: {complete: true, missing: []},
      features: ['kasir'],
      permissions: [],
      settings: {},
    }),
    getDataRevision_: () => ({global: '1'}),
    tenantRows_: () => [{tenantId: 'T1', code: 'DEFAULT', name: 'Apotek Pusat', status: 'AKTIF'}],
    session_: (token: string) => {
      const prefix = vm.runInContext('APP.SESSION_PREFIX', sandbox);
      const raw = cacheMap.get(`${prefix}${token}`);
      return raw ? JSON.parse(raw) : null;
    },
    getLogHeaders: () => vm.runInContext('HEADERS.LOG', sandbox),
  });

  return sandbox as Record<string, any>;
}

describe('GAS backend deviceInfo in AuditLog', () => {
  it('parses cleanly and declares Perangkat, TerminalID, and AlamatIP headers on LOG schema', () => {
    const sheet = createMockSheet([]);
    const ctx = loadGasAuditContext(sheet);
    expect(Array.from(ctx.getLogHeaders())).toEqual([
      'ID',
      'Waktu',
      'Username',
      'Nama',
      'Aksi',
      'Modul',
      'Detail',
      'Perangkat',
      'TerminalID',
      'AlamatIP',
    ]);
  });

  it('normalizes structured, partial, JSON string, and invalid deviceInfo payloads', () => {
    const ctx = loadGasAuditContext(createMockSheet([]));

    expect(
      ctx.normalizeAuditDeviceInfo_({
        deviceType: 'Mobile',
        os: 'Android 14',
        browser: 'Chrome 126',
        displayMode: 'PWA',
        terminalId: 'trm-abcd1234',
        ipAddress: '103.111.22.10',
        summary: 'Mobile · Android 14\n· Chrome 126 · PWA · TRM-ABCD1234',
      }),
    ).toEqual({
      summary: 'Mobile · Android 14 · Chrome 126 · PWA · TRM-ABCD1234',
      terminalId: 'TRM-ABCD1234',
      deviceType: 'Mobile',
      os: 'Android 14',
      browser: 'Chrome 126',
      displayMode: 'PWA',
      ipAddress: '103.111.22.10',
    });

    // Builds summary automatically when omitted and ignores invalid terminalId / ipAddress
    expect(
      ctx.normalizeAuditDeviceInfo_({
        deviceType: 'Desktop',
        os: 'Windows 10/11',
        browser: 'Edge 126',
        displayMode: 'Browser',
        terminalId: 'INVALID',
        ipAddress: '999.999.1.1',
      }),
    ).toEqual({
      summary: 'Desktop · Windows 10/11 · Edge 126 · Browser',
      terminalId: '',
      deviceType: 'Desktop',
      os: 'Windows 10/11',
      browser: 'Edge 126',
      displayMode: 'Browser',
      ipAddress: '',
    });

    // Supports JSON string and plain text with terminal ID
    expect(
      ctx.normalizeAuditDeviceInfo_(
        JSON.stringify({deviceType: 'Tablet', os: 'iPadOS', browser: 'Safari 17', terminalId: 'TRM-9999AAAA'}),
      )?.terminalId,
    ).toBe('TRM-9999AAAA');
    expect(ctx.normalizeAuditDeviceInfo_('Akses dari TRM-7777BBBB')?.terminalId).toBe('TRM-7777BBBB');
    expect(ctx.normalizeAuditDeviceInfo_(null)).toBeNull();
    expect(ctx.normalizeAuditDeviceInfo_({})).toBeNull();
  });

  it('auto-migrates legacy 7-column LOG_AKTIVITAS sheet and logs LOGIN + LOGOUT with deviceInfo via pwaLoginV12_', () => {
    const sheet = createMockSheet(
      [['ID', 'Waktu', 'Username', 'Nama', 'Aksi', 'Modul', 'Detail']],
      7,
    );
    const ctx = loadGasAuditContext(sheet);

    const deviceInfo = {
      terminalId: 'TRM-CAFE1234',
      deviceType: 'Mobile',
      os: 'Android 14',
      browser: 'Chrome 126',
      displayMode: 'PWA',
      ipAddress: '203.0.113.42',
      summary: 'Mobile · Android 14 · Chrome 126 · PWA · TRM-CAFE1234',
    };

    const loginRes = ctx.pwaLoginV12_('kasir1@apotek.id', 'secret', {deviceInfo});
    expect(loginRes.ok).toBe(true);
    expect(loginRes.accessToken).toBeTruthy();

    // Header migrated to 10 columns
    expect(sheet.rows[0].slice(7, 10)).toEqual(['Perangkat', 'TerminalID', 'AlamatIP']);

    // LOGIN row stored device summary, terminal ID, and IP address in cols 8, 9 & 10
    expect(sheet.rows[1][4]).toBe('LOGIN');
    expect(sheet.rows[1][6]).toBe('Login menggunakan email kasir1@apotek.id');
    expect(sheet.rows[1][7]).toBe(deviceInfo.summary);
    expect(sheet.rows[1][8]).toBe('TRM-CAFE1234');
    expect(sheet.rows[1][9]).toBe('203.0.113.42');

    // LOGOUT reuses session deviceInfo automatically
    const logoutRes = ctx.pwaLogoutV12_(loginRes.accessToken, loginRes.refreshToken);
    expect(logoutRes.ok).toBe(true);
    expect(sheet.rows[2][4]).toBe('LOGOUT');
    expect(sheet.rows[2][7]).toBe(deviceInfo.summary);
    expect(sheet.rows[2][8]).toBe('TRM-CAFE1234');
    expect(sheet.rows[2][9]).toBe('203.0.113.42');

    // getAuditLogs returns Perangkat, TerminalID, and AlamatIP (newest first)
    const logs = ctx.getAuditLogs('TOKEN', 10);
    expect(logs.total).toBe(2);
    expect(logs.rows[0].Aksi).toBe('LOGOUT');
    expect(logs.rows[0].Perangkat).toBe(deviceInfo.summary);
    expect(logs.rows[0].TerminalID).toBe('TRM-CAFE1234');
    expect(logs.rows[0].AlamatIP).toBe('203.0.113.42');
    expect(logs.rows[1].Aksi).toBe('LOGIN');
    expect(logs.rows[1].Perangkat).toBe(deviceInfo.summary);
    expect(logs.rows[1].TerminalID).toBe('TRM-CAFE1234');
    expect(logs.rows[1].AlamatIP).toBe('203.0.113.42');
  });

  it('migrates 9-column LOG_AKTIVITAS sheet to 10 columns by adding AlamatIP header', () => {
    const sheet = createMockSheet(
      [['ID', 'Waktu', 'Username', 'Nama', 'Aksi', 'Modul', 'Detail', 'Perangkat', 'TerminalID']],
      9,
    );
    const ctx = loadGasAuditContext(sheet);
    expect(ctx.ensureAuditLogHeaders_(sheet)).toBe(true);
    expect(sheet.rows[0].slice(7, 10)).toEqual(['Perangkat', 'TerminalID', 'AlamatIP']);
  });

  it('reads legacy 7-column AuditLog rows cleanly and preserves device fields in backup/restore', () => {
    const sheet = createMockSheet(
      [
        ['ID', 'Waktu', 'Username', 'Nama', 'Aksi', 'Modul', 'Detail'],
        ['OLD-1', '2026-12-01 08:00:00', 'admin', 'Admin', 'LOGIN', 'AUTH', 'Login lama'],
      ],
      7,
    );
    const ctx = loadGasAuditContext(sheet);

    const oldLogs = ctx.getAuditLogs('TOKEN', 10);
    expect(oldLogs.rows[0].Perangkat).toBe('');
    expect(oldLogs.rows[0].TerminalID).toBe('');
    expect(oldLogs.rows[0].AlamatIP).toBe('');

    const restored = ctx.restoreAuditLogBackup('TOKEN', {
      format: 'apotek-audit-log-backup',
      rows: [
        {
          ID: 'NEW-1',
          Waktu: '2026-12-27 09:00:00',
          Username: 'kasir1',
          Nama: 'Kasir',
          Aksi: 'LOGIN',
          Modul: 'AUTH',
          Detail: 'Login baru',
          Perangkat: 'Desktop · Windows 10/11 · Chrome 126 · Browser · TRM-1234ABCD',
          TerminalID: 'TRM-1234ABCD',
          AlamatIP: '2001:db8::1',
        },
        {
          ID: 'OLD-2',
          Waktu: '2026-12-02 08:00:00',
          Username: 'kasir2',
          Nama: 'Kasir 2',
          Aksi: 'LOGOUT',
          Modul: 'AUTH',
          Detail: 'Backup format lama tanpa kolom perangkat',
        },
      ],
    });
    expect(restored).toEqual({ok: true, restored: 2, skipped: 0});

    const backup = ctx.auditBackupPayload_(ctx.auditLogRows_().rows, 'owner');
    const newRow = backup.rows.find((r: Record<string, unknown>) => r.ID === 'NEW-1');
    const oldRow = backup.rows.find((r: Record<string, unknown>) => r.ID === 'OLD-2');
    expect(newRow.Perangkat).toBe('Desktop · Windows 10/11 · Chrome 126 · Browser · TRM-1234ABCD');
    expect(newRow.TerminalID).toBe('TRM-1234ABCD');
    expect(newRow.AlamatIP).toBe('2001:db8::1');
    expect(oldRow.Perangkat).toBe('');
    expect(oldRow.TerminalID).toBe('');
    expect(oldRow.AlamatIP).toBe('');
  });

  it('falls back to embedding [Perangkat: ...] and [IP: ...] inside Detail when sheet cannot expand beyond 7 columns', () => {
    const lockedSheet = createMockSheet(
      [['ID', 'Waktu', 'Username', 'Nama', 'Aksi', 'Modul', 'Detail']],
      7,
    );
    // Simulate a sheet that cannot add columns
    (lockedSheet as Record<string, unknown>).insertColumnsAfter = () => {
      throw new Error('Cannot insert columns');
    };
    const ctx = loadGasAuditContext(lockedSheet);
    ctx.writeAuditRow_(
      lockedSheet,
      {username: 'kasir1', nama: 'Kasir Satu'},
      'LOGIN',
      'AUTH',
      'Login fallback',
      {
        summary: 'Mobile · iOS 17.5 · Safari 17 · PWA · TRM-SAFE0001',
        terminalId: 'TRM-SAFE0001',
        ipAddress: '198.51.100.7',
      },
    );
    expect(lockedSheet.rows[1].length).toBe(7);
    expect(lockedSheet.rows[1][6]).toBe(
      'Login fallback [Perangkat: Mobile · iOS 17.5 · Safari 17 · PWA · TRM-SAFE0001] [IP: 198.51.100.7]',
    );
  });

  it('filters inventory rows strictly by exact category in getInventoryPage', () => {
    const ctx = loadGasAuditContext(createMockSheet([]));
    Object.assign(ctx, {
      productIndex_: () => ({
        byId: {
          P1: {ID: 'P1', NamaProduk: 'Paracetamol', KodeProduk: 'OBT-1', KategoriID: 'K1', StokMinimal: 5, SatuanID: 'S1', RakID: 'R1'},
          P2: {ID: 'P2', NamaProduk: 'Amoxicillin', KodeProduk: 'OBT-2', KategoriID: 'K2', StokMinimal: 5, SatuanID: 'S1', RakID: 'R1'},
        },
      }),
      rows_: () => [
        {ID: 'B1', ProdukID: 'P1', NoBatch: 'A1', Qty: 10, HargaBeli: 1000, Expired: '2027-05-01'},
        {ID: 'B2', ProdukID: 'P2', NoBatch: 'B1', Qty: 8, HargaBeli: 2000, Expired: '2027-06-01'},
      ],
      buildStockIndex_: () => ({byProduct: {P1: 10, P2: 8}}),
      masterRows_: (name: string) => {
        if (name === 'KATEGORI') return [{ID: 'K1', Nama: 'Obat Bebas'}, {ID: 'K2', Nama: 'Obat Bebas Terbatas'}];
        if (name === 'SATUAN') return [{ID: 'S1', Nama: 'Strip'}];
        if (name === 'RAK') return [{ID: 'R1', Nama: 'Rak A'}, {ID: 'R2', Nama: 'Rak A1'}];
        return [];
      },
      map_: (arr: Array<{ID: string; Nama: string}>) =>
        Object.fromEntries(arr.map((x) => [x.ID, x.Nama])),
      today_: () => '2026-12-27',
      dateStr_: (v: string) => v,
      num_: (v: unknown) => Number(v) || 0,
    });
    const res = ctx.getInventoryPage('TOKEN', 1, 25, {category: 'Obat Bebas'});
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].NamaProduk).toBe('Paracetamol');
    expect(res.rows[0].Kategori).toBe('Obat Bebas');

    const byLoc = ctx.getInventoryPage('TOKEN', 1, 25, {location: 'Rak A'});
    expect(byLoc.rows).toHaveLength(2);
    const byMissingLoc = ctx.getInventoryPage('TOKEN', 1, 25, {location: 'Rak A1'});
    expect(byMissingLoc.rows).toHaveLength(0);

    const byBatch = ctx.getInventoryPage('TOKEN', 1, 25, {q: 'b1'});
    expect(byBatch.rows).toHaveLength(1);
    expect(byBatch.rows[0].NamaProduk).toBe('Amoxicillin');
    expect(byBatch.rows[0].NoBatch).toBe('B1');
  });

  it('filters stock card rows by NoBatch in getStockCard/getStockCardPage and exposes batches in getStockMutationSummary', () => {
    const kartuSheet = createMockSheet([
      ['ID', 'Tanggal', 'Waktu', 'ProdukID', 'NoBatch', 'Jenis', 'Ref', 'QtyMasuk', 'QtyKeluar', 'Saldo', 'Keterangan', 'User'],
      ['K1', '2026-12-27', '08:00', 'P1', 'BATCH-A01', 'PEMBELIAN', 'INV-001', 20, 0, 20, 'Masuk awal', 'admin'],
      ['K2', '2026-12-27', '09:00', 'P1', 'BATCH-B02', 'PEMBELIAN', 'INV-002', 15, 0, 35, 'Masuk kedua', 'admin'],
      ['K3', '2026-12-27', '10:00', 'P2', 'BATCH-C03', 'PENJUALAN', 'SL-001', 0, 3, 7, 'Kasir', 'kasir'],
    ]);
    const origGetRange = kartuSheet.getRange.bind(kartuSheet);
    (kartuSheet as Record<string, unknown>).getRange = (
      row: number,
      col: number,
      numRows = 1,
      numCols = 1,
    ) => {
      const range = origGetRange(row, col, numRows, numCols);
      return {
        ...range,
        getDisplayValues: () =>
          range.getValues().map((r: unknown[]) => r.map((v) => String(v ?? ''))),
      };
    };
    const cacheStore = new Map<string, string>();
    const ctx = loadGasAuditContext(createMockSheet([]));
    Object.assign(ctx, {
      Session: {getScriptTimeZone: () => 'Asia/Jakarta'},
      Utilities: {
        ...ctx.Utilities,
        DigestAlgorithm: {SHA_256: 'SHA_256'},
        computeDigest: (_alg: string, input: string) =>
          Array.from(input).map((ch) => ch.charCodeAt(0)),
        base64EncodeWebSafe: (bytes: number[]) =>
          Buffer.from(bytes.map((b) => b & 0xff)).toString('base64url'),
        formatDate: (d: Date) =>
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      },
      db_: () => ({
        getSheetByName: (name: string) => (name === 'KARTU_STOK' ? kartuSheet : null),
      }),
      productIndex_: () => ({
        byId: {
          P1: {ID: 'P1', NamaProduk: 'Paracetamol', KodeProduk: 'OBT-1', Barcode: '899001', SatuanID: 'S1', RakID: 'R1', HargaBeli: 1000},
          P2: {ID: 'P2', NamaProduk: 'Amoxicillin', KodeProduk: 'OBT-2', Barcode: '899002', SatuanID: 'S1', RakID: 'R1', HargaBeli: 2000},
        },
      }),
      listMaster_: (name: string) => {
        if (name === 'SATUAN') return [{ID: 'S1', Nama: 'Strip'}];
        if (name === 'RAK') return [{ID: 'R1', Nama: 'Rak A'}];
        return [];
      },
      map_: (arr: Array<{ID: string; Nama: string}>) =>
        Object.fromEntries(arr.map((x) => [x.ID, x.Nama])),
      stockCardRowsCached_: () => [
        {ID: 'K1', Tanggal: '2026-12-27', Waktu: '08:00', ProdukID: 'P1', NoBatch: 'BATCH-A01', Jenis: 'PEMBELIAN', Ref: 'INV-001', QtyMasuk: 20, QtyKeluar: 0, Saldo: 20, Keterangan: 'Masuk awal', User: 'admin'},
        {ID: 'K2', Tanggal: '2026-12-27', Waktu: '09:00', ProdukID: 'P1', NoBatch: 'BATCH-B02', Jenis: 'PEMBELIAN', Ref: 'INV-002', QtyMasuk: 15, QtyKeluar: 0, Saldo: 35, Keterangan: 'Masuk kedua', User: 'admin'},
        {ID: 'K3', Tanggal: '2026-12-27', Waktu: '10:00', ProdukID: 'P2', NoBatch: 'BATCH-C03', Jenis: 'PENJUALAN', Ref: 'SL-001', QtyMasuk: 0, QtyKeluar: 3, Saldo: 7, Keterangan: 'Kasir', User: 'kasir'},
      ],
      tenantCache_: () => ({
        get: (k: string) => cacheStore.get(k) ?? null,
        put: (k: string, v: string) => {
          cacheStore.set(k, v);
        },
        remove: (k: string) => {
          cacheStore.delete(k);
        },
      }),
      cacheDomainRevision_: () => '1',
      cacheKey_: (domain: string, suffix: string) => `${domain}:${suffix}`,
      formatCell_: (v: unknown) => v,
      dateStr_: (v: string) => String(v || '').slice(0, 10),
      num_: (v: unknown) => Number(v) || 0,
    });

    const cardFull = ctx.getStockCard('TOKEN', '', '', '', 'batch-b02');
    expect(cardFull).toHaveLength(1);
    expect(cardFull[0].NoBatch).toBe('BATCH-B02');

    const pageA = ctx.getStockCardPage('TOKEN', '', '', '', 1, 25, 'batch-a01');
    expect(pageA.total).toBe(1);
    expect(pageA.rows[0].NoBatch).toBe('BATCH-A01');

    const pageC = ctx.getStockCardPage('TOKEN', '', '', '', 1, 25, 'BATCH-C03');
    expect(pageC.total).toBe(1);
    expect(pageC.rows[0].NamaProduk).toBe('Amoxicillin');

    const summary = ctx.getStockMutationSummary('TOKEN', 'daily', '2026-12-27', '');
    const p1 = summary.products.find((x: {ProdukID: string}) => x.ProdukID === 'P1');
    const p2 = summary.products.find((x: {ProdukID: string}) => x.ProdukID === 'P2');
    expect(p1.batches).toEqual(['BATCH-A01', 'BATCH-B02']);
    expect(p2.batches).toEqual(['BATCH-C03']);
  });

  it('caches slim getInventoryPage payloads for 300s and emits hardened C3.3 gateway HTML', () => {
    const cacheStore = new Map<string, {val: string; ttl: number}>();
    let batchReads = 0;
    const ctx = loadGasAuditContext(createMockSheet([]));
    Object.assign(ctx, {
      Utilities: {
        ...ctx.Utilities,
        DigestAlgorithm: {SHA_256: 'SHA_256'},
        computeDigest: (_alg: string, input: string) =>
          Array.from(input).map((ch) => ch.charCodeAt(0)),
        base64EncodeWebSafe: (bytes: number[]) =>
          Buffer.from(bytes.map((b) => b & 0xff)).toString('base64url'),
      },
      tenantCache_: () => ({
        get: (k: string) => cacheStore.get(k)?.val ?? null,
        put: (k: string, val: string, ttl: number) => {
          cacheStore.set(k, {val, ttl});
        },
      }),
      cacheDomainRevision_: () => '2',
      productCacheRevision_: () => '5',
      cacheKey_: (domain: string, suffix: string) => `${domain}:${suffix}`,
      productIndex_: () => ({
        byId: {
          P1: {ID: 'P1', NamaProduk: 'Paracetamol', KodeProduk: 'OBT-1', Barcode: '', KategoriID: '', StokMinimal: 5, SatuanID: 'S1', RakID: 'R1'},
        },
      }),
      rows_: () => {
        batchReads += 1;
        return [{ID: 'B1', ProdukID: 'P1', NoBatch: 'A01', Qty: 10, HargaBeli: 1000, Expired: '2027-05-01', LokasiDetail: ''}];
      },
      buildStockIndex_: () => ({byProduct: {P1: 10}}),
      masterRows_: (name: string) => {
        if (name === 'SATUAN') return [{ID: 'S1', Nama: 'Strip'}];
        if (name === 'RAK') return [{ID: 'R1', Nama: 'Rak A'}];
        return [];
      },
      map_: (arr: Array<{ID: string; Nama: string}>) =>
        Object.fromEntries(arr.map((x) => [x.ID, x.Nama])),
      today_: () => '2026-12-28',
      dateStr_: (v: string) => v,
      num_: (v: unknown) => Number(v) || 0,
      getPwaGatewayOrigins_: () => ['https://example.app'],
      normalizePwaOriginValue_: (v: string) => String(v || '').trim(),
      apotekLifecycleDiag_: () => {},
      HtmlService: {
        XFrameOptionsMode: {ALLOWALL: 'ALLOWALL'},
        createHtmlOutput: (html: string) => ({
          html,
          setXFrameOptionsMode() {
            return this;
          },
        }),
      },
    });

    const first = ctx.getInventoryPage('TOKEN', 1, 25, {});
    const second = ctx.getInventoryPage('TOKEN', 1, 25, {});
    expect(batchReads).toBe(1);
    expect(second).toEqual(first);
    expect(first.rows[0].RakNama).toBeUndefined();
    expect(first.rows[0].Barcode).toBeUndefined();
    expect(first.rows[0].Kategori).toBeUndefined();
    expect(first.rows[0].LokasiDetail).toBeUndefined();
    const cachedEntry = Array.from(cacheStore.values())[0];
    expect(cachedEntry.ttl).toBe(300);

    const gwOut = ctx.pwaGatewayResponse_('https://example.app', 'req_1234567890abcdef', {ok: true});
    expect(gwOut.html).toContain('data-gw="ready"');
    expect(gwOut.html).toContain('"version":"C3.3"');
    expect(gwOut.html).toContain('"retryWindowMs":20000');
    expect(gwOut.html).toContain('"maxAttempts":60');
    expect(gwOut.html).toContain('pagehide');
    expect(gwOut.html).toContain('__apotekGwAck');
  });
});
