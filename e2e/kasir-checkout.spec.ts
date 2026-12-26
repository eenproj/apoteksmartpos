import {expect, test} from '@playwright/test';

const SAMPLE_PRODUCTS = [
  {
    ID: 'P-001',
    KodeProduk: 'OBT-001',
    Barcode: '8991234567890',
    NamaProduk: 'Paracetamol 500mg Tablet',
    KategoriID: 'K-1',
    KategoriNama: 'Analgesik',
    SatuanID: 'S-1',
    SatuanNama: 'Strip',
    RakID: 'R-1',
    RakNama: 'Rak A1',
    JenisObat: 'Bebas',
    HargaBeli: 6000,
    HargaJual: 10000,
    Stok: 25,
    StokMin: 5,
    Status: 'AKTIF',
  },
  {
    ID: 'P-002',
    KodeProduk: 'OBT-002',
    Barcode: '8991234567891',
    NamaProduk: 'Amoxicillin 500mg Kapsul',
    KategoriID: 'K-2',
    KategoriNama: 'Antibiotik',
    SatuanID: 'S-1',
    SatuanNama: 'Strip',
    RakID: 'R-2',
    RakNama: 'Rak B1',
    JenisObat: 'Keras',
    HargaBeli: 8000,
    HargaJual: 15000,
    Stok: 12,
    StokMin: 4,
    Status: 'AKTIF',
  },
];

const SAMPLE_BATCHES = [
  {
    ID: 'B-001',
    ProdukID: 'P-001',
    KodeProduk: 'OBT-001',
    NamaProduk: 'Paracetamol 500mg Tablet',
    NoBatch: 'PCT-2027-A',
    Expired: '2027-08-31',
    Qty: 25,
    HargaBeli: 6000,
    StatusStok: 'AMAN',
    LokasiRak: 'Rak A1',
  },
  {
    ID: 'B-002',
    ProdukID: 'P-002',
    KodeProduk: 'OBT-002',
    NamaProduk: 'Amoxicillin 500mg Kapsul',
    NoBatch: 'AMX-2027-A',
    Expired: '2027-05-31',
    Qty: 12,
    HargaBeli: 8000,
    StatusStok: 'AMAN',
    LokasiRak: 'Rak B1',
  },
];

const MOCK_USER = {
  id: 'U-1',
  userId: 'U-1',
  username: 'kasir_e2e',
  nama: 'Kasir E2E',
  email: 'kasir@apotek-e2e.test',
  role: 'OWNER',
  isOwner: true,
  tenantId: 'TENANT-E2E',
  tenantCode: 'APT01',
  tenantName: 'Apotek Sehat E2E',
};

const ALL_FEATURES = [
  'dashboard',
  'kasir',
  'kasirEditDiscountTax',
  'kasirDiscount',
  'penjualan',
  'etiketObat',
  'masterProduk',
  'stokBatch',
  'printerStruk',
];

function buildBootstrapPayload() {
  return {
    user: MOCK_USER,
    features: ALL_FEATURES,
    profile: {
      namaApotek: 'Apotek Sehat E2E',
      alamat: 'Jl. Merdeka No. 10, Jakarta',
      telepon: '021-5550123',
      sia: 'SIA-E2E-001',
    },
    master: {
      kategori: [{ID: 'K-1', Nama: 'Analgesik'}, {ID: 'K-2', Nama: 'Antibiotik'}],
      satuan: [{ID: 'S-1', Nama: 'Strip'}],
      rak: [{ID: 'R-1', Nama: 'Rak A1'}, {ID: 'R-2', Nama: 'Rak B1'}],
      supplier: [{ID: 'SUP-1', Nama: 'PBF Medika Nusantara'}],
      produk: SAMPLE_PRODUCTS,
    },
    dashboard: {
      todaySales: 0,
      todayTransactions: 0,
      lowStockCount: 0,
      nearExpiryCount: 0,
      expiredCount: 0,
      totalProducts: SAMPLE_PRODUCTS.length,
    },
    dataRevision: {
      product: 1,
      masterProduct: 1,
      stock: 1,
      sales: 1,
      purchase: 1,
    },
  };
}

function buildGatewayHtml(requestId: string, result: {ok: boolean; data?: unknown; message?: string}) {
  const payload = JSON.stringify({
    channel: 'APOTEK_PWA_GATEWAY_V1',
    requestId,
    result,
  }).replace(/</g, '\\u003c');
  return `<!doctype html><html><body><script>parent.postMessage(${payload}, '*');</script></body></html>`;
}

