import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import type {TabSessionSnapshot} from '../src/services/apotekApi';
import {
  clearOfflineSessionVault,
  getOfflineVaultMeta,
  OFFLINE_SESSION_VAULT_KEY,
  OFFLINE_VAULT_MAX_ATTEMPTS,
  saveOfflineSessionVault,
  unlockOfflineSessionVault,
  validateOfflinePin,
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
const SAMPLE_SNAPSHOT: TabSessionSnapshot = {
  endpoint: SAMPLE_ENDPOINT,
  accessToken: 'SECRET_ACCESS_TOKEN_XYZ_987',
  refreshToken: 'SECRET_REFRESH_TOKEN_ABC_654',
  accessDeadline: Date.now() + 3_600_000,
  user: {
    id: 'USR-001',
    nama: 'Siti Kasir',
    email: 'kasir@apoteksehat.id',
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

describe('offlineSessionVault (encrypted local PIN unlock)', () => {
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

  it('validates 6-digit PIN format and rejects weak patterns', () => {
    expect(validateOfflinePin('482917').valid).toBe(true);
    expect(validateOfflinePin('12345').valid).toBe(false);
    expect(validateOfflinePin('1234567').valid).toBe(false);
    expect(validateOfflinePin('12ab56').valid).toBe(false);
    expect(validateOfflinePin('111111').valid).toBe(false);
    expect(validateOfflinePin('123456').valid).toBe(false);
    expect(validateOfflinePin('654321').valid).toBe(false);
  });

  it('encrypts session without storing plaintext PIN or tokens and decrypts accurately', async () => {
    const now = 1_700_000_000_000;
    const pin = '482917';
    const meta = await saveOfflineSessionVault(pin, SAMPLE_SNAPSHOT, {
      ttlDays: 7,
      now,
      iterations: 100_000,
    });

    expect(meta.exists).toBe(true);
    expect(meta.isExpired).toBe(false);
    expect(meta.endpointMatches).toBe(true);
    expect(meta.userHint?.nama).toBe('Siti Kasir');
    expect(meta.userHint?.tenantName).toBe('Apotek Sehat Sentosa');

    const rawStored = localStorage.getItem(OFFLINE_SESSION_VAULT_KEY) || '';
    expect(rawStored.length).toBeGreaterThan(0);
    expect(rawStored).not.toContain(pin);
    expect(rawStored).not.toContain(SAMPLE_SNAPSHOT.accessToken);
    expect(rawStored).not.toContain(SAMPLE_SNAPSHOT.refreshToken);

    const unlocked = await unlockOfflineSessionVault(pin, SAMPLE_ENDPOINT, now + 60_000);
    expect(unlocked.ok).toBe(true);
    if (unlocked.ok) {
      expect(unlocked.payload.accessToken).toBe(SAMPLE_SNAPSHOT.accessToken);
      expect(unlocked.payload.refreshToken).toBe(SAMPLE_SNAPSHOT.refreshToken);
      expect(unlocked.payload.user.email).toBe('kasir@apoteksehat.id');
      expect(unlocked.payload.features).toEqual(['dashboard', 'kasir', 'penjualan']);
    }
  });

  it('tracks wrong PIN attempts, enforces cooldown lockout, and wipes vault on max attempts', async () => {
    const now = 1_700_000_000_000;
    await saveOfflineSessionVault('739154', SAMPLE_SNAPSHOT, {
      ttlDays: 3,
      now,
      iterations: 100_000,
    });

    // Wrong #1 and #2
    const w1 = await unlockOfflineSessionVault('102938', SAMPLE_ENDPOINT, now + 1000);
    expect(w1.ok).toBe(false);
    if (!w1.ok) {
      expect(w1.reason).toBe('WRONG_PIN');
      expect(w1.meta.remainingAttempts).toBe(OFFLINE_VAULT_MAX_ATTEMPTS - 1);
      expect(w1.meta.isLocked).toBe(false);
    }

    const w2 = await unlockOfflineSessionVault('102938', SAMPLE_ENDPOINT, now + 2000);
    expect(w2.ok).toBe(false);
    if (!w2.ok) {
      expect(w2.meta.remainingAttempts).toBe(OFFLINE_VAULT_MAX_ATTEMPTS - 2);
    }

    // Wrong #3 triggers 30s lockout
    const w3 = await unlockOfflineSessionVault('102938', SAMPLE_ENDPOINT, now + 3000);
    expect(w3.ok).toBe(false);
    if (!w3.ok) {
      expect(w3.meta.isLocked).toBe(true);
      expect(w3.meta.lockRemainingSec).toBe(30);
    }

    // Attempt during lockout is blocked even with correct PIN
    const blocked = await unlockOfflineSessionVault('739154', SAMPLE_ENDPOINT, now + 10_000);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe('LOCKED');
    }

    // Wrong #4 after cooldown triggers 120s lockout
    const w4 = await unlockOfflineSessionVault('102938', SAMPLE_ENDPOINT, now + 40_000);
    expect(w4.ok).toBe(false);
    if (!w4.ok) {
      expect(w4.meta.isLocked).toBe(true);
      expect(w4.meta.lockRemainingSec).toBe(120);
      expect(w4.meta.remainingAttempts).toBe(1);
    }

    // Wrong #5 wipes vault permanently
    const w5 = await unlockOfflineSessionVault('102938', SAMPLE_ENDPOINT, now + 200_000);
    expect(w5.ok).toBe(false);
    if (!w5.ok) {
      expect(w5.reason).toBe('WIPED');
      expect(w5.meta.exists).toBe(false);
    }
    expect(localStorage.getItem(OFFLINE_SESSION_VAULT_KEY)).toBeNull();
  });

  it('resets failed attempts after successful unlock', async () => {
    const now = 1_700_000_000_000;
    await saveOfflineSessionVault('519283', SAMPLE_SNAPSHOT, {
      ttlDays: 7,
      now,
      iterations: 100_000,
    });

    await unlockOfflineSessionVault('999888', SAMPLE_ENDPOINT, now + 1000);
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, now + 2000).failedAttempts).toBe(1);

    const ok = await unlockOfflineSessionVault('519283', SAMPLE_ENDPOINT, now + 3000);
    expect(ok.ok).toBe(true);
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, now + 4000).failedAttempts).toBe(0);
  });

  it('rejects and clears expired vault and blocks endpoint mismatch', async () => {
    const now = 1_700_000_000_000;
    await saveOfflineSessionVault('846291', SAMPLE_SNAPSHOT, {
      ttlMs: 3_600_000,
      now,
      iterations: 100_000,
    });

    // Endpoint mismatch rejected without wiping valid vault
    const mismatch = await unlockOfflineSessionVault(
      '846291',
      'https://script.google.com/macros/s/DIFFERENT/exec',
      now + 5000,
    );
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.reason).toBe('ENDPOINT_MISMATCH');
      expect(mismatch.meta.endpointMatches).toBe(false);
    }
    expect(getOfflineVaultMeta(SAMPLE_ENDPOINT, now + 5000).exists).toBe(true);

    // Expired vault rejected & cleared
    const expired = await unlockOfflineSessionVault('846291', SAMPLE_ENDPOINT, now + 3_600_001);
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.reason).toBe('EXPIRED');
    }
    expect(localStorage.getItem(OFFLINE_SESSION_VAULT_KEY)).toBeNull();
  });
});
