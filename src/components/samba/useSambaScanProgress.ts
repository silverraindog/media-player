import { useEffect, useState } from 'react';
import type { SambaScanProgressInfo } from './SambaSyncProgressBanner';

export function useSambaScanProgress(
  isSyncing: boolean,
  isQuickSyncing: boolean,
  isImporting: boolean
): SambaScanProgressInfo | null {
  const [scanProgress, setScanProgress] = useState<SambaScanProgressInfo | null>(null);

  // Listen for progress events from Tauri IPC, custom DOM events, and live stream updates
  useEffect(() => {
    let isDisposed = false;
    let unlistenTauri: (() => void) | undefined;
    const scanStartTime = Date.now();

    const handleProgressPayload = (payload: any) => {
      if (isDisposed || !payload) return;
      const count =
        payload.items_count ??
        payload.scannedCount ??
        payload.scanned_count ??
        payload.total_discovered ??
        (payload.items ? payload.items.length : 0);
      const currentItem =
        payload.current_item ||
        payload.currentFile ||
        payload.current_file ||
        payload.currentPath ||
        payload.current_path ||
        '';

      const elapsedSec = Math.max(0.1, (Date.now() - scanStartTime) / 1000);
      const speed = count > 0 ? Math.round(count / elapsedSec) : 0;

      const percentage =
        typeof payload.percentage === 'number'
          ? payload.percentage
          : payload.currentStep !== undefined && payload.totalSteps
          ? (payload.currentStep / payload.totalSteps) * 100
          : count > 0
          ? Math.min(96, Math.round(Math.log10(count + 1) * 28))
          : 10;

      setScanProgress((prev) => ({
        percentage: Math.min(100, Math.max(prev?.percentage || 0, percentage)),
        currentItem: currentItem || prev?.currentItem || 'Indexing discovered media...',
        count: Math.max(prev?.count || 0, count || 0),
        speed: speed > 0 ? speed : prev?.speed,
        phase: payload.phase || (percentage >= 90 ? 'indexing' : 'discovering'),
        phaseDescription:
          payload.phaseDescription ||
          payload.message ||
          `Discovered ${count.toLocaleString()} media items on share`,
      }));
    };

    // 1. Tauri desktop app listener
    if (typeof window !== 'undefined' && (window as any).__TAURI__) {
      try {
        const { listen } = (window as any).__TAURI__.event;
        listen('scan-progress', (event: any) => {
          handleProgressPayload(event?.payload);
        })
          .then((unlisten: any) => {
            if (isDisposed) {
              if (typeof unlisten === 'function') unlisten();
            } else {
              unlistenTauri = unlisten;
            }
          })
          .catch((err: any) => {
            console.warn('[SambaExplorer] Tauri scan-progress listen registration failed:', err);
          });
      } catch (err) {
        console.warn('[SambaExplorer] Tauri event bridge unavailable for scan-progress:', err);
      }
    }

    // 2. Custom DOM event listeners for browser preview / server stream forwarding
    const customListener = (e: any) => {
      handleProgressPayload(e.detail);
    };
    window.addEventListener('samba-scan-progress', customListener);
    window.addEventListener('scan-progress-stream', customListener);

    return () => {
      isDisposed = true;
      if (typeof unlistenTauri === 'function') {
        unlistenTauri();
      }
      window.removeEventListener('samba-scan-progress', customListener);
      window.removeEventListener('scan-progress-stream', customListener);
    };
  }, [isSyncing, isQuickSyncing, isImporting]);

  // Smooth live progress interpolator when scanning or importing
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isSyncing || isQuickSyncing || isImporting) {
      setScanProgress((prev) =>
        prev || {
          percentage: 8,
          currentItem: 'Connecting to Samba share & initiating rapid traversal...',
          count: 0,
          speed: 120,
          phase: 'connecting',
          phaseDescription: 'Traversing root directory structure...',
        }
      );

      interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        setScanProgress((prev) => {
          if (!prev) return null;
          if (prev.percentage < 92) {
            const increment =
              prev.percentage < 30 ? 3.5 : prev.percentage < 60 ? 2 : prev.percentage < 85 ? 0.8 : 0.3;
            return {
              ...prev,
              percentage: Math.min(94, prev.percentage + increment),
            };
          }
          return prev;
        });
      }, 350);
    } else {
      setScanProgress((prev) =>
        prev
          ? {
              ...prev,
              percentage: 100,
              phase: 'completed',
              phaseDescription: `Synchronized ${prev.count.toLocaleString()} media items successfully!`,
            }
          : null
      );
      const timer = setTimeout(() => setScanProgress(null), 1800);
      return () => {
        if (interval) clearInterval(interval);
        clearTimeout(timer);
      };
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isSyncing, isQuickSyncing, isImporting]);

  return scanProgress;
}
