import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  DEFAULT_TENANT_FEATURE_CATALOG,
  FEATURE_CHILDREN_BY_PARENT,
  FEATURE_PARENT_BY_CHILD,
  TENANT_MODULE_PRESETS,
  applyHierarchyToggle,
} from '../src/constants/featureCatalog';

const BACKUP_KEYS = [
  'backupRestore',
  'backupRestoreDatabase',
  'backupRestoreImport',
  'backupRestoreMonitoring',
] as const;

function createGasHarness() {
  const gsPath = path.resolve(process.cwd(), 'public/gas-modular/Code_Backend_Optimized.gs');
  const source = fs.readFileSync(gsPath, 'utf8');

  const sheetData = new Map<string, unknown[][]>();
  const scriptProps = new Map<string, string>();
  const scriptCache = new Map<string, string>();
  const auditLogs: Array<{aksi: string; modul: string; detail: string}> = [];

  function makeSheet(name: string) {
    if (!sheetData.has(name)) sheetData.set(name, []);
    const getRows = () => sheetData.get(name)!;
    return {
      getName: () => name,
      getLastRow: () => getRows().length,
      getLastColumn: () => {
        const rows = getRows();
        return rows.length === 0 ? 0 : Math.max(...rows.map((r) => r.length));
      },
      getRange: (row: number, col: number, numRows = 1, numCols = 1) => ({
        getValues: () => {
          const rows = getRows();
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
          const rows = getRows();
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
          const rows = getRows();
          for (let r = 0; r < vals.length; r++) {
            const idx = row - 1 + r;
            if (!rows[idx]) rows[idx] = [];
            for (let c = 0; c < vals[r].length; c++) {
              rows[idx][col - 1 + c] = vals[r][c];
            }
          }
        },
      }),
      appendRow: (vals: unknown[]) => {
        getRows().push([...vals]);
      },
      deleteRow: (rowNum: number) => {
        getRows().splice(rowNum - 1, 1);
      },
    };
  }

  const registrySheets = new Map<string, ReturnType<typeof makeSheet>>();
  const registrySpreadsheet = {
    getId: () => 'REGISTRY_SS',
    getSheetByName: (name: string) => registrySheets.get(name) || null,
    insertSheet: (name: string) => {
      const sh = makeSheet(name);
      registrySheets.set(name, sh);
      return sh;
    },
  };

  let flushCount = 0;
  let uuidCounter = 0;
  let activeSession: Record<string, unknown> = {
    username: 'owner',
    nama: 'Pemilik',
    email: 'owner@example.com',
    role: 'ADMIN',
    isLicenseOwner: true,
    tenantCode: 'DEFAULT',
  };

  const tenantList = [
    {tenantId: 'T1', code: 'DEFAULT', name: 'Apotek Pusat', status: 'AKTIF', adminEmail: 'owner@example.com', spreadsheetId: 'SS_DEF'},
    {tenantId: 'T2', code: 'TOKO2', name: 'Apotek Cabang', status: 'AKTIF', adminEmail: 'admin2@example.com', spreadsheetId: 'SS_T2'},
  ];

  const context: Record<string, unknown> = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Set,
    Map,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    Utilities: {
      getUuid: () => `uuid-${++uuidCounter}`,
      formatDate: () => '2026-12-25 10:00:00',
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => scriptProps.get(k) ?? null,
        setProperty: (k: string, v: string) => {
          scriptProps.set(k, String(v));
        },
        deleteProperty: (k: string) => {
          scriptProps.delete(k);
        },
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => scriptCache.get(k) ?? null,
        put: (k: string, v: string) => {
          scriptCache.set(k, String(v));
        },
        remove: (k: string) => {
          scriptCache.delete(k);
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => true,
        tryLock: () => true,
        releaseLock: () => {},
      }),
    },
    SpreadsheetApp: {
      flush: () => {
        flushCount += 1;
      },
      openById: () => registrySpreadsheet,
      create: () => registrySpreadsheet,
    },
    ScriptApp: {
      getProjectTriggers: () => [],
    },
    DriveApp: {},
    Session: {
      getScriptTimeZone: () => 'Asia/Jakarta',
    },
    APP: {
      SHEETS: {USERS: 'USERS', SETTINGS: 'SETTINGS'},
      TENANT_REGISTRY_PROP: 'TENANT_REGISTRY_PROP',
      DB_FOLDER_PROP: 'DB_FOLDER_PROP',
    },
    HtmlService: {},
    ContentService: {},
    Logger: {log: () => {}},
  };

  vm.createContext(context);

  // Extract only the exact sections needed for tenant module policy & RBAC verification
  const extractRange = (startMarker: string, endMarker: string) => {
    const startIdx = source.indexOf(startMarker);
    assert.ok(startIdx >= 0, `Missing marker: ${startMarker}`);
    const endIdx = source.indexOf(endMarker, startIdx);
    assert.ok(endIdx > startIdx, `Missing end marker: ${endMarker}`);
    return source.slice(startIdx, endIdx);
  };

  const snippet = [
    'let _TENANT_MODULES_EXEC_CACHE = null;',
    'let _ACTIVE_TENANT = { code: "TOKO2" };',
    'const TENANT_MODULES_SHEET_ = "TENANT_MODULES";',
    'const TENANT_MODULES_HEADERS_ = ["TenantCode","Mode","AllowedFeaturesJson","PresetId","UpdatedAt","UpdatedBy"];',
    'const TENANT_MODULES_CACHE_KEY_ = "APOTEK_TENANT_MODULES_V1";',
    'const TENANT_MODULES_REV_PROP_ = "APOTEK_TENANT_MODULES_REV";',
    'function now_() { return "2026-12-25 10:00:00"; }',
    'function ensureHeaders_(sh, headers) { if (sh.getLastRow() === 0) sh.getRange(1,1,1,headers.length).setValues([headers]); }',
    'function tenantRegistry_() { return { ss: SpreadsheetApp.openById("REGISTRY_SS"), sh: null }; }',
    `function tenantRows_() { return ${JSON.stringify(tenantList)}; }`,
    'function requireSession_() { return __activeSession(); }',
    'function isLicenseOwner_(s) { return !!(s && s.isLicenseOwner); }',
    'function getSetting_() { return ""; }',
    'function setSetting_() {}',
    'function nextDataRevision_() {}',
    'function log_(s, aksi, modul, detail) { __pushLog({ aksi, modul, detail }); }',
    extractRange('function invalidateTenantModulesCache_()', 'function tenantRegistry_()'),
    extractRange('const ACCESS_FEATURES = {', 'function listMaster_('),
  ].join('\n');

  context.__activeSession = () => activeSession;
  context.__pushLog = (entry: {aksi: string; modul: string; detail: string}) => auditLogs.push(entry);

  vm.runInContext(snippet, context);

  return {
    context,
    sheetData,
    scriptCache,
    scriptProps,
    auditLogs,
    getFlushCount: () => flushCount,
    setSession: (s: Record<string, unknown>) => {
      activeSession = s;
    },
    getAccessFeatures: () => vm.runInContext('Object.assign({}, ACCESS_FEATURES)', context) as Record<string, string>,
    call: <T = unknown>(fnName: string, ...args: unknown[]): T =>
      (context[fnName] as (...a: unknown[]) => T)(...args),
  };
}

