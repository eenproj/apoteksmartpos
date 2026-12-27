import {describe, expect, it} from 'vitest';
import {
  classifySilentIframeLoadError,
  getPostLoadGraceMs,
  isConstrainedNetwork,
  isNetworkErrorCode,
  shouldAutoRetryPostLoad,
} from '../src/services/gatewayDiagnostics';

describe('gatewayDiagnostics', () => {
  it('detects constrained network conditions accurately', () => {
    expect(isConstrainedNetwork({effectiveType: '2g'})).toBe(true);
    expect(isConstrainedNetwork({effectiveType: 'slow-2g'})).toBe(true);
    expect(isConstrainedNetwork({effectiveType: '3g'})).toBe(true);
    expect(isConstrainedNetwork({effectiveType: '4g', rtt: 600})).toBe(true);
    expect(isConstrainedNetwork({effectiveType: '4g', downlink: 0.4})).toBe(true);
    expect(isConstrainedNetwork({effectiveType: '4g', saveData: true})).toBe(true);
    expect(isConstrainedNetwork({effectiveType: '4g', rtt: 80, downlink: 10})).toBe(false);
    expect(isConstrainedNetwork(null)).toBe(false);
  });

  it('extends grace period on slow networks and retries only idempotent auth methods', () => {
    expect(getPostLoadGraceMs('pwaLoginV12', {effectiveType: '2g'})).toBe(24000);
    expect(getPostLoadGraceMs('pwaLoginV12', {effectiveType: '4g', rtt: 50})).toBe(14000);
    expect(shouldAutoRetryPostLoad('pwaLoginV12')).toBe(true);
    expect(shouldAutoRetryPostLoad('pwaRefreshV12')).toBe(true);
    expect(shouldAutoRetryPostLoad('saveSale')).toBe(false);
  });

  it('classifies offline, unreachable, slow, and embedded errors without blaming origin config', () => {
    const offline = classifySilentIframeLoadError({
      origin: 'https://eenproj.github.io',
      isEmbedded: false,
      isOnline: false,
      endpointReachable: false,
      isSlowConnection: true,
      method: 'pwaLoginV12',
    });
    expect(offline.code).toBe('NETWORK_OFFLINE');
    expect(offline.isOriginIssue).toBe(false);
    expect(offline.message).not.toMatch(/configurePwaGatewayOrigins/i);
    expect(isNetworkErrorCode(offline.code)).toBe(true);

    const unreachable = classifySilentIframeLoadError({
      origin: 'https://eenproj.github.io',
      isEmbedded: false,
      isOnline: true,
      endpointReachable: false,
      isSlowConnection: false,
      method: 'pwaLoginV12',
    });
    expect(unreachable.code).toBe('NETWORK_UNREACHABLE');
    expect(unreachable.isOriginIssue).toBe(false);
    expect(unreachable.message).not.toMatch(/configurePwaGatewayOrigins/i);

    const slow = classifySilentIframeLoadError({
      origin: 'https://eenproj.github.io',
      isEmbedded: false,
      isOnline: true,
      endpointReachable: true,
      isSlowConnection: true,
      method: 'pwaLoginV12',
    });
    expect(slow.code).toBe('NETWORK_SLOW_NO_RESPONSE');
    expect(slow.isOriginIssue).toBe(false);
    expect(isNetworkErrorCode(slow.code)).toBe(true);

    const embedded = classifySilentIframeLoadError({
      origin: 'https://eenproj.github.io',
      isEmbedded: true,
      isOnline: true,
      endpointReachable: true,
      isSlowConnection: false,
    });
    expect(embedded.code).toBe('GATEWAY_EMBEDDED_BLOCKED');
    expect(embedded.isOriginIssue).toBe(false);

    const originIssue = classifySilentIframeLoadError({
      origin: 'https://eenproj.github.io',
      isEmbedded: false,
      isOnline: true,
      endpointReachable: true,
      isSlowConnection: false,
    });
    expect(originIssue.code).toBe('GATEWAY_NO_MESSAGE');
    expect(originIssue.isOriginIssue).toBe(true);
    expect(isNetworkErrorCode(originIssue.code)).toBe(false);
  });
});
