import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initClientMonitoring } from './lib/monitoring.ts';
import './index.css';

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400&family=Hanken+Grotesk:wght@300;400;500&family=Instrument+Sans:wght@400;500&display=swap';

initClientMonitoring();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

// Load Google Fonts after initial render so external CSS never blocks FCP/LCP.
// Keeps script-src CSP strict (no inline onload handlers).
window.requestAnimationFrame(() => {
  if (document.querySelector(`link[href="${GOOGLE_FONTS_HREF}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = GOOGLE_FONTS_HREF;
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
});
