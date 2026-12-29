import React, {Suspense, lazy, useEffect, useState} from 'react';
import {
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {apotekApi} from '../services/apotekApi';
import {isNetworkErrorCode} from '../services/gatewayDiagnostics';
import {formatOfflineVaultExpiryId} from '../services/offlineSessionVault';

const UserGuidePage = lazy(() =>
  import('./UserGuidePage').then((m) => ({default: m.UserGuidePage})),
);

const REMEMBERED_EMAIL_KEY = 'apotek_remembered_email_v1';

function readRememberedEmail(): string {
  try {
    return String(localStorage.getItem(REMEMBERED_EMAIL_KEY) || '').trim();
  } catch {
    return '';
  }
}

export const LoginView: React.FC = () => {
  const {
    signIn,
    isOnline,
    darkMode,
    toggleDarkMode,
    showToast,
    askConfirm,
    offlineVaultMeta,
    unlockWithOfflinePin,
    disableOfflinePin,
  } = useApotek();

  const hasUsableOfflineVault =
    offlineVaultMeta.exists && !offlineVaultMeta.isExpired && offlineVaultMeta.endpointMatches;

  const [authMode, setAuthMode] = useState<'password' | 'pin'>(() =>
    hasUsableOfflineVault ? 'pin' : 'password',
  );
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [lockNowMs, setLockNowMs] = useState(() => Date.now());

  const [email, setEmail] = useState(() => readRememberedEmail());
  const [password, setPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(() => Boolean(readRememberedEmail()));
  const [keepTabSession, setKeepTabSession] = useState(() => apotekApi.isTabSessionEnabled());
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [heroError, setHeroError] = useState(false);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStatus, setForgotStatus] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  const [resetToken, setResetToken] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetValidating, setResetValidating] = useState(false);
  const [resetTokenValid, setResetTokenValid] = useState(false);

  const [showExplorerDrawer, setShowExplorerDrawer] = useState(false);

  useEffect(() => {
    if (!hasUsableOfflineVault && authMode === 'pin') {
      setAuthMode('password');
    }
  }, [authMode, hasUsableOfflineVault]);

  useEffect(() => {
    if (!isOnline && hasUsableOfflineVault) {
      setAuthMode('pin');
    }
  }, [hasUsableOfflineVault, isOnline]);

  useEffect(() => {
    if (!offlineVaultMeta.lockedUntil || offlineVaultMeta.lockedUntil <= Date.now()) return;
    setLockNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setLockNowMs(now);
      if (now >= offlineVaultMeta.lockedUntil) {
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [offlineVaultMeta.lockedUntil]);

  const activeLockRemainingSec =
    offlineVaultMeta.lockedUntil > lockNowMs
      ? Math.ceil((offlineVaultMeta.lockedUntil - lockNowMs) / 1000)
      : 0;

  const clearResetFlow = () => {
    setResetToken('');
    setResetNewPass('');
    setResetConfirmPass('');
    setResetError('');
    setResetTokenValid(false);
    setResetValidating(false);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('resetToken') || url.searchParams.has('token')) {
        url.searchParams.delete('resetToken');
        url.searchParams.delete('token');
        window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore history restrictions
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = String(params.get('resetToken') || params.get('token') || '').trim();
    if (!token) return;

    let cancelled = false;
    setResetToken(token);
    setResetValidating(true);
    setResetTokenValid(false);
    setResetError('');

    apotekApi
      .call<{ok?: boolean; expired?: boolean; message?: string}>('validatePasswordResetToken', token)
      .then((res) => {
        if (cancelled) return;
        if (res && res.ok === true) {
          setResetTokenValid(true);
        } else {
          setResetTokenValid(false);
          setResetError(
            res?.message || 'Tautan reset tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.',
          );
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setResetTokenValid(false);
        setResetError(err instanceof Error ? err.message : 'Token reset tidak valid atau kedaluwarsa.');
      })
      .finally(() => {
        if (!cancelled) setResetValidating(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isOnline) {
      apotekApi.prewarm();
    }
    const timer = globalThis.setTimeout(() => {
      void import('../components/AppShell');
      void import('./DashboardPage');
    }, 350);
    return () => globalThis.clearTimeout(timer);
  }, [isOnline]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setErrorCode('');
    setSubmitting(true);
    try {
      apotekApi.setTabSessionEnabled(keepTabSession);
      const cleanEmail = email.trim();
      try {
        if (rememberEmail && cleanEmail) {
          localStorage.setItem(REMEMBERED_EMAIL_KEY, cleanEmail);
        } else {
          localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        }
      } catch {
        // Ignore storage restrictions
      }
      await signIn(cleanEmail, password);
    } catch (err) {
      const code = String((err as {code?: string} | null)?.code || '');
      setErrorCode(code);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    if (activeLockRemainingSec > 0) {
      setPinError(`Terlalu banyak percobaan salah. Coba lagi dalam ${activeLockRemainingSec} detik.`);
      return;
    }
    const cleanPin = pinInput.replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setPinError('Masukkan 6 digit angka PIN sesi offline Anda.');
      return;
    }
    setPinSubmitting(true);
    try {
      const res = await unlockWithOfflinePin(cleanPin);
      if (!res.ok) {
        setPinError(res.message);
        setPinInput('');
        setLockNowMs(Date.now());
        if (res.reason === 'WIPED' || res.reason === 'EXPIRED' || res.reason === 'CORRUPT') {
          setAuthMode('password');
          showToast(res.message, 'warning');
        }
      } else {
        setPinInput('');
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Gagal membuka sesi offline.');
      setPinInput('');
    } finally {
      setPinSubmitting(false);
    }
  };

  const handleClearOfflineVault = async () => {
    const ok = await askConfirm({
      title: 'Hapus PIN Sesi Offline?',
      message:
        'Sesi terenkripsi di perangkat ini akan dihapus. Anda perlu login kembali dengan email dan password saat online untuk mengaktifkan PIN lagi.',
      confirmText: 'Hapus PIN',
      cancelText: 'Batal',
      danger: true,
    });
    if (!ok) return;
    disableOfflinePin();
    setPinInput('');
    setPinError('');
    setAuthMode('password');
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotStatus('');
    setForgotBusy(true);
    try {
      const resetBaseUrl =
        typeof window !== 'undefined' && window.location.protocol === 'https:'
          ? `${window.location.origin}${window.location.pathname}`
          : '';
      const res = (await apotekApi.call(
        'requestPasswordReset',
        forgotEmail.trim(),
        resetBaseUrl,
      )) as {ok?: boolean; message?: string} | undefined;
      setForgotStatus(
        res?.message ||
          'Jika email terdaftar, tautan pemulihan telah dikirim. Periksa kotak masuk dan folder spam Anda.',
      );
    } catch (err) {
      setForgotStatus(err instanceof Error ? err.message : 'Gagal mengirim permintaan reset.');
    } finally {
      setForgotBusy(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    if (!resetTokenValid) {
      setResetError('Token reset tidak valid atau sudah kedaluwarsa.');
      return;
    }
    if (resetNewPass.length < 8) {
      setResetError('Password baru minimal 8 karakter.');
      return;
    }
    if (resetNewPass !== resetConfirmPass) {
      setResetError('Konfirmasi password tidak cocok.');
      return;
    }
    setResetBusy(true);
    try {
      const res = (await apotekApi.call(
        'completePasswordReset',
        resetToken,
        resetNewPass,
      )) as {ok?: boolean; message?: string} | undefined;
      clearResetFlow();
      showToast(
        res?.message || 'Password berhasil diperbarui. Silakan masuk dengan password baru.',
      );
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Gagal menyimpan password baru.');
    } finally {
      setResetBusy(false);
    }
  };

  if (showExplorerDrawer) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="./icon.svg"
                alt="APOTEK SMART POS"
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 rounded-lg"
              />
              <span className="text-base font-bold tracking-tight whitespace-nowrap">
                APOTEK · SMART POS
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowExplorerDrawer(false)}
              className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-cyan-800"
            >
              Kembali ke Halaman Login
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <Suspense
            fallback={
              <div className="min-h-[70vh] space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="skeleton-shimmer h-6 w-56 rounded-lg" />
                <div className="skeleton-shimmer h-4 w-full rounded-md" />
                <div className="skeleton-shimmer h-4 w-4/5 rounded-md" />
                <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                  <div className="skeleton-shimmer h-28 rounded-xl" />
                  <div className="skeleton-shimmer h-28 rounded-xl" />
                </div>
              </div>
            }
          >
            <UserGuidePage />
          </Suspense>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-100 p-4 sm:p-6 lg:p-10 dark:bg-slate-950">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-stretch overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* Visual Hero Panel */}
        <section className="relative flex min-h-[296px] flex-col justify-between overflow-hidden bg-slate-900 p-8 text-white sm:min-h-[304px] lg:col-span-5 lg:min-h-[600px]">
          {!heroError ? (
            <picture className="absolute inset-0 h-full w-full">
              <source
                srcSet="./src/assets/images/pharmacy_login_interior_1796531196792.webp"
                type="image/webp"
              />
              <img
                src="./src/assets/images/pharmacy_login_interior_1796531196792.jpg"
                alt="Interior apotek klinis modern"
                width={896}
                height={1200}
                decoding="async"
                fetchPriority="high"
                referrerPolicy="no-referrer"
                onError={() => setHeroError(true)}
                className="aspect-[896/1200] h-full w-full object-cover"
              />
            </picture>
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/35" />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <img
                src="./icon.svg"
                alt="Logo APOTEK"
                width={36}
                height={36}
                className="h-9 w-9 shrink-0 rounded-xl"
              />
              <span className="text-sm font-bold tracking-tight whitespace-nowrap">
                APOTEK · SMART POS
              </span>
            </div>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Ubah tema tampilan"
              className="rounded-lg border border-white/20 bg-slate-950/40 p-2 text-slate-100 backdrop-blur-sm hover:bg-slate-950/60"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <div className="relative z-10 mt-12 space-y-3">
            <p className="text-xs font-semibold tracking-wide text-cyan-300">
              Sistem Manajemen Apotek Terintegrasi
            </p>
            <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">
              Kelola kasir, stok batch, dan laporan lebih presisi.
            </h1>
            <p className="max-w-sm text-sm leading-relaxed text-slate-200">
              Antarmuka modern dengan dukungan kasir offline untuk pengelolaan Apotek lebih mudah langsung dari Perangkat Anda.
            </p>
          </div>

          <div className="relative z-10 mt-8 flex min-h-[36px] items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs text-slate-300">
            <span className="whitespace-nowrap">{isOnline ? 'Koneksi jaringan aktif' : 'Mode offline siap'}</span>
            <span>·</span>
            <span className="whitespace-nowrap">PWA Offline-Ready</span>
          </div>
        </section>

        {/* Form Panel */}
        <section className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">
                Autentikasi Pengguna
              </p>
              <button
                type="button"
                onClick={() => setShowExplorerDrawer(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-cyan-700 dark:text-slate-400 dark:hover:text-cyan-400"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Panduan penggunaan Aplikasi</span>
              </button>
            </div>

            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {authMode === 'pin' && hasUsableOfflineVault
                ? 'Buka Sesi dengan PIN Lokal'
                : 'Masuk ke Akun Apotek'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {authMode === 'pin' && hasUsableOfflineVault
                ? 'Lanjutkan sesi tersimpan di perangkat ini dengan PIN 6 digit.'
                : 'Gunakan email dan password yang terdaftar.'}
            </p>

            {offlineVaultMeta.exists && !hasUsableOfflineVault && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                <span>
                  {!offlineVaultMeta.endpointMatches
                    ? 'PIN sesi offline tersimpan untuk endpoint server berbeda.'
                    : 'Masa aktif PIN sesi offline telah berakhir.'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleClearOfflineVault()}
                  className="shrink-0 font-bold text-amber-900 underline hover:text-amber-700 dark:text-amber-200"
                >
                  Hapus PIN Lama
                </button>
              </div>
            )}

            {hasUsableOfflineVault && (
              <div
                className="mt-5 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold dark:border-slate-800 dark:bg-slate-800/70"
                role="tablist"
                aria-label="Metode masuk"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'pin'}
                  onClick={() => {
                    setAuthMode('pin');
                    setErrorMsg('');
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 transition ${
                    authMode === 'pin'
                      ? 'bg-white text-cyan-800 shadow-xs dark:bg-slate-900 dark:text-cyan-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>PIN Offline</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'password'}
                  onClick={() => {
                    setAuthMode('password');
                    setPinError('');
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 transition ${
                    authMode === 'password'
                      ? 'bg-white text-cyan-800 shadow-xs dark:bg-slate-900 dark:text-cyan-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Email &amp; Password</span>
                </button>
              </div>
            )}

            {authMode === 'pin' && hasUsableOfflineVault ? (
              <form onSubmit={handlePinUnlockSubmit} className="mt-6 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {offlineVaultMeta.userHint?.nama || 'Akun Tersimpan'}
                      </p>
                      <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                        {offlineVaultMeta.userHint?.role}
                        {offlineVaultMeta.userHint?.tenantName
                          ? ` · ${offlineVaultMeta.userHint.tenantName}`
                          : offlineVaultMeta.userHint?.email
                            ? ` · ${offlineVaultMeta.userHint.email}`
                            : ''}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      Terenkripsi
                    </span>
                  </div>
                  <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Berlaku hingga {formatOfflineVaultExpiryId(offlineVaultMeta.expiresAt)}
                  </p>
                </div>

                {!isOnline && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                    <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                    <p>
                      Koneksi internet mati. Sesi akan dibuka dari data tersimpan lokal dan antrean kasir disinkronkan otomatis saat online kembali.
                    </p>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="offlinePinInput"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      PIN Lokal (6 Digit Angka)
                    </label>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Sisa {offlineVaultMeta.remainingAttempts} / {offlineVaultMeta.maxAttempts} percobaan
                    </span>
                  </div>
                  <div className="relative mt-1.5">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="offlinePinInput"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      required
                      autoComplete="off"
                      autoFocus
                      disabled={activeLockRemainingSec > 0 || pinSubmitting}
                      value={pinInput}
                      onChange={(e) => {
                        setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (pinError) setPinError('');
                      }}
                      placeholder="••••••"
                      className="w-full rounded-xl border border-slate-300 bg-white py-3 pr-11 pl-10 text-center text-lg font-bold tracking-[0.45em] text-slate-900 outline-none transition focus:border-cyan-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((p) => !p)}
                      aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {(pinError || activeLockRemainingSec > 0) && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                  >
                    {activeLockRemainingSec > 0
                      ? `Perangkat dikunci sementara karena percobaan salah. Coba lagi dalam ${activeLockRemainingSec} detik.`
                      : pinError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={pinSubmitting || activeLockRemainingSec > 0 || pinInput.length !== 6}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-cyan-800 disabled:opacity-50"
                >
                  <span>{pinSubmitting ? 'Membuka Sesi...' : 'Buka Sesi'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => void handleClearOfflineVault()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus PIN &amp; Login Ulang</span>
                  </button>
                </div>
              </form>
            ) : (
            <form onSubmit={handleLoginSubmit} className="mt-7 space-y-4">
              <div>
                <label
                  htmlFor="loginEmail"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Email Terdaftar
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="loginEmail"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="apoteker@apotekanda.com"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 outline-none transition focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="loginPass"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setForgotStatus('');
                      setForgotOpen(true);
                    }}
                    className="text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-400"
                  >
                    Lupa password?
                  </button>
                </div>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="loginPass"
                    type={showPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-slate-900 outline-none transition focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((p) => !p)}
                    aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-600 dark:text-slate-400">
                <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                  <input
                    type="checkbox"
                    checked={rememberEmail}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setRememberEmail(next);
                      if (!next) {
                        try {
                          localStorage.removeItem(REMEMBERED_EMAIL_KEY);
                        } catch {
                          // Ignore storage restrictions
                        }
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                  <span>Ingat email terakhir</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                  <input
                    type="checkbox"
                    checked={keepTabSession}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setKeepTabSession(next);
                      apotekApi.setTabSessionEnabled(next);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                  <span>Pertahankan sesi tab saat refresh</span>
                </label>
              </div>

              {errorMsg && (() => {
                const isNetError =
                  isNetworkErrorCode(errorCode) ||
                  /(terlalu lemah|koneksi lambat|koneksi internet terputus|sedang offline|tidak memberikan respons tepat waktu)/i.test(
                    errorMsg,
                  );
                const showOriginHelp =
                  !isNetError &&
                  (errorCode === 'GATEWAY_NO_MESSAGE' ||
                    /(Forbidden|Origin PWA tidak diizinkan|configurePwaGatewayOrigins|setupPwaGatewayOrigin)/i.test(
                      errorMsg,
                    ));
                return (
                  <div
                    role="alert"
                    className={`space-y-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                      isNetError
                        ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                        : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {isNetError && (
                        <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                      )}
                      <p>{errorMsg}</p>
                    </div>
                    {showOriginHelp && typeof window !== 'undefined' && (
                      <div className="rounded-lg border border-rose-200/80 bg-white/80 p-2.5 text-[11px] text-slate-700 dark:border-rose-900/70 dark:bg-slate-900/70 dark:text-slate-300">
                        <p className="font-semibold">
                          Pastikan Google Apps Script sudah di-deploy ke versi terbaru (Deploy &rarr; Manage deployments &rarr; New version) dan origin hosting terdaftar via <code className="font-mono">setupPwaGatewayOrigin</code>:
                        </p>
                        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] dark:bg-slate-800">
                          <code className="overflow-x-auto whitespace-nowrap">
                            {`configurePwaGatewayOrigins(['${window.location.origin}'])`}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard
                                ?.writeText(`configurePwaGatewayOrigins(['${window.location.origin}'])`)
                                .then(() => showToast('Perintah origin disalin ke clipboard.'))
                                .catch(() => {});
                            }}
                            className="shrink-0 rounded bg-cyan-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-800"
                          >
                            Salin
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <button
                type="submit"
                disabled={submitting || !isOnline}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-cyan-800 disabled:opacity-50"
              >
                <span>{submitting ? 'Memverifikasi Sesi...' : 'Masuk ke Sistem'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              {!isOnline && !hasUsableOfflineVault && (
                <p className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  Koneksi internet diperlukan untuk login pertama kali. Setelah masuk, Anda dapat mengaktifkan <strong>PIN Sesi Offline</strong> di menu profil agar perangkat tetap bisa dibuka saat internet mati.
                </p>
              )}
            </form>
            )}
          </div>

          <p className="mt-8 flex min-h-[24px] items-center gap-1.5 border-t border-slate-200 pt-5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              {authMode === 'pin' && hasUsableOfflineVault
                ? 'Sesi lokal dienkripsi di perangkat menggunakan AES-256-GCM dan otomatis terhapus setelah 5 kali PIN salah'
                : keepTabSession
                  ? 'Sesi aktif hanya di tab ini dan otomatis terhapus saat tab ditutup'
                  : 'Token akses disimpan hanya di memori browser'}
            </span>
          </p>
        </section>
      </div>

      {/* Modal Lupa Password */}
      {forgotOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Reset Password
              </h3>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Masukkan email terdaftar. Kami akan mengirimkan tautan pemulihan password.
            </p>
            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-3">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
              />
              {forgotStatus && (
                <p className="rounded-lg bg-slate-100 p-2.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {forgotStatus}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={forgotBusy}
                  className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  {forgotBusy ? 'Mengirim...' : 'Kirim Tautan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Buat Password Baru dari URL ?resetToken= / ?token= */}
      {resetToken && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Buat Password Baru
              </h3>
              <button
                type="button"
                onClick={clearResetFlow}
                aria-label="Tutup modal reset password"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {resetValidating ? (
              <div className="mt-4 space-y-3">
                <p className="rounded-xl bg-slate-100 px-3.5 py-3 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Memverifikasi tautan reset password...
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={clearResetFlow}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    Batal
                  </button>
                </div>
              </div>
            ) : !resetTokenValid ? (
              <div className="mt-4 space-y-3">
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                >
                  {resetError || 'Tautan reset tidak valid atau sudah kedaluwarsa.'}
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={clearResetFlow}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearResetFlow();
                      setForgotStatus('');
                      setForgotOpen(true);
                    }}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
                  >
                    Minta Tautan Baru
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleResetPasswordSubmit} className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Password Baru (min. 8 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Konfirmasi Password Baru
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={resetConfirmPass}
                    onChange={(e) => setResetConfirmPass(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-cyan-700 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                {resetError && <p className="text-xs text-rose-600">{resetError}</p>}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={clearResetFlow}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
                  >
                    {resetBusy ? 'Menyimpan...' : 'Simpan Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
