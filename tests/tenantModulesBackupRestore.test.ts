import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  DEFAULT_TENANT_FEATURE_CATALOG,
  FEATURE_CATALOG_CATEGORIES,
  FEATURE_CHILDREN_BY_PARENT,
  FEATURE_PARENT_BY_CHILD,
  TENANT_MODULE_PRESETS,
  applyHierarchyToggle,
  getAllKeysInCategory,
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
  const tenantSettings = new Map<string, string>();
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
      create: () => {
        throw new Error('MOCK_REACHED_CREATE');
      },
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({
        timeBased: () => ({
          everyDays: () => ({
            atHour: () => ({
              create: () => ({}),
            }),
          }),
        }),
      }),
      deleteTrigger: () => {},
    },
    DriveApp: {
      getFileById: () => {
        throw new Error('MOCK_REACHED_DRIVE');
      },
    },
    Session: {
      getScriptTimeZone: () => 'Asia/Jakarta',
    },
    APP: {
      SHEETS: {USERS: 'USERS', SETTINGS: 'SETTINGS'},
      TENANT_REGISTRY_PROP: 'TENANT_REGISTRY_PROP',
      DB_FOLDER_PROP: 'DB_FOLDER_PROP',
    },
    DATA_ARCHIVE_: {SOURCES: []},
    HtmlService: {},
    ContentService: {},
    Logger: {log: () => {}},
  };

  vm.createContext(context);

  const extractRange = (startMarker: string, endMarker: string) => {
    const startIdx = source.indexOf(startMarker);
    assert.ok(startIdx >= 0, `Missing marker: ${startMarker}`);
    const endIdx = source.indexOf(endMarker, startIdx);
    assert.ok(endIdx > startIdx, `Missing end marker: ${endMarker}`);
    return source.slice(startIdx, endIdx);
  };

  const extractLine = (fnSignature: string) => {
    const line = source.split(/\r?\n/).find((l) => l.startsWith(fnSignature));
    assert.ok(line, `Missing function line: ${fnSignature}`);
    return line;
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
    'function normalizeLicenseEmail_(e) { return String(e || "").trim().toLowerCase(); }',
    'function requireSession_() { return __activeSession(); }',
    'function isLicenseOwner_(s) { return !!(s && s.isLicenseOwner); }',
    'function getSetting_(k) { return __getSetting(k); }',
    'function setSetting_(k, v) { __setSetting(k, v); }',
    'function nextDataRevision_() {}',
    'function tenantPropGet_() { return ""; }',
    'function getApotekStorageFolder_() { return { getName: () => "BACKUP_FOLDER" }; }',
    'function createAutomaticBackup_() { return { ok: true, name: "backup.json" }; }',
    'function appendAuditFast_(s, aksi, modul, detail) { __pushLog({ aksi, modul, detail }); }',
    'function db_() { return { getId: () => "SS_T2", getSheetByName: () => null }; }',
    'function backupChecksum_() { return "CHK_OK"; }',
    'function validateBackupPayload_() { return { checksumValid: true, checksumRequired: true, counts: {}, totalRows: 0, totalCells: 0, plan: [] }; }',
    'function importFullBackupForSession_() { return { ok: true, restored: true }; }',
    'function log_(s, aksi, modul, detail) { __pushLog({ aksi, modul, detail }); }',
    extractRange('function invalidateTenantModulesCache_()', 'function tenantRegistry_()'),
    extractRange('function listTenants(token){', 'function getTenantLicenseDetails('),
    extractRange('const ACCESS_FEATURES = {', 'function listMaster_('),
    extractRange('function validateBackupDryRun(token, backup) {', '/**\r\n * Failure Injection'),
    extractRange('function runTahap4DFailureInjectionSuite(token) {', 'const started=Date.now(),results=[]'),
    '  return { ok: true, passed: 7 }; }',
    extractRange('function exportFullBackup(token) {', '/** Pulihkan data operasional'),
    extractRange('function importFullBackup(token, backup) {', '/** Restore internal'),
    extractRange('function configureAutomaticBackup(token){', 'function runAutomaticBackupNow('),
    extractLine('function runAutomaticBackupNow(token){'),
    extractLine('function getBackupStatus(token){'),
  ].join('\n');

  context.__activeSession = () => activeSession;
  context.__pushLog = (entry: {aksi: string; modul: string; detail: string}) => auditLogs.push(entry);
  context.__getSetting = (k: string) => tenantSettings.get(k) ?? '';
  context.__setSetting = (k: string, v: string) => tenantSettings.set(k, String(v));

  vm.runInContext(snippet, context);

  return {
    source,
    context,
    sheetData,
    scriptCache,
    scriptProps,
    tenantSettings,
    auditLogs,
    getFlushCount: () => flushCount,
    setSession: (s: Record<string, unknown>) => {
      activeSession = s;
    },
    getAccessFeatures: () =>
      vm.runInContext('Object.assign({}, ACCESS_FEATURES)', context) as Record<string, string>,
    call: <T = unknown>(fnName: string, ...args: unknown[]): T =>
      (context[fnName] as (...a: unknown[]) => T)(...args),
  };
}

