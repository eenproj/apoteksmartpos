export const TERMINAL_ID_STORAGE_KEY = 'apotek_terminal_id_v1';
const SESSION_IP_CACHE_KEY = 'apotek_session_ip_cache_v1';
const SESSION_IP_TTL_MS = 15 * 60 * 1000;
const PUBLIC_IP_ENDPOINT = 'https://api.ipify.org?format=json';

let memoryIpCache: {ip: string; expiresAt: number} | null = null;
let inflightIpLookup: Promise<string> | null = null;

export type DeviceCategory = 'Mobile' | 'Tablet' | 'Desktop';
export type AppDisplayMode = 'PWA' | 'Browser';

export interface DeviceInfoPayload {
  terminalId: string;
  deviceType: DeviceCategory;
  os: string;
  browser: string;
  displayMode: AppDisplayMode;
  summary: string;
  userAgent: string;
  ipAddress?: string;
}

export interface ParsedAuditDevice {
  label: string;
  terminalId: string;
  displayMode?: string;
  deviceType?: DeviceCategory;
}

function generateRandomHex(length: number): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(Math.ceil(length / 2));
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, length)
        .toUpperCase();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, length).toUpperCase();
    }
  } catch {
    // Fallback below
  }
  let out = '';
  while (out.length < length) {
    out += Math.floor(Math.random() * 16)
      .toString(16)
      .toUpperCase();
  }
  return out.slice(0, length);
}

export function isValidTerminalId(value: unknown): value is string {
  return typeof value === 'string' && /^TRM-[A-Z0-9]{6,16}$/.test(value.trim());
}

const IPV4_PATTERN =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_PATTERN =
  /^(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}$|^::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4}$|^(?:[0-9a-f]{1,4}:){1,7}:$|^(?:[0-9a-f]{1,4}:){1,6}:[0-9a-f]{1,4}$|^(?:[0-9a-f]{1,4}:){1,5}(?::[0-9a-f]{1,4}){1,2}$|^(?:[0-9a-f]{1,4}:){1,4}(?::[0-9a-f]{1,4}){1,3}$|^(?:[0-9a-f]{1,4}:){1,3}(?::[0-9a-f]{1,4}){1,4}$|^(?:[0-9a-f]{1,4}:){1,2}(?::[0-9a-f]{1,4}){1,5}$|^[0-9a-f]{1,4}:(?::[0-9a-f]{1,4}){1,6}$/i;

export function isValidIpAddress(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > 64) return false;
  return IPV4_PATTERN.test(cleaned) || IPV6_PATTERN.test(cleaned);
}

export function normalizeIpAddress(value: unknown): string {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 64);
  return isValidIpAddress(cleaned) ? cleaned : '';
}

function readCachedIpAddress(): string {
  const now = Date.now();
  if (memoryIpCache && memoryIpCache.expiresAt > now) {
    return memoryIpCache.ip;
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(SESSION_IP_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {ip?: string; expiresAt?: number};
        const ip = normalizeIpAddress(parsed?.ip);
        if (ip && Number(parsed?.expiresAt) > now) {
          memoryIpCache = {ip, expiresAt: Number(parsed.expiresAt)};
          return ip;
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return '';
}

function writeCachedIpAddress(ip: string): void {
  const clean = normalizeIpAddress(ip);
  if (!clean) return;
  const entry = {ip: clean, expiresAt: Date.now() + SESSION_IP_TTL_MS};
  memoryIpCache = entry;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(SESSION_IP_CACHE_KEY, JSON.stringify(entry));
    } catch {
      // Ignore storage quota/access errors
    }
  }
}

export async function fetchPublicIpAddress(timeoutMs = 2500): Promise<string> {
  const cached = readCachedIpAddress();
  if (cached) return cached;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return '';
  if (typeof fetch !== 'function') return '';
  if (inflightIpLookup) return inflightIpLookup;

  const ms = Math.max(500, Math.min(5000, timeoutMs));
  inflightIpLookup = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), ms) : null;
    try {
      const res = await fetch(PUBLIC_IP_ENDPOINT, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller?.signal,
      });
      if (!res.ok) return '';
      const payload = (await res.json()) as {ip?: unknown};
      const ip = normalizeIpAddress(payload?.ip);
      if (ip) writeCachedIpAddress(ip);
      return ip;
    } catch {
      return '';
    } finally {
      if (timer) clearTimeout(timer);
      inflightIpLookup = null;
    }
  })();

  return inflightIpLookup;
}

