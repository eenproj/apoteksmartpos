const GAS_ENDPOINT_REGEX =
  /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,160}\/exec$/;

export const DEFAULT_GAS_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbxhtRJl_oxPdQDS5adWc7b6sANfeDkEcdhuqfkaZb85gSPPcoPyVKRmD9fyinjLkunw1Q/exec';

export function isValidGasEndpoint(url: string): boolean {
  return GAS_ENDPOINT_REGEX.test(String(url || '').trim());
}

export function resolveInitialGasEndpoint(): string {
  const fromEnv = String(import.meta.env.VITE_GAS_WEBAPP_URL || '').trim();
  if (fromEnv && isValidGasEndpoint(fromEnv)) {
    return fromEnv;
  }
  try {
    const saved = String(localStorage.getItem('apotek_gas_endpoint_v1') || '').trim();
    if (saved && isValidGasEndpoint(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read restrictions
  }
  return DEFAULT_GAS_ENDPOINT;
}

export function isTrustedGoogleOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'script.google.com' ||
        host === 'script.googleusercontent.com' ||
        host.endsWith('.script.googleusercontent.com') ||
        host.endsWith('-script.googleusercontent.com'))
    );
  } catch {
    return false;
  }
}

export function sanitizeImageSrc(src: unknown): string {
  const raw = String(src || '').trim();
  if (!raw) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(raw)) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid or dangerous schemes (e.g. javascript:, data:image/svg+xml)
  }
  return '';
}

export function sanitizeCsvCell(value: unknown): string {
  const text = String(value ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>,
): void {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];
  const blob = new Blob([`\ufeff${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatRupiah(value: unknown): string {
  const n = Number(value || 0);
  const safe = Number.isFinite(n) ? n : 0;
  return `Rp ${Math.round(safe).toLocaleString('id-ID')}`;
}

export function formatNumberID(value: unknown): string {
  const n = Number(value || 0);
  return (Number.isFinite(n) ? n : 0).toLocaleString('id-ID');
}

export function todayInputDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateID(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '-';
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`;
  }
  return raw.split(/[T ]/)[0] || raw;
}
