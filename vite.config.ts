import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {visualizer} from 'rollup-plugin-visualizer';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {
  CATALOG_JSON_SWR_CACHE,
  CATALOG_JSON_SWR_MAX_AGE_SECONDS,
  CATALOG_JSON_SWR_MAX_ENTRIES,
  INVENTORY_CATALOG_SWR_CACHE,
  INVENTORY_CATALOG_SWR_MAX_AGE_SECONDS,
  INVENTORY_CATALOG_SWR_MAX_ENTRIES,
  INVENTORY_GAS_CATALOG_SWR_CACHE,
  INVENTORY_GAS_CATALOG_SWR_MAX_AGE_SECONDS,
  INVENTORY_GAS_CATALOG_SWR_MAX_ENTRIES,
} from './src/constants/swRuntimeCache';

export default defineConfig(() => {
  const analyzeBundle = process.env.ANALYZE === 'true';
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'apple-touch-icon.png',
          'apple-touch-icon.webp',
          'pwa-192x192.webp',
          'pwa-512x512.webp',
          'pwa-maskable-512x512.webp',
          'icon.svg',
          'offline.html',
        ],
        manifest: {
          id: './',
          name: 'APOTEK · SMART POS',
          short_name: 'APOTEK POS',
          description: 'Sistem manajemen apotek modern, kasir cepat, stok batch, dan laporan terintegrasi PWA.',
          theme_color: '#071b2b',
          background_color: '#071b2b',
          display: 'standalone',
          start_url: './',
          scope: './',
          lang: 'id',
          icons: [
            {
              src: './pwa-192x192.webp',
              sizes: '192x192',
              type: 'image/webp',
              purpose: 'any',
            },
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.webp',
              sizes: '512x512',
              type: 'image/webp',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-maskable-512x512.webp',
              sizes: '512x512',
              type: 'image/webp',
              purpose: 'maskable',
            },
            {
              src: './pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2,wasm}'],
          globIgnores: ['**/assets/aistudio/**', '**/gas-modular/**'],
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              // High-frequency REST inventory catalog endpoints (GET only, excludes auth tokens)
              urlPattern: ({url, request}: {url: URL; request: Request}) => {
                if (request.method !== 'GET') return false;
                if (
                  url.searchParams.has('token') ||
                  url.searchParams.has('accessToken') ||
                  url.searchParams.has('refreshToken') ||
                  Boolean(request.headers.get('authorization'))
                ) {
                  return false;
                }
                return /\/api\/(inventory|products|catalog|batches|stock|master|kategori|satuan|rak|supplier)(\/|\?|$)/i.test(
                  url.pathname,
                );
              },
              method: 'GET',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: INVENTORY_CATALOG_SWR_CACHE,
                expiration: {
                  maxEntries: INVENTORY_CATALOG_SWR_MAX_ENTRIES,
                  maxAgeSeconds: INVENTORY_CATALOG_SWR_MAX_AGE_SECONDS,
                  purgeOnQuotaError: true,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              // Read-only GAS / gateway inventory catalog GET queries (excludes tokenized/auth requests)
              urlPattern: ({url, request}: {url: URL; request: Request}) => {
                if (request.method !== 'GET') return false;
                if (
                  url.searchParams.has('token') ||
                  url.searchParams.has('accessToken') ||
                  url.searchParams.has('refreshToken') ||
                  Boolean(request.headers.get('authorization'))
                ) {
                  return false;
                }
                const action = (
                  url.searchParams.get('action') ||
                  url.searchParams.get('method') ||
                  ''
                ).trim();
                if (!action) return false;
                return /^(getInventory|getInventoryPage|getInventoryControlAnalysis|getBootstrapProducts|getBootstrapProductsPage|getBootstrapMaster|getMasterHydrationBundle|getProductSearch|getProductDetail|getProductBatches|getBarcodeProductFast|getStockCard|getStockCardPage|getStockMutationSummary|getStockHistory|getSoldProductIds)$/i.test(
                  action,
                );
              },
              method: 'GET',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: INVENTORY_GAS_CATALOG_SWR_CACHE,
                expiration: {
                  maxEntries: INVENTORY_GAS_CATALOG_SWR_MAX_ENTRIES,
                  maxAgeSeconds: INVENTORY_GAS_CATALOG_SWR_MAX_AGE_SECONDS,
                  purgeOnQuotaError: true,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              // Static inventory/master catalog JSON feeds
              urlPattern: ({url, request}: {url: URL; request: Request}) => {
                if (request.method !== 'GET') return false;
                if (
                  url.searchParams.has('token') ||
                  url.searchParams.has('accessToken') ||
                  url.searchParams.has('refreshToken') ||
                  Boolean(request.headers.get('authorization'))
                ) {
                  return false;
                }
                return /\/(catalog|inventory|products|master)[^/]*\.json(\?.*)?$/i.test(
                  `${url.pathname}${url.search}`,
                );
              },
              method: 'GET',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: CATALOG_JSON_SWR_CACHE,
                expiration: {
                  maxEntries: CATALOG_JSON_SWR_MAX_ENTRIES,
                  maxAgeSeconds: CATALOG_JSON_SWR_MAX_AGE_SECONDS,
                  purgeOnQuotaError: true,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /\/gas-modular\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'apotek-modular-files-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      ...(analyzeBundle
        ? [
            visualizer({
              filename: 'stats/bundle-report.html',
              title: 'APOTEK SMART POS - Bundle Analysis',
              template: 'treemap' as const,
              gzipSize: true,
              brotliSize: true,
              open: false,
            }),
          ]
        : []),
    ],
    build: {
      cssMinify: 'lightningcss' as const,
      chunkSizeWarningLimit: 2500,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/scheduler/')
            ) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/xlsx')) return 'xlsx';
            if (id.includes('node_modules/lucide-react')) return 'icons';
            if (id.includes('node_modules/jsbarcode') || id.includes('node_modules/qrcode')) {
              return 'barcode-vendor';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
