import type {TabSessionSnapshot} from './apotekApi';

export const OFFLINE_SESSION_VAULT_KEY = 'apotek_offline_session_vault_v1';
export const OFFLINE_VAULT_VERSION = 1;
export const OFFLINE_VAULT_PBKDF2_ITERATIONS = 150_000;
export const OFFLINE_VAULT_MAX_ATTEMPTS = 5;
export const OFFLINE_VAULT_DEFAULT_TTL_DAYS = 7;

const MIN_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const DAY_MS = 24 * 60 * 60 * 1000;

const WEAK_PINS = new Set([
  '000000',
  '111111',
  '222222',
  '333333',
  '444444',
  '555555',
  '666666',
  '777777',
  '888888',
  '999999',
  '123456',
  '654321',
  '012345',
  '543210',
  '121212',
  '112233',
]);

export interface OfflineVaultUserHint {
  nama: string;
  email: string;
  role: string;
  tenantName?: string;
  tenantCode?: string;
}

interface StoredOfflineVaultRecord {
  version: number;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  endpoint: string;
  savedAt: number;
  expiresAt: number;
  failedAttempts: number;
  lockedUntil: number;
  userHint: OfflineVaultUserHint;
}

export interface OfflineVaultMeta {
  exists: boolean;
  supported: boolean;
  endpointMatches: boolean;
  savedAt: number;
  expiresAt: number;
  isExpired: boolean;
  failedAttempts: number;
  maxAttempts: number;
  remainingAttempts: number;
  lockedUntil: number;
  isLocked: boolean;
  lockRemainingSec: number;
  userHint: OfflineVaultUserHint | null;
}

export interface OfflineVaultPayload extends TabSessionSnapshot {
  vaultSavedAt: number;
  vaultExpiresAt: number;
}

export type OfflineVaultUnlockResult =
  | {ok: true; payload: OfflineVaultPayload}
  | {
      ok: false;
      reason:
        | 'UNSUPPORTED'
        | 'MISSING'
        | 'EXPIRED'
        | 'ENDPOINT_MISMATCH'
        | 'LOCKED'
        | 'WRONG_PIN'
        | 'WIPED'
        | 'CORRUPT';
      message: string;
      meta: OfflineVaultMeta;
    };

function getSubtleCrypto(): SubtleCrypto | null {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
      return globalThis.crypto.subtle;
    }
  } catch {
    // Ignore restricted environments
  }
  return null;
}

function getStorage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch {
    // Ignore restricted environments
  }
  return null;
}

export function isOfflineVaultSupported(): boolean {
  return Boolean(getSubtleCrypto() && getStorage() && typeof TextEncoder !== 'undefined' && typeof TextDecoder !== 'undefined');
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function emptyMeta(supported = isOfflineVaultSupported()): OfflineVaultMeta {
  return {
    exists: false,
    supported,
    endpointMatches: true,
    savedAt: 0,
    expiresAt: 0,
    isExpired: false,
    failedAttempts: 0,
    maxAttempts: OFFLINE_VAULT_MAX_ATTEMPTS,
    remainingAttempts: OFFLINE_VAULT_MAX_ATTEMPTS,
    lockedUntil: 0,
    isLocked: false,
    lockRemainingSec: 0,
    userHint: null,
  };
}

function readRawVaultRecord(): StoredOfflineVaultRecord | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(OFFLINE_SESSION_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOfflineVaultRecord>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== OFFLINE_VAULT_VERSION ||
      parsed.kdf !== 'PBKDF2-SHA256' ||
      typeof parsed.iterations !== 'number' ||
      !Number.isFinite(parsed.iterations) ||
      parsed.iterations < 100_000 ||
      typeof parsed.salt !== 'string' ||
      !parsed.salt ||
      typeof parsed.iv !== 'string' ||
      !parsed.iv ||
      typeof parsed.ciphertext !== 'string' ||
      !parsed.ciphertext ||
      typeof parsed.endpoint !== 'string' ||
      !parsed.endpoint ||
      typeof parsed.expiresAt !== 'number' ||
      !parsed.userHint ||
      typeof parsed.userHint !== 'object'
    ) {
      return null;
    }
    return {
      version: OFFLINE_VAULT_VERSION,
      kdf: 'PBKDF2-SHA256',
      iterations: Math.floor(parsed.iterations),
      salt: parsed.salt,
      iv: parsed.iv,
      ciphertext: parsed.ciphertext,
      endpoint: parsed.endpoint,
      savedAt: Number(parsed.savedAt || 0),
      expiresAt: Number(parsed.expiresAt || 0),
      failedAttempts: Math.max(0, Math.floor(Number(parsed.failedAttempts || 0))),
      lockedUntil: Math.max(0, Number(parsed.lockedUntil || 0)),
      userHint: {
        nama: String(parsed.userHint.nama || 'Pengguna').slice(0, 120),
        email: String(parsed.userHint.email || '').slice(0, 160),
        role: String(parsed.userHint.role || '').slice(0, 40),
        tenantName: parsed.userHint.tenantName ? String(parsed.userHint.tenantName).slice(0, 120) : undefined,
        tenantCode: parsed.userHint.tenantCode ? String(parsed.userHint.tenantCode).slice(0, 60) : undefined,
      },
    };
  } catch {
    return null;
  }
}