test('Catalog tree, DEFAULT_TENANT_FEATURE_CATALOG, and GAS ACCESS_FEATURES have 100% 73-key parity', () => {
  const h = createGasHarness();
  const beKeys = Object.keys(h.getAccessFeatures());
  const feKeys = Object.keys(DEFAULT_TENANT_FEATURE_CATALOG);
  const treeKeys = FEATURE_CATALOG_CATEGORIES.flatMap((cat) => getAllKeysInCategory(cat));

  assert.equal(feKeys.length, 73);
  assert.equal(new Set(feKeys).size, feKeys.length, 'Duplicate key in DEFAULT_TENANT_FEATURE_CATALOG');
  assert.equal(new Set(beKeys).size, beKeys.length, 'Duplicate key in GAS ACCESS_FEATURES');
  assert.equal(new Set(treeKeys).size, treeKeys.length, 'Duplicate key in FEATURE_CATALOG_CATEGORIES');

  assert.deepEqual(feKeys.filter((k) => !beKeys.includes(k)), []);
  assert.deepEqual(beKeys.filter((k) => !feKeys.includes(k)), []);
  assert.deepEqual(feKeys.filter((k) => !treeKeys.includes(k)), []);
  assert.deepEqual(treeKeys.filter((k) => !feKeys.includes(k)), []);
});

test('Frontend Backup & Restore parent/child toggle hierarchy and presets are consistent', () => {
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

  const allSet = new Set(Object.keys(DEFAULT_TENANT_FEATURE_CATALOG));
  assert.equal(applyHierarchyToggle(new Set(BACKUP_KEYS), 'backupRestore').size, 0);

  const afterParentOn = applyHierarchyToggle(new Set(), 'backupRestore', allSet);
  for (const key of BACKUP_KEYS) {
    assert.ok(afterParentOn.has(key), `Parent toggle on should enable ${key}`);
  }

  const monitoringOnly = applyHierarchyToggle(new Set(), 'backupRestoreMonitoring', allSet);
  assert.equal(monitoringOnly.has('backupRestore'), true);
  assert.equal(monitoringOnly.has('backupRestoreMonitoring'), true);
  assert.equal(monitoringOnly.has('backupRestoreDatabase'), false);
  assert.equal(monitoringOnly.has('backupRestoreImport'), false);

  const presetById = new Map(TENANT_MODULE_PRESETS.map((p) => [p.id, new Set(p.keys)]));
  for (const key of BACKUP_KEYS) {
    assert.equal(presetById.get('operasional_plus_health')?.has(key), true);
    assert.equal(presetById.get('kasir_stok_dasar')?.has(key), false);
    assert.equal(presetById.get('operasional_standar')?.has(key), false);
    assert.equal(presetById.get('tanpa_backup_audit')?.has(key), false);
  }
});

