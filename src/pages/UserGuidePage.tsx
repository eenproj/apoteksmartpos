import React, {Suspense, lazy, useState} from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Lightbulb,
  ListChecks,
  LogIn,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';

const LoginFlowchart = lazy(() =>
  import('../components/GuideFlowcharts').then((m) => ({default: m.LoginFlowchart})),
);
const WorkflowEndToEndFlowchart = lazy(() =>
  import('../components/GuideFlowcharts').then((m) => ({default: m.WorkflowEndToEndFlowchart})),
);
const KasirFlowchart = lazy(() =>
  import('../components/GuideFlowcharts').then((m) => ({default: m.KasirFlowchart})),
);
const TroubleshootingFlowchart = lazy(() =>
  import('../components/GuideFlowcharts').then((m) => ({default: m.TroubleshootingFlowchart})),
);
const InventoryRopSimulator = lazy(() =>
  import('../components/InventoryRopSimulator').then((m) => ({default: m.InventoryRopSimulator})),
);

const GuideDiagramFallback: React.FC = () => (
  <div className="skeleton-shimmer my-4 aspect-[16/7] min-h-[260px] w-full rounded-2xl border border-slate-200 dark:border-slate-800" />
);

interface TocItem {
  id: string;
  code: string;
  title: string;
  subtitle: string;
}

const TABLE_OF_CONTENTS: TocItem[] = [
  {
    id: 'kata-pengantar',
    code: 'Pengantar',
    title: 'Kata Pengantar',
    subtitle: 'Tujuan buku panduan dan cara membacanya',
  },
  {
    id: 'bab-1',
    code: 'Bab 1',
    title: 'Pengenalan Aplikasi',
    subtitle: 'Fungsi utama, istilah penting, tampilan awal, dan cara masuk',
  },
  {
    id: 'bab-2',
    code: 'Bab 2',
    title: 'Panduan Langkah-demi-Langkah',
    subtitle: 'Urutan kerja lengkap dari persiapan data hingga laporan',
  },
  {
    id: 'bab-3',
    code: 'Bab 3',
    title: 'Tips & Trik Penggunaan',
    subtitle: 'Kebiasaan praktis agar pekerjaan lebih cepat dan akurat',
  },
  {
    id: 'bab-4',
    code: 'Bab 4',
    title: 'FAQ (Tanya Jawab Umum)',
    subtitle: 'Pertanyaan yang paling sering ditanyakan beserta jawabannya',
  },
  {
    id: 'bab-5',
    code: 'Bab 5',
    title: 'Panduan Mengatasi Masalah',
    subtitle: 'Langkah perbaikan cepat jika lupa password, error, atau kamera macet',
  },
  {
    id: 'bab-6',
    code: 'Bab 6',
    title: 'Kontrol Persediaan (FEFO · Min-Max · Pareto ABC)',
    subtitle: 'Teori sederhana kombinasi metode dan panduan lengkap penggunaan fiturnya',
  },
];

interface GlossaryItem {
  term: string;
  meaning: string;
}

const GLOSSARY_TERMS: GlossaryItem[] = [
  {
    term: 'Master Data',
    meaning:
      'Daftar induk informasi tetap yang dipakai berulang kali, seperti daftar nama obat, satuan, kategori, letak rak, pemasok (supplier), dan akun petugas.',
  },
  {
    term: 'Batch (Nomor Batch)',
    meaning:
      'Kode produksi obat dari pabrik untuk membedakan satu kiriman dengan kiriman lainnya, sehingga tanggal kedaluwarsanya bisa dilacak per batch.',
  },
  {
    term: 'FEFO (First Expired, First Out)',
    meaning:
      'Aturan penjualan otomatis di mana obat yang tanggal kedaluwarsanya paling dekat akan dipotong dan dikeluarkan lebih dahulu, sekaligus dipakai untuk mengecualikan stok kedaluwarsa dari stok efektif.',
  },
  {
    term: 'Pareto / Klasifikasi ABC',
    meaning:
      'Pengelompokan obat berdasarkan kontribusi omzet atau pemakaian: Kelas A (~80% kontribusi, prioritas utama), Kelas B (menengah), dan Kelas C (pergerakan lambat agar stok tetap ramping).',
  },
  {
    term: 'Min-Max, ROP & Safety Stock',
    meaning:
      'Batas kendali stok agar tidak kehabisan maupun menumpuk: Safety Stock adalah stok pengaman, ROP (Reorder Point / Min) adalah titik pemicu order ulang sesuai Lead Time PBF, dan Max Stok adalah batas pengisian maksimal.',
  },
  {
    term: 'Stok Opname & Hitung Buta (Blind Count)',
    meaning:
      'Kegiatan menghitung jumlah fisik obat di rak per nomor batch lalu mencocokkannya dengan stok sistem dan nilai HPP, lengkap dengan mode Hitung Buta (menyembunyikan stok sistem saat menghitung), pencatatan selisih, serta Berita Acara PDF.',
  },
  {
    term: 'Mutasi Stok Harian & Bulanan',
    meaning:
      'Ringkasan arus masuk (pembelian, retur jual, penyesuaian lebih) dan keluar (penjualan kasir, retur beli, penyesuaian kurang) secara real-time per hari maupun per bulan untuk mengaudit pergerakan stok.',
  },
  {
    term: 'Barcode & Label Batch FEFO',
    meaning:
      'Kode garis atau QR Code pada kemasan atau label rak yang memuat identitas obat dan nomor batch/ED sehingga pemindaian di Menu Kasir dan Stok Opname berjalan instan dan akurat.',
  },
  {
    term: 'PWA (Mode Aplikasi Terpasang)',
    meaning:
      'Fitur yang memungkinkan aplikasi web ini dipasang ke layar utama HP atau desktop layaknya aplikasi biasa dan tetap bisa mencatat transaksi kasir saat internet terputus.',
  },
];

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Apakah aplikasi tetap bisa dipakai di kasir jika internet apotek sedang mati?',
    answer:
      'Bisa. Selama Anda sudah pernah masuk (login) sebelumnya di perangkat tersebut, Menu Kasir tetap bisa melayani pembeli dan mencetak struk. Transaksi akan disimpan sementara di Antrean Offline lalu terkirim otomatis ketika koneksi internet kembali tersambung.',
  },
  {
    question: 'Apakah harus membeli alat scanner barcode khusus, atau bisa memakai kamera HP/laptop?',
    answer:
      'Anda bebas memilih salah satu atau menggabungkannya. Aplikasi mendukung alat scanner USB/Bluetooth (tinggal colok atau sambungkan), sekaligus memiliki tombol pemindai kamera langsung di Menu Kasir dan Stok Opname untuk HP Android, iPhone, maupun laptop.',
  },
  {
    question: 'Mengapa saat masuk sebagai Admin pertama kali, menu kasir belum bisa dibuka?',
    answer:
      'Untuk keamanan dokumen resmi dan format struk/Surat Pesanan, aplikasi meminta Admin melengkapi Profil Apotek terlebih dahulu (Nama Apotek, Alamat lengkap, Nama Apoteker, dan Nomor SIPA). Setelah disimpan, seluruh menu langsung terbuka.',
  },
  {
    question: 'Bagaimana jika kasir salah memilih jumlah barang atau ada pasien mengembalikan obat?',
    answer:
      'Jika transaksi belum dibayar, ubah langsung jumlah atau hapus item di keranjang kasir. Namun jika transaksi sudah terlanjur selesai dan tercetak struknya, gunakan menu Retur Penjualan agar riwayat pembatalan tercatat rapi dan stok kembali bertambah secara resmi.',
  },
  {
    question: 'Apakah kertas struk termal ukuran kecil (58 mm) dan sedang (80 mm) sama-sama didukung, termasuk cetak langsung Bluetooth/USB?',
    answer:
      'Ya. Melalui menu Laporan & Pengaturan → Printer & Struk, Admin dapat memilih lebar kertas 58 mm atau 80 mm, mengatur header/footer kustom apotek (logo, judul, subjudul, info SIA/SIPA/Apoteker, hingga catatan footer multi-baris), serta menghubungkan printer thermal ESC/POS langsung via Bluetooth (BLE), USB, atau Serial COM lengkap dengan opsi cetak otomatis setelah transaksi kasir.',
  },
  {
    question:
      'Bagaimana cara menggunakan kombinasi FEFO + Min-Max (ROP & Safety Stock) + Pareto/ABC untuk menentukan rencana pembelian?',
    answer:
      'Buka Persediaan → Stok & Batch lalu pilih tab Kontrol Persediaan (ABC · ROP · Min-Max). Sistem otomatis menghitung rata-rata pemakaian harian, mengelompokkan obat ke Kelas A/B/C, menghitung Safety Stock, ROP, dan batas Max dengan mengecualikan stok kedaluwarsa FEFO, lalu menampilkan saran jumlah order. Anda bisa langsung klik Buat Rencana Beli atau membuka Pembelian → Rencana Pembelian → Ambil Saran Order (ABC & ROP).',
  },
  {
    question: 'Bagaimana membedakan tugas akun Admin, Apoteker, Kasir, Pembelian, dan Gudang?',
    answer:
      'Setiap petugas sebaiknya diberi akun masing-masing sesuai tugasnya. Apoteker (untuk Apoteker Pendamping di luar Admin) dapat menjalankan seluruh operasional klinis, kasir, pembelian, stok, hingga laporan tanpa menyentuh pengaturan inti sistem; Kasir fokus pada penjualan dan retur jual; Pembelian fokus pada rencana, pesanan (PO), dan faktur masuk; Gudang memantau stok batch, stok opname, dan kartu stok; sedangkan Admin memegang kendali penuh sistem termasuk Manajemen Hak Akses Fitur per Peran yang langsung berlaku baik di tampilan maupun di server.',
  },
  {
    question:
      'Bagaimana cara mengetahui supplier mana yang memberikan harga beli terbaik untuk suatu obat?',
    answer:
      'Saat membuat Rencana Pembelian dan memilih produk, aplikasi langsung menampilkan daftar supplier yang pernah memasok produk tersebut beserta Harga Beli Terakhirnya, diurutkan dari harga terendah. Anda tinggal menekan tombol Pilih Supplier pada baris yang diinginkan. Selain itu, Anda juga bisa membuka Master Data → Master Supplier lalu menekan tombol Detail untuk melihat daftar produk, rentang harga beli, dan total pembelian dari supplier tersebut berdasarkan periode tanggal.',
  },
  {
    question:
      'Apakah saat mencetak struk atau surat pesanan halaman menu aplikasi ikut tercetak?',
    answer:
      'Tidak. Jika memakai cetak langsung printer thermal (Bluetooth/USB/Serial), data struk langsung dikirim ke printer thermal tanpa dialog browser. Untuk cetak browser maupun surat pesanan, sistem sudah dirancang agar hanya konten struk/dokumen resmi saja yang tercetak bersih tanpa tampilan menu aplikasi di belakangnya.',
  },
  {
    question:
      'Apakah penginputan stok awal saat pertama kali memakai aplikasi bisa menggunakan fitur Unduh & Impor Excel di menu Stok Opname?',
    answer:
      'Bisa. Caranya: (1) Daftarkan produk lebih dulu di Master Data → Master Produk (bisa memakai fitur Unduh Template & Impor Produk massal). (2) Buka Persediaan → Stok Opname lalu klik tab Input Satuan & Excel → Template Contoh / Unduh Kertas Kerja Aktif. (3) Isi KodeProduk/ProdukID, NoBatch (wajib diisi, misalnya AWAL atau DEFAULT jika belum ada nomor batch), QtyFisik, serta tanggal Expired dengan format teks YYYY-MM-DD (contoh: 2027-12-31). (4) Klik Impor File Excel lalu Posting Semua ke Server.',
  },
  {
    question:
      'Bagaimana cara mencetak label QR Code atau barcode batch FEFO untuk ditempel di rak atau kemasan eceran?',
    answer:
      'Buka Persediaan → Stok & Batch (klik ikon/tombol Label Batch pada produk atau batch FEFO) atau buka Master Data → Master Produk untuk mencetak label kode produk secara langsung maupun massal dengan pilihan ukuran stiker.',
  },
  {
    question:
      'Bagaimana cara memantau arus keluar-masuk obat harian dan bulanan secara real-time, serta mengunduh atau membagikan laporan Stok Opname ke PDF?',
    answer:
      'Untuk arus keluar-masuk obat real-time, buka Persediaan → Stok & Batch → tab Ringkasan Mutasi atau Persediaan → Kartu Stok Mutasi, lalu pilih tampilan Harian atau Bulanan dengan pemantauan otomatis setiap 30 detik. Untuk laporan Stok Opname, gunakan tombol Ekspor PDF pada Lembar Kerja Opname maupun tombol Unduh PDF dan Bagikan PDF pada tab Riwayat & Berita Acara (atau dari dalam pratinjau Berita Acara).',
  },
];