function writeRawVaultRecord(record: StoredOfflineVaultRecord): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(OFFLINE_SESSION_VAULT_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function clearOfflineSessionVault(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(OFFLINE_SESSION_VAULT_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function validateOfflinePin(pin: string): {valid: boolean; error?: string} {
  const clean = String(pin || '');
  if (!/^\d{6}$/.test(clean)) {
    return {valid: false, error: 'PIN sesi offline harus terdiri dari 6 digit angka.'};
  }
  if (/^(\d)\1{5}$/.test(clean) || WEAK_PINS.has(clean)) {
    return {
      valid: false,
      error: 'PIN terlalu mudah ditebak. Gunakan kombinasi 6 angka yang lebih acak.',
    };
  }
  return {valid: true};
}

export function buildMetaFromRecord(
  record: StoredOfflineVaultRecord | null,
  activeEndpoint?: string,
  now = Date.now(),
): OfflineVaultMeta {
  const supported = isOfflineVaultSupported();
  if (!record) return emptyMeta(supported);
  const endpointMatches = !activeEndpoint || record.endpoint === activeEndpoint;
  const isExpired = !Number.isFinite(record.expiresAt) || now >= record.expiresAt;
  const lockedUntil = record.lockedUntil > now ? record.lockedUntil : 0;
  const isLocked = lockedUntil > now;
  const lockRemainingSec = isLocked ? Math.ceil((lockedUntil - now) / 1000) : 0;
  const failedAttempts = Math.min(OFFLINE_VAULT_MAX_ATTEMPTS, Math.max(0, record.failedAttempts));
  return {
    exists: true,
    supported,
    endpointMatches,
    savedAt: record.savedAt,
    expiresAt: record.expiresAt,
    isExpired,
    failedAttempts,
    maxAttempts: OFFLINE_VAULT_MAX_ATTEMPTS,
    remainingAttempts: Math.max(0, OFFLINE_VAULT_MAX_ATTEMPTS - failedAttempts),
    lockedUntil,
    isLocked,
    lockRemainingSec,
    userHint: record.userHint,
  };
}

export function getOfflineVaultMeta(activeEndpoint?: string, now = Date.now()): OfflineVaultMeta {
  return buildMetaFromRecord(readRawVaultRecord(), activeEndpoint, now);
}

async function deriveAesKeyFromPin(
  pin: string,
  salt: Uint8Array,
  iterations: number,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  if (!subtle) {
    throw new Error('Perangkat ini tidak mendukung enkripsi Web Crypto API.');
  }
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const saltBuffer = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {name: 'AES-GCM', length: 256},
    false,
    usages,
  );
}

export function resolveTenantDisplayHint(
  tenant: Record<string, unknown> | null | undefined,
  user: TabSessionSnapshot['user'],
): {tenantName?: string; tenantCode?: string} {
  const rawName =
    (tenant && typeof tenant.nama === 'string' && tenant.nama) ||
    (tenant && typeof tenant.namaApotek === 'string' && tenant.namaApotek) ||
    (tenant && typeof tenant.name === 'string' && tenant.name) ||
    (typeof (user as {tenantName?: unknown})?.tenantName === 'string'
      ? String((user as {tenantName?: string}).tenantName)
      : '');
  const rawCode =
    (tenant && typeof tenant.kode === 'string' && tenant.kode) ||
    (tenant && typeof tenant.code === 'string' && tenant.code) ||
    (tenant && typeof tenant.tenantCode === 'string' && tenant.tenantCode) ||
    (typeof user?.tenantCode === 'string' ? user.tenantCode : '');
  return {
    tenantName: rawName.trim() || undefined,
    tenantCode: rawCode.trim() || undefined,
  };
}

export async function saveOfflineSessionVault(
  pin: string,
  snapshot: TabSessionSnapshot,
  options?: {ttlDays?: number; ttlMs?: number; iterations?: number; now?: number},
): Promise<OfflineVaultMeta> {
  const validation = validateOfflinePin(pin);
  if (!validation.valid) {
    throw new Error(validation.error || 'PIN tidak valid.');
  }
  const subtle = getSubtleCrypto();
  if (!subtle || !getStorage()) {
    throw new Error('Browser ini tidak mendukung penyimpanan sesi offline terenkripsi.');
  }
  if (!snapshot?.endpoint || !snapshot?.accessToken || !snapshot?.refreshToken || !snapshot?.user) {
    throw new Error('Data sesi aktif tidak lengkap untuk disimpan secara offline.');
  }

  const now = options?.now ?? Date.now();
  const requestedTtlMs =
    typeof options?.ttlMs === 'number'
      ? options.ttlMs
      : (options?.ttlDays ?? OFFLINE_VAULT_DEFAULT_TTL_DAYS) * DAY_MS;
  const ttlMs = Math.min(MAX_TTL_MS, Math.max(MIN_TTL_MS, Math.floor(requestedTtlMs)));
  const expiresAt = now + ttlMs;
  const iterations = Math.max(100_000, Math.floor(options?.iterations ?? OFFLINE_VAULT_PBKDF2_ITERATIONS));

  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKeyFromPin(pin, salt, iterations, ['encrypt']);
  const payload: OfflineVaultPayload = {
    endpoint: snapshot.endpoint,
    accessToken: snapshot.accessToken,
    refreshToken: snapshot.refreshToken,
    accessDeadline: Number(snapshot.accessDeadline || 0),
    user: snapshot.user,
    tenant: snapshot.tenant || null,
    features: Array.isArray(snapshot.features) ? snapshot.features : undefined,
    profileComplete: snapshot.profileComplete,
    profileMissing: Array.isArray(snapshot.profileMissing) ? snapshot.profileMissing : undefined,
    savedAt: now,
    lastActivityAt: now,
    vaultSavedAt: now,
    vaultExpiresAt: expiresAt,
  };

  const encoder = new TextEncoder();
  const plaintext = encoder.encode(JSON.stringify(payload));
  const ivBuffer = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const cipherBuffer = await subtle.encrypt({name: 'AES-GCM', iv: ivBuffer}, key, plaintext);
  const tenantHint = resolveTenantDisplayHint(snapshot.tenant, snapshot.user);

  const record: StoredOfflineVaultRecord = {
    version: OFFLINE_VAULT_VERSION,
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    endpoint: snapshot.endpoint,
    savedAt: now,
    expiresAt,
    failedAttempts: 0,
    lockedUntil: 0,
    userHint: {
      nama: String(snapshot.user.nama || 'Pengguna').slice(0, 120),
      email: String(snapshot.user.email || '').slice(0, 160),
      role: String(snapshot.user.role || '').slice(0, 40),
      ...tenantHint,
    },
  };

  if (!writeRawVaultRecord(record)) {
    throw new Error('Gagal menyimpan sesi terenkripsi ke penyimpanan perangkat.');
  }
  return buildMetaFromRecord(record, snapshot.endpoint, now);
}

function getLockoutDurationMs(failedAttempts: number): number {
  if (failedAttempts === 3) return 30_000; // 30s cooldown
  if (failedAttempts === 4) return 120_000; // 2m cooldown
  return 0;
}

export async function unlockOfflineSessionVault(
  pin: string,
  activeEndpoint?: string,
  now = Date.now(),
): Promise<OfflineVaultUnlockResult> {
  if (!isOfflineVaultSupported()) {
    return {
      ok: false,
      reason: 'UNSUPPORTED',
      message: 'Browser ini tidak mendukung dekripsi sesi offline.',
      meta: emptyMeta(false),
    };
  }
  const record = readRawVaultRecord();
  if (!record) {
    return {
      ok: false,
      reason: 'MISSING',
      message: 'Belum ada sesi offline terenkripsi di perangkat ini.',
      meta: emptyMeta(true),
    };
  }
  const currentMeta = buildMetaFromRecord(record, activeEndpoint, now);
  if (activeEndpoint && record.endpoint !== activeEndpoint) {
    return {
      ok: false,
      reason: 'ENDPOINT_MISMATCH',
      message: 'Endpoint server berubah. Hapus PIN lama dan login ulang secara online.',
      meta: currentMeta,
    };
  }
  if (currentMeta.isExpired) {
    clearOfflineSessionVault();
    return {
      ok: false,
      reason: 'EXPIRED',
      message: 'Masa aktif sesi offline telah berakhir. Silakan login kembali saat online.',
      meta: emptyMeta(true),
    };
  }
  if (currentMeta.isLocked) {
    return {
      ok: false,
      reason: 'LOCKED',
      message: `Terlalu banyak percobaan salah. Coba lagi dalam ${currentMeta.lockRemainingSec} detik.`,
      meta: currentMeta,
    };
  }

  const cleanPin = String(pin || '');
  if (!/^\d{4,8}$/.test(cleanPin)) {
    return {
      ok: false,
      reason: 'WRONG_PIN',
      message: 'Masukkan 6 digit angka PIN sesi offline Anda.',
      meta: currentMeta,
    };
  }

  const subtle = getSubtleCrypto()!;
  try {
    const salt = base64ToBytes(record.salt);
    const iv = base64ToBytes(record.iv);
    const ciphertext = base64ToBytes(record.ciphertext);
    const key = await deriveAesKeyFromPin(cleanPin, salt, record.iterations, ['decrypt']);
    const ivBuffer = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
    const cipherBuffer = ciphertext.buffer.slice(
      ciphertext.byteOffset,
      ciphertext.byteOffset + ciphertext.byteLength,
    ) as ArrayBuffer;
    const plainBuffer = await subtle.decrypt({name: 'AES-GCM', iv: ivBuffer}, key, cipherBuffer);
    const parsed = JSON.parse(new TextDecoder().decode(plainBuffer)) as OfflineVaultPayload;

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.endpoint !== record.endpoint ||
      !parsed.accessToken ||
      !parsed.refreshToken ||
      !parsed.user
    ) {
      clearOfflineSessionVault();
      return {
        ok: false,
        reason: 'CORRUPT',
        message: 'Data sesi offline tidak valid dan telah dihapus. Silakan login online.',
        meta: emptyMeta(true),
      };
    }

    // Reset failed attempts after a successful unlock
    if (record.failedAttempts > 0 || record.lockedUntil > 0) {
      writeRawVaultRecord({
        ...record,
        failedAttempts: 0,
        lockedUntil: 0,
      });
    }

    return {
      ok: true,
      payload: {
        ...parsed,
        lastActivityAt: now,
      },
    };
  } catch {
    const nextFailed = record.failedAttempts + 1;
    if (nextFailed >= OFFLINE_VAULT_MAX_ATTEMPTS) {
      clearOfflineSessionVault();
      return {
        ok: false,
        reason: 'WIPED',
        message:
          'PIN salah 5 kali berturut-turut. Demi keamanan, sesi offline terenkripsi telah dihapus. Silakan login ulang saat online.',
        meta: emptyMeta(true),
      };
    }
    const cooldownMs = getLockoutDurationMs(nextFailed);
    const updated: StoredOfflineVaultRecord = {
      ...record,
      failedAttempts: nextFailed,
      lockedUntil: cooldownMs > 0 ? now + cooldownMs : 0,
    };
    writeRawVaultRecord(updated);
    const nextMeta = buildMetaFromRecord(updated, activeEndpoint, now);
    const cooldownMsg =
      cooldownMs > 0 ? ` Tunggu ${Math.ceil(cooldownMs / 1000)} detik sebelum mencoba lagi.` : '';
    return {
      ok: false,
      reason: 'WRONG_PIN',
      message: `PIN salah. Sisa ${nextMeta.remainingAttempts} percobaan.${cooldownMsg}`,
      meta: nextMeta,
    };
  }
}

export function formatOfflineVaultExpiryId(expiresAt: number): string {
  if (!expiresAt || !Number.isFinite(expiresAt)) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(expiresAt));
  } catch {
    return new Date(expiresAt).toLocaleString();
  }
}
