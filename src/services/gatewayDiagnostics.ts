export type GatewayFailureCode =
  | 'NETWORK_OFFLINE'
  | 'NETWORK_UNREACHABLE'
  | 'NETWORK_SLOW_NO_RESPONSE'
  | 'GATEWAY_EMBEDDED_BLOCKED'
  | 'GATEWAY_NO_MESSAGE';

export interface NetworkConnectionLike {
  effectiveType?: string;
  rtt?: number;
  downlink?: number;
  saveData?: boolean;
}

export function getNetworkConnection(): NetworkConnectionLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NetworkConnectionLike;
    mozConnection?: NetworkConnectionLike;
    webkitConnection?: NetworkConnectionLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

export function isConstrainedNetwork(connection?: NetworkConnectionLike | null): boolean {
  const conn = connection !== undefined ? connection : getNetworkConnection();
  if (!conn) return false;
  const eff = String(conn.effectiveType || '').toLowerCase();
  if (eff === 'slow-2g' || eff === '2g' || eff === '3g') return true;
  if (typeof conn.rtt === 'number' && conn.rtt >= 400) return true;
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink <= 0.8) return true;
  if (conn.saveData === true) return true;
  return false;
}

export function shouldAutoRetryPostLoad(method: string): boolean {
  // These gateway lifecycle methods use server-side requestId replay caching in GAS
  return method === 'pwaLoginV12' || method === 'pwaRefreshV12' || method === 'pwaLogoutV12';
}

export function getPostLoadGraceMs(
  method: string,
  connection?: NetworkConnectionLike | null,
): number {
  const slow = isConstrainedNetwork(connection);
  if (method === 'pwaLoginV12') {
    return slow ? 24000 : 14000;
  }
  return slow ? 22000 : 12000;
}

export interface SilentIframeClassificationInput {
  origin: string;
  isEmbedded: boolean;
  isOnline: boolean;
  endpointReachable: boolean;
  isSlowConnection: boolean;
  method?: string;
}

export interface SilentIframeClassification {
  code: GatewayFailureCode;
  message: string;
  isOriginIssue: boolean;
}

export function classifySilentIframeLoadError(
  input: SilentIframeClassificationInput,
): SilentIframeClassification {
  if (!input.isOnline) {
    return {
      code: 'NETWORK_OFFLINE',
      message: 'Koneksi internet terputus saat menghubungi server. Periksa jaringan Anda lalu coba lagi.',
      isOriginIssue: false,
    };
  }

  if (!input.endpointReachable) {
    return {
      code: 'NETWORK_UNREACHABLE',
      message:
        'Koneksi internet terlalu lemah atau tidak stabil sehingga permintaan ke server tidak dapat diselesaikan. Pindah ke jaringan yang lebih stabil lalu coba lagi.',
      isOriginIssue: false,
    };
  }

  if (input.isEmbedded) {
    return {
      code: 'GATEWAY_EMBEDDED_BLOCKED',
      message: `Aplikasi sedang dibuka di dalam iframe/preview sehingga balasan gateway (window.top.postMessage ke "${input.origin}") terblokir. Buka langsung di tab browser utama.`,
      isOriginIssue: false,
    };
  }

  if (input.isSlowConnection) {
    const label = input.method === 'pwaLoginV12' ? 'proses login' : 'permintaan';
    return {
      code: 'NETWORK_SLOW_NO_RESPONSE',
      message: `Koneksi lambat atau balasan server tertunda sehingga ${label} belum sempat diterima. Silakan coba lagi saat sinyal lebih stabil.`,
      isOriginIssue: false,
    };
  }

  return {
    code: 'GATEWAY_NO_MESSAGE',
    message: `Backend Apps Script merespons tanpa pesan gateway (kemungkinan origin "${input.origin}" belum didaftarkan / Forbidden atau Web App GAS belum di-deploy ke versi terbaru). Jika sebelumnya berjalan normal, periksa juga kestabilan koneksi internet lalu coba lagi.`,
    isOriginIssue: true,
  };
}

export function isNetworkErrorCode(code?: string): boolean {
  return (
    code === 'NETWORK_OFFLINE' ||
    code === 'NETWORK_UNREACHABLE' ||
    code === 'NETWORK_SLOW_NO_RESPONSE' ||
    code === 'NETWORK_TIMEOUT'
  );
}
