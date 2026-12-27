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
  it('parses cleanly and declares Perangkat and TerminalID headers on LOG schema', () => {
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
        summary: 'Mobile · Android 14\n· Chrome 126 · PWA · TRM-ABCD1234',
      }),
    ).toEqual({
      summary: 'Mobile · Android 14 · Chrome 126 · PWA · TRM-ABCD1234',
      terminalId: 'TRM-ABCD1234',
      deviceType: 'Mobile',
      os: 'Android 14',
      browser: 'Chrome 126',
      displayMode: 'PWA',
    });

    // Builds summary automatically when omitted and ignores invalid terminalId
    expect(
      ctx.normalizeAuditDeviceInfo_({
        deviceType: 'Desktop',
        os: 'Windows 10/11',
        browser: 'Edge 126',
        displayMode: 'Browser',
        terminalId: 'INVALID',
      }),
    ).toEqual({
      summary: 'Desktop · Windows 10/11 · Edge 126 · Browser',
      terminalId: '',
      deviceType: 'Desktop',
      os: 'Windows 10/11',
      browser: 'Edge 126',
      displayMode: 'Browser',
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
      summary: 'Mobile · Android 14 · Chrome 126 · PWA · TRM-CAFE1234',
    };

    const loginRes = ctx.pwaLoginV12_('kasir1@apotek.id', 'secret', {deviceInfo});
    expect(loginRes.ok).toBe(true);
    expect(loginRes.accessToken).toBeTruthy();

    // Header migrated to 9 columns
    expect(sheet.rows[0].slice(7, 9)).toEqual(['Perangkat', 'TerminalID']);

    // LOGIN row stored device summary and terminal ID in cols 8 & 9
    expect(sheet.rows[1][4]).toBe('LOGIN');
    expect(sheet.rows[1][6]).toBe('Login menggunakan email kasir1@apotek.id');
    expect(sheet.rows[1][7]).toBe(deviceInfo.summary);
    expect(sheet.rows[1][8]).toBe('TRM-CAFE1234');

    // LOGOUT reuses session deviceInfo automatically
    const logoutRes = ctx.pwaLogoutV12_(loginRes.accessToken, loginRes.refreshToken);
    expect(logoutRes.ok).toBe(true);
    expect(sheet.rows[2][4]).toBe('LOGOUT');
    expect(sheet.rows[2][7]).toBe(deviceInfo.summary);
    expect(sheet.rows[2][8]).toBe('TRM-CAFE1234');

    // getAuditLogs returns Perangkat and TerminalID (newest first)
    const logs = ctx.getAuditLogs('TOKEN', 10);
    expect(logs.total).toBe(2);
    expect(logs.rows[0].Aksi).toBe('LOGOUT');
    expect(logs.rows[0].Perangkat).toBe(deviceInfo.summary);
    expect(logs.rows[0].TerminalID).toBe('TRM-CAFE1234');
    expect(logs.rows[1].Aksi).toBe('LOGIN');
    expect(logs.rows[1].Perangkat).toBe(deviceInfo.summary);
    expect(logs.rows[1].TerminalID).toBe('TRM-CAFE1234');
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
    expect(oldRow.Perangkat).toBe('');
    expect(oldRow.TerminalID).toBe('');
  });

  it('falls back to embedding [Perangkat: ...] inside Detail when sheet cannot expand beyond 7 columns', () => {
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
      {summary: 'Mobile · iOS 17.5 · Safari 17 · PWA · TRM-SAFE0001', terminalId: 'TRM-SAFE0001'},
    );
    expect(lockedSheet.rows[1].length).toBe(7);
    expect(lockedSheet.rows[1][6]).toBe(
      'Login fallback [Perangkat: Mobile · iOS 17.5 · Safari 17 · PWA · TRM-SAFE0001]',
    );
  });
});