export function getOrCreateTerminalId(storage?: Pick<Storage, 'getItem' | 'setItem'> | null): string {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;

  if (store) {
    try {
      const existing = store.getItem(TERMINAL_ID_STORAGE_KEY);
      if (isValidTerminalId(existing)) {
        return existing.trim();
      }
    } catch {
      // Ignore storage read failure
    }
  }

  const created = `TRM-${generateRandomHex(8)}`;
  if (store) {
    try {
      store.setItem(TERMINAL_ID_STORAGE_KEY, created);
    } catch {
      // Ignore storage write failure
    }
  }
  return created;
}

function normalizeVersion(raw: string | undefined, maxParts = 2): string {
  if (!raw) return '';
  const cleaned = raw.replace(/_/g, '.').trim();
  if (!cleaned) return '';
  return cleaned.split('.').slice(0, maxParts).join('.');
}

function detectDisplayMode(): AppDisplayMode {
  if (typeof window === 'undefined') return 'Browser';
  try {
    if (typeof window.matchMedia === 'function') {
      if (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches
      ) {
        return 'PWA';
      }
    }
    const nav = window.navigator as Navigator & {standalone?: boolean};
    if (nav.standalone === true) return 'PWA';
  } catch {
    // Fallback to Browser
  }
  return 'Browser';
}

