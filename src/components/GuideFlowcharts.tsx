import React from 'react';

interface FlowchartFrameProps {
  title: string;
  caption: string;
  children: React.ReactNode;
}

const FlowchartFrame: React.FC<FlowchartFrameProps> = ({title, caption, children}) => (
  <figure className="my-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/60">
    <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <span className="text-sm font-bold text-slate-900 dark:text-white">{title}</span>
      <span className="text-xs text-slate-500 dark:text-slate-400">{caption}</span>
    </figcaption>
    <div className="overflow-x-auto pb-1">{children}</div>
  </figure>
);

const ArrowDefs: React.FC<{id: string}> = ({id}) => (
  <defs>
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="8.5"
      refY="5"
      markerWidth="6"
      markerHeight="6"
      orient="auto-start-reverse"
    >
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-slate-500 dark:fill-slate-400" />
    </marker>
  </defs>
);

export const LoginFlowchart: React.FC = () => (
  <FlowchartFrame
    title="Flowchart 1: Alur Masuk Aplikasi & Pemulihan Kata Sandi"
    caption="Proses mulai dari membuka aplikasi hingga masuk ke halaman kerja"
  >
    <svg
      viewBox="0 0 860 320"
      className="h-auto min-w-[680px] w-full select-none"
      role="img"
      aria-label="Diagram alur cara masuk aplikasi dan pemulihan kata sandi"
    >
      <ArrowDefs id="arrow-login" />

      {/* Start */}
      <rect
        x="16"
        y="44"
        width="138"
        height="52"
        rx="26"
        className="fill-cyan-700 stroke-cyan-800 dark:fill-cyan-600 dark:stroke-cyan-500"
        strokeWidth="1.5"
      />
      <text x="85" y="67" textAnchor="middle" className="fill-white text-[12px] font-bold">
        Buka Aplikasi
      </text>
      <text x="85" y="83" textAnchor="middle" className="fill-cyan-100 text-[10px]">
        Browser / Ikon PWA
      </text>

      {/* Arrow 1 -> 2 */}
      <line
        x1="154"
        y1="70"
        x2="196"
        y2="70"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Step 2: Isi Email & Password */}
      <rect
        x="198"
        y="38"
        width="156"
        height="64"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="276" y="61" textAnchor="middle" className="fill-slate-900 text-[12px] font-bold dark:fill-white">
        Isi Email &amp; Password
      </text>
      <text x="276" y="77" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Lalu tekan tombol
      </text>
      <text x="276" y="90" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        &quot;Masuk ke Sistem&quot;
      </text>

      {/* Arrow 2 -> Decision */}
      <line
        x1="354"
        y1="70"
        x2="396"
        y2="70"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Decision: Berhasil Login? */}
      <polygon
        points="472,22 548,70 472,118 396,70"
        className="fill-amber-50 stroke-amber-600 dark:fill-amber-950/60 dark:stroke-amber-500"
        strokeWidth="1.5"
      />
      <text x="472" y="66" textAnchor="middle" className="fill-amber-900 text-[11px] font-bold dark:fill-amber-200">
        Data Benar
      </text>
      <text x="472" y="81" textAnchor="middle" className="fill-amber-800 text-[11px] font-bold dark:fill-amber-300">
        &amp; Aktif?
      </text>

      {/* Branch Ya -> Profil Lengkap? */}
      <line
        x1="548"
        y1="70"
        x2="596"
        y2="70"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <text x="572" y="61" textAnchor="middle" className="fill-emerald-700 text-[10px] font-bold dark:fill-emerald-400">
        Ya
      </text>

      {/* Decision 2: Profil Apotek */}
      <polygon
        points="664,22 732,70 664,118 596,70"
        className="fill-amber-50 stroke-amber-600 dark:fill-amber-950/60 dark:stroke-amber-500"
        strokeWidth="1.5"
      />
      <text x="664" y="66" textAnchor="middle" className="fill-amber-900 text-[11px] font-bold dark:fill-amber-200">
        Profil Apotek
      </text>
      <text x="664" y="81" textAnchor="middle" className="fill-amber-800 text-[11px] font-bold dark:fill-amber-300">
        Lengkap?
      </text>

      {/* Branch Ya -> Dashboard */}
      <line
        x1="664"
        y1="118"
        x2="664"
        y2="226"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <text x="678" y="168" textAnchor="start" className="fill-emerald-700 text-[10px] font-bold dark:fill-emerald-400">
        Ya
      </text>

      {/* Branch Tidak Profil -> Lengkapi Profil */}
      <line
        x1="732"
        y1="70"
        x2="758"
        y2="70"
        strokeWidth="1.5"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="758"
        y1="70"
        x2="758"
        y2="148"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <text x="745" y="61" textAnchor="middle" className="fill-rose-600 text-[10px] font-bold dark:fill-rose-400">
        Belum
      </text>

      <rect
        x="694"
        y="150"
        width="150"
        height="52"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="769" y="173" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        Admin Isi Profil Apotek
      </text>
      <text x="769" y="188" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Nama, Alamat, Apoteker, SIPA
      </text>

      <line
        x1="769"
        y1="202"
        x2="769"
        y2="254"
        strokeWidth="1.5"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="769"
        y1="254"
        x2="740"
        y2="254"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* End: Dashboard */}
      <rect
        x="588"
        y="228"
        width="150"
        height="56"
        rx="28"
        className="fill-emerald-700 stroke-emerald-800 dark:fill-emerald-600 dark:stroke-emerald-500"
        strokeWidth="1.5"
      />
      <text x="663" y="253" textAnchor="middle" className="fill-white text-[12px] font-bold">
        Masuk Dashboard
      </text>
      <text x="663" y="269" textAnchor="middle" className="fill-emerald-100 text-[10px]">
        Menu Sesuai Hak Akses
      </text>

      {/* Branch Tidak Login -> Lupa Password */}
      <line
        x1="472"
        y1="118"
        x2="472"
        y2="162"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <text x="486" y="144" textAnchor="start" className="fill-rose-600 text-[10px] font-bold dark:fill-rose-400">
        Tidak / Lupa
      </text>

      <rect
        x="388"
        y="164"
        width="168"
        height="54"
        rx="10"
        className="fill-rose-50 stroke-rose-300 dark:fill-rose-950/40 dark:stroke-rose-700"
        strokeWidth="1.5"
      />
      <text x="472" y="187" textAnchor="middle" className="fill-rose-900 text-[11px] font-bold dark:fill-rose-200">
        Klik &quot;Lupa password?&quot;
      </text>
      <text x="472" y="203" textAnchor="middle" className="fill-rose-700 text-[10px] dark:fill-rose-300">
        Atau hubungi Admin Apotek
      </text>

      <line
        x1="388"
        y1="191"
        x2="348"
        y2="191"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      <rect
        x="170"
        y="164"
        width="176"
        height="54"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="258" y="187" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        Buka Tautan di Email
      </text>
      <text x="258" y="203" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Buat Password Baru (15 menit)
      </text>

      {/* Loop back to Step 2 */}
      <line
        x1="258"
        y1="164"
        x2="258"
        y2="104"
        strokeWidth="1.5"
        markerEnd="url(#arrow-login)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
    </svg>
  </FlowchartFrame>
);

