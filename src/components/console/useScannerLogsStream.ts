import { useEffect, useState } from 'react';
import { generateId } from '../../utils/idGenerator';
import type { ScannerProgressLogItem } from './ConsoleScanVisualizers';

interface ScannerProgressPayload {
  current_file?: string;
  currentFile?: string;
  path?: string;
  current_path?: string;
  currentPath?: string;
  scanned_count?: number;
  scannedCount?: number;
  is_dir?: boolean;
  isDir?: boolean;
}

interface TauriCarrier {
  __TAURI__?: unknown;
}

function parseLogTextForError(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('os error 13') || lower.includes('permission denied') || lower.includes('eacces')) {
    return 'os error 13 (Permission denied)';
  }
  if (lower.includes('os error 20') || lower.includes('not a directory')) {
    return 'os error 20 (Not a directory)';
  }
  if (lower.includes('os error 2') || lower.includes('no such file')) {
    return 'os error 2 (No such file or directory)';
  }
  const match = text.match(/os error \d+/i);
  return match ? match[0] : undefined;
}

export function useScannerLogsStream(isScannerPaused: boolean) {
  const [scannerLogs, setScannerLogs] = useState<ScannerProgressLogItem[]>([]);
  const [totalScannedCounter, setTotalScannedCounter] = useState(0);

  useEffect(() => {
    let isDisposed = false;
    let unlistenTauri: (() => void) | null = null;
    let fallbackItemNumber = 0;

    const handleProgressData = (payload: unknown) => {
      if (isDisposed || isScannerPaused || !payload || typeof payload !== 'object') return;
      const p = payload as ScannerProgressPayload;

      const rawFile = p.current_file || p.currentFile || p.path || '';
      const rawPath = p.current_path || p.currentPath || rawFile;
      const count = p.scanned_count || p.scannedCount || 0;
      const isDir = Boolean(p.is_dir || p.isDir);

      if (count > 0) {
        setTotalScannedCounter(count);
      }

      const cleanPath = rawFile.replace(/^\[Scanner\]\s*/i, '').trim();
      const lower = cleanPath.toLowerCase();
      const isBarrier =
        lower.includes('permission denied') ||
        lower.includes('access denied') ||
        lower.includes('os error');

      const errorCode = isBarrier ? parseLogTextForError(cleanPath) || 'os error 13' : undefined;

      const now = Date.now();
      fallbackItemNumber += 1;
      const newEntry: ScannerProgressLogItem = {
        id: generateId('scan-log'),
        timestamp: new Date(now).toLocaleTimeString(),
        createdAt: now,
        itemNumber: count || fallbackItemNumber,
        rawPath: rawPath || cleanPath,
        sanitizedPath: cleanPath,
        isDir,
        status: isBarrier ? 'permission_denied' : 'scanned',
        systemErrorCode: errorCode,
        details: isBarrier ? `Access barrier encountered at path: ${rawPath}` : undefined,
      };

      setScannerLogs((prev) => [newEntry, ...prev.slice(0, 999)]);
    };

    const carrier = typeof window !== 'undefined' ? (window as unknown as TauriCarrier) : null;
    if (carrier?.__TAURI__) {
      import('@tauri-apps/api/event')
        .then(({ listen }) => {
          listen<ScannerProgressPayload>('scan-progress', (event) => {
            if (event?.payload) {
              handleProgressData(event.payload);
            }
          })
            .then((unlisten) => {
              if (isDisposed) unlisten();
              else unlistenTauri = unlisten;
            })
            .catch((err) => {
              console.warn('[ConsoleTab] Failed to register Tauri scan-progress listener:', err);
            });
        })
        .catch((err) => {
          console.warn('[ConsoleTab] Failed to import Tauri event API:', err);
        });
    }

    const customListener = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      handleProgressData(detail);
    };
    window.addEventListener('samba-scan-progress', customListener);
    window.addEventListener('scan-progress-stream', customListener);

    return () => {
      isDisposed = true;
      if (unlistenTauri) unlistenTauri();
      window.removeEventListener('samba-scan-progress', customListener);
      window.removeEventListener('scan-progress-stream', customListener);
    };
  }, [isScannerPaused]);

  const clearScannerLogs = () => setScannerLogs([]);

  return {
    scannerLogs,
    totalScannedCounter,
    clearScannerLogs,
  };
}