test('Frontend featureCatalog defines all Backup & Restore parent/child relations and presets', () => {
  for (const key of BACKUP_KEYS) {
    assert.ok(key in DEFAULT_TENANT_FEATURE_CATALOG, `Missing key in catalog: ${key}`);
  }
  assert.deepEqual(FEATURE_CHILDREN_BY_PARENT.backupRestore, [
    'backupRestoreDatabase',
    'backupRestoreImport',
    'backupRestoreMonitoring',
  ]);
  assert.equal(FEATURE_PARENT_BY_CHILD.backupRestoreDatabase, 'backupRestore');
  assert.equal(FEATURE_PARENT_BY_CHILD.backupRestoreImport, 'backupRestore');
  assert.equal(FEATURE_PARENT_BY_CHILD.backupRestoreMonitoring, 'backupRestore');

  // Unchecking parent removes all children
  const afterParentOff = applyHierarchyToggle(new Set(BACKUP_KEYS), 'backupRestore');
  assert.equal(afterParentOff.size, 0);

  // Checking parent restores all children
  const afterParentOn = applyHierarchyToggle(new Set(), 'backupRestore', new Set(Object.keys(DEFAULT_TENANT_FEATURE_CATALOG)));
  for (const key of BACKUP_KEYS) {
    assert.ok(afterParentOn.has(key), `Parent toggle on should enable ${key}`);
  }

  // Checking Monitoring alone enables parent without enabling Database/Import
  const monitoringOnly = applyHierarchyToggle(new Set(), 'backupRestoreMonitoring', new Set(Object.keys(DEFAULT_TENANT_FEATURE_CATALOG)));
  assert.equal(monitoringOnly.has('backupRestore'), true);
  assert.equal(monitoringOnly.has('backupRestoreMonitoring'), true);
  assert.equal(monitoringOnly.has('backupRestoreDatabase'), false);
  assert.equal(monitoringOnly.has('backupRestoreImport'), false);

  // Unchecking Database keeps parent and Monitoring intact
  const dbRemoved = applyHierarchyToggle(new Set(['backupRestore', 'backupRestoreDatabase', 'backupRestoreMonitoring']), 'backupRestoreDatabase');
  assert.equal(dbRemoved.has('backupRestore'), true);
  assert.equal(dbRemoved.has('backupRestoreMonitoring'), true);
  assert.equal(dbRemoved.has('backupRestoreDatabase'), false);

  // Presets check
  const presetById = new Map(TENANT_MODULE_PRESETS.map((p) => [p.id, new Set(p.keys)]));
  for (const key of BACKUP_KEYS) {
    assert.equal(presetById.get('operasional_plus_health')?.has(key), true);
    assert.equal(presetById.get('kasir_stok_dasar')?.has(key), false);
    assert.equal(presetById.get('operasional_standar')?.has(key), false);
    assert.equal(presetById.get('tanpa_backup_audit')?.has(key), false);
  }
});

