import React, {useEffect, useMemo, useState} from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  GitBranch,
  Lock,
  Search,
  Server,
  ShieldCheck,
} from 'lucide-react';
import {useApotek} from '../context/ApotekContext';
import {
  LIGHTHOUSE_STEPS,
  MODULAR_FILES,
  type ModularFileItem,
} from '../data/modularCatalog';
import {isValidGasEndpoint} from '../services/security';

export const HostingModularPage: React.FC = () => {
  const {gasEndpoint, updateGasEndpoint} = useApotek();
  const [endpointDraft, setEndpointDraft] = useState(gasEndpoint);
  const [endpointErr, setEndpointErr] = useState('');

  const [search, setSearch] = useState('');
  const [selectedFile, setSelectedFile] = useState<ModularFileItem>(MODULAR_FILES[0]);
  const [cache, setCache] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (cache[selectedFile.id] !== undefined) return;
    setLoading(true);
    fetch(selectedFile.path)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((text) => {
        if (!cancelled) setCache((prev) => ({...prev, [selectedFile.id]: text}));
      })
      .catch(() => {
        if (!cancelled) setCache((prev) => ({...prev, [selectedFile.id]: '// Gagal memuat berkas.'}));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedFile, cache]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return MODULAR_FILES;
    return MODULAR_FILES.filter(
      (f) =>
        f.filename.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.exportsOrIds.some((s) => s.toLowerCase().includes(q)),
    );
  }, [search]);

  const content = cache[selectedFile.id] || '';

  const saveEndpoint = (e: React.FormEvent) => {
    e.preventDefault();
    setEndpointErr('');
    if (!isValidGasEndpoint(endpointDraft)) {
      setEndpointErr('URL harus berupa HTTPS Google Apps Script (https://script.google.com/macros/s/.../exec).');
      return;
    }
    updateGasEndpoint(endpointDraft);
  };

  return (
    <div className="min-w-0 max-w-full space-y-3 sm:space-y-6">
      {/* Security & GitHub Pages Hosting Summary */}
      <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-3">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <GitBranch className="h-4 w-4 shrink-0 text-cyan-700" />
            <span>Siap Hosting di GitHub Pages</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed break-words text-slate-600 dark:text-slate-400">
            Proyek sudah dikonfigurasi dengan <code className="break-all">base: &apos;./&apos;</code>, halaman fallback{' '}
            <code className="break-all">public/404.html</code>, dan workflow otomatis{' '}
            <code className="break-all">.github/workflows/deploy-gh-pages.yml</code> untuk branch <code>main</code>.
          </p>
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Integrasi Backend API Aman</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed break-words text-slate-600 dark:text-slate-400">
            Validasi ketat URL endpoint GAS HTTPS, allowlist origin <code className="break-all">script.google.com</code>,
            pemulihan sesi aman berbasis tab (opsional) atau eksklusif di memori, dan ekspor CSV terlindungi dari injeksi formula.
          </p>
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Server className="h-4 w-4 shrink-0 text-cyan-700" />
            <span>Endpoint Apps Script Aktif</span>
          </div>
          <form onSubmit={saveEndpoint} className="mt-2.5 space-y-2">
            <input
              type="url"
              value={endpointDraft}
              onChange={(e) => setEndpointDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-[11px] sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
            />
            {endpointErr && <p className="text-[11px] break-words text-rose-600">{endpointErr}</p>}
            <button
              type="submit"
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white sm:min-h-0 sm:w-auto dark:bg-cyan-700"
            >
              <Lock className="h-3 w-3 shrink-0" />
              <span>Validasi &amp; Simpan Endpoint</span>
            </button>
          </form>
        </section>
      </div>

      {/* GitHub Pages Deployment Steps */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Langkah Hosting ke GitHub Pages
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:mt-4 sm:grid-cols-2 sm:gap-4 md:grid-cols-4">
          {[
            {
              n: '1',
              title: 'Push ke GitHub',
              desc: 'Unggah seluruh kode ke repository GitHub Anda pada branch main.',
            },
            {
              n: '2',
              title: 'Aktifkan GitHub Pages',
              desc: 'Buka Settings → Pages → Source, lalu pilih "GitHub Actions".',
            },
            {
              n: '3',
              title: 'Set Variabel Publik',
              desc: 'Opsional: isi Settings → Secrets & variables → Actions → Variables dengan VITE_GAS_WEBAPP_URL.',
            },
            {
              n: '4',
              title: 'Build & Deploy Otomatis',
              desc: 'Workflow deploy-gh-pages.yml membuild dist/ dan menerbitkan aplikasi HTTPS + PWA.',
            },
          ].map((step) => (
            <div
              key={step.n}
              className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                0{step.n}. {step.title}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed break-words text-slate-600 dark:text-slate-400">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Modular GAS Files Explorer */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 border-b border-slate-200 pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 shrink-0 text-cyan-700" />
            <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Arsip Berkas Modular GAS ({MODULAR_FILES.length} File)
            </h2>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari file atau simbol GAS..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs sm:py-1.5 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-12">
          <div className="max-h-[300px] space-y-1.5 overflow-y-auto pr-1 lg:col-span-4 lg:max-h-[460px]">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedFile(item)}
                className={`w-full rounded-xl border p-2.5 text-left transition sm:p-3 ${
                  selectedFile.id === item.id
                    ? 'border-cyan-700 bg-cyan-50/70 dark:bg-cyan-950/30'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="flex min-w-0 items-center gap-1.5 break-all">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-cyan-700" />
                    {item.filename}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-slate-500">{item.gasName}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {item.summary}
                </p>
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 lg:col-span-8 dark:border-slate-800">
            <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-3 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="min-w-0">
                <div className="text-sm font-bold break-all">{selectedFile.filename}</div>
                <div className="text-[11px] break-words text-slate-500">
                  {selectedFile.exportsOrIds.join(' · ')}
                </div>
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                <button
                  type="button"
                  onClick={async () => {
                    if (!content) return;
                    await navigator.clipboard.writeText(content);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 sm:min-h-0 sm:flex-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Tersalin' : 'Salin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!content) return;
                    const blob = new Blob([content], {type: 'text/plain;charset=utf-8'});
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = selectedFile.filename;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white sm:min-h-0 sm:flex-none dark:bg-cyan-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh</span>
                </button>
              </div>
            </div>

            <div className="max-h-[340px] overflow-auto bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100 sm:max-h-[400px] sm:p-4 sm:text-xs">
              {loading ? (
                <div className="py-8 text-center text-slate-400">Memuat berkas...</div>
              ) : (
                <pre className="whitespace-pre">{content}</pre>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Lighthouse Guide */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Panduan Uji PWA &amp; Offline via Chrome DevTools (Lighthouse)
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:mt-4 sm:gap-3 md:grid-cols-2">
          {LIGHTHOUSE_STEPS.map((s) => (
            <div
              key={s.step}
              className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="text-xs font-bold text-cyan-700 dark:text-cyan-400">
                0{s.step}. {s.title}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {s.detail}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
