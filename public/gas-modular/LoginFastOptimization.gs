/**
 * APOTEK · SMART POS — Patch Optimasi Kecepatan Login Google Apps Script
 *
 * Tujuan:
 * 1. Menangani sinyal pemanasan (?pwaWarmup=1) di doGet(e) dalam <150ms tanpa merender HTML penuh.
 * 2. Meng-cache indeks user aktif, hak akses fitur (RBAC), dan metadata profil di CacheService GAS
 *    agar verifikasi login tidak membaca ulang seluruh sheet Spreadsheet setiap kali ada yang masuk.
 * 3. Menggabungkan payload Dashboard awal (dashboard, notifications, pendingOrdersCount, branding)
 *    langsung ke respons pwaLoginV12 ketika klien mengirim opsi { includeFastBundle: true },
 *    sehingga memangkas 1 round-trip jaringan penuh setelah tombol Masuk ditekan.
 *
 * Cara Pasang di Project Google Apps Script Backend Anda:
 * 1. Salin seluruh isi file ini ke file script baru bernama "LoginFastOptimization.gs".
 * 2. Di dalam doGet(e), panggil di baris paling awal:
 *      var warmupRes = handlePwaWarmupGet_(e);
 *      if (warmupRes) return warmupRes;
 * 3. Di dalam pwaLoginV12(email, password, loginOptions):
 *    - Gunakan getCachedAuthUserByEmail_(email, function() { ...baca sheet Users... })
 *      untuk mencari akun tanpa memindai sheet setiap login.
 *    - Sebelum mengembalikan hasil sukses authResult, panggil:
 *      authResult = enrichPwaLoginResponseFast_(authResult, loginOptions, function(sessionCtx) {
 *        return getDashboardFastBundleForSession_(sessionCtx); // atau fungsi pembuat fast bundle Anda
 *      });
 * 4. Di fungsi mutasi yang mengubah user/RBAC/profil/branding (mis. saveUser, deleteUser,
 *    saveFeatureAccess, saveApotekProfile, saveConfig), panggil:
 *      invalidateLoginFastCache_();
 * 5. Deploy ulang Web App: Deploy -> Manage deployments -> Edit -> New version -> Deploy.
 */

var LOGIN_FAST_CACHE_NS_ = 'apotek_login_fast_v1';
var LOGIN_FAST_CACHE_TTL_SEC_ = 300; // 5 menit (aman dalam batas 100 KB / 21600 dtk CacheService)

/**
 * Mengembalikan respons teks super ringan ketika frontend mengirim GET ?pwaWarmup=1.
 *
 * @param {GoogleAppsScript.Events.DoGet} e
 * @return {GoogleAppsScript.Content.TextOutput|null}
 */
function handlePwaWarmupGet_(e) {
  if (e && e.parameter && String(e.parameter.pwaWarmup || '') === '1') {
    return ContentService.createTextOutput('OK').setMimeType(ContentService.MimeType.TEXT);
  }
  return null;
}

/**
 * Membaca versi epoch cache login agar invalidasi berlaku instan di seluruh tenant/email
 * tanpa perlu melacak setiap kunci cache satu per satu.
 *
 * @return {string}
 */
function getLoginFastEpoch_() {
  try {
    var cache = CacheService.getScriptCache();
    var epoch = cache.get(LOGIN_FAST_CACHE_NS_ + '_epoch');
    if (epoch) return String(epoch);
    var fresh = String(Date.now());
    cache.put(LOGIN_FAST_CACHE_NS_ + '_epoch', fresh, 21600);
    return fresh;
  } catch (err) {
    return '0';
  }
}

/**
 * Panggil fungsi ini setiap kali admin mengubah data User, Role/RBAC, Profil Apotek,
 * atau Pengaturan Branding agar cache login langsung diperbarui.
 */
function invalidateLoginFastCache_() {
  try {
    CacheService.getScriptCache().put(
      LOGIN_FAST_CACHE_NS_ + '_epoch',
      String(Date.now()),
      21600
    );
  } catch (err) {
    // Abaikan jika CacheService sementara tidak tersedia
  }
}

/**
 * Membuat kunci cache aman (SHA-256 hex terpotong) untuk email/identitas agar kompatibel
 * dengan batas panjang kunci CacheService (250 karakter).
 *
 * @param {string} prefix
 * @param {string} rawKey
 * @return {string}
 */
function buildLoginFastCacheKey_(prefix, rawKey) {
  var epoch = getLoginFastEpoch_();
  var input = String(rawKey || '').trim().toLowerCase();
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
    Utilities.Charset.UTF_8
  );
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] & 0xff).toString(16);
    hex += b.length === 1 ? '0' + b : b;
  }
  return LOGIN_FAST_CACHE_NS_ + '_' + prefix + '_' + epoch + '_' + hex.slice(0, 32);
}