test('GAS ACCESS_FEATURES matches frontend DEFAULT_TENANT_FEATURE_CATALOG 100%', () => {
  const h = createGasHarness();
  const beKeys = Object.keys(h.getAccessFeatures());
  const feKeys = Object.keys(DEFAULT_TENANT_FEATURE_CATALOG);

  assert.deepEqual(
    feKeys.filter((k) => !beKeys.includes(k)),
    [],
    'Frontend keys missing in GAS ACCESS_FEATURES',
  );
  assert.deepEqual(
    beKeys.filter((k) => !feKeys.includes(k)),
    [],
    'GAS ACCESS_FEATURES keys missing in frontend catalog',
  );
});

test('GAS saveTenantModuleAccess persists Backup & Restore + Monitoring Owner in TENANT_MODULES and flushes', () => {
  const h = createGasHarness();

  // Save CUSTOM with only Monitoring Owner enabled (Database & Import OFF)
  const saved = h.call<{
    ok: boolean;
    mode: string;
    allowedFeatures: string[];
    rejectedFeatures: string[];
    verified: boolean;
    tenantModulesRev: string;
  }>('saveTenantModuleAccess', 'tok', 'TOKO2', {
    mode: 'CUSTOM',
    presetId: 'custom',
    allowedFeatures: ['dashboard', 'backupRestore', 'backupRestoreMonitoring', 'unknownFakeKey'],
  });

  assert.equal(saved.ok, true);
  assert.equal(saved.mode, 'CUSTOM');
  assert.equal(saved.verified, true);
  assert.ok(saved.tenantModulesRev);
  assert.ok(h.getFlushCount() >= 1, 'Expected SpreadsheetApp.flush() to be called');
  assert.deepEqual(saved.rejectedFeatures, ['unknownFakeKey']);
  assert.deepEqual(saved.allowedFeatures, ['dashboard', 'backupRestore', 'backupRestoreMonitoring']);

  // Verify raw TENANT_MODULES sheet table row
  const rows = h.sheetData.get('TENANT_MODULES');
  assert.ok(rows && rows.length === 2);
  assert.equal(rows[1][0], 'TOKO2');
  assert.equal(rows[1][1], 'CUSTOM');
  assert.deepEqual(JSON.parse(String(rows[1][2])), ['dashboard', 'backupRestore', 'backupRestoreMonitoring']);

  // Read back via getTenantModuleAccess
  const readBack = h.call<{mode: string; allowedFeatures: string[]}>('getTenantModuleAccess', 'tok', 'TOKO2');
  assert.equal(readBack.mode, 'CUSTOM');
  assert.deepEqual(readBack.allowedFeatures, ['dashboard', 'backupRestore', 'backupRestoreMonitoring']);

  // Audit log recorded
  assert.equal(h.auditLogs.length, 1);
  assert.equal(h.auditLogs[0].aksi, 'UBAH_MODUL_TENANT');
  assert.equal(h.auditLogs[0].modul, 'TENANT_MODULES');

  // Verify enforcement for non-owner ADMIN of TOKO2
  h.setSession({
    username: 'admin2',
    nama: 'Admin Cabang',
    email: 'admin2@example.com',
    role: 'ADMIN',
    isLicenseOwner: false,
    tenantCode: 'TOKO2',
  });
  const mine = h.call<{features: string[]}>('getMyFeatureAccess', 'tok2');
  assert.equal(mine.features.includes('backupRestore'), true);
  assert.equal(mine.features.includes('backupRestoreMonitoring'), true);
  assert.equal(mine.features.includes('backupRestoreDatabase'), false);
  assert.equal(mine.features.includes('backupRestoreImport'), false);

  assert.equal(h.call('hasFeatureAccess_', {role: 'ADMIN', isLicenseOwner: false, tenantCode: 'TOKO2'}, 'backupRestoreMonitoring'), true);
  assert.equal(h.call('hasFeatureAccess_', {role: 'ADMIN', isLicenseOwner: false, tenantCode: 'TOKO2'}, 'backupRestoreDatabase'), false);
  assert.equal(h.call('hasFeatureAccess_', {role: 'ADMIN', isLicenseOwner: true, tenantCode: 'TOKO2'}, 'backupRestoreDatabase'), true);

  // Switch back to Owner and turn OFF all Backup & Restore features
  h.setSession({
    username: 'owner',
    nama: 'Pemilik',
    email: 'owner@example.com',
    role: 'ADMIN',
    isLicenseOwner: true,
    tenantCode: 'DEFAULT',
  });
  const revBefore = saved.tenantModulesRev;
  const savedOff = h.call<{allowedFeatures: string[]; tenantModulesRev: string}>('saveTenantModuleAccess', 'tok', 'TOKO2', {
    mode: 'CUSTOM',
    presetId: 'custom',
    allowedFeatures: ['dashboard', 'dataIntegrity', 'dataIntegrityRecovery'],
  });
  assert.notEqual(savedOff.tenantModulesRev, revBefore, 'Revision must bump on every save');
  assert.deepEqual(savedOff.allowedFeatures, ['dashboard', 'dataIntegrity', 'dataIntegrityRecovery']);

  // Non-owner ADMIN loses Backup & Restore, but keeps Data Integrity recovery access
  assert.equal(h.call('hasFeatureAccess_', {role: 'ADMIN', isLicenseOwner: false, tenantCode: 'TOKO2'}, 'backupRestore'), false);
  assert.equal(h.call('hasFeatureAccess_', {role: 'ADMIN', isLicenseOwner: false, tenantCode: 'TOKO2'}, 'backupRestoreMonitoring'), false);
  assert.equal(
    h.call('hasFeatureAccess_', {role: 'ADMIN', isLicenseOwner: false, tenantCode: 'TOKO2'}, [
      'backupRestoreMonitoring',
      'dataIntegrity',
      'dataIntegrityRecovery',
    ]),
    true,
  );
});