export function parseDeviceInfoFromUserAgent(
  userAgent: string,
  options?: {
    terminalId?: string;
    displayMode?: AppDisplayMode;
    maxTouchPoints?: number;
    platform?: string;
    uaDataPlatform?: string;
    uaDataMobile?: boolean;
  },
): DeviceInfoPayload {
  const ua = String(userAgent || '').trim();
  const maxTouchPoints = options?.maxTouchPoints ?? 0;
  const platform = String(options?.platform || options?.uaDataPlatform || '').trim();

  // Detect iPadOS masquerading as macOS Safari
  const isIPad =
    /iPad/i.test(ua) ||
    (/Macintosh/i.test(ua) && maxTouchPoints > 1) ||
    (/MacIntel/i.test(platform) && maxTouchPoints > 1);
  const isIPhone = /iPhone|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isTabletUA =
    isIPad ||
    /Tablet|PlayBook|Silk/i.test(ua) ||
    (isAndroid && !/Mobile/i.test(ua));
  const isMobileUA =
    !isTabletUA && (options?.uaDataMobile === true || isIPhone || /Mobile|Android|IEMobile|Opera Mini/i.test(ua));

  const deviceType: DeviceCategory = isTabletUA ? 'Tablet' : isMobileUA ? 'Mobile' : 'Desktop';

  // OS detection
  let os = options?.uaDataPlatform ? String(options.uaDataPlatform).trim() : 'Unknown OS';
  if (isIPad) {
    const v = normalizeVersion(ua.match(/OS\s([\d_]+)/i)?.[1]);
    os = v ? `iPadOS ${v}` : 'iPadOS';
  } else if (isIPhone) {
    const v = normalizeVersion(ua.match(/OS\s([\d_]+)/i)?.[1]);
    os = v ? `iOS ${v}` : 'iOS';
  } else if (isAndroid) {
    const v = normalizeVersion(ua.match(/Android\s([\d.]+)/i)?.[1]);
    os = v ? `Android ${v}` : 'Android';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Windows NT\s*10\.0/i.test(ua)) {
    os = 'Windows 10/11';
  } else if (/Windows NT\s*6\.3/i.test(ua)) {
    os = 'Windows 8.1';
  } else if (/Windows NT\s*6\.2/i.test(ua)) {
    os = 'Windows 8';
  } else if (/Windows NT\s*6\.1/i.test(ua)) {
    os = 'Windows 7';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X\s*([\d_]+)/i.test(ua)) {
    const v = normalizeVersion(ua.match(/Mac OS X\s*([\d_]+)/i)?.[1]);
    os = v ? `macOS ${v}` : 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  // Browser detection (order matters because Edge/Opera/Samsung include Chrome in UA)
  let browser = 'Browser';
  if (/SamsungBrowser\/([\d.]+)/i.test(ua)) {
    const v = normalizeVersion(ua.match(/SamsungBrowser\/([\d.]+)/i)?.[1], 1);
    browser = v ? `Samsung Internet ${v}` : 'Samsung Internet';
  } else if (/EdgA?\/([\d.]+)|Edge\/([\d.]+)/i.test(ua)) {
    const match = ua.match(/EdgA?\/([\d.]+)|Edge\/([\d.]+)/i);
    const v = normalizeVersion(match?.[1] || match?.[2], 1);
    browser = v ? `Edge ${v}` : 'Edge';
  } else if (/OPR\/([\d.]+)|Opera\/([\d.]+)/i.test(ua)) {
    const match = ua.match(/OPR\/([\d.]+)|Opera\/([\d.]+)/i);
    const v = normalizeVersion(match?.[1] || match?.[2], 1);
    browser = v ? `Opera ${v}` : 'Opera';
  } else if (/Firefox\/([\d.]+)|FxiOS\/([\d.]+)/i.test(ua)) {
    const match = ua.match(/Firefox\/([\d.]+)|FxiOS\/([\d.]+)/i);
    const v = normalizeVersion(match?.[1] || match?.[2], 1);
    browser = v ? `Firefox ${v}` : 'Firefox';
  } else if (/CriOS\/([\d.]+)/i.test(ua)) {
    const v = normalizeVersion(ua.match(/CriOS\/([\d.]+)/i)?.[1], 1);
    browser = v ? `Chrome ${v}` : 'Chrome';
  } else if (/Chrome\/([\d.]+)/i.test(ua)) {
    const v = normalizeVersion(ua.match(/Chrome\/([\d.]+)/i)?.[1], 1);
    browser = v ? `Chrome ${v}` : 'Chrome';
  } else if (/Safari\/([\d.]+)/i.test(ua) && /Version\/([\d.]+)/i.test(ua)) {
    const v = normalizeVersion(ua.match(/Version\/([\d.]+)/i)?.[1], 1);
    browser = v ? `Safari ${v}` : 'Safari';
  }

  const displayMode: AppDisplayMode = options?.displayMode || 'Browser';
  const terminalId = isValidTerminalId(options?.terminalId)
    ? options!.terminalId.trim()
    : 'TRM-UNKNOWN';

  const summary = [deviceType, os, browser, displayMode, terminalId].join(' · ');

  return {
    terminalId,
    deviceType,
    os,
    browser,
    displayMode,
    summary,
    userAgent: ua.slice(0, 320),
  };
}

export function getCurrentDeviceInfo(): DeviceInfoPayload {
  const terminalId = getOrCreateTerminalId();
  if (typeof navigator === 'undefined') {
    return parseDeviceInfoFromUserAgent('', {terminalId, displayMode: 'Browser'});
  }
  const nav = navigator as Navigator & {
    userAgentData?: {
      platform?: string;
      mobile?: boolean;
    };
  };
  return parseDeviceInfoFromUserAgent(nav.userAgent || '', {
    terminalId,
    displayMode: detectDisplayMode(),
    maxTouchPoints: nav.maxTouchPoints || 0,
    platform: nav.platform || '',
    uaDataPlatform: nav.userAgentData?.platform,
    uaDataMobile: nav.userAgentData?.mobile,
  });
}

function inferDeviceCategory(text: string): DeviceCategory | undefined {
  const s = String(text || '');
  if (!s) return undefined;
  if (/\bTablet\b|\biPadOS\b|\biPad\b/i.test(s)) return 'Tablet';
  if (/\bMobile\b|\biPhone\b|\biOS\b|\bAndroid\b/i.test(s) && !/\bDesktop\b/i.test(s)) {
    return 'Mobile';
  }
  if (/\bDesktop\b|\bWindows\b|\bmacOS\b|\bMac OS\b|\bLinux\b|\bChromeOS\b|\bCrOS\b/i.test(s)) {
    return 'Desktop';
  }
  return undefined;
}

export function extractDeviceFromAuditRow(row: Record<string, unknown>): ParsedAuditDevice | null {
  const directTerminal = String(row.TerminalID || row.TerminalId || row.terminalId || '').trim();
  const directLabel = String(
    row.Perangkat || row.NamaPerangkat || row.Device || row.device || row.DeviceName || '',
  ).trim();
  const rawInfo = row.DeviceInfo || row.deviceInfo;

  let infoObj: Record<string, unknown> | null = null;
  if (rawInfo && typeof rawInfo === 'object' && !Array.isArray(rawInfo)) {
    infoObj = rawInfo as Record<string, unknown>;
  } else if (typeof rawInfo === 'string' && rawInfo.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawInfo);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        infoObj = parsed as Record<string, unknown>;
      }
    } catch {
      // Ignore invalid JSON
    }
  }

  if (infoObj) {
    const tid = String(infoObj.terminalId || infoObj.TerminalID || directTerminal || '').trim();
    const parts = [infoObj.deviceType, infoObj.os, infoObj.browser]
      .map((p) => String(p || '').trim())
      .filter(Boolean);
    const label =
      String(infoObj.summary || '').trim() ||
      parts.join(' · ') ||
      directLabel;
    const displayMode = String(infoObj.displayMode || '').trim() || undefined;
    const rawType = String(infoObj.deviceType || '').trim();
    const deviceType =
      rawType === 'Desktop' || rawType === 'Mobile' || rawType === 'Tablet'
        ? rawType
        : inferDeviceCategory(label);
    if (label || tid) {
      return {
        label: label || tid,
        terminalId: tid,
        displayMode,
        deviceType,
      };
    }
  }

  if (directLabel || directTerminal) {
    const tidMatch = directLabel.match(/\b(TRM-[A-Z0-9]{6,16})\b/);
    return {
      label: directLabel || directTerminal,
      terminalId: directTerminal || (tidMatch ? tidMatch[1] : ''),
      deviceType: inferDeviceCategory(directLabel),
    };
  }

  if (typeof rawInfo === 'string' && rawInfo.trim()) {
    const trimmed = rawInfo.trim();
    const tidMatch = trimmed.match(/\b(TRM-[A-Z0-9]{6,16})\b/);
    return {
      label: trimmed,
      terminalId: tidMatch ? tidMatch[1] : '',
      deviceType: inferDeviceCategory(trimmed),
    };
  }

  // Fallback: inspect Detail / Keterangan for embedded tags like [Perangkat: ...] or TRM-XXXX
  const detailText = String(row.Detail || row.Keterangan || '');
  if (!detailText) return null;

  const bracketMatch = detailText.match(/\[(?:Perangkat|Device)\s*:\s*([^\]]+)\]/i);
  if (bracketMatch?.[1]) {
    const inside = bracketMatch[1].trim();
    const tidMatch = inside.match(/\b(TRM-[A-Z0-9]{6,16})\b/);
    return {
      label: inside,
      terminalId: tidMatch ? tidMatch[1] : '',
      deviceType: inferDeviceCategory(inside),
    };
  }

  const inlineTid = detailText.match(/\b(TRM-[A-Z0-9]{6,16})\b/);
  if (inlineTid?.[1]) {
    return {
      label: inlineTid[1],
      terminalId: inlineTid[1],
      deviceType: inferDeviceCategory(detailText),
    };
  }

  return null;
}

