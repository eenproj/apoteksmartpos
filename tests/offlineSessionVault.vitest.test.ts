import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import type {TabSessionSnapshot} from '../src/services/apotekApi';
import {
  clearOfflineSessionVault,
  getOfflineVaultMeta,
  OFFLINE_SESSION_VAULT_KEY,
  OFFLINE_VAULT_MAX_ATTEMPTS,
  saveOfflineSessionVault,
  unlockOfflineSessionVault,
  validateOfflineCredentials,
} from '../src/services/offlineSessionVault';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const SAMPLE_ENDPOINT = 'https://script.google.com/macros/s/AKfycbTestExample123/exec';
const SAMPLE_EMAIL = 'kasir@apoteksehat.id';
const SAMPLE_PASSWORD = 'PasswordKuat#2026';
const SAMPLE_SNAPSHOT: TabSessionSnapshot = {
  endpoint: SAMPLE_ENDPOINT,
  accessToken: 'SECRET_ACCESS_TOKEN_XYZ_987',
  refreshToken: 'SECRET_REFRESH_TOKEN_ABC_654',
  accessDeadline: Date.now() + 3_600_000,
  user: {
    id: 'USR-001',
    nama: 'Siti Kasir',
    email: SAMPLE_EMAIL,
    role: 'KASIR',
    tenantCode: 'APT-01',
    tenantName: 'Apotek Sehat Sentosa',
  },
  tenant: {
    nama: 'Apotek Sehat Sentosa',
    kode: 'APT-01',
  },
  features: ['dashboard', 'kasir', 'penjualan'],
  profileComplete: true,
  profileMissing: [],
  savedAt: 1_700_000_000_000,
  lastActivityAt: 1_700_000_000_000,
};