/**
 * Mengambil record user berdasarkan email dengan caching 5 menit.
 * Hanya kembalikan field non-sensitif + hash verifikasi yang memang dibutuhkan untuk cek login
 * (atau loaderFn mengembalikan objek user yang sama seperti pembacaan sheet Users Anda).
 *
 * @param {string} email
 * @param {function(): Object|null} loadUserByEmailFn Callback yang membaca user dari sheet jika cache miss.
 * @return {Object|null}
 */
function getCachedAuthUserByEmail_(email, loadUserByEmailFn) {
  var cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || typeof loadUserByEmailFn !== 'function') return null;

  var key = buildLoginFastCacheKey_('usr', cleanEmail);
  var cache = CacheService.getScriptCache();

  try {
    var hit = cache.get(key);
    if (hit) {
      return JSON.parse(hit);
    }
  } catch (err) {
    // Cache miss atau korup -> lanjut baca dari sheet
  }

  var userRecord = loadUserByEmailFn();
  if (userRecord && typeof userRecord === 'object') {
    try {
      var serialized = JSON.stringify(userRecord);
      if (serialized.length < 90000) {
        cache.put(key, serialized, LOGIN_FAST_CACHE_TTL_SEC_);
      }
    } catch (err) {
      // Abaikan jika payload melebihi kuota cache
    }
  }
  return userRecord;
}

/**
 * Mengambil metadata login (features/RBAC, profileComplete, profileMissing, branding) dengan cache.
 *
 * @param {string} userId
 * @param {string} role
 * @param {string} tenantId
 * @param {function(): Object} loadMetaFn
 * @return {Object}
 */
function getCachedLoginMeta_(userId, role, tenantId, loadMetaFn) {
  if (typeof loadMetaFn !== 'function') return {};
  var rawScope = [tenantId || 'DEFAULT', userId || '', String(role || '').toUpperCase()].join('|');
  var key = buildLoginFastCacheKey_('meta', rawScope);
  var cache = CacheService.getScriptCache();

  try {
    var hit = cache.get(key);
    if (hit) {
      return JSON.parse(hit);
    }
  } catch (err) {
    // Lanjut ke loader
  }

  var meta = loadMetaFn() || {};
  try {
    var serialized = JSON.stringify(meta);
    if (serialized.length < 90000) {
      cache.put(key, serialized, LOGIN_FAST_CACHE_TTL_SEC_);
    }
  } catch (err) {
    // Abaikan error ukuran cache
  }
  return meta;
}

/**
 * Melampirkan paket Dashboard ringan (dashboard, notifications, pendingOrdersCount, branding)
 * langsung ke hasil respons pwaLoginV12 agar klien React tidak perlu melakukan round-trip kedua
 * setelah login berhasil.
 *
 * @param {Object} authResult Objek respons sukses dari pwaLoginV12 ({ ok: true, accessToken, refreshToken, user, dataRevision, ... }).
 * @param {Object|undefined} loginOptions Opsi dari klien (argumen ke-3 pwaLoginV12), mis. { includeFastBundle: true, knownDataRevision: ... }.
 * @param {function(Object): Object} fastBundleBuilderFn Callback yang mengembalikan objek seperti getDashboardFastBundle.
 * @return {Object}
 */
function enrichPwaLoginResponseFast_(authResult, loginOptions, fastBundleBuilderFn) {
  if (!authResult || authResult.ok !== true || typeof fastBundleBuilderFn !== 'function') {
    return authResult;
  }
  if (!loginOptions || loginOptions.includeFastBundle !== true) {
    return authResult;
  }

  // Jika klien sudah mengirim revisi snapshot lokal yang sama persis, lewati pembuatan ulang dashboard
  try {
    if (
      loginOptions.knownDataRevision &&
      authResult.dataRevision &&
      JSON.stringify(loginOptions.knownDataRevision) === JSON.stringify(authResult.dataRevision)
    ) {
      return authResult;
    }
  } catch (err) {
    // Lanjutkan ke builder jika perbandingan revisi gagal
  }

  try {
    var bundle = fastBundleBuilderFn({
      user: authResult.user,
      tenant: authResult.tenant || null,
      accessToken: authResult.accessToken
    });
    if (bundle && typeof bundle === 'object') {
      if (bundle.dashboard) authResult.dashboard = bundle.dashboard;
      if (bundle.notifications) authResult.notifications = bundle.notifications;
      if (typeof bundle.pendingOrdersCount === 'number') {
        authResult.pendingOrdersCount = bundle.pendingOrdersCount;
      }
      if (bundle.branding) authResult.branding = bundle.branding;
      if (bundle.dataRevision && !authResult.dataRevision) {
        authResult.dataRevision = bundle.dataRevision;
      }
      if (Array.isArray(bundle.features) && !Array.isArray(authResult.features)) {
        authResult.features = bundle.features;
      }
    }
  } catch (err) {
    // Non-blocking: jika pembangun fast bundle gagal, klien tetap otomatis fallback ke getDashboardFastBundle
  }

  return authResult;
}
