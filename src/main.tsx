import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

if (typeof window !== 'undefined') {
  const schedulePostLoad = () => {
    const run = () => {
      if ('serviceWorker' in navigator) {
        void import('virtual:pwa-register').then(({registerSW}) => {
          registerSW({immediate: false});
        });
      }
      void import('./services/webVitalsMonitor').then(({startWebVitalsMonitoring}) => {
        startWebVitalsMonitoring();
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