test.describe('Alur Transaksi Kasir hingga Cetak Struk (E2E)', () => {
  test('login, tambah obat ke keranjang, bayar tunai, pratinjau struk, dan panggil cetak', async ({
    page,
  }) => {
    const savedSales: Array<Record<string, unknown>> = [];

    await page.addInitScript(() => {
      (window as Window & {__printedCount?: number}).__printedCount = 0;
      window.print = () => {
        const w = window as Window & {__printedCount?: number};
        w.__printedCount = (w.__printedCount || 0) + 1;
      };
    });

    await page.route('https://script.google.com/**', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') {
        await route.fulfill({status: 200, contentType: 'text/plain', body: 'ok'});
        return;
      }

      const params = new URLSearchParams(request.postData() || '');
      const method = params.get('method') || '';
      const requestId = params.get('requestId') || '';
      const rawArgs = params.get('args') || '[]';
      let args: unknown[] = [];
      try {
        args = JSON.parse(rawArgs) as unknown[];
      } catch {
        args = [];
      }

      let data: unknown = null;
      switch (method) {
        case 'pwaLoginV12':
          data = {
            ok: true,
            accessToken: 'e2e-access-token',
            refreshToken: 'e2e-refresh-token',
            accessExpiresIn: 3600,
            user: MOCK_USER,
            tenant: {code: 'APT01', name: 'Apotek Sehat E2E'},
            profileComplete: true,
            features: ALL_FEATURES,
            dashboard: buildBootstrapPayload().dashboard,
            dataRevision: buildBootstrapPayload().dataRevision,
            branding: buildBootstrapPayload().profile,
            master: buildBootstrapPayload().master,
          };
          break;
        case 'bootstrapShell':
        case 'bootstrap':
          data = buildBootstrapPayload();
          break;
        case 'getBootstrapMaster': {
          const kind = String(args[1] || '');
          const master = buildBootstrapPayload().master as Record<string, unknown>;
          data = master[kind] || [];
          break;
        }
        case 'getBootstrapProducts':
          data = SAMPLE_PRODUCTS;
          break;
        case 'getDashboard':
          data = buildBootstrapPayload().dashboard;
          break;
        case 'getMonthlyChartData':
          data = {labels: [], sales: [], purchases: []};
          break;
        case 'getInventory':
          data = SAMPLE_BATCHES;
          break;
        case 'getProductBatches': {
          const pid = String(args[1] || '');
          data = SAMPLE_BATCHES.filter((b) => String(b.ProdukID) === pid);
          break;
        }
        case 'getKasirRecentTransactions':
          data = [];
          break;
        case 'saveSale': {
          const salePayload = (args[1] || {}) as Record<string, unknown>;
          savedSales.push(salePayload);
          const items = Array.isArray(salePayload.items) ? salePayload.items : [];
          data = {
            ok: true,
            noStruk: 'STR-E2E-001',
            NoStruk: 'STR-E2E-001',
            tanggal: '2026-12-26T08:30:00.000Z',
            customer: String(salePayload.customer || 'Umum'),
            metodePembayaran: String(salePayload.metodePembayaran || 'TUNAI'),
            jenisTransaksi: String(salePayload.jenisTransaksi || 'Tanpa Resep'),
            noResep: String(salePayload.noResep || ''),
            items,
            gross: Number(salePayload.gross ?? salePayload.total ?? 10000),
            discount: Number(salePayload.discount ?? 0),
            tax: Number(salePayload.tax ?? 0),
            total: Number(salePayload.total ?? 10000),
            bayar: Number(salePayload.cashReceived ?? 50000),
            kembalian: Number(salePayload.kembalian ?? 40000),
          };
          break;
        }
        default:
          data = {};
      }

      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: buildGatewayHtml(requestId, {ok: true, data}),
      });
    });

    await page.goto('/');

    // 1. Login
    await page.locator('#loginEmail').fill('kasir@apotek-e2e.test');
    await page.locator('#loginPass').fill('rahasia123');
    await page.getByRole('button', {name: /Masuk/i}).click();

    // 2. Navigasi ke Kasir POS
    const kasirNav = page.getByRole('button', {name: /Kasir/i}).first();
    await expect(kasirNav).toBeVisible();
    await kasirNav.click();

    // 3. Cari obat & tambahkan ke keranjang
    const searchInput = page.getByPlaceholder(/Cari obat, kode, rak/i);
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Paracetamol');
    await searchInput.press('Enter');

    await expect(page.getByText('Paracetamol 500mg Tablet').first()).toBeVisible();

    // 4. Buka modal pembayaran tunai
    const payButton = page.getByRole('button', {name: /Bayar Tunai|Bayar/i}).first();
    await expect(payButton).toBeEnabled();
    await payButton.click();

    const cashDialog = page.getByRole('dialog', {name: /Pembayaran Tunai/i});
    await expect(cashDialog).toBeVisible();

    const cashInput = cashDialog.locator('input[type="number"]');
    await cashInput.fill('50000');
    await expect(cashDialog.getByText(/Kembalian/i)).toBeVisible();

    // 5. Konfirmasi pembayaran & tunggu pratinjau struk
    await cashDialog.getByRole('button', {name: /Selesaikan & Cetak/i}).click();

    const receiptModal = page.getByRole('dialog').filter({hasText: /Pratinjau Struk Transaksi/i});
    await expect(receiptModal).toBeVisible();
    await expect(receiptModal.getByText(/STR-E2E-001/)).toBeVisible();
    await expect(receiptModal.getByText(/Paracetamol 500mg Tablet/)).toBeVisible();

    // Verifikasi RPC saveSale benar-benar terkirim
    expect(savedSales.length).toBeGreaterThanOrEqual(1);

    // 6. Picu cetak struk browser
    await receiptModal.getByRole('button', {name: /Cetak Browser/i}).click();
    const printedCount = await page.evaluate(
      () => (window as Window & {__printedCount?: number}).__printedCount || 0,
    );
    expect(printedCount).toBe(1);
  });
});