test('GAS saveTenantModuleAccess, listTenants, RBAC interaction, and Backup endpoints enforce all sub-features', () => {
  const h = createGasHarness();
  const ownerSession = {
    username: 'owner',
    nama: 'Pemilik',
    email: 'owner@example.com',
    role: 'ADMIN',
    isLicenseOwner: true,
    tenantCode: 'DEFAULT',
  };
  const tenantAdminSession = {
    username: 'admin2',
    nama: 'Admin Cabang',
    email: 'admin2@example.com',
    role: 'ADMIN',
    isLicenseOwner: false,
    tenantCode: 'TOKO2',
  };

  // 1. Save CUSTOM with only Monitoring Owner enabled (Database & Import OFF)
  h.setSession(ownerSession);
  const saved = h.call<{
    ok: boolean;
    mode: string;
    allowedFeatures: string[];
    rejectedFeatures: string[];
    verified: boolean;
    totalFeaturesCount: number;
    tenantModulesRev: string;
  }>('saveTenantModuleAccess', 'tok', 'TOKO2', {
    mode: 'CUSTOM',
    presetId: 'custom',
    allowedFeatures: [
      'dashboard',
      'users',
      'usersRbacManage',
      'backupRestore',
      'backupRestoreMonitoring',
      'unknownFakeKey',
    ],
  });

  assert.equal(saved.ok, true);
  assert.equal(saved.verified, true);
  assert.equal(saved.totalFeaturesCount, 73);
  assert.ok(h.getFlushCount() >= 1);
  assert.deepEqual(saved.rejectedFeatures, ['unknownFakeKey']);
  assert.deepEqual(saved.allowedFeatures, [
    'dashboard',
    'users',
    'usersRbacManage',
    'backupRestore',
    'backupRestoreMonitoring',
  ]);

  // Check listTenants count reflects saved row immediately
  const tenants = h.call<Array<{code: string; moduleMode: string; enabledFeaturesCount: number; totalFeaturesCount: number}>>('listTenants', 'tok');
  const toko2 = tenants.find((t) => t.code === 'TOKO2');
  assert.ok(toko2);
  assert.equal(toko2.moduleMode, 'CUSTOM');
  assert.equal(toko2.enabledFeaturesCount, 5);
  assert.equal(toko2.totalFeaturesCount, 73);

  // 2. Real endpoint enforcement for non-owner ADMIN with Monitoring ONLY
  h.setSession(tenantAdminSession);
  assert.doesNotThrow(() => h.call('configureAutomaticBackup', 't'));
  assert.doesNotThrow(() => h.call('runAutomaticBackupNow', 't'));
  assert.doesNotThrow(() => h.call('validateBackupDryRun', 't', {}));
  assert.doesNotThrow(() => h.call('runTahap4DFailureInjectionSuite', 't'));
  assert.doesNotThrow(() => h.call('getBackupStatus', 't'));
  assert.throws(() => h.call('exportFullBackup', 't'), /cadangan database/i);
  assert.throws(() => h.call('importFullBackup', 't', {}), /Backup & Restore Database/i);

  // RBAC modal for tenant ADMIN must NOT expose disabled Backup & Restore Database/Import
  const rbacView = h.call<{features: Record<string, string>}>('getFeatureAccess', 't');
  assert.equal('backupRestoreMonitoring' in rbacView.features, true);
  assert.equal('backupRestoreDatabase' in rbacView.features, false);
  assert.equal('backupRestoreImport' in rbacView.features, false);

  // Tenant ADMIN attempting to sneak backupRestoreDatabase into RBAC save is filtered out
  h.call('saveFeatureAccess', 't', {
    roles: {APOTEKER: ['dashboard', 'backupRestoreMonitoring', 'backupRestoreDatabase']},
  });
  const savedRbac = JSON.parse(h.tenantSettings.get('ACCESS_FEATURES') || '{}');
  assert.equal(savedRbac.APOTEKER.includes('backupRestoreMonitoring'), true);
  assert.equal(savedRbac.APOTEKER.includes('backupRestoreDatabase'), false);

  // 3. Switch to Database ONLY (Monitoring & Import OFF)
  h.setSession(ownerSession);
  h.call('saveTenantModuleAccess', 'tok', 'TOKO2', {
    mode: 'CUSTOM',
    presetId: 'custom',
    allowedFeatures: ['dashboard', 'backupRestore', 'backupRestoreDatabase'],
  });
  h.setSession(tenantAdminSession);
  assert.doesNotThrow(() => h.call('exportFullBackup', 't'));
  assert.doesNotThrow(() => h.call('getBackupStatus', 't'));
  assert.throws(() => h.call('importFullBackup', 't', {}), /Restore Timpa Database/i);
  assert.throws(() => h.call('configureAutomaticBackup', 't'), /Ketahanan Data/i);
  assert.throws(() => h.call('runAutomaticBackupNow', 't'), /Backup Drive/i);
  assert.throws(() => h.call('validateBackupDryRun', 't', {}), /Dry-Run/i);
  assert.throws(() => h.call('runTahap4DFailureInjectionSuite', 't'), /Failure Injection/i);

  // 4. Turn OFF Backup & Restore completely, keep Data Integrity Recovery ON (non-regression)
  h.setSession(ownerSession);
  const revBefore = saved.tenantModulesRev;
  const savedNoBackup = h.call<{tenantModulesRev: string}>('saveTenantModuleAccess', 'tok', 'TOKO2', {
    mode: 'CUSTOM',
    presetId: 'custom',
    allowedFeatures: ['dashboard', 'dataIntegrity', 'dataIntegrityRecovery'],
  });
  assert.notEqual(savedNoBackup.tenantModulesRev, revBefore);

  h.setSession(tenantAdminSession);
  assert.throws(() => h.call('exportFullBackup', 't'), /Backup & Restore/i);
  assert.throws(() => h.call('importFullBackup', 't', {}), /Backup & Restore/i);
  assert.throws(() => h.call('configureAutomaticBackup', 't'), /Backup & Restore/i);
  assert.doesNotThrow(() => h.call('getBackupStatus', 't'));
  assert.doesNotThrow(() => h.call('validateBackupDryRun', 't', {}));

  // 5. License Owner always bypasses tenant restrictions
  h.setSession(ownerSession);
  assert.doesNotThrow(() => h.call('exportFullBackup', 't'));
  assert.doesNotThrow(() => h.call('importFullBackup', 't', {}));
  assert.doesNotThrow(() => h.call('configureAutomaticBackup', 't'));

  // 6. Switch back to ALL mode restores all 73 features
  const restoredAll = h.call<{mode: string; allowedFeatures: string[]}>('saveTenantModuleAccess', 'tok', 'TOKO2', {
    mode: 'ALL',
  });
  assert.equal(restoredAll.mode, 'ALL');
  assert.equal(restoredAll.allowedFeatures.length, 73);
});

test('Frontend apotekApi cache invalidation policy syncs tenantModules reads and mutations', () => {
  const apiSource = fs.readFileSync(path.resolve(process.cwd(), 'src/services/apotekApi.ts'), 'utf8');
  assert.match(apiSource, /saveTenantModuleAccess:\s*\['tenantModules',\s*'global',\s*'auth'\]/);
  assert.match(apiSource, /getTenantModuleAccess:\s*\{domains:\s*\['tenantModules'/);
  assert.match(apiSource, /getMyFeatureAccess:\s*\{domains:\s*\['auth',\s*'tenantModules'/);
  assert.match(apiSource, /getFeatureAccess:\s*\{domains:\s*\['auth',\s*'tenantModules'/);
  assert.match(apiSource, /listTenants:\s*\{domains:\s*\['tenantModules'/);
});
