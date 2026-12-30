import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

import {bootstrapWebVitalsOptimizer} from './services/webVitalsOptimizer';

bootstrapWebVitalsOptimizer();

createRoot(document.getElementById('root')!).render(<App />);

if (typeof window !== 'undefined') {
  const schedulePostLoad = () => {
    const run = () => {
      if ('serviceWorker' in navigator) {
        void import('virtual:pwa-register').then(({registerSW}) => {
          registerSW({immediate: false});
        });
      }
      void Promise.all([
        import('./services/webVitalsMonitor'),
        import('./services/webVitalsOptimizer'),
      ]).then(([{startWebVitalsMonitoring, subscribeWebVitals}, {runAutoOptimizationForMetrics}]) => {
        startWebVitalsMonitoring();
        subscribeWebVitals((snap) => {
          void runAutoOptimizationForMetrics(snap.latest, {trigger: 'auto'});
        });
      });
    };
    const idleWin = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
    };
    if (typeof idleWin.requestIdleCallback === 'function') {
      idleWin.requestIdleCallback(run, {timeout: 2500});
    } else {
      window.setTimeout(run, 1500);
    }
  };
  if (document.readyState === 'complete') {
    schedulePostLoad();
  } else {
    window.addEventListener('load', schedulePostLoad, {once: true});
  }
}
