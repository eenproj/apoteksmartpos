import fs from 'fs';
import path from 'path';
import vm from 'vm';
import {describe, expect, it} from 'vitest';
import {
  CATALOG_JSON_SWR_CACHE,
  INVENTORY_CATALOG_SWR_CACHE,
  INVENTORY_GAS_CATALOG_SWR_CACHE,
  isInventorySwrCacheName,
  matchesCatalogJsonRequest,
  matchesInventoryCatalogRestRequest,
  matchesInventoryGasCatalogRequest,
  STANDALONE_SW_INVENTORY_CACHE,
} from '../src/constants/swRuntimeCache';

describe('Service Worker runtime caching (SWR for inventory catalog)', () => {
  it('matches high-frequency REST inventory catalog GET endpoints and excludes unsafe requests', () => {
    const allowed = [
      'https://apotek.example/api/inventory',
      'https://apotek.example/api/inventory?page=1&limit=50',
      'https://apotek.example/api/products/list',
      'https://apotek.example/api/catalog?q=paracetamol',
      'https://apotek.example/api/batches',
      'https://apotek.example/api/stock/summary',
      'https://apotek.example/api/master/produk',
      'https://apotek.example/api/kategori',
      'https://apotek.example/api/satuan',
      'https://apotek.example/api/rak',
      'https://apotek.example/api/supplier',
    ];
    for (const raw of allowed) {
      expect(
        matchesInventoryCatalogRestRequest({
          url: new URL(raw),
          method: 'GET',
          headers: new Headers(),
        }),
        `expected ${raw} to match`,
      ).toBe(true);
    }

    // Mutations must never match
    expect(
      matchesInventoryCatalogRestRequest({
        url: new URL('https://apotek.example/api/inventory'),
        method: 'POST',
        headers: new Headers(),
      }),
    ).toBe(false);

    // Tokenized or authenticated requests must never match
    expect(
      matchesInventoryCatalogRestRequest({
        url: new URL('https://apotek.example/api/inventory?token=secret123'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);
    expect(
      matchesInventoryCatalogRestRequest({
        url: new URL('https://apotek.example/api/products?accessToken=abc'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);
    expect(
      matchesInventoryCatalogRestRequest({
        url: new URL('https://apotek.example/api/products'),
        method: 'GET',
        headers: new Headers({Authorization: 'Bearer abc'}),
      }),
    ).toBe(false);

    // Unrelated endpoints must not match
    expect(
      matchesInventoryCatalogRestRequest({
        url: new URL('https://apotek.example/api/users'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);
    expect(
      matchesInventoryCatalogRestRequest({
        url: new URL('https://apotek.example/api/auth/login'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);
  });

  it('matches read-only GAS inventory catalog GET actions and excludes mutations/tokens', () => {
    const allowedActions = [
      'getInventory',
      'getInventoryPage',
      'getInventoryControlAnalysis',
      'getBootstrapProducts',
      'getBootstrapProductsPage',
      'getBootstrapMaster',
      'getMasterHydrationBundle',
      'getProductSearch',
      'getProductDetail',
      'getProductBatches',
      'getBarcodeProductFast',
      'getStockCard',
      'getStockCardPage',
      'getStockMutationSummary',
      'getStockHistory',
      'getSoldProductIds',
    ];
    for (const action of allowedActions) {
      expect(
        matchesInventoryGasCatalogRequest({
          url: new URL(`https://script.google.com/macros/s/DEMO/exec?action=${action}`),
          method: 'GET',
          headers: new Headers(),
        }),
        `expected action=${action} to match`,
      ).toBe(true);
    }

    expect(
      matchesInventoryGasCatalogRequest({
        url: new URL('https://script.google.com/macros/s/DEMO/exec?method=getInventoryPage&page=2'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(true);

    expect(
      matchesInventoryGasCatalogRequest({
        url: new URL('https://script.google.com/macros/s/DEMO/exec?action=saveSale'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);

    expect(
      matchesInventoryGasCatalogRequest({
        url: new URL('https://script.google.com/macros/s/DEMO/exec?action=getInventory&token=xyz'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);

    expect(
      matchesInventoryGasCatalogRequest({
        url: new URL('https://script.google.com/macros/s/DEMO/exec?action=getInventory'),
        method: 'POST',
        headers: new Headers(),
      }),
    ).toBe(false);
  });

  it('matches static catalog JSON feeds safely', () => {
    expect(
      matchesCatalogJsonRequest({
        url: new URL('https://apotek.example/data/inventory-catalog.json?v=2'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(true);
    expect(
      matchesCatalogJsonRequest({
        url: new URL('https://apotek.example/products-lite.json'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(true);
    expect(
      matchesCatalogJsonRequest({
        url: new URL('https://apotek.example/manifest.webmanifest'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);
    expect(
      matchesCatalogJsonRequest({
        url: new URL('https://apotek.example/inventory.json?token=abc'),
        method: 'GET',
        headers: new Headers(),
      }),
    ).toBe(false);
  });

  it('identifies inventory SWR CacheStorage bucket names accurately', () => {
    expect(isInventorySwrCacheName(INVENTORY_CATALOG_SWR_CACHE)).toBe(true);
    expect(isInventorySwrCacheName(INVENTORY_GAS_CATALOG_SWR_CACHE)).toBe(true);
    expect(isInventorySwrCacheName(CATALOG_JSON_SWR_CACHE)).toBe(true);
    expect(isInventorySwrCacheName(STANDALONE_SW_INVENTORY_CACHE)).toBe(true);
    expect(isInventorySwrCacheName('apotek-static-v1.6.0')).toBe(false);
    expect(isInventorySwrCacheName('google-fonts-cache')).toBe(false);
  });

  it('keeps public/service-worker.js and gas-modular/pwa/service-worker.js identical and syntactically valid', () => {
    const swMainPath = path.resolve(process.cwd(), 'public/service-worker.js');
    const swModularPath = path.resolve(process.cwd(), 'public/gas-modular/pwa/service-worker.js');
    const mainCode = fs.readFileSync(swMainPath, 'utf8');
    const modularCode = fs.readFileSync(swModularPath, 'utf8');

    expect(mainCode).toBe(modularCode);
    expect(mainCode).toContain('apotek-inventory-catalog-swr-v1');
    expect(mainCode).toContain('staleWhileRevalidateCatalog');
    expect(mainCode).toContain('hasSensitiveAuth');
    expect(() => new vm.Script(mainCode, {filename: 'service-worker.js'})).not.toThrow();
  });
});
