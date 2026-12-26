import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const configPath = path.join(rootDir, 'lighthouserc.json');

if (!fs.existsSync(configPath)) {
  console.error('[lhci] File konfigurasi lighthouserc.json tidak ditemukan.');
  process.exit(1);
}

if (!fs.existsSync(distDir)) {
  console.log('[lhci] Folder dist/ belum ada, menjalankan npm run build terlebih dahulu...');
  const build = spawnSync('npm', ['run', 'build'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {...process.env, NODE_ENV: 'production'},
  });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

console.log('[lhci] Menjalankan audit Lighthouse CI...');
const res = spawnSync(
  'npx',
  ['--yes', '@lhci/cli@0.15.x', 'autorun', '--config=lighthouserc.json'],
  {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  },
);

if (res.error) {
  console.error(`[lhci] Gagal menjalankan Lighthouse CI: ${res.error.message}`);
  console.error('[lhci] Pastikan Node.js, koneksi internet untuk npx, dan Chrome/Chromium tersedia.');
  process.exit(1);
}

process.exit(res.status ?? 0);