describe('offlineSessionVault (encrypted local email + password unlock)', () => {
  const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: createMemoryStorage(),
    });
  });

  afterEach(() => {
    clearOfflineSessionVault();
    if (originalLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
    }
  });

  it('validates email and password inputs', () => {
    expect(validateOfflineCredentials(SAMPLE_EMAIL, SAMPLE_PASSWORD).valid).toBe(true);
    expect(validateOfflineCredentials('', SAMPLE_PASSWORD).valid).toBe(false);
    expect(validateOfflineCredentials('invalid-email', SAMPLE_PASSWORD).valid).toBe(false);
    expect(validateOfflineCredentials(SAMPLE_EMAIL, '').valid).toBe(false);
  });

  it('encrypts session without storing plaintext password or tokens and unlocks case-insensitively on email', async () => {
    const now = 1_700_000_000_000;
    const meta = await saveOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_SNAPSHOT, {
      ttlDays: 7,
      now,
      iterations: 100_000,
    });

    expect(meta.exists).toBe(true);
    expect(meta.isExpired).toBe(false);
    expect(meta.endpointMatches).toBe(true);
    expect(meta.userHint?.nama).toBe('Siti Kasir');
    expect(meta.userHint?.email).toBe(SAMPLE_EMAIL);
    expect(meta.userHint?.tenantName).toBe('Apotek Sehat Sentosa');

    const rawStored = localStorage.getItem(OFFLINE_SESSION_VAULT_KEY) || '';
    expect(rawStored.length).toBeGreaterThan(0);
    expect(rawStored).not.toContain(SAMPLE_PASSWORD);
    expect(rawStored).not.toContain(SAMPLE_SNAPSHOT.accessToken);
    expect(rawStored).not.toContain(SAMPLE_SNAPSHOT.refreshToken);

    const unlocked = await unlockOfflineSessionVault(
      '  Kasir@ApotekSehat.ID ',
      SAMPLE_PASSWORD,
      SAMPLE_ENDPOINT,
      now + 60_000,
    );
    expect(unlocked.ok).toBe(true);
    if (unlocked.ok) {
      expect(unlocked.payload.accessToken).toBe(SAMPLE_SNAPSHOT.accessToken);
      expect(unlocked.payload.refreshToken).toBe(SAMPLE_SNAPSHOT.refreshToken);
      expect(unlocked.payload.user.email).toBe(SAMPLE_EMAIL);
      expect(unlocked.payload.features).toEqual(['dashboard', 'kasir', 'penjualan']);
    }
  });

  it('rejects a different email without counting toward password wipe limit', async () => {
    const now = 1_700_000_000_000;
    await saveOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_SNAPSHOT, {
      ttlDays: 7,
      now,
      iterations: 100_000,
    });

    const other = await unlockOfflineSessionVault(
      'oranglain@apoteksehat.id',
      SAMPLE_PASSWORD,
      SAMPLE_ENDPOINT,
      now + 1000,
    );
    expect(other.ok).toBe(false);
    if (!other.ok) {
      expect(other.reason).toBe('EMAIL_MISMATCH');
      expect(other.meta.failedAttempts).toBe(0);
    }
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, now + 2000).failedAttempts).toBe(0);
  });

  it('tracks wrong password attempts, enforces cooldown lockout, and wipes vault on max attempts', async () => {
    const now = 1_700_000_000_000;
    await saveOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_SNAPSHOT, {
      ttlDays: 3,
      now,
      iterations: 100_000,
    });

    const w1 = await unlockOfflineSessionVault(SAMPLE_EMAIL, 'Salah1!', SAMPLE_ENDPOINT, now + 1000);
    expect(w1.ok).toBe(false);
    if (!w1.ok) {
      expect(w1.reason).toBe('WRONG_CREDENTIALS');
      expect(w1.meta.remainingAttempts).toBe(OFFLINE_VAULT_MAX_ATTEMPTS - 1);
      expect(w1.meta.isLocked).toBe(false);
    }

    const w2 = await unlockOfflineSessionVault(SAMPLE_EMAIL, 'Salah2!', SAMPLE_ENDPOINT, now + 2000);
    expect(w2.ok).toBe(false);
    if (!w2.ok) {
      expect(w2.meta.remainingAttempts).toBe(OFFLINE_VAULT_MAX_ATTEMPTS - 2);
    }

    // Wrong #3 triggers 30s lockout
    const w3 = await unlockOfflineSessionVault(SAMPLE_EMAIL, 'Salah3!', SAMPLE_ENDPOINT, now + 3000);
    expect(w3.ok).toBe(false);
    if (!w3.ok) {
      expect(w3.meta.isLocked).toBe(true);
      expect(w3.meta.lockRemainingSec).toBe(30);
    }

    // Attempt during lockout is blocked even with correct password
    const blocked = await unlockOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_ENDPOINT, now + 10_000);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe('LOCKED');
    }

    // Wrong #4 after cooldown triggers 120s lockout
    const w4 = await unlockOfflineSessionVault(SAMPLE_EMAIL, 'Salah4!', SAMPLE_ENDPOINT, now + 40_000);
    expect(w4.ok).toBe(false);
    if (!w4.ok) {
      expect(w4.meta.isLocked).toBe(true);
      expect(w4.meta.lockRemainingSec).toBe(120);
      expect(w4.meta.remainingAttempts).toBe(1);
    }

    // Wrong #5 wipes vault permanently
    const w5 = await unlockOfflineSessionVault(SAMPLE_EMAIL, 'Salah5!', SAMPLE_ENDPOINT, now + 200_000);
    expect(w5.ok).toBe(false);
    if (!w5.ok) {
      expect(w5.reason).toBe('WIPED');
      expect(w5.meta.exists).toBe(false);
    }
    expect(localStorage.getItem(OFFLINE_SESSION_VAULT_KEY)).toBeNull();
  });

  it('resets failed attempts after successful unlock', async () => {
    const now = 1_700_000_000_000;
    await saveOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_SNAPSHOT, {
      ttlDays: 7,
      now,
      iterations: 100_000,
    });

    await unlockOfflineSessionVault(SAMPLE_EMAIL, 'SalahDulu!', SAMPLE_ENDPOINT, now + 1000);
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, now + 2000).failedAttempts).toBe(1);

    const ok = await unlockOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_ENDPOINT, now + 3000);
    expect(ok.ok).toBe(true);
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, now + 4000).failedAttempts).toBe(0);
  });

  it('rejects and clears expired vault and blocks endpoint mismatch', async () => {
    const now = 1_700_000_000_000;
    await saveOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_SNAPSHOT, {
      ttlMs: 3_600_000,
      now,
      iterations: 100_000,
    });

    const mismatch = await unlockOfflineSessionVault(
      SAMPLE_EMAIL,
      SAMPLE_PASSWORD,
      'https://script.google.com/macros/s/DIFFERENT/exec',
      now + 5000,
    );
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.reason).toBe('ENDPOINT_MISMATCH');
      expect(mismatch.meta.endpointMatches).toBe(false);
    }
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, now + 5000).exists).toBe(true);

    const expired = await unlockOfflineSessionVault(SAMPLE_EMAIL, SAMPLE_PASSWORD, SAMPLE_ENDPOINT, now + 3_600_001);
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.reason).toBe('EXPIRED');
    }
    expect(localStorage.getItem(OFFLINE_SESSION_VAULT_KEY)).toBeNull();
  });

  it('safely ignores legacy v1 PIN vault records', () => {
    localStorage.setItem(
      OFFLINE_SESSION_VAULT_KEY,
      JSON.stringify({
        version: 1,
        kdf: 'PBKDF2-SHA256',
        iterations: 150_000,
        salt: 'AAAA',
        iv: 'BBBB',
        ciphertext: 'CCCC',
        endpoint: SAMPLE_ENDPOINT,
        savedAt: 1_700_000_000_000,
        expiresAt: 1_900_000_000_000,
        failedAttempts: 0,
        lockedUntil: 0,
        userHint: {nama: 'Lama', email: SAMPLE_EMAIL, role: 'KASIR'},
      }),
    );
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, 1_700_000_001_000).exists).toBe(false);
  });
});