export const WorkflowEndToEndFlowchart: React.FC = () => (
  <FlowchartFrame
    title="Flowchart 2: Alur Operasional Lengkap Apotek (Dari Awal hingga Laporan)"
    caption="Urutan kerja ideal antar bagian Master Data, Pembelian, Kasir, dan Gudang"
  >
    <svg
      viewBox="0 0 880 265"
      className="h-auto min-w-[700px] w-full select-none"
      role="img"
      aria-label="Diagram alur operasional utama apotek dari master data, pembelian, kasir, stok opname hingga laporan"
    >
      <ArrowDefs id="arrow-e2e" />

      {/* Box 1 */}
      <rect
        x="16"
        y="30"
        width="180"
        height="72"
        rx="12"
        className="fill-white stroke-cyan-700 dark:fill-slate-800 dark:stroke-cyan-500"
        strokeWidth="1.5"
      />
      <text x="106" y="54" textAnchor="middle" className="fill-cyan-800 text-[11px] font-bold dark:fill-cyan-300">
        1. Siapkan Master Data
      </text>
      <text x="106" y="71" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        Kategori, Satuan, Rak,
      </text>
      <text x="106" y="85" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        Supplier &amp; Master Produk
      </text>

      <line
        x1="196"
        y1="66"
        x2="232"
        y2="66"
        strokeWidth="1.5"
        markerEnd="url(#arrow-e2e)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Box 2 */}
      <rect
        x="234"
        y="30"
        width="188"
        height="72"
        rx="12"
        className="fill-white stroke-cyan-700 dark:fill-slate-800 dark:stroke-cyan-500"
        strokeWidth="1.5"
      />
      <text x="328" y="54" textAnchor="middle" className="fill-cyan-800 text-[11px] font-bold dark:fill-cyan-300">
        2. Rencana &amp; Pesanan (PO)
      </text>
      <text x="328" y="71" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        Bandingkan harga terakhir
      </text>
      <text x="328" y="85" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        &amp; Cetak Surat Pesanan (SP)
      </text>

      <line
        x1="422"
        y1="66"
        x2="458"
        y2="66"
        strokeWidth="1.5"
        markerEnd="url(#arrow-e2e)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Box 3 */}
      <rect
        x="460"
        y="30"
        width="192"
        height="72"
        rx="12"
        className="fill-white stroke-cyan-700 dark:fill-slate-800 dark:stroke-cyan-500"
        strokeWidth="1.5"
      />
      <text x="556" y="54" textAnchor="middle" className="fill-cyan-800 text-[11px] font-bold dark:fill-cyan-300">
        3. Terima Faktur Pembelian
      </text>
      <text x="556" y="71" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        Isi No. Batch &amp; Tgl Expired
      </text>
      <text x="556" y="85" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        Stok bertambah otomatis
      </text>

      <line
        x1="652"
        y1="66"
        x2="688"
        y2="66"
        strokeWidth="1.5"
        markerEnd="url(#arrow-e2e)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Box 4 */}
      <rect
        x="690"
        y="30"
        width="174"
        height="72"
        rx="12"
        className="fill-emerald-50 stroke-emerald-700 dark:fill-emerald-950/40 dark:stroke-emerald-500"
        strokeWidth="1.5"
      />
      <text x="777" y="54" textAnchor="middle" className="fill-emerald-800 text-[11px] font-bold dark:fill-emerald-300">
        4. Penjualan di Kasir
      </text>
      <text x="777" y="71" textAnchor="middle" className="fill-slate-700 text-[10px] dark:fill-slate-200">
        Scan barcode / pilih obat,
      </text>
      <text x="777" y="85" textAnchor="middle" className="fill-slate-700 text-[10px] dark:fill-slate-200">
        bayar &amp; cetak struk (FEFO)
      </text>

      {/* Down arrow from Box 4 to Box 5 */}
      <line
        x1="777"
        y1="102"
        x2="777"
        y2="148"
        strokeWidth="1.5"
        markerEnd="url(#arrow-e2e)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Box 5 */}
      <rect
        x="644"
        y="150"
        width="220"
        height="74"
        rx="12"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="754" y="175" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        5. Kontrol Stok &amp; Opname
      </text>
      <text x="754" y="192" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        Cocokkan stok fisik dengan scanner
      </text>
      <text x="754" y="206" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        &amp; pantau Kartu Stok Mutasi
      </text>

      <line
        x1="644"
        y1="187"
        x2="588"
        y2="187"
        strokeWidth="1.5"
        markerEnd="url(#arrow-e2e)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Box 6 */}
      <rect
        x="352"
        y="150"
        width="234"
        height="74"
        rx="12"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="469" y="175" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        6. Retur Jika Diperlukan
      </text>
      <text x="469" y="192" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        Retur Penjualan (dari pelanggan)
      </text>
      <text x="469" y="206" textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300">
        atau Retur Pembelian (ke supplier)
      </text>

      <line
        x1="352"
        y1="187"
        x2="296"
        y2="187"
        strokeWidth="1.5"
        markerEnd="url(#arrow-e2e)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Box 7 */}
      <rect
        x="48"
        y="150"
        width="246"
        height="74"
        rx="12"
        className="fill-cyan-700 stroke-cyan-800 dark:fill-cyan-600 dark:stroke-cyan-500"
        strokeWidth="1.5"
      />
      <text x="171" y="175" textAnchor="middle" className="fill-white text-[11px] font-bold">
        7. Laporan &amp; Cadangan Data
      </text>
      <text x="171" y="192" textAnchor="middle" className="fill-cyan-100 text-[10px]">
        Ekspor Laporan PDF / Excel
      </text>
      <text x="171" y="206" textAnchor="middle" className="fill-cyan-100 text-[10px]">
        &amp; Backup berkala oleh Admin
      </text>
    </svg>
  </FlowchartFrame>
);