export const UserGuidePage: React.FC = () => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  };

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4 pb-12 text-slate-800 sm:space-y-8 dark:text-slate-200">
      {/* Header / Judul Buku Panduan */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="bg-slate-900 px-4 py-5 text-white sm:px-8 sm:py-10">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tracking-wide text-cyan-300 sm:gap-2 sm:text-xs">
            <BookOpen className="h-4 w-4 shrink-0" />
            <span>BUKU PANDUAN PENGGUNA</span>
            <span>·</span>
            <span>APOTEK SMART POS</span>
          </div>
          <h1 className="mt-2.5 text-xl leading-snug font-extrabold tracking-tight text-balance sm:mt-3 sm:text-3xl">
            Panduan Praktis Mengelola Apotek Harian — dari Kasir, Stok Batch, hingga Laporan Keuangan
          </h1>
          <p className="mt-2.5 max-w-3xl text-xs leading-relaxed text-slate-300 sm:mt-3 sm:text-sm">
            Disusun dengan bahasa sederhana dan diagram alur visual agar pemilik apotek, apoteker,
            bagian kasir, pembelian, dan gudang dapat mengoperasikan aplikasi dengan cepat,
            tertib, dan minim kesalahan.
          </p>
        </div>

        {/* Daftar Isi Interaktif */}
        <div className="p-4 sm:p-8">
          <div className="flex items-start gap-2 text-xs font-bold tracking-wide text-slate-500 uppercase sm:items-center dark:text-slate-400">
            <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700 sm:mt-0 dark:text-cyan-400" />
            <span>Daftar Isi — Ketuk bagian untuk langsung menuju panduan</span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-2 sm:gap-2.5 lg:grid-cols-3">
            {TABLE_OF_CONTENTS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="group rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-cyan-600 hover:bg-cyan-50/50 sm:p-3.5 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-cyan-500 dark:hover:bg-cyan-950/30"
              >
                <div className="text-[11px] font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
                  {item.code}
                </div>
                <div className="mt-0.5 text-sm font-bold text-slate-900 group-hover:text-cyan-800 dark:text-white dark:group-hover:text-cyan-300">
                  {item.title}
                </div>
                <div className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {item.subtitle}
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Kata Pengantar */}
      <section
        id="kata-pengantar"
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <p className="text-xs font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
          Kata Pengantar
        </p>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Selamat Datang di APOTEK · SMART POS
        </h2>
        <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <p>
            Terima kasih telah mempercayakan pencatatan operasional apotek Anda pada aplikasi{' '}
            <strong className="text-slate-900 dark:text-white">APOTEK · SMART POS</strong>. Aplikasi
            ini dirancang untuk membantu apotek menjalankan kegiatan harian—mulai dari melayani
            pembeli di meja kasir, memantau masa berlaku obat, mencatat faktur pemasok, hingga
            menyusun laporan penjualan—dalam satu tempat yang rapi.
          </p>
          <p>
            Buku panduan ini disusun berurutan sesuai alur kerja nyata di apotek. Anda tidak perlu
            menghafalkan istilah komputer yang rumit; cukup ikuti langkah bernomor di setiap bab
            atau lihat diagram alur (flowchart) untuk memahami gambaran besarnya dalam hitungan
            menit.
          </p>
        </div>
      </section>

      {/* BAB 1: PENGENALAN APLIKASI */}
      <section
        id="bab-1"
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
          <LogIn className="h-4 w-4" />
          <span>Bab 1</span>
        </div>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Pengenalan Aplikasi
        </h2>

        {/* 1.1 Fungsi Utama */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            1.1 Fungsi Utama Aplikasi
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Secara ringkas, aplikasi ini membantu apotek dalam lima kegiatan utama berikut:
          </p>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong className="text-slate-900 dark:text-white">Kasir &amp; Cetak Struk Thermal:</strong>{' '}
              Melayani penjualan obat dengan cepat menggunakan pencarian nama atau pemindai barcode,
              mendukung transaksi tanpa resep maupun dengan resep dokter, serta mendukung cetak
              langsung ke printer thermal ESC/POS via Bluetooth, USB, atau Serial COM (ukuran 58 mm
              atau 80 mm) maupun cetak browser dengan header dan footer apotek kustom.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">
                Pengawasan Stok FEFO, Label Batch, Mutasi Real-Time, Pareto ABC &amp; Min-Max:
              </strong>{' '}
              Mencatat setiap kiriman obat beserta nomor batch dan tanggal kedaluwarsanya, mencetak
              label QR Code &amp; barcode batch FEFO, memantau ringkasan mutasi stok harian dan
              bulanan secara real-time, memberi peringatan dini kedaluwarsa, serta menghitung
              klasifikasi Pareto A/B/C, Safety Stock, Reorder Point (ROP), dan batas Max otomatis.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">
                Pembelian &amp; Evaluasi Pemasok (Supplier):
              </strong>{' '}
              Menyusun rencana kebutuhan obat secara manual maupun otomatis dari saran order
              ABC &amp; ROP dengan perbandingan harga beli terakhir tiap pemasok, mencetak Surat
              Pesanan (PO), mencatat faktur pembelian masuk agar stok bertambah otomatis, serta
              memantau riwayat belanja per supplier berdasarkan periode tanggal.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">
                Retur &amp; Stok Opname Fisik + Berita Acara PDF:
              </strong>{' '}
              Mencatat pengembalian barang dari pembeli maupun ke pemasok, melakukan opname fisik
              per batch (termasuk mode Hitung Buta dan pemindai barcode fokus produk), menyusun
              Berita Acara selisih stok &amp; nilai HPP, serta mengunduh atau membagikan laporan
              hasil opname dalam format PDF.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">
                Laporan &amp; Cadangan Data:
              </strong>{' '}
              Menyediakan ringkasan penjualan, laba, dan pergerakan stok yang dapat diunduh menjadi
              berkas PDF atau Excel kapan saja.
            </li>
          </ul>
        </div>

        {/* 1.2 Mengenal Istilah Penting */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            1.2 Mengenal Istilah Penting Secara Sederhana
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Beberapa istilah di bawah ini akan sering Anda temui di dalam menu. Berikut arti
            sederhananya:
          </p>
          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            {GLOSSARY_TERMS.map((g) => (
              <div
                key={g.term}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="text-sm font-bold text-slate-900 dark:text-white">{g.term}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {g.meaning}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 1.3 Tampilan Awal / Dashboard */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            1.3 Mengenal Tampilan Awal (Dashboard)
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Setelah berhasil masuk, Anda akan melihat tampilan utama aplikasi yang terbagi menjadi
            tiga bagian utama agar mudah ditemukan:
          </p>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong className="text-slate-900 dark:text-white">
                Daftar Menu di Sisi Kiri (Sidebar):
              </strong>{' '}
              Berisi kelompok menu seperti <em>Kasir &amp; Penjualan</em>, <em>Persediaan</em>,{' '}
              <em>Pembelian</em>, <em>Master Data</em>, dan <em>Laporan &amp; Pengaturan</em>. Di
              layar ponsel, menu ini dapat dibuka lewat tombol garis tiga di pojok kiri atas.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">
                Bilah Atas (Header):
              </strong>{' '}
              Menampilkan status koneksi internet (Online/Offline), tombol sinkronisasi jika ada
              transaksi tertunda, tombol muat ulang data, lonceng peringatan stok menipis atau
              mendekati kedaluwarsa, tombol ubah tema Terang/Gelap, serta menu akun untuk ubah
              password atau keluar.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">
                Halaman Dashboard (Ringkasan Harian):
              </strong>{' '}
              Menampilkan angka ringkas penjualan hari ini, nilai stok, daftar obat yang hampir
              habis, serta obat yang mendekati tanggal kedaluwarsa agar dapat segera ditindaklanjuti.
            </li>
          </ol>
        </div>

        {/* 1.4 Cara Login & Peran Pengguna */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            1.4 Cara Masuk (Login) &amp; Hak Akses Pengguna
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Untuk menjaga keamanan data, setiap petugas masuk memakai email dan password masing-masing.
            Hak akses dibagi menjadi lima peran utama: <strong>Admin</strong> (kendali penuh sistem &amp;
            pengaturan RBAC), <strong>Apoteker</strong> (Apoteker Pendamping — operasional kasir,
            pembelian, stok, dan laporan lengkap), <strong>Kasir</strong> (layanan kasir &amp; penjualan),{' '}
            <strong>Pembelian</strong> (pesanan &amp; faktur masuk), dan <strong>Gudang</strong>{' '}
            (kontrol stok, opname, &amp; kartu stok). Setiap perubahan centang pada{' '}
            <strong>Manajemen Hak Akses Fitur per Peran</strong> oleh Admin langsung berlaku secara
            sinkron di sisi tampilan aplikasi maupun validasi server.
          </p>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              Buka alamat aplikasi apotek di browser atau ketuk ikon aplikasi yang sudah terpasang.
              (Jika ingin membaca panduan sebelum masuk, tersedia tautan{' '}
              <strong>Panduan penggunaan Aplikasi</strong> di bagian bawah kotak login.)
            </li>
            <li>
              Ketik <strong>Email Terdaftar</strong> dan <strong>Password</strong> Anda pada kolom
              yang tersedia (gunakan ikon mata di kanan kolom password jika ingin memastikan ejaan
              password benar).
            </li>
            <li>
              Klik tombol <strong>Masuk ke Sistem</strong> dan tunggu sebentar hingga halaman utama
              terbuka.
            </li>
            <li>
              Khusus penggunaan pertama kali oleh Admin: aplikasi akan mengarahkan ke halaman{' '}
              <strong>Profil Apotek</strong> untuk mengisi data wajib (Nama Apotek, Alamat, Wilayah,
              Nama Apoteker, dan Nomor SIPA) sebelum menu lain dapat dipakai.
            </li>
          </ol>

          <Suspense fallback={<GuideDiagramFallback />}>
            <LoginFlowchart />
          </Suspense>
        </div>
      </section>

      {/* BAB 2: PANDUAN LANGKAH-DEMI-LANGKAH */}
      <section
        id="bab-2"
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
          <CheckCircle2 className="h-4 w-4" />
          <span>Bab 2</span>
        </div>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Panduan Langkah-demi-Langkah Fitur Utama
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Diagram berikut menggambarkan urutan kerja paling ideal di apotek mulai dari menyiapkan
          data awal hingga menghasilkan laporan bulanan:
        </p>

        <Suspense fallback={<GuideDiagramFallback />}>
          <WorkflowEndToEndFlowchart />
        </Suspense>

        {/* 2.1 Profil Apotek & Master Data */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            2.1 Menyiapkan Profil Apotek &amp; Master Data (Dilakukan di Awal)
          </h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong>Lengkapi Profil Apotek:</strong> Buka menu{' '}
              <em>Laporan &amp; Pengaturan → Profil Apotek</em>, isi nama apotek, alamat, wilayah,
              nomor SIA, nama apoteker, nomor SIPA, serta unggah logo apotek bila ada, lalu klik{' '}
              <strong>Simpan Profil</strong>. Data ini otomatis tampil pada kop Surat Pesanan dan
              kepala struk kasir.
            </li>
            <li>
              <strong>Isi Master Pendukung &amp; Cek Detail Supplier:</strong> Masuk ke menu{' '}
              <em>Master Data</em>, lalu lengkapi daftar <strong>Kategori</strong> (misal: Obat
              Bebas, Obat Keras, Alat Kesehatan), <strong>Satuan</strong> (Strip, Tablet, Botol,
              Box), <strong>Rak</strong> (Rak A1, Kulkas Obat), dan data <strong>Supplier</strong>{' '}
              (nama PBF/pemasok, telepon, alamat). Pada tabel <em>Master Supplier</em>, Anda dapat
              menekan tombol <strong>Detail</strong> di kolom Aksi untuk membuka pop-up informasi
              produk yang pernah dibeli, harga beli terbaru beserta rentang harganya, daftar faktur,
              serta total pembelian yang bisa disaring menurut periode tanggal (<em>Semua</em>,{' '}
              <em>Bulan Ini</em>, <em>30 Hari</em>, <em>Tahun Ini</em>, atau rentang tanggal khusus).
            </li>
            <li>
              <strong>Daftarkan Obat di Master Produk:</strong> Buka <em>Master Data → Master Produk</em>,
              klik tambah produk, lalu isi kode produk, kode barcode kemasan (jika ada), nama obat,
              kategori, satuan, rak, harga beli dasar, harga jual, serta batas stok minimal / ROP.
              Anda juga dapat mengatur <strong>Mode Kontrol Stok</strong> (<em>Otomatis</em>{' '}
              mengikuti analisis Pareto ABC &amp; ROP atau <em>Manual</em>),{' '}
              <strong>Lead Time PBF</strong>, <strong>Safety Stock</strong>,{' '}
              <strong>Stok Maksimal</strong>, dan <strong>Kelas Pareto ABC</strong>. Jika jumlah
              obat sudah banyak, gunakan tombol <strong>Unduh Template</strong> dan{' '}
              <strong>Impor Produk</strong> Excel untuk mendaftarkan banyak obat sekaligus.
            </li>
            <li>
              <strong>Tambahkan Akun Petugas &amp; Atur Hak Akses (Khusus Admin):</strong> Buka{' '}
              <em>Master Data → Pengguna</em> untuk membuat akun Apoteker, Kasir, Petugas Pembelian,
              atau Petugas Gudang, lalu sesuaikan izin tiap menu dan tombol melalui{' '}
              <strong>Manajemen Akses</strong>.
            </li>
            <li>
              <strong>Cetak Label QR Code &amp; Barcode Batch FEFO:</strong> Dari{' '}
              <em>Master Data → Master Produk</em> atau <em>Persediaan → Stok &amp; Batch</em>,
              gunakan tombol cetak label untuk menghasilkan stiker QR Code / barcode lengkap dengan
              kode produk, nomor batch, dan tanggal kedaluwarsa guna mempercepat pemindaian kasir dan
              stok opname.
            </li>
          </ol>
        </div>

        {/* 2.2 Pembelian Barang */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            2.2 Alur Pembelian: Rencana, Surat Pesanan (PO), dan Faktur Masuk
          </h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong>Buat Rencana Pembelian (Manual atau Ambil Saran Order ABC &amp; ROP):</strong>{' '}
              Buka menu <em>Pembelian → Rencana Pembelian</em>. Untuk pengisian cepat otomatis, klik{' '}
              <strong>Ambil Saran Order (ABC &amp; ROP)</strong> guna melihat daftar produk di
              bawah ROP lengkap dengan saran jumlah order, lalu kirim langsung ke antrean Rencana
              Pembelian. Untuk input satu per satu, pilih produk agar sisa stok dan tabel{' '}
              <strong>Informasi Supplier &amp; Harga Beli Terakhir</strong> muncul (diurutkan dari{' '}
              <em>Harga Terendah</em>), klik <strong>Pilih Supplier</strong>, lalu tekan{' '}
              <strong>Simpan Rencana</strong>.
            </li>
            <li>
              <strong>Terbitkan Pesanan (PO):</strong> Buka <em>Pembelian → Pesanan (PO)</em>, pilih
              supplier dan daftar barang yang dipesan (bisa langsung ditarik dari Rencana Pembelian),
              simpan pesanan, lalu gunakan tombol <strong>Cetak Surat Pesanan</strong> jika ingin
              mencetak dokumen PO resmi untuk dikirim ke pemasok.
            </li>
            <li>
              <strong>Catat Faktur Pembelian Saat Barang Tiba:</strong> Ketika kiriman obat datang
              beserta lembar fakturnya, buka <em>Pembelian → Faktur Pembelian</em>.
            </li>
            <li>
              Pilih nomor PO (jika memesan lewat PO) atau tambahkan item obat secara langsung, lalu
              wajib isi <strong>Nomor Batch</strong>, <strong>Tanggal Kedaluwarsa (Expired)</strong>,
              jumlah yang diterima, serta harga beli sesuai faktur.
            </li>
            <li>
              Klik <strong>Simpan Faktur</strong>. Stok obat per batch akan langsung bertambah dan
              tercatat rapi di Kartu Stok.
            </li>
          </ol>
        </div>

        {/* 2.3 Menu Kasir */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            2.3 Melayani Penjualan di Menu Kasir &amp; Cetak Struk
          </h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              Buka menu <em>Kasir &amp; Penjualan → Menu Kasir</em>.
            </li>
            <li>
              <strong>Masukkan Obat ke Keranjang:</strong> Anda bisa mengetik nama/kode obat di kotak
              pencarian, menembakkan alat <em>barcode scanner</em> USB/Bluetooth, atau menekan tombol{' '}
              <strong>Scan Kamera</strong> (bisa juga menekan tombol <strong>F2</strong> di
              keyboard).
            </li>
            <li>
              <strong>Atur Jumlah &amp; Jenis Layanan:</strong> Di panel Keranjang Penjualan, sesuaikan
              jumlah (Qty) atau diskon jika ada. Pilih jenis layanan <strong>Tanpa Resep</strong>{' '}
              atau <strong>Resep</strong> (bila Resep, isi nama pasien dan nama dokter/nomor resep).
            </li>
            <li>
              <strong>Proses Pembayaran:</strong> Pilih metode pembayaran (<strong>Cash</strong>,{' '}
              <strong>QRIS</strong>, <strong>Transfer</strong>, atau <strong>Debit</strong>). Untuk
              pembayaran tunai (Cash), masukkan nominal uang yang diserahkan pembeli agar sistem
              menghitung uang kembalian otomatis, lalu klik <strong>Proses &amp; Bayar</strong>.
            </li>
            <li>
              <strong>Cetak Struk Pembelian (Cepat — Thermal Langsung atau Browser):</strong>{' '}
              Begitu Anda menekan tombol <strong>Proses &amp; Bayar</strong> atau{' '}
              <strong>Posting Transfer &amp; Cetak Struk</strong>, transaksi langsung tersimpan
              secara responsif dan jendela struk segera terbuka tanpa jeda panjang. Jika printer
              thermal sudah terhubung di bar kasir (Bluetooth/USB) dan opsi{' '}
              <strong>Auto-Cetak</strong> aktif, struk akan tercetak otomatis seketika. Anda juga
              dapat menekan tombol <strong>Cetak Thermal</strong> pada jendela pratinjau struk untuk
              mengirim langsung ke printer thermal ESC/POS (58 mm / 80 mm), atau memilih{' '}
              <strong>Cetak Browser</strong> sebagai cadangan.
            </li>
            <li>
              <strong>Pantau Transaksi Terakhir:</strong> Di bagian paling bawah Menu Kasir terdapat
              kotak <strong>Transaksi Kasir Terakhir</strong>. Klik ikon panah di samping judulnya
              jika Anda ingin melihat atau mencetak ulang struk transaksi terbaru.
            </li>
          </ol>

          <Suspense fallback={<GuideDiagramFallback />}>
            <KasirFlowchart />
          </Suspense>
        </div>

        {/* 2.4 Stok, Opname & Kartu Stok */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            2.4 Mengontrol Stok (FEFO, ABC &amp; Min-Max), Stok Opname, dan Kartu Stok
          </h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong>Memantau Stok, Label &amp; Mutasi Real-Time (Harian / Bulanan):</strong> Buka{' '}
              <em>Persediaan → Stok &amp; Batch</em> pada tab <strong>Stok &amp; Batch (FEFO)</strong>{' '}
              untuk melihat sisa stok tiap batch, tanggal kedaluwarsa, serta mencetak label QR/barcode
              batch FEFO. Untuk memantau arus masuk dan keluar obat secara langsung, pindah ke tab{' '}
              <strong>Ringkasan Mutasi</strong> (atau buka <em>Persediaan → Kartu Stok Mutasi</em>):
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">
                <li>
                  Pilih mode <strong>Harian</strong> atau <strong>Bulanan</strong> serta tanggal/bulan
                  acuan, lalu aktifkan <strong>Pantau Real-Time</strong> agar angka otomatis disegarkan
                  setiap 30 detik (atau tekan tombol <strong>Perbarui</strong> kapan saja).
                </li>
                <li>
                  Telusuri 4 ringkasan metrik (Total Masuk, Total Keluar, Perubahan Netto, Nilai HPP),
                  tab <strong>Ringkasan &amp; Jenis Transaksi</strong>, <strong>Tren Harian</strong>{' '}
                  (klik baris tanggal untuk langsung membuka detail harian tanggal tersebut),{' '}
                  <strong>Per Produk</strong> (klik produk untuk menyaring Kartu Stok), dan{' '}
                  <strong>Mutasi Terbaru</strong>, atau unduh laporannya lewat tombol{' '}
                  <strong>Ekspor CSV</strong>.
                </li>
              </ul>
            </li>
            <li>
              <strong>Analisis Kontrol Persediaan (Pareto ABC · ROP · Min-Max):</strong> Masih di{' '}
              <em>Persediaan → Stok &amp; Batch</em>, pindah ke tab{' '}
              <strong>Kontrol Persediaan (ABC · ROP · Min-Max)</strong> untuk memantau prioritas
              obat Kelas A/B/C, stok efektif FEFO, rata-rata pemakaian harian, Safety Stock, ROP,
              dan saran order. Gunakan <strong>Parameter &amp; Simulasi</strong> untuk menyesuaikan
              periode histori (misal 60 hari), lead time PBF, siklus belanja, dan ambang dekat ED,
              klik <strong>Terapkan ROP &amp; ABC ke Master</strong> untuk menyinkronkan batas stok,
              lalu klik <strong>Buat Rencana Beli</strong> untuk mengirim kebutuhan ke antrean
              pembelian.
            </li>
            <li>
              <strong>Melakukan Opname Fisik Stok Obat (Lembar Kerja &amp; Pemindai Barcode):</strong>{' '}
              Buka <em>Persediaan → Stok Opname</em>. Di tab <strong>Lembar Kerja Opname</strong>,
              Anda dapat membandingkan stok fisik di rak terhadap stok sistem per batch (atau aktifkan
              tombol <strong>Hitung Buta</strong> agar stok sistem disembunyikan selama penghitungan):
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">
                <li>
                  <strong>Pemindai Barcode Fokus Produk:</strong> Saat Anda memindai barcode atau QR
                  batch menggunakan scanner USB/Bluetooth maupun kamera, daftar lembar kerja{' '}
                  <strong>otomatis menampilkan produk hasil pemindaian tersebut saja</strong> agar
                  fokus pengisian jumlah fisik lebih cepat dan minim salah baris. Klik tombol{' '}
                  <strong>Tampilkan Semua Produk</strong> jika ingin kembali melihat seluruh daftar
                  batch.
                </li>
                <li>
                  <strong>Selisih &amp; Posting Opname:</strong> Isi <em>Qty Fisik</em>, pilih{' '}
                  <em>Alasan Selisih</em> dan <em>Catatan</em> jika ada selisih lebih/kurang, lalu
                  klik <strong>Posting Hasil Opname</strong> untuk memperbarui stok batch &amp; Kartu
                  Stok secara resmi.
                </li>
              </ul>
            </li>
            <li>
              <strong>Riwayat Opname, Berita Acara &amp; Ekspor / Bagikan PDF:</strong> Pada tab{' '}
              <strong>Riwayat &amp; Berita Acara</strong>, Anda dapat menyaring hasil opname menurut
              pencarian produk/nomor opname, rentang tanggal, status selisih, atau alasan selisih.
              Gunakan tombol <strong>Unduh PDF</strong>, <strong>Bagikan PDF</strong> (langsung kirim
              file PDF lewat menu berbagi perangkat / WhatsApp / Email), atau{' '}
              <strong>Pratinjau / Cetak</strong> untuk mencetak Berita Acara resmi (lengkap dengan
              opsi filter <em>Hanya Item Selisih</em> serta blok tanda tangan Petugas dan Apoteker
              Penanggung Jawab). Tersedia juga tombol <strong>Ekspor PDF</strong> pada Lembar Kerja
              untuk mencetak draf hitungan fisik.
            </li>
            <li>
              <strong>Input Stok Awal &amp; Opname Massal via Excel:</strong> Pindah ke tab{' '}
              <strong>Input Satuan &amp; Excel</strong> pada halaman <em>Stok Opname</em> jika ingin
              menginput satu batch manual atau mengunggah file spreadsheet secara massal:
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Syarat utama:</strong> Pastikan nama dan kode obat sudah terdaftar terlebih
                  dahulu di <em>Master Produk</em> (baris Excel dicocokkan berdasarkan{' '}
                  <em>ProdukID</em> atau <em>KodeProduk</em>).
                </li>
                <li>
                  Klik <strong>Unduh Kertas Kerja Aktif</strong> atau <strong>Template Contoh</strong>{' '}
                  di tab <em>Input Satuan &amp; Excel</em>.
                </li>
                <li>
                  Isi kolom wajib di setiap baris: <strong>KodeProduk</strong> (atau{' '}
                  <strong>ProdukID</strong>), <strong>NoBatch</strong> (wajib terisi, misalnya tulis{' '}
                  <code>AWAL</code> atau <code>DEFAULT</code> bila obat belum memiliki nomor batch
                  khusus), serta <strong>QtyFisik</strong>.
                </li>
                <li>
                  Jika mengisi kolom <strong>Expired</strong>, gunakan format teks{' '}
                  <strong>YYYY-MM-DD</strong> (contoh: <code>2027-12-31</code>) agar tanggal
                  kedaluwarsa terbaca oleh sistem FEFO.
                </li>
                <li>
                  Klik <strong>Impor File Excel</strong>, periksa pratinjau selisih, lalu klik{' '}
                  <strong>Posting Semua ke Server</strong>.
                </li>
              </ul>
            </li>
            <li>
              <strong>Melihat Riwayat Pergerakan Detail (Kartu Stok):</strong> Buka{' '}
              <em>Persediaan → Kartu Stok Mutasi</em> untuk memantau ringkasan mutasi harian/bulanan
              di bagian atas sekaligus menelusuri baris transaksi detail kapan dan oleh siapa suatu
              obat bertambah atau berkurang. Data mutasi juga bisa diunduh dalam format CSV untuk
              arsip.
            </li>
          </ol>
        </div>

        {/* 2.5 Retur, Pengaturan Struk & Laporan */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            2.5 Retur Barang, Pengaturan Struk, Laporan, dan Backup Data
          </h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong>Retur Penjualan / Pembelian:</strong> Jika ada pengembalian dari pelanggan, buka{' '}
              <em>Kasir &amp; Penjualan → Retur Penjualan</em> dan pilih nomor struk terkait. Jika
              mengembalikan obat rusak/mendekati expired ke pemasok, buka{' '}
              <em>Pembelian → Retur Pembelian</em> lalu cetak blanko retur jika diperlukan.
            </li>
            <li>
              <strong>Atur Printer Thermal &amp; Header/Footer Struk:</strong> Masuk ke{' '}
              <em>Laporan &amp; Pengaturan → Printer &amp; Struk</em> untuk menghubungkan printer
              thermal (<strong>Bluetooth BLE</strong>, <strong>USB</strong>, atau{' '}
              <strong>Serial COM</strong>), mengatur lebar kertas (<strong>58 mm</strong> atau{' '}
              <strong>80 mm</strong>), mengaktifkan pemotong otomatis (<em>auto-cut</em>) dan cetak
              otomatis kasir, serta menyesuaikan logo, judul, subjudul, baris header tambahan, info
              izin SIA/SIPA/Apoteker, info kasir/batch, dan catatan footer dengan pratinjau langsung.
              Setelah disimpan oleh Admin, tampilan header dan footer otomatis sinkron ke semua
              perangkat kasir.
            </li>
            <li>
              <strong>Unduh Laporan &amp; Cadangkan Data:</strong> Buka{' '}
              <em>Laporan &amp; Pengaturan → Laporan PDF / Excel</em> untuk mencetak laporan
              penjualan, pembelian, maupun nilai stok berdasarkan rentang tanggal. Secara berkala,
              Admin disarankan membuka menu <em>Backup &amp; Restore</em> untuk mengunduh salinan
              cadangan data apotek.
            </li>
          </ol>
        </div>
      </section>

      {/* BAB 3: TIPS & TRIK */}
      <section
        id="bab-3"
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
          <Lightbulb className="h-4 w-4" />
          <span>Bab 3</span>
        </div>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Tips &amp; Trik Penggunaan agar Lebih Cepat dan Rapi
        </h2>
        <ul className="mt-5 list-disc space-y-3 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <li>
            <strong className="text-slate-900 dark:text-white">
              Gunakan Mode Multi-Scan saat Pembeli Membawa Banyak Obat:
            </strong>{' '}
            Saat memindai dengan kamera di Menu Kasir, aktifkan tombol{' '}
            <em>Mode Multi-Scan: Aktif</em>. Kamera akan tetap menyala dan otomatis menambahkan setiap
            obat yang lewat di depan kamera tanpa harus menutup dan membuka kamera berulang kali.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Manfaatkan Tombol Pintas F2 di Keyboard Komputer Kasir:
            </strong>{' '}
            Petugas kasir yang bekerja menggunakan komputer atau laptop tidak perlu mengarahkan mouse
            untuk membuka kamera—cukup tekan tombol <strong>F2</strong> untuk langsung membuka
            pemindai.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Pasang Aplikasi ke Layar Utama (Instal Aplikasi):
            </strong>{' '}
            Klik tombol <strong>Instal Aplikasi</strong> di pojok kanan atas browser agar aplikasi
            memiliki ikon sendiri di desktop Windows/Mac maupun layar utama HP Android/iPhone.
            Aplikasi terbuka lebih penuh tanpa terganggu tab browser lain dan lebih siap untuk mode
            offline.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Biasakan Memasukkan Kode Barcode dan Nomor Batch yang Benar Sejak Awal:
            </strong>{' '}
            Mengisi barcode saat mendaftarkan produk dan mengisi tanggal kedaluwarsa yang tepat pada
            Faktur Pembelian membuat fitur FEFO (penjualan otomatis batch terdekat expired) dan
            peringatan kedaluwarsa bekerja dengan sangat akurat.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Periksa Lonceng Peringatan Setiap Pagi Sebelum Buka:
            </strong>{' '}
            Menjadikan pengecekan ikon lonceng di bilah atas sebagai rutinitas pagi membantu tim
            segera tahu obat mana yang stoknya menipis untuk dipesan atau perlu dipisahkan karena
            sudah dekat tanggal kedaluwarsa.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Bandingkan Harga Beli Terakhir Sebelum Memesan Barang:
            </strong>{' '}
            Saat menyusun <em>Rencana Pembelian</em>, perhatikan daftar <em>Informasi Supplier &amp;
            Harga Beli Terakhir</em> yang muncul di bawah form untuk langsung memilih pemasok dengan
            harga terendah. Anda juga dapat menekan tombol <strong>Detail</strong> di menu{' '}
            <em>Master Supplier</em> untuk mengevaluasi total nilai pembelian dan riwayat harga per
            periode.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Manfaatkan Tampilan Kartu Mobile saat Stok Opname di Rak Gudang:
            </strong>{' '}
            Petugas gudang dapat membawa HP atau tablet sambil berkeliling rak—hasil{' '}
            <em>Pemindai Barcode Stok Opname</em> otomatis tersusun menjadi kartu vertikal sehingga
            pengisian stok fisik jauh lebih cepat tanpa perlu menggeser tabel ke kiri dan kanan.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Hubungkan Printer Thermal &amp; Uji Cetak Sebelum Shift Kasir Dimulai:
            </strong>{' '}
            Atur header/footer apotek, ukuran kertas (58 mm / 80 mm), serta sambungkan printer
            Bluetooth/USB melalui menu <em>Printer &amp; Struk</em> lalu klik{' '}
            <strong>Uji Cetak</strong> sekali di awal. Setelah terhubung, Anda bisa mengaktifkan{' '}
            <em>Auto-Cetak</em> langsung di halaman Kasir agar struk keluar seketika setelah
            pembayaran selesai.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Evaluasi Tab Kontrol Persediaan (ABC · ROP · Min-Max) Secara Berkala:
            </strong>{' '}
            Lakukan pengecekan tab <em>Kontrol Persediaan</em> setiap minggu atau awal bulan, klik{' '}
            <strong>Hitung Ulang</strong> lalu terapkan batas ROP &amp; Kelas ABC ke Master Produk
            agar obat fast-moving (Kelas A) tidak pernah kekosongan stok dan obat slow-moving
            (Kelas C) tidak menumpuk hingga kedaluwarsa.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Tempel Label QR / Barcode Batch FEFO di Rak &amp; Bagikan PDF Opname Langsung:
            </strong>{' '}
            Cetak label QR/barcode batch FEFO dari menu <em>Stok &amp; Batch</em> untuk ditempel di
            kotak rak. Saat opname fisik, pindai label agar sistem otomatis menampilkan produk terkait
            saja, aktifkan <em>Hitung Buta</em> bila ingin audit independen, lalu klik{' '}
            <strong>Unduh PDF</strong> atau <strong>Bagikan PDF</strong> untuk segera mengirim
            Berita Acara ke Apoteker Penanggung Jawab maupun pemilik apotek.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">
              Cek Ringkasan Mutasi Harian Saat Tutup Shift:
            </strong>{' '}
            Biasakan membuka tab <em>Ringkasan Mutasi</em> di menu <em>Stok &amp; Batch</em> atau
            halaman <em>Kartu Stok Mutasi</em> sebelum pergantian shift untuk memastikan total barang
            keluar-masuk hari itu selaras dengan rekap penjualan kasir dan faktur pembelian.
          </li>
        </ul>
      </section>

      {/* BAB 4: FAQ */}
      <section
        id="bab-4"
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
          <HelpCircle className="h-4 w-4" />
          <span>Bab 4</span>
        </div>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          FAQ (Pertanyaan yang Sering Diajukan)
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Klik pertanyaan di bawah ini untuk melihat penjelasannya:
        </p>

        <div className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={item.question} className="bg-white first:rounded-t-xl last:rounded-b-xl dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left text-sm font-bold text-slate-900 transition hover:bg-slate-50 sm:px-5 dark:text-white dark:hover:bg-slate-800/50"
                >
                  <span>
                    {idx + 1}. {item.question}
                  </span>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3.5 text-sm leading-relaxed text-slate-600 sm:px-5 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-300">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* BAB 5: TROUBLESHOOTING */}
      <section
        id="bab-5"
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
          <ShieldAlert className="h-4 w-4" />
          <span>Bab 5</span>
        </div>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Panduan Mengatasi Masalah (Troubleshooting)
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Jika mengalami kendala saat menggunakan aplikasi, ikuti alur pemeriksaan cepat berikut ini:
        </p>

        <Suspense fallback={<GuideDiagramFallback />}>
          <TroubleshootingFlowchart />
        </Suspense>

        <div className="mt-6 space-y-5 divide-y divide-slate-100 dark:divide-slate-800">
          <div className="pt-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              5.1 Lupa Password atau Tidak Bisa Masuk Akun
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Di halaman login, klik tulisan <strong>Lupa password?</strong> di bawah kolom isian.
              </li>
              <li>
                Masukkan alamat email akun Anda lalu klik <strong>Kirim Tautan Reset</strong>.
              </li>
              <li>
                Buka kotak masuk email Anda (periksa juga folder <em>Spam</em> atau <em>Promosi</em>)
                dan klik tautan pemulihan dalam waktu maksimal 15 menit.
              </li>
              <li>
                Buat password baru minimal 8 karakter, simpan, lalu masuk kembali memakai password
                tersebut.
              </li>
              <li>
                <strong>Alternatif cepat:</strong> Jika Anda tidak bisa membuka email atau email
                belum masuk, minta Admin apotek Anda membuka menu <em>Master Data → Pengguna</em>{' '}
                untuk mengaturkan password baru secara langsung.
              </li>
            </ol>
          </div>

          <div className="pt-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              5.2 Muncul Pesan Koneksi Lambat (Timeout) saat Login
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Kondisi ini biasanya terjadi karena jaringan internet sedang kurang stabil atau server
                sedang bangun dari mode hemat daya setelah lama tidak dipakai.
              </li>
              <li>
                Selama tidak muncul pemberitahuan penolakan akses dari server (<em>Forbidden</em>),
                Anda cukup menunggu beberapa detik lalu menekan tombol <strong>Masuk ke Sistem</strong>{' '}
                satu kali lagi. Jika terus berulang, periksa apakah jaringan Wi-Fi atau kuota internet
                perangkat tersambung dengan baik.
              </li>
            </ul>
          </div>

          <div className="pt-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              5.3 Kamera Pemindai Barcode Tidak Muncul atau Layar Gelap
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Pastikan saat browser menanyakan <em>&ldquo;Izinkan akses kamera?&rdquo;</em>, Anda
                memilih <strong>Izinkan (Allow)</strong>. Jika terlanjur ditolak, klik ikon gembok di
                sebelah alamat situs pada browser lalu ubah izin Kamera menjadi <strong>Izinkan</strong>,
                kemudian muat ulang halaman.
              </li>
              <li>
                Pastikan tidak ada aplikasi lain (seperti rapat video atau aplikasi kamera lain) yang
                sedang memakai kamera secara bersamaan.
              </li>
              <li>
                Jika perangkat memang tidak memiliki kamera, gunakan kotak{' '}
                <strong>Masukkan kode manual</strong> di bagian bawah jendela scanner, atau pakai
                alat scanner USB/Bluetooth.
              </li>
            </ol>
          </div>

          <div className="pt-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              5.4 Penjualan Ditolak Karena Pesan Obat Sudah Kedaluwarsa
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Demi keselamatan pasien, aplikasi secara otomatis memblokir penjualan jika seluruh
                sisa batch obat tersebut tercatat sudah melewati tanggal kedaluwarsa.
              </li>
              <li>
                Periksa fisik obat di rak: jika memang sudah kedaluwarsa, keluarkan dari rak penjualan
                dan sesuaikan stok melalui <em>Stok Opname</em> atau <em>Retur Pembelian</em>. Jika
                ternyata di rak ada stok baru dengan tanggal kedaluwarsa lebih panjang yang belum
                diinput, segera catat melalui menu <em>Faktur Pembelian</em>.
              </li>
            </ul>
          </div>

          <div className="pt-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              5.5 Transaksi Kasir Tertahan di Mode Offline &amp; Data Belum Sama
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Apabila jaringan internet sempat terputus saat melayani kasir, lihat bilah atas
                aplikasi apakah terdapat tombol penanda jumlah antrean offline.
              </li>
              <li>
                Pastikan koneksi internet sudah tersambung kembali, lalu klik tombol{' '}
                <strong>Sinkronkan</strong> atau tekan ikon <strong>Muat Ulang Data</strong> di
                bilah atas agar seluruh transaksi terkirim ke server dan stok kembali akurat di semua
                perangkat.
              </li>
            </ol>
          </div>

          <div className="pt-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              5.6 Printer Thermal Bluetooth / USB Tidak Terdeteksi atau Gagal Mencetak
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Pastikan aplikasi dibuka melalui browser berbasis Chromium (<strong>Google Chrome</strong>{' '}
                atau <strong>Microsoft Edge</strong>) pada alamat <strong>HTTPS</strong>, karena fitur
                koneksi langsung Web Bluetooth/WebUSB/Serial tidak didukung pada semua browser.
              </li>
              <li>
                Untuk koneksi <strong>Bluetooth</strong>, pastikan printer dalam kondisi menyala,
                Bluetooth perangkat aktif, dan baterai/kertas printer terpasang baik sebelum menekan
                tombol hubungkan.
              </li>
              <li>
                Untuk koneksi <strong>USB</strong> di Windows jika driver bawaan mengunci perangkat,
                coba beralih ke opsi transport <strong>Serial COM</strong> pada menu{' '}
                <em>Printer &amp; Struk</em> dan pilih baud rate printer (umumnya 9600 atau 115200),
                atau gunakan tombol <strong>Cetak Browser</strong> sebagai cadangan instan.
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* BAB 6: KONTROL PERSEDIAAN (FEFO · MIN-MAX/ROP · PARETO ABC) */}
      <section
        id="bab-6"
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-cyan-700 uppercase dark:text-cyan-400">
          <SlidersHorizontal className="h-4 w-4" />
          <span>Bab 6</span>
        </div>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Kontrol Persediaan (FEFO · Min-Max/ROP · Pareto ABC)
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Bab ini menjelaskan teori sederhana di balik penggabungan tiga metode manajemen stok apotek
          sekaligus panduan praktis menggunakan menu{' '}
          <strong>Kontrol Persediaan (FEFO · Min-Max/ROP · Pareto ABC)</strong> agar stok obat selalu
          seimbang: tidak kehabisan obat laris, tidak menumpuk modal, dan bebas kerugian obat
          kedaluwarsa.
        </p>

        {/* 6.1 Teori Sederhana Kombinasi Metode */}
        <div className="mt-6 space-y-4 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            6.1 Mengenal Teori Kombinasi FEFO + Min-Max (ROP &amp; Safety Stock) + Pareto/ABC
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Mengelola stok apotek tidak cukup hanya menghitung jumlah dus atau tablet di rak. Satu
            metode saja punya kelemahan: menghitung stok tanpa melihat tanggal kedaluwarsa bisa
            menipu, dan menyamaratakan semua obat membuat modal apotek terkunci pada obat yang jarang
            laku. Karena itu, aplikasi memadukan <strong>tiga metode yang saling melengkapi</strong>:
          </p>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                1. FEFO (First Expired, First Out)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <strong>Fokus: Umur &amp; Kelayakan Batch.</strong> Obat dengan tanggal kedaluwarsa
                (ED) paling dekat dijual terlebih dahulu. Dalam perhitungan rencana beli, stok yang
                sudah ED (dan secara bawaan stok yang mendekati ED &le; 60 hari) otomatis{' '}
                <strong>dikeluarkan dari Stok Efektif</strong> agar sistem tidak mengira rak masih
                aman padahal isinya hampir kedaluwarsa.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                2. Pareto / Klasifikasi ABC
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <strong>Fokus: Skala Prioritas Produk.</strong> Mengacu pada hukum Pareto (80/20),
                sebagian kecil obat menyumbang mayoritas omzet apotek. Obat dikelompokkan menjadi{' '}
                <strong>Kelas A</strong> (kontribusi ~80%, prioritas utama, cadangan pengaman 7
                hari), <strong>Kelas B</strong> (~15%, menengah, cadangan 5 hari), dan{' '}
                <strong>Kelas C</strong> (~5%, lambat bergerak, cadangan tipis 3 hari).
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                3. Min-Max (ROP &amp; Safety Stock)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <strong>Fokus: Waktu &amp; Jumlah Belanja.</strong> Menjawab dua pertanyaan penting:{' '}
                <em>kapan harus memesan ulang</em> (saat stok menyentuh titik{' '}
                <strong>ROP / Min</strong>) dan <em>berapa banyak yang harus dibeli</em> (isi ulang
                hingga batas <strong>Max Stok</strong>) dengan memperhitungkan rata-rata penjualan
                harian serta lama kirim pemasok (<em>Lead Time PBF</em>).
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Rumus Sederhana di Balik Layar Sistem
            </h4>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                <strong>Stok Efektif (FEFO):</strong> Total stok layak pakai yang belum kedaluwarsa,
                dikurangi stok batch yang hampir ED (bila opsi pengamanan dekat ED diaktifkan).
              </li>
              <li>
                <strong>Pemakaian Harian Rata-rata:</strong> Total jumlah terjual selama periode
                histori (bawaan 60 hari terakhir) dibagi jumlah hari periode tersebut.
              </li>
              <li>
                <strong>Safety Stock (Stok Pengaman):</strong>{' '}
                <span className="font-mono tabular-nums">
                  Pemakaian/Hari &times; Hari Pengaman Kelas ABC
                </span>{' '}
                (Kelas A = 7 hari, B = 5 hari, C = 3 hari) sebagai bantalan jika mendadak ramai atau
                pengiriman PBF terhambat.
              </li>
              <li>
                <strong>ROP / Stok Minimal (Titik Pesan Ulang):</strong>{' '}
                <span className="font-mono tabular-nums">
                  (Pemakaian/Hari &times; Lead Time PBF) + Safety Stock
                </span>
                . Begitu Stok Efektif turun menyentuh atau di bawah angka ini, obat wajib masuk
                daftar pesan.
              </li>
              <li>
                <strong>Max Stok (Batas Atas):</strong>{' '}
                <span className="font-mono tabular-nums">
                  ROP + (Pemakaian/Hari &times; Siklus Belanja)
                </span>{' '}
                (bawaan siklus 14 hari). Ketika status perlu order,{' '}
                <strong>Saran Order = Max Stok &minus; Stok Efektif</strong>.
              </li>
            </ul>
            <p className="mt-3 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-300">
              <strong>Contoh Kasus Praktis:</strong> Obat X termasuk <strong>Kelas A</strong> dengan
              rata-rata laku <span className="font-mono tabular-nums">10</span> strip/hari dan waktu
              kirim PBF <span className="font-mono tabular-nums">3</span> hari. Maka Safety Stock ={' '}
              <span className="font-mono tabular-nums">70</span> strip (7 hari), ROP ={' '}
              <span className="font-mono tabular-nums">100</span> strip, dan Max Stok (siklus 14
              hari) = <span className="font-mono tabular-nums">240</span> strip. Jika total fisik
              di rak ada <span className="font-mono tabular-nums">110</span> strip tetapi{' '}
              <span className="font-mono tabular-nums">30</span> strip di antaranya akan ED bulan
              depan, maka <strong>Stok Efektif FEFO = 80 strip</strong>. Karena{' '}
              <span className="font-mono tabular-nums">80 &le; 100</span> (ROP), sistem otomatis
              menandai status <strong>Perlu Order</strong> dengan saran pesan{' '}
              <strong className="font-mono tabular-nums">+160 strip</strong> (240 &minus; 80).
            </p>
          </div>

          <Suspense fallback={<GuideDiagramFallback />}>
            <InventoryRopSimulator />
          </Suspense>
        </div>

        {/* 6.2 Cara Membuka & Memahami Tampilan */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            6.2 Cara Membuka Menu &amp; Membaca Ringkasan Indikator
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Fitur ini dapat diakses dari dua pintu sesuai kebutuhan kerja Anda:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong>Dari Menu Gudang/Stok:</strong> Buka <em>Persediaan &rarr; Stok &amp; Batch</em>{' '}
              lalu klik tab <strong>Kontrol Persediaan (ABC · ROP · Min-Max)</strong> untuk
              mengevaluasi kesehatan seluruh stok apotek.
            </li>
            <li>
              <strong>Dari Menu Pembelian:</strong> Buka <em>Pembelian &rarr; Rencana Pembelian</em>{' '}
              lalu klik tombol <strong>Ambil Saran Order (ABC &amp; ROP)</strong> untuk langsung
              melihat daftar produk yang stoknya berada di bawah ROP dan siap dipesan.
            </li>
          </ul>
          <p className="pt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Di bagian atas halaman terdapat <strong>4 ringkasan angka cepat</strong> yang juga bisa
            diklik langsung sebagai penyaring tabel:
          </p>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong>Perlu Segera Dipesan (&le; ROP):</strong> Jumlah produk berstatus <em>Kritis</em>{' '}
              dan <em>Perlu Order</em> lengkap dengan perkiraan total biaya belanjanya.
            </li>
            <li>
              <strong>Risiko Batch FEFO (ED / Dekat ED):</strong> Jumlah produk yang memiliki batch
              sudah kedaluwarsa maupun mendekati kedaluwarsa agar segera ditindaklanjuti.
            </li>
            <li>
              <strong>Klasifikasi Pareto ABC:</strong> Sebaran jumlah produk dan persentase omzet
              Kelas A, B, dan C. Klik angka ini untuk langsung menyaring produk Kelas A.
            </li>
            <li>
              <strong>Keseimbangan Stok (Min-Max):</strong> Jumlah produk yang stoknya sudah{' '}
              <em>Aman</em> dibanding yang kelebihan stok (<em>Overstock</em>) beserta total omzet
              periode analisis.
            </li>
          </ol>

          <div className="pt-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Arti Status Stok pada Tabel Analisis
            </h4>
            <div className="mt-2 space-y-2 sm:hidden">
              {[
                {
                  label: 'Kritis',
                  cls: 'text-rose-600 dark:text-rose-400',
                  cond: 'Stok efektif 0 atau di bawah batas Safety Stock.',
                  act: 'Prioritaskan order hari ini agar tidak kehabisan obat.',
                },
                {
                  label: 'Perlu Order',
                  cls: 'text-amber-600 dark:text-amber-400',
                  cond: 'Stok efektif di antara Safety Stock dan ROP.',
                  act: 'Masukkan ke Rencana Pembelian sesuai Saran Order.',
                },
                {
                  label: 'Aman',
                  cls: 'text-emerald-600 dark:text-emerald-400',
                  cond: 'Stok efektif di atas ROP dan tidak melebihi Max Stok.',
                  act: 'Tidak perlu order; cukup pantau kolom Hari Cukup (Cover).',
                },
                {
                  label: 'Overstock',
                  cls: 'text-indigo-600 dark:text-indigo-400',
                  cond: 'Stok efektif melebihi batas Max Stok.',
                  act: 'Tunda pembelian baru dan utamakan batch terdekat ED (FEFO).',
                },
              ].map((st) => (
                <div
                  key={st.label}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className={`font-bold ${st.cls}`}>{st.label}</div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{st.cond}</p>
                  <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Saran: {st.act}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-2 hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 pr-4 font-semibold">Kondisi Stok Efektif</th>
                    <th className="py-2 font-semibold">Tindakan yang Disarankan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600 dark:divide-slate-800 dark:text-slate-300">
                  <tr>
                    <td className="py-2 pr-4 font-bold text-rose-600 dark:text-rose-400">Kritis</td>
                    <td className="py-2 pr-4">
                      Stok efektif 0 atau sudah menembus ke bawah batas <em>Safety Stock</em>.
                    </td>
                    <td className="py-2">Prioritaskan order hari ini agar tidak kehabisan obat.</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-bold text-amber-600 dark:text-amber-400">
                      Perlu Order
                    </td>
                    <td className="py-2 pr-4">
                      Stok efektif berada di antara <em>Safety Stock</em> dan <em>ROP</em>.
                    </td>
                    <td className="py-2">Masukkan ke Rencana Pembelian sesuai Saran Order.</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-bold text-emerald-600 dark:text-emerald-400">
                      Aman
                    </td>
                    <td className="py-2 pr-4">
                      Stok efektif berada di atas <em>ROP</em> dan tidak melebihi <em>Max Stok</em>.
                    </td>
                    <td className="py-2">Tidak perlu order; cukup pantau kolom Hari Cukup (Cover).</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-bold text-indigo-600 dark:text-indigo-400">
                      Overstock
                    </td>
                    <td className="py-2 pr-4">
                      Stok efektif melebihi batas <em>Max Stok</em>.
                    </td>
                    <td className="py-2">
                      Tunda pembelian baru dan utamakan pengeluaran batch terdekat ED (FEFO).
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 6.3 Panduan Langkah-demi-Langkah Menggunakan Fitur */}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            6.3 Panduan Penggunaan Fitur Kontrol Persediaan
          </h3>
          <ol className="list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong>Atur atau Simulasikan Parameter Apotek:</strong> Klik tombol{' '}
              <strong>Parameter &amp; Simulasi</strong> di kanan atas untuk menyesuaikan{' '}
              <em>Periode Histori</em> (bawaan 60 hari), <em>Lead Time Default PBF</em> (bawaan 3
              hari), <em>Siklus Belanja Max</em> (bawaan 14 hari), <em>Ambang Dekat ED</em> (bawaan
              60 hari), basis Pareto (<em>Nilai Omzet Rp</em> atau <em>Volume Keluar Qty</em>),
              persentase batas Kelas A/B, serta hari <em>Safety Stock</em> tiap kelas.
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">
                <li>
                  Klik <strong>Simulasikan Hasil</strong> jika ingin melihat dampak perubahan angka
                  tanpa langsung mengubah aturan tetap apotek.
                </li>
                <li>
                  Klik <strong>Simpan Parameter</strong> bila angka sudah sesuai agar menjadi aturan
                  baku apotek (tersedia juga tombol <strong>Reset ke Bawaan</strong>).
                </li>
              </ul>
            </li>
            <li>
              <strong>Saring, Urutkan, dan Periksa Batch FEFO:</strong> Gunakan tombol filter{' '}
              <strong>Semua Kelas / Kelas A / B / C</strong>, dropdown status stok, pilihan urutkan
              (<em>Prioritas Order</em>, <em>Kelas ABC &amp; Omzet</em>, <em>Saran Qty Terbesar</em>,{' '}
              <em>Pemakaian/Hari</em>, <em>ED Terdekat FEFO</em>, atau{' '}
              <em>Stok Efektif Terendah</em>), serta kotak pencarian. Untuk melihat rincian nomor
              batch suatu obat, klik tombol <strong>Batch</strong> di kolom Aksi.
            </li>
            <li>
              <strong>Sesuaikan Kebijakan Khusus per Produk (Mode Otomatis vs Manual):</strong> Klik
              tombol <strong>Atur</strong> pada baris produk tertentu bila ingin mengganti{' '}
              <em>Lead Time PBF</em> khusus produk tersebut, atau memindahkannya ke mode{' '}
              <strong>Manual</strong> (cocok untuk obat baru yang belum punya riwayat penjualan atau
              obat wajib dengan target stok tetap) agar angka ROP, Safety Stock, dan Max Stok
              produk tersebut tidak tertimpa oleh pembaruan massal.
            </li>
            <li>
              <strong>Sinkronkan Hasil Analisis ke Master Produk:</strong> Centang produk pilihan
              atau biarkan tanpa centang lalu klik <strong>Terapkan Semua ROP &amp; ABC ke Master</strong>.
              Batas <em>Stok Minimal (ROP)</em>, <em>Safety Stock</em>, <em>Stok Maksimal</em>, dan{' '}
              <em>Kelas ABC</em> akan tersimpan ke Master Produk sehingga ikut memicu peringatan
              lonceng di bilah atas (produk bermode <em>Manual</em> otomatis tidak diubah).
            </li>
            <li>
              <strong>Kirim Saran Order ke Rencana Pembelian:</strong> Klik tombol{' '}
              <strong>Order</strong> pada satu obat, atau centang beberapa obat sekaligus lalu klik{' '}
              <strong>Buat Rencana Beli</strong>. Jendela{' '}
              <em>Review &amp; Kirim ke Rencana Pembelian</em> akan terbuka dengan pilihan{' '}
              <em>Supplier PBF</em> dan <em>Harga Beli</em> terakhir yang sudah terisi otomatis—Anda
              tetap bebas mengganti PBF, mengubah <em>Qty Order</em>, atau menghapus item sebelum
              menekan <strong>Posting ke Rencana Pembelian</strong>. Sistem juga memberi penanda
              jika produk sudah ada dalam daftar rencana aktif agar tidak terjadi pesanan ganda.
            </li>
            <li>
              <strong>Ekspor CSV &amp; Hitung Ulang Data Terbaru:</strong> Gunakan tombol{' '}
              <strong>Ekspor CSV</strong> untuk mengunduh laporan analisis lengkap ke Excel sebagai
              bahan rapat pengadaan, dan klik <strong>Hitung Ulang</strong> kapan saja setelah ada
              transaksi penjualan atau faktur masuk terbaru untuk menyegarkan kalkulasi.
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
};
