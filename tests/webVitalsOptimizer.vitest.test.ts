import {beforeEach, describe, expect, it} from 'vitest';
import {
  __resetWebVitalsOptimizerForTest,
  getActiveOptimizationBadges,
  getWebVitalDiagnostic,
  getWebVitalsOptimizerSnapshot,
  hasMetricBeenOptimized,
  resetWebVitalOptimizations,
  runAutoOptimizationForMetrics,
  setAutoOptimizeEnabled,
} from '../src/services/webVitalsOptimizer';
import type {WebVitalMetricEntry, WebVitalName} from '../src/services/webVitalsMonitor';

function makeMetric(
  name: WebVitalName,
  rating: WebVitalMetricEntry['rating'],
  value: number,
): WebVitalMetricEntry {
  return {
    name,
    value,
    delta: value,
    rating,
    id: `test-${name}`,
    navigationType: 'navigate',
    timestamp: new Date().toISOString(),
    path: '/',
  };
}

describe('webVitalsOptimizer', () => {
  beforeEach(() => {
    __resetWebVitalsOptimizerForTest();
  });

  it('mengembalikan null untuk metrik berstatus good', () => {
    const metrics: WebVitalName[] = ['FCP', 'LCP', 'CLS', 'INP', 'TTFB'];
    for (const metric of metrics) {
      expect(getWebVitalDiagnostic(metric, 'good', 100)).toBeNull();
    }
  });

  it('mengembalikan rekomendasi diagnostik lengkap untuk metrik needs-improvement dan poor', () => {
    const expectedActions: Record<WebVitalName, string> = {
      FCP: 'refresh_cache',
      LCP: 'optimize_media',
      CLS: 'stabilize_layout',
      INP: 'enable_lite_mode',
      TTFB: 'prewarm_gas',
    };

    for (const metric of Object.keys(expectedActions) as WebVitalName[]) {
      const warnDiag = getWebVitalDiagnostic(metric, 'needs-improvement', 2200);
      expect(warnDiag).not.toBeNull();
      expect(warnDiag?.metric).toBe(metric);
      expect(warnDiag?.primaryAction.id).toBe(expectedActions[metric]);
      expect(warnDiag?.steps.length).toBeGreaterThanOrEqual(3);

      const poorDiag = getWebVitalDiagnostic(metric, 'poor', 4500);
      expect(poorDiag).not.toBeNull();
      expect(poorDiag?.rating).toBe('poor');
      expect(poorDiag?.primaryAction.id).toBe(expectedActions[metric]);
    }
  });

  it('menjalankan auto-optimasi untuk metrik bermasalah dan mencegah duplikasi pemicu otomatis', async () => {
    const latest = {
      INP: makeMetric('INP', 'poor', 640),
      CLS: makeMetric('CLS', 'needs-improvement', 0.18),
      LCP: makeMetric('LCP', 'poor', 4600),
      FCP: makeMetric('FCP', 'good', 900),
    };

    const firstRun = await runAutoOptimizationForMetrics(latest, {trigger: 'auto'});
    expect(firstRun.length).toBe(3);

    const snap = getWebVitalsOptimizerSnapshot();
    expect(snap.prefs.liteMotion).toBe(true);
    expect(snap.prefs.stabilizeLayout).toBe(true);
    expect(snap.prefs.lazyMedia).toBe(true);
    expect(snap.logs.length).toBe(3);
    expect(hasMetricBeenOptimized('INP')).toBe(true);
    expect(hasMetricBeenOptimized('CLS')).toBe(true);
    expect(hasMetricBeenOptimized('LCP')).toBe(true);

    const badges = getActiveOptimizationBadges().map((b) => b.id);
    expect(badges).toContain('enable_lite_mode');
    expect(badges).toContain('stabilize_layout');
    expect(badges).toContain('optimize_media');

    // Pemanggilan otomatis berulang tidak menduplikasi tindakan yang sudah ditangani
    const secondRun = await runAutoOptimizationForMetrics(latest, {trigger: 'auto'});
    expect(secondRun.length).toBe(0);
    expect(getWebVitalsOptimizerSnapshot().logs.length).toBe(3);
  });

  it('menghormati status autoOptimizeEnabled false kecuali dipaksa manual', async () => {
    setAutoOptimizeEnabled(false);
    const latest = {
      INP: makeMetric('INP', 'poor', 700),
    };

    const autoRes = await runAutoOptimizationForMetrics(latest, {trigger: 'auto'});
    expect(autoRes.length).toBe(0);
    expect(getWebVitalsOptimizerSnapshot().prefs.liteMotion).toBe(false);

    const manualRes = await runAutoOptimizationForMetrics(latest, {
      force: true,
      trigger: 'manual',
    });
    expect(manualRes.length).toBe(1);
    expect(getWebVitalsOptimizerSnapshot().prefs.liteMotion).toBe(true);
    expect(manualRes[0].entry.trigger).toBe('manual');
  });

  it('mereset flag optimasi runtime dan log sambil mempertahankan preferensi auto', async () => {
    setAutoOptimizeEnabled(false);
    await runAutoOptimizationForMetrics(
      {
        INP: makeMetric('INP', 'poor', 600),
        CLS: makeMetric('CLS', 'poor', 0.31),
      },
      {force: true, trigger: 'manual'},
    );

    expect(getActiveOptimizationBadges().length).toBe(2);
    resetWebVitalOptimizations();

    const snap = getWebVitalsOptimizerSnapshot();
    expect(snap.prefs.autoOptimizeEnabled).toBe(false);
    expect(snap.prefs.liteMotion).toBe(false);
    expect(snap.prefs.stabilizeLayout).toBe(false);
    expect(snap.logs.length).toBe(0);
    expect(getActiveOptimizationBadges().length).toBe(0);
  });
});