export const KasirFlowchart: React.FC = () => (
  <FlowchartFrame
    title="Flowchart 3: Alur Transaksi di Menu Kasir (Termasuk Mode Offline)"
    caption="Proses melayani pembeli dari pemindaian obat hingga cetak struk"
  >
    <svg
      viewBox="0 0 880 315"
      className="h-auto min-w-[700px] w-full select-none"
      role="img"
      aria-label="Diagram alur transaksi kasir termasuk pemindaian barcode dan mode offline"
    >
      <ArrowDefs id="arrow-kasir" />

      {/* Step 1 */}
      <rect
        x="16"
        y="40"
        width="162"
        height="64"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="97" y="63" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        1. Cari / Scan Obat
      </text>
      <text x="97" y="79" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Ketik nama, alat USB,
      </text>
      <text x="97" y="92" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        atau Kamera (tekan F2)
      </text>

      <line
        x1="178"
        y1="72"
        x2="212"
        y2="72"
        strokeWidth="1.5"
        markerEnd="url(#arrow-kasir)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Step 2 */}
      <rect
        x="214"
        y="40"
        width="164"
        height="64"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="296" y="63" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        2. Atur Keranjang
      </text>
      <text x="296" y="79" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Ubah jumlah, diskon,
      </text>
      <text x="296" y="92" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        &amp; nomor resep bila ada
      </text>

      <line
        x1="378"
        y1="72"
        x2="412"
        y2="72"
        strokeWidth="1.5"
        markerEnd="url(#arrow-kasir)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Step 3 */}
      <rect
        x="414"
        y="40"
        width="156"
        height="64"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="492" y="63" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        3. Pilih Pembayaran
      </text>
      <text x="492" y="79" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Cash / QRIS / Transfer /
      </text>
      <text x="492" y="92" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Debit lalu klik Bayar
      </text>

      <line
        x1="570"
        y1="72"
        x2="606"
        y2="72"
        strokeWidth="1.5"
        markerEnd="url(#arrow-kasir)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Decision: Internet Aktif? */}
      <polygon
        points="682,24 756,72 682,120 608,72"
        className="fill-amber-50 stroke-amber-600 dark:fill-amber-950/60 dark:stroke-amber-500"
        strokeWidth="1.5"
      />
      <text x="682" y="68" textAnchor="middle" className="fill-amber-900 text-[11px] font-bold dark:fill-amber-200">
        Internet
      </text>
      <text x="682" y="83" textAnchor="middle" className="fill-amber-800 text-[11px] font-bold dark:fill-amber-300">
        Aktif?
      </text>

      {/* Branch Ya -> Simpan Online */}
      <line
        x1="756"
        y1="72"
        x2="788"
        y2="72"
        strokeWidth="1.5"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="788"
        y1="72"
        x2="788"
        y2="138"
        strokeWidth="1.5"
        markerEnd="url(#arrow-kasir)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <text x="772" y="62" textAnchor="middle" className="fill-emerald-700 text-[10px] font-bold dark:fill-emerald-400">
        Ya
      </text>

      <rect
        x="694"
        y="140"
        width="170"
        height="58"
        rx="10"
        className="fill-emerald-50 stroke-emerald-700 dark:fill-emerald-950/40 dark:stroke-emerald-500"
        strokeWidth="1.5"
      />
      <text x="779" y="164" textAnchor="middle" className="fill-emerald-900 text-[11px] font-bold dark:fill-emerald-200">
        Tersimpan ke Server
      </text>
      <text x="779" y="180" textAnchor="middle" className="fill-emerald-800 text-[10px] dark:fill-emerald-300">
        Stok batch otomatis berkurang
      </text>

      {/* Branch Tidak -> Antrean Offline */}
      <line
        x1="682"
        y1="120"
        x2="682"
        y2="169"
        strokeWidth="1.5"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="682"
        y1="169"
        x2="630"
        y2="169"
        strokeWidth="1.5"
        markerEnd="url(#arrow-kasir)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <text x="652" y="159" textAnchor="middle" className="fill-rose-600 text-[10px] font-bold dark:fill-rose-400">
        Offline
      </text>

      <rect
        x="432"
        y="140"
        width="196"
        height="58"
        rx="10"
        className="fill-amber-50 stroke-amber-400 dark:fill-amber-950/40 dark:stroke-amber-600"
        strokeWidth="1.5"
      />
      <text x="530" y="164" textAnchor="middle" className="fill-amber-900 text-[11px] font-bold dark:fill-amber-200">
        Masuk Antrean Offline
      </text>
      <text x="530" y="180" textAnchor="middle" className="fill-amber-800 text-[10px] dark:fill-amber-300">
        Disinkronkan saat online lagi
      </text>

      {/* Both merge to Cetak Struk */}
      <line
        x1="530"
        y1="198"
        x2="530"
        y2="262"
        strokeWidth="1.5"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="530"
        y1="262"
        x2="574"
        y2="262"
        strokeWidth="1.5"
        markerEnd="url(#arrow-kasir)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      <line
        x1="779"
        y1="198"
        x2="779"
        y2="262"
        strokeWidth="1.5"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="779"
        y1="262"
        x2="740"
        y2="262"
        strokeWidth="1.5"
        markerEnd="url(#arrow-kasir)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      <rect
        x="576"
        y="234"
        width="162"
        height="56"
        rx="28"
        className="fill-cyan-700 stroke-cyan-800 dark:fill-cyan-600 dark:stroke-cyan-500"
        strokeWidth="1.5"
      />
      <text x="657" y="259" textAnchor="middle" className="fill-white text-[12px] font-bold">
        Pratinjau &amp; Cetak Struk
      </text>
      <text x="657" y="275" textAnchor="middle" className="fill-cyan-100 text-[10px]">
        Kertas 58 mm atau 80 mm
      </text>

      {/* Note box for Multi-scan */}
      <rect
        x="16"
        y="150"
        width="362"
        height="118"
        rx="12"
        className="fill-white stroke-slate-200 dark:fill-slate-800/80 dark:stroke-slate-700"
        strokeWidth="1.2"
      />
      <text x="34" y="176" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        Catatan Pemindaian &amp; Stok Kedaluwarsa:
      </text>
      <text x="34" y="198" className="fill-slate-600 text-[10.5px] dark:fill-slate-300">
        • Aktifkan &quot;Multi-Scan: Aktif&quot; agar kamera terus memindai tanpa menutup layar.
      </text>
      <text x="34" y="218" className="fill-slate-600 text-[10.5px] dark:fill-slate-300">
        • Sistem memakai prinsip FEFO (barang paling dekat expired dijual lebih dulu).
      </text>
      <text x="34" y="238" className="fill-slate-600 text-[10.5px] dark:fill-slate-300">
        • Jika batch ternyata sudah kadaluarsa, aplikasi akan menolak dan menampilkan
      </text>
      <text x="42" y="253" className="fill-slate-600 text-[10.5px] dark:fill-slate-300">
        panduan penyesuaian stok sebelum transaksi dilanjutkan.
      </text>
    </svg>
  </FlowchartFrame>
);

