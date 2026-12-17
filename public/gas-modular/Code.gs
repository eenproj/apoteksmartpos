/**
 * APOTEK · SMART POS — Google Apps Script Entry Point & Modular Template Loader
 *
 * Cara kerja:
 * 1. Letakkan semua file HTML pecahan (.html) di editor Google Apps Script (nama tanpa ekstensi,
 *    misalnya: index, css, css_features, tab_auth, tab_sidebar, tab_topbar, tab_modals,
 *    js_global, js_dashboard, js_master, js_pembelian, js_kasir_penjualan, js_persediaan,
 *    js_laporan_config, js_admin_centers, js_pwa).
 * 2. Gunakan <?!= include('nama_file'); ?> di dalam index.html untuk merakit semua modul.
 * 3. Untuk fitur PWA (service-worker.js, manifest.webmanifest, ikon PNG, offline.html),
 *    publikasikan folder /pwa ke HTTPS origin (mis. GitHub Pages / Vercel / Cloudflare Pages)
 *    karena Google Apps Script (/exec) tidak mengizinkan registrasi Service Worker pada root scope.
 */

/**
 * Mengambil isi file HTML modular untuk disisipkan ke dalam template utama (index.html).
 * Mendukung pemanggilan dengan atau tanpa akhiran ".html", misalnya:
 *   <?!= include('css'); ?> atau <?!= include('css.html'); ?>
 *
 * @param {string} filename Nama file HTML di project Apps Script.
 * @return {string} Konten HTML mentah untuk dirender oleh HtmlService.
 */
function include(filename) {
  var cleanName = String(filename || '').trim().replace(/\.html$/i, '');
  if (!cleanName) {
    throw new Error('Nama file untuk include() tidak boleh kosong.');
  }
  return HtmlService.createHtmlOutputFromFile(cleanName).getContent();
}

/**
 * HTTP GET handler utama Web App Google Apps Script.
 * Merender template index.html dan mengevaluasi seluruh tag <?!= include('...'); ?>.
 *
 * @param {GoogleAppsScript.Events.DoGet} e Parameter request GET.
 * @return {GoogleAppsScript.HTML.HtmlOutput} Halaman aplikasi siap pakai.
 */
function doGet(e) {
  if (e && e.parameter && String(e.parameter.pwaWarmup || '') === '1') {
    return ContentService.createTextOutput('OK').setMimeType(ContentService.MimeType.TEXT);
  }
  var template = HtmlService.createTemplateFromFile('index');
  var output = template.evaluate()
    .setTitle('APOTEK · SMART POS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .addMetaTag('theme-color', '#071b2b')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return output;
}
