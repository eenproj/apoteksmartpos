import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const STATIC_TARGETS = [
  {
    src: 'src/assets/images/pharmacy_login_interior_1796531196792.jpg',
    out: 'src/assets/images/pharmacy_login_interior_1796531196792.webp',
    args: ['-strip', '-resize', '1280x1280>', '-quality', '80', '-define', 'webp:method=6'],
  },
];

const PWA_ICON_TARGETS = [
  {
    src: 'public/pwa-192x192.png',
    out: 'public/pwa-192x192.webp',
    args: ['-strip', '-define', 'webp:lossless=true', '-define', 'webp:method=6'],
  },
  {
    src: 'public/pwa-512x512.png',
    out: 'public/pwa-512x512.webp',
    args: ['-strip', '-define', 'webp:lossless=true', '-define', 'webp:method=6'],
  },
  {
    src: 'public/pwa-maskable-512x512.png',
    out: 'public/pwa-maskable-512x512.webp',
    args: ['-strip', '-define', 'webp:lossless=true', '-define', 'webp:method=6'],
  },
  {
    src: 'public/apple-touch-icon.png',
    out: 'public/apple-touch-icon.webp',
    args: ['-strip', '-define', 'webp:lossless=true', '-define', 'webp:method=6'],
  },
];

function hasBinary(cmd) {
  try {
    execFileSync('which', [cmd], {stdio: 'ignore'});
    return true;
  } catch {
    return false;
  }
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function convertWithImageMagick(target) {
  const srcPath = path.join(ROOT, target.src);
  const outPath = path.join(ROOT, target.out);
  if (!fs.existsSync(srcPath)) {
    console.warn(`[webp] Skip missing: ${target.src}`);
    return;
  }
  const srcStat = fs.statSync(srcPath);
  const cmd = hasBinary('magick') ? 'magick' : 'convert';
  execFileSync(cmd, [srcPath, ...target.args, outPath], {stdio: 'inherit'});
  const outStat = fs.statSync(outPath);
  const pct = (((srcStat.size - outStat.size) / srcStat.size) * 100).toFixed(1);
  console.log(
    `[webp] ${target.src} (${formatKb(srcStat.size)}) -> ${target.out} (${formatKb(outStat.size)}) [${pct}% lebih kecil]`,
  );
}

function main() {
  if (!hasBinary('magick') && !hasBinary('convert')) {
    console.warn('[webp] ImageMagick (magick/convert) tidak ditemukan; menggunakan aset WebP yang sudah ada.');
    return;
  }
  for (const target of [...STATIC_TARGETS, ...PWA_ICON_TARGETS]) {
    convertWithImageMagick(target);
  }
}

main();