export const TroubleshootingFlowchart: React.FC = () => (
  <FlowchartFrame
    title="Flowchart 4: Alur Cepat Penanganan Masalah"
    caption="Identifikasi jenis kendala dan langkah perbaikan tercepat"
  >
    <svg
      viewBox="0 0 860 250"
      className="h-auto min-w-[680px] w-full select-none"
      role="img"
      aria-label="Diagram alur penanganan kendala penggunaan aplikasi"
    >
      <ArrowDefs id="arrow-trouble" />

      {/* Root */}
      <rect
        x="20"
        y="96"
        width="156"
        height="58"
        rx="29"
        className="fill-slate-900 stroke-slate-950 dark:fill-slate-700 dark:stroke-slate-500"
        strokeWidth="1.5"
      />
      <text x="98" y="122" textAnchor="middle" className="fill-white text-[12px] font-bold">
        Kendala Terjadi
      </text>
      <text x="98" y="138" textAnchor="middle" className="fill-slate-300 text-[10px]">
        Pilih kategori masalah
      </text>

      {/* Connector trunk */}
      <line x1="176" y1="125" x2="218" y2="125" strokeWidth="1.5" className="stroke-slate-500 dark:stroke-slate-400" />
      <line x1="218" y1="45" x2="218" y2="205" strokeWidth="1.5" className="stroke-slate-500 dark:stroke-slate-400" />

      {/* 3 horizontal arrows */}
      <line
        x1="218"
        y1="45"
        x2="262"
        y2="45"
        strokeWidth="1.5"
        markerEnd="url(#arrow-trouble)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="218"
        y1="125"
        x2="262"
        y2="125"
        strokeWidth="1.5"
        markerEnd="url(#arrow-trouble)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />
      <line
        x1="218"
        y1="205"
        x2="262"
        y2="205"
        strokeWidth="1.5"
        markerEnd="url(#arrow-trouble)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      {/* Row 1: Login/Password */}
      <rect
        x="264"
        y="16"
        width="210"
        height="58"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="369" y="40" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        Lupa Password / Gagal Login
      </text>
      <text x="369" y="56" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        atau Timeout koneksi awal
      </text>

      <line
        x1="474"
        y1="45"
        x2="516"
        y2="45"
        strokeWidth="1.5"
        markerEnd="url(#arrow-trouble)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      <rect
        x="518"
        y="16"
        width="322"
        height="58"
        rx="10"
        className="fill-cyan-50 stroke-cyan-300 dark:fill-cyan-950/40 dark:stroke-cyan-700"
        strokeWidth="1.5"
      />
      <text x="679" y="40" textAnchor="middle" className="fill-cyan-900 text-[11px] font-bold dark:fill-cyan-200">
        Gunakan &quot;Lupa password?&quot; atau Klik Masuk Ulang
      </text>
      <text x="679" y="56" textAnchor="middle" className="fill-cyan-800 text-[10px] dark:fill-cyan-300">
        Cek email (15 menit), atau minta Admin ubah di menu Pengguna
      </text>

      {/* Row 2: Scanner */}
      <rect
        x="264"
        y="96"
        width="210"
        height="58"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="369" y="120" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        Kamera Scanner Tidak Jalan
      </text>
      <text x="369" y="136" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Kamera gelap atau tidak memindai
      </text>

      <line
        x1="474"
        y1="125"
        x2="516"
        y2="125"
        strokeWidth="1.5"
        markerEnd="url(#arrow-trouble)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      <rect
        x="518"
        y="96"
        width="322"
        height="58"
        rx="10"
        className="fill-cyan-50 stroke-cyan-300 dark:fill-cyan-950/40 dark:stroke-cyan-700"
        strokeWidth="1.5"
      />
      <text x="679" y="120" textAnchor="middle" className="fill-cyan-900 text-[11px] font-bold dark:fill-cyan-200">
        Izinkan Akses Kamera di Pengaturan Browser
      </text>
      <text x="679" y="136" textAnchor="middle" className="fill-cyan-800 text-[10px] dark:fill-cyan-300">
        Atau ketik kode di kolom manual / pakai scanner USB &amp; Bluetooth
      </text>

      {/* Row 3: Data / Offline */}
      <rect
        x="264"
        y="176"
        width="210"
        height="58"
        rx="10"
        className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <text x="369" y="200" textAnchor="middle" className="fill-slate-900 text-[11px] font-bold dark:fill-white">
        Data Belum Terbaru / Offline
      </text>
      <text x="369" y="216" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-300">
        Stok atau transaksi belum sinkron
      </text>

      <line
        x1="474"
        y1="205"
        x2="516"
        y2="205"
        strokeWidth="1.5"
        markerEnd="url(#arrow-trouble)"
        className="stroke-slate-500 dark:stroke-slate-400"
      />

      <rect
        x="518"
        y="176"
        width="322"
        height="58"
        rx="10"
        className="fill-cyan-50 stroke-cyan-300 dark:fill-cyan-950/40 dark:stroke-cyan-700"
        strokeWidth="1.5"
      />
      <text x="679" y="200" textAnchor="middle" className="fill-cyan-900 text-[11px] font-bold dark:fill-cyan-200">
        Pastikan Internet Aktif lalu Sinkronkan
      </text>
      <text x="679" y="216" textAnchor="middle" className="fill-cyan-800 text-[10px] dark:fill-cyan-300">
        Tekan tombol Sinkronkan Antrean / Muat Ulang di bilah atas
      </text>
    </svg>
  </FlowchartFrame>
);