export function extractIpFromAuditRow(row: Record<string, unknown>): string {
  const directCandidates = [
    row.AlamatIP,
    row.alamatIp,
    row.SessionIP,
    row.IpAddress,
    row.ipAddress,
    row.IP,
    row.ip,
  ];
  for (const candidate of directCandidates) {
    const normalized = normalizeIpAddress(candidate);
    if (normalized) return normalized;
  }

  const rawInfo = row.DeviceInfo || row.deviceInfo;
  let infoObj: Record<string, unknown> | null = null;
  if (rawInfo && typeof rawInfo === 'object' && !Array.isArray(rawInfo)) {
    infoObj = rawInfo as Record<string, unknown>;
  } else if (typeof rawInfo === 'string' && rawInfo.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawInfo);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        infoObj = parsed as Record<string, unknown>;
      }
    } catch {
      // Ignore invalid JSON
    }
  }
  if (infoObj) {
    const infoIp = normalizeIpAddress(
      infoObj.ipAddress || infoObj.AlamatIP || infoObj.ip || infoObj.IP,
    );
    if (infoIp) return infoIp;
  }

  const detailText = String(row.Detail || row.Keterangan || '');
  if (!detailText) return '';
  const tagMatch = detailText.match(/\[IP\s*:\s*([^\]]+)\]/i);
  if (tagMatch?.[1]) {
    const fromTag = normalizeIpAddress(tagMatch[1]);
    if (fromTag) return fromTag;
  }
  return '';
}

