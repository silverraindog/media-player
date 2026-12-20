import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { ErrorBoundary } from './components/ErrorBoundary';

// Only load VConsole lazily in dev mode when explicitly requested via ?vconsole=1 or localStorage flag.
// Gating behind import.meta.env.DEV prevents bundling the 280KB vconsole chunk into production builds.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const shouldLoadVConsole =
    window.location.search.includes('vconsole=1') ||
    (() => {
      try {
        return localStorage.getItem('sambavault_enable_vconsole') === 'true';
      } catch (err) {
        console.warn('[VConsole] Failed reading localStorage flag:', err);
        return false;
      }
    })();

  if (shouldLoadVConsole) {
    const loadVConsoleIdle = () => {
      import('vconsole')
        .then(({ default: VConsole }) => {
          new VConsole({ theme: 'dark' });
        })
        .catch((err) => {
          console.warn('[VConsole] Failed to initialize debug console:', err);
        });
    };
    if ('requestIdleCallback' in window) {
      (window as any).requestIdleCallback(loadVConsoleIdle, { timeout: 2000 });
    } else {
      setTimeout(loadVConsoleIdle, 1000);
    }
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary tabName="SambaVault Application">
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
}