export function extractAuditRowDateKey(row: Record<string, unknown>): string {
  const raw = row.Timestamp ?? row.Waktu ?? row.Tanggal ?? row.CreatedAt ?? '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(raw ?? '').trim();
  if (!text) return '';

  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const dmyMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    // Assume Indonesian DD/MM/YYYY unless second segment > 12
    const day = p2 > 12 && p1 <= 12 ? p2 : p1;
    const month = p2 > 12 && p1 <= 12 ? p1 : p2;
    return `${dmyMatch[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return '';
}

export function collectUniqueAuditDevices(rows: Array<Record<string, unknown>>): string[] {
  const set = new Set<string>();
  for (const row of rows) {
    const device = extractDeviceFromAuditRow(row);
    if (device?.label) set.add(device.label);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
}

export function matchesAuditDeviceFilter(
  row: Record<string, unknown>,
  deviceFilter: string,
): boolean {
  if (!deviceFilter) return true;
  const device = extractDeviceFromAuditRow(row);
  if (deviceFilter === 'NONE') return !device;
  if (deviceFilter.startsWith('TYPE:')) {
    const targetType = deviceFilter.slice(5);
    return device?.deviceType === targetType;
  }
  if (!device) return false;
  return device.label === deviceFilter || device.terminalId === deviceFilter;
}

export function filterAuditRows(
  rows: Array<Record<string, unknown>>,
  filters: {
    search?: string;
    user?: string;
    action?: string;
    device?: string;
    dateFrom?: string;
    dateTo?: string;
  },
): Array<Record<string, unknown>> {
  const q = String(filters.search || '').trim().toLowerCase();
  const userFilter = String(filters.user || '');
  const actionFilter = String(filters.action || '');
  const deviceFilter = String(filters.device || '');
  const dateFrom = String(filters.dateFrom || '').trim();
  const dateTo = String(filters.dateTo || '').trim();

  return rows.filter((row) => {
    if (userFilter) {
      const u = String(row.Username || row.User || row.Email || '');
      if (u !== userFilter) return false;
    }
    if (actionFilter) {
      const a = String(row.Aksi || row.Action || '');
      if (a !== actionFilter) return false;
    }
    if (deviceFilter && !matchesAuditDeviceFilter(row, deviceFilter)) {
      return false;
    }
    if (dateFrom || dateTo) {
      const dateKey = extractAuditRowDateKey(row);
      if (!dateKey) return false;
      if (dateFrom && dateKey < dateFrom) return false;
      if (dateTo && dateKey > dateTo) return false;
    }
    if (!q) return true;
    return JSON.stringify(row).toLowerCase().includes(q);
  });
}
