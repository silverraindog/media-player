import React, { useState, useEffect, useRef, useMemo, Suspense, lazy } from 'react';
import { generateId } from '../utils/idGenerator';
import {
  Terminal,
  CheckCircle2,
  AlertOctagon,
  Zap,
  X,
  Code,
  ShieldAlert,
  Trash2,
  Film,
} from 'lucide-react';
import { ConsoleLogEntry, ConsoleLogLevel, ConsoleLogCategory, SyncIncident, SambaConfig } from '../types';
import { logger } from '../utils/loggerService';
import type { ScannerProgressLogItem } from './console/ConsoleScanVisualizers';
import { ConsoleScannerLogsTab } from './console/ConsoleScannerLogsTab';
import { ConsoleFfmpegMonitorTab } from './console/ConsoleFfmpegMonitorTab';
import { ConsoleSystemLogStream } from './console/ConsoleSystemLogStream';
import {
  ConsoleDiagnosticPanels,
  ConsoleDiagnosticTabBar,
  type ConsoleDiagnosticTabId,
  type ConsoleTreeNode,
} from './console/ConsoleDiagnosticPanels';
import { isFfmpegErrorLine, isFfmpegWarnLine, isFfmpegLog } from './console/consoleLogHelpers';
import {
  PathAnalysisRecord,
  getPathAnalysisHistory,
  subscribePathAnalysis,
  clearPathAnalysisHistory,
} from '../utils/tauriBridge';
import {
  ScanDiscoveredPathRecord,
  getScanDebugHistory,
  subscribeScanDebug,
  clearScanDebugHistory,
} from '../utils/scanPathDebugger';
import { ErrorBoundary } from './ErrorBoundary';
import { ScanPerformanceDashboard } from './ScanPerformanceDashboard';
import { PermissionHelpModal } from './PermissionHelpModal';

export type { ScannerProgressLogItem };
export { isFfmpegErrorLine, isFfmpegWarnLine, isFfmpegLog };

const PathDiagnosticsHubModal = lazy(() =>
  import('./PathDiagnosticsHubModal').then((m) => ({ default: m.PathDiagnosticsHubModal }))
);



interface ConsoleTabProps {
  onRetryFailedFiles?: (failedPaths: string[]) => Promise<void>;
  onTriggerSync?: () => Promise<void>;
  sambaConfig?: SambaConfig;
}

export const ConsoleTab: React.FC<ConsoleTabProps> = ({
  onRetryFailedFiles,
  onTriggerSync,
  sambaConfig,
}) => {
  const [logs, setLogs] = useState<ConsoleLogEntry[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<ConsoleLogLevel | 'all'>('all');
  const [selectedCategory, setSelectedCategory] = useState<ConsoleLogCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [debugEnabled, setDebugEnabled] = useState(logger.getDebugEnabled());

  // Incident Notification System
  const [activeIncident, setActiveIncident] = useState<SyncIncident | null>(() => logger.getActiveIncident());
  const [isRetrying, setIsRetrying] = useState(false);

  // Samba Traversability & Path Diagnostics States
  const [onlyShowAccessBarriers, setOnlyShowAccessBarriers] = useState(false);
  const [onlyShowFfmpegErrors, setOnlyShowFfmpegErrors] = useState(false);
  const [clearNotification, setClearNotification] = useState<{ message: string; timestamp: number } | null>(null);

  // Live FFmpeg Transcode Stream Stderr & Output State
  const [ffmpegLogs, setFfmpegLogs] = useState<string[]>([]);
  const [ffmpegErrorCount, setFfmpegErrorCount] = useState(0);
  const [ffmpegActiveSessions, setFfmpegActiveSessions] = useState(0);
  const [isFfmpegLoading, setIsFfmpegLoading] = useState(false);
  const [isFfmpegAutoRefresh, setIsFfmpegAutoRefresh] = useState(true);
  const [ffmpegSearchQuery, setFfmpegSearchQuery] = useState('');
  const [ffmpegViewMode, setFfmpegViewMode] = useState<'all' | 'errors' | 'warnings'>('all');

  // Transcode Queue State
  const [transcodeQueue, setTranscodeQueue] = useState<any[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);

  const fetchTranscodeQueue = async () => {
    try {
      setQueueLoading(true);
      const res = await fetch('/api/media/transcode/queue');
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.queue)) {
          setTranscodeQueue(data.queue);
          if (typeof data.activeCount === 'number') {
            setFfmpegActiveSessions(data.activeCount);
          }
        }
      }
    } catch (err) {
      console.warn('[ConsoleTab] Failed to fetch transcode queue:', err);
    } finally {
      setQueueLoading(false);
    }
  };

  const handlePrioritizeTask = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/media/transcode/queue/${encodeURIComponent(sessionId)}/prioritize`, {
        method: 'POST',
      });
      if (res.ok) {
        await fetchTranscodeQueue();
      }
    } catch (err) {
      console.warn('[ConsoleTab] Failed to prioritize transcode task:', err);
    }
  };

  const handleCancelTask = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/media/transcode/queue/${encodeURIComponent(sessionId)}/cancel`, {
        method: 'POST',
      });
      if (res.ok) {
        await fetchTranscodeQueue();
        await fetchFfmpegLogs();
      }
    } catch (err) {
      console.warn('[ConsoleTab] Failed to cancel transcode task:', err);
    }
  };

  const actualUserPath = (
    sambaConfig?.hostPath ||
    sambaConfig?.mountPath ||
    (sambaConfig?.server ? `//${sambaConfig.server}/${sambaConfig?.share || 'media'}` : '/Volumes/media')
  );

  // Path Analysis History
  const [pathAnalysisRecords, setPathAnalysisRecords] = useState<PathAnalysisRecord[]>(() => getPathAnalysisHistory());

  // Scan Debug Discovered Paths State
  const [scanDebugRecords, setScanDebugRecords] = useState<ScanDiscoveredPathRecord[]>(() => getScanDebugHistory());
  const [scanDebugSourceFilter, setScanDebugSourceFilter] = useState<'all' | 'performFastScan' | 'scanSambaVolume'>('all');

  // Real-Time Scanner Logs State (file-by-file monitor)
  const [scannerLogs, setScannerLogs] = useState<ScannerProgressLogItem[]>([]);
  const [scannerFilterQuery, setScannerFilterQuery] = useState('');
  const [isScannerPaused, setIsScannerPaused] = useState(false);
  const [totalScannedCounter, setTotalScannedCounter] = useState(0);

  // Modals
  const [isPathTesterOpen, setIsPathTesterOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [barrierErrorForModal, setBarrierErrorForModal] = useState<string | null>(null);

  // Diagnostic Tab Toggles
  const [activeDiagnosticTab, setActiveDiagnosticTab] = useState<ConsoleDiagnosticTabId>('scanner-logs');

  const logsEndRef = useRef<HTMLDivElement | null>(null);
  const scannerLogsEndRef = useRef<HTMLDivElement | null>(null);
  const ffmpegLogsEndRef = useRef<HTMLDivElement | null>(null);

  // Fetch backend FFmpeg stream stderr lines and transcode queue
  const fetchFfmpegLogs = async (silent = false) => {
    try {
      if (!silent) setIsFfmpegLoading(true);
      const res = await fetch('/api/media/stream/logs?limit=300');
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.lines)) {
          setFfmpegLogs((prev) => {
            if (
              prev.length === data.lines.length &&
              prev[prev.length - 1] === data.lines[data.lines.length - 1]
            ) {
              return prev;
            }
            return data.lines;
          });
          if (typeof data.errorCount === 'number') {
            setFfmpegErrorCount(data.errorCount);
          }
          if (typeof data.activeSessionsCount === 'number') {
            setFfmpegActiveSessions(data.activeSessionsCount);
          }
        }
      }
      await fetchTranscodeQueue();
    } catch (err) {
      console.warn('[ConsoleTab] Transient FFmpeg log fetch error:', err);
    } finally {
      if (!silent) setIsFfmpegLoading(false);
    }
  };

  // Poll FFmpeg logs and queue periodically when viewing or active
  useEffect(() => {
    fetchFfmpegLogs(false);
    if (activeDiagnosticTab === 'ffmpeg-transcode' && isFfmpegAutoRefresh) {
      const interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        fetchFfmpegLogs(true);
      }, 3500);
      return () => clearInterval(interval);
    }
  }, [activeDiagnosticTab, isFfmpegAutoRefresh]);

  // Subscribe to Logger
  useEffect(() => {
    const unsubLogs = logger.subscribe((newLogs) => {
      if (!isPaused) {
        setLogs(newLogs);
      }
    });

    const unsubIncidents = logger.subscribeIncident((inc) => {
      setActiveIncident(inc);
    });

    const unsubAnalysis = subscribePathAnalysis((records) => {
      setPathAnalysisRecords(records);
    });

    const unsubScanDebug = subscribeScanDebug((records) => {
      setScanDebugRecords(records);
    });

    return () => {
      unsubLogs();
      unsubIncidents();
      unsubAnalysis();
      unsubScanDebug();
    };
  }, [isPaused]);

  // Real-Time Scanner Logs Listener (Listens to Tauri & custom progress events)
  useEffect(() => {
    let isDisposed = false;
    let unlistenTauri: (() => void) | null = null;
    let fallbackItemNumber = 0;

    const parseLogTextForError = (text: string) => {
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
    };

    const handleProgressData = (payload: any) => {
      if (isDisposed || isScannerPaused || !payload) return;

      const rawFile = payload.current_file || payload.currentFile || payload.path || '';
      const rawPath = payload.current_path || payload.currentPath || rawFile;
      const count = payload.scanned_count || payload.scannedCount || 0;
      const isDir = Boolean(payload.is_dir || payload.isDir);

      if (count > 0) {
        setTotalScannedCounter(count);
      }

      const cleanPath = rawFile.replace(/^\[Scanner\]\s*/i, '').trim();
      const isBarrier =
        cleanPath.toLowerCase().includes('permission denied') ||
        cleanPath.toLowerCase().includes('access denied') ||
        cleanPath.toLowerCase().includes('os error');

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

    // 1. Direct Tauri event listener if running in desktop app
    if (typeof window !== 'undefined' && (window as any).__TAURI__) {
      import('@tauri-apps/api/event')
        .then(({ listen }) => {
          listen('scan-progress', (event: any) => {
            if (event && event.payload) {
              handleProgressData(event.payload);
            }
          }).then((unlisten) => {
            if (isDisposed) {
              unlisten();
            } else {
              unlistenTauri = unlisten;
            }
          }).catch((err) => {
            console.warn('[ConsoleTab] Failed to register Tauri scan-progress listener:', err);
          });
        })
        .catch((err) => {
          console.warn('[ConsoleTab] Failed to import Tauri event API:', err);
        });
    }

    // 2. Custom DOM event listener for browser / bridge forwarding
    const customListener = (e: any) => {
      handleProgressData(e.detail);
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

  // Auto-scroll on logs
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  // Auto-scroll on scanner logs
  useEffect(() => {
    if (autoScroll && scannerLogsEndRef.current) {
      scannerLogsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [scannerLogs, autoScroll]);

  // Filter logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      // Explicit FFmpeg error logs filter
      if (onlyShowFfmpegErrors) {
        const isFfmpeg = isFfmpegLog(log);
        const isErr = log.level === 'error' || isFfmpegErrorLine(log.message);
        if (!isFfmpeg || !isErr) return false;
      }
      if (selectedLevel !== 'all' && log.level !== selectedLevel) return false;
      if (selectedCategory !== 'all' && log.category !== selectedCategory) return false;
      if (onlyShowAccessBarriers) {
        const isBarrier =
          log.level === 'error' ||
          log.message.toLowerCase().includes('permission denied') ||
          log.message.toLowerCase().includes('access denied') ||
          log.message.toLowerCase().includes('os error');
        if (!isBarrier) return false;
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          log.message.toLowerCase().includes(q) ||
          log.category.toLowerCase().includes(q) ||
          (log.details && JSON.stringify(log.details).toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [logs, selectedLevel, selectedCategory, searchQuery, onlyShowAccessBarriers, onlyShowFfmpegErrors]);

  // Total detected FFmpeg error count across system log stream and backend ring buffer
  const totalFfmpegErrorsCount = useMemo(() => {
    const errorCountInLogs = logs.filter(
      (l) => isFfmpegLog(l) && (l.level === 'error' || isFfmpegErrorLine(l.message))
    ).length;
    return Math.max(errorCountInLogs, ffmpegErrorCount);
  }, [logs, ffmpegErrorCount]);

  // Filter backend FFmpeg stderr / stream logs for dedicated tab
  const filteredFfmpegStreamLogs = useMemo(() => {
    return ffmpegLogs.filter((line) => {
      const isErr = isFfmpegErrorLine(line);
      const isWarn = isFfmpegWarnLine(line);
      if (ffmpegViewMode === 'errors' && !isErr) return false;
      if (ffmpegViewMode === 'warnings' && !isErr && !isWarn) return false;
      if (ffmpegSearchQuery) {
        const q = ffmpegSearchQuery.toLowerCase();
        return line.toLowerCase().includes(q);
      }
      return true;
    });
  }, [ffmpegLogs, ffmpegViewMode, ffmpegSearchQuery]);

  // Filter Scanner Logs
  const filteredScannerLogs = useMemo(() => {
    return scannerLogs.filter((entry) => {
      if (onlyShowAccessBarriers && entry.status !== 'permission_denied' && entry.status !== 'access_barrier') {
        return false;
      }
      if (scannerFilterQuery) {
        const q = scannerFilterQuery.toLowerCase();
        return (
          entry.sanitizedPath.toLowerCase().includes(q) ||
          entry.rawPath.toLowerCase().includes(q) ||
          (entry.systemErrorCode && entry.systemErrorCode.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [scannerLogs, onlyShowAccessBarriers, scannerFilterQuery]);

  // Access barrier count
  const accessBarrierCount = useMemo(() => {
    return scannerLogs.filter(
      (l) => l.status === 'permission_denied' || l.status === 'access_barrier' || Boolean(l.systemErrorCode)
    ).length;
  }, [scannerLogs]);

  // Tree data structure
  const treeData = useMemo<ConsoleTreeNode>(() => {
    const root: ConsoleTreeNode = { name: 'Samba Root', isDir: true, children: [] };
    const sampleItems = scannerLogs.slice(0, 80);

    sampleItems.forEach((item) => {
      const parts = item.sanitizedPath.split('/').filter(Boolean);
      let curr = root;
      parts.forEach((p, idx) => {
        let child = curr.children.find((c) => c.name === p);
        if (!child) {
          child = {
            name: p,
            isDir: idx < parts.length - 1 || item.isDir,
            error: item.systemErrorCode,
            children: [],
          };
          curr.children.push(child);
        }
        curr = child;
      });
    });

    return root;
  }, [scannerLogs]);

  const handleCopyLogs = () => {
    const text = filteredLogs
      .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] [${l.category}] ${l.message}`)
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportLogs = () => {
    const text = JSON.stringify(filteredLogs, null, 2);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sambavault-logs-${new Date().toISOString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Clear all console and transcode logs for troubleshooting failed sessions
  const handleClearLogs = async () => {
    logger.clearLogs();
    setLogs([]);
    setExpandedLogId(null);
    try {
      await fetch('/api/media/stream/logs/clear', { method: 'POST' });
      setFfmpegLogs([]);
      setFfmpegErrorCount(0);
    } catch (e) {
      console.warn('Failed to clear backend FFmpeg logs:', e);
    }
    setClearNotification({
      message: 'Console logs & FFmpeg transcode buffers cleared successfully. Clean slate ready for troubleshooting.',
      timestamp: Date.now(),
    });
    setTimeout(() => setClearNotification(null), 4000);
  };

  // Specifically clear backend FFmpeg transcode session logs
  const handleClearFfmpegLogsOnly = async () => {
    try {
      await fetch('/api/media/stream/logs/clear', { method: 'POST' });
      setFfmpegLogs([]);
      setFfmpegErrorCount(0);
    } catch (e) {
      console.warn('Failed to clear FFmpeg transcode logs:', e);
    }
    setClearNotification({
      message: 'FFmpeg transcode stream stderr logs reset successfully.',
      timestamp: Date.now(),
    });
    setTimeout(() => setClearNotification(null), 4000);
  };

  const handleClearScannerLogs = () => {
    setScannerLogs([]);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Banner Header */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-3.5">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Terminal className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">SambaVault Diagnostics &amp; Console</h3>
              <span className="px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-700/50 text-[10px] font-mono font-bold">
                Live Subsystem
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Real-time monitoring, Rust backend scanner events, TCC permission audits, and path sanitization
            </p>
          </div>
        </div>

        {/* Global Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* FFmpeg Error Logs Quick-Filter Toggle */}
          <button
            type="button"
            onClick={() => setOnlyShowFfmpegErrors(!onlyShowFfmpegErrors)}
            title="Filter and highlight FFmpeg error logs and transcode issues"
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm ${
              onlyShowFfmpegErrors
                ? 'bg-rose-950 text-rose-300 border border-rose-500 ring-2 ring-rose-500/30'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
            }`}
          >
            <Film className={`w-4 h-4 ${onlyShowFfmpegErrors ? 'text-rose-400 animate-pulse' : 'text-slate-400'}`} />
            <span>FFmpeg Errors</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                totalFfmpegErrorsCount > 0 ? 'bg-rose-600 text-white font-bold' : 'bg-slate-700 text-slate-400'
              }`}
            >
              {totalFfmpegErrorsCount}
            </span>
          </button>

          {/* Path Audit Barrier Filter Button */}
          <button
            type="button"
            onClick={() => setOnlyShowAccessBarriers(!onlyShowAccessBarriers)}
            title="Exclusively highlight paths where access was blocked by macOS TCC or permissions"
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm ${
              onlyShowAccessBarriers
                ? 'bg-rose-950 text-rose-300 border border-rose-600 ring-2 ring-rose-500/30'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
            }`}
          >
            <ShieldAlert className={`w-4 h-4 ${onlyShowAccessBarriers ? 'text-rose-400 animate-pulse' : 'text-slate-400'}`} />
            <span>Path Audit</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                accessBarrierCount > 0 ? 'bg-rose-600 text-white font-bold' : 'bg-slate-700 text-slate-400'
              }`}
            >
              {accessBarrierCount}
            </span>
          </button>

          {/* Path Tester Sandbox Modal Trigger */}
          <button
            type="button"
            onClick={() => setIsPathTesterOpen(true)}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Code className="w-3.5 h-3.5 text-indigo-400" />
            <span>Path Sandbox</span>
          </button>

          {/* Prominent Clear Logs Button for Troubleshooting Failed Transcode Sessions */}
          <button
            type="button"
            onClick={handleClearLogs}
            title="Clear all console logs and wipe FFmpeg transcode error ring buffer for troubleshooting failed sessions"
            className="px-3.5 py-2 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 hover:text-white border border-rose-700/80 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm active:scale-95"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>Clear Logs</span>
          </button>

          {/* Trigger Live Sync Button */}
          {onTriggerSync && (
            <button
              type="button"
              onClick={onTriggerSync}
              className="px-3.5 py-2 bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-lg cursor-pointer active:scale-95"
            >
              <Zap className="w-3.5 h-3.5 text-amber-300" />
              <span>Trigger Sync</span>
            </button>
          )}
        </div>
      </div>

      {/* Clear Notification Banner */}
      {clearNotification && (
        <div className="bg-emerald-950/90 border border-emerald-500/60 rounded-2xl p-4 flex items-center justify-between text-xs text-emerald-200 animate-in fade-in slide-in-from-top-1 shadow-lg backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{clearNotification.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setClearNotification(null)}
            className="text-emerald-400 hover:text-white p-1 cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sync Incident Notification Banner */}
      {activeIncident && (
        <div className="bg-rose-950/80 border border-rose-600/60 rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-rose-600 text-white">
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-rose-200 uppercase tracking-wider">
                  Sync Incident Detected
                </span>
                <span className="text-[10px] font-mono text-rose-300">
                  {new Date(activeIncident.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <p className="text-xs text-rose-100 font-medium">{activeIncident.errorMessage}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBarrierErrorForModal(activeIncident.errorMessage);
                setIsHelpModalOpen(true);
              }}
              className="px-3 py-1.5 bg-rose-900 hover:bg-rose-800 text-rose-100 border border-rose-700 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              FDA Instructions
            </button>
            <button
              type="button"
              onClick={() => logger.dismissIncident()}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Diagnostic Tab Navigation Buttons */}
      <ConsoleDiagnosticTabBar
        activeDiagnosticTab={activeDiagnosticTab}
        onSelectTab={setActiveDiagnosticTab}
        totalScannedCounter={totalScannedCounter}
        scannerLogsLength={scannerLogs.length}
        totalFfmpegErrorsCount={totalFfmpegErrorsCount}
        ffmpegLogsLength={ffmpegLogs.length}
        pathAnalysisCount={pathAnalysisRecords.length}
        scanDebugCount={scanDebugRecords.length}
      />

      {/* TAB CONTENT 1: REAL-TIME SCANNER LOGS */}
      {activeDiagnosticTab === 'scanner-logs' && (
        <ConsoleScannerLogsTab
          isScannerPaused={isScannerPaused}
          onTogglePause={() => setIsScannerPaused((prev) => !prev)}
          onClear={handleClearScannerLogs}
          scannerFilterQuery={scannerFilterQuery}
          onChangeFilterQuery={setScannerFilterQuery}
          totalScannedCounter={totalScannedCounter}
          accessBarrierCount={accessBarrierCount}
          filteredScannerLogs={filteredScannerLogs}
          onInspectBarrier={(msg) => {
            setBarrierErrorForModal(msg);
            setIsHelpModalOpen(true);
          }}
          scannerLogsEndRef={scannerLogsEndRef}
        />
      )}

      {/* TAB CONTENT 1.5: FFMPEG TRANSCODE SESSION & ERROR MONITOR */}
      {activeDiagnosticTab === 'ffmpeg-transcode' && (
        <ConsoleFfmpegMonitorTab
          ffmpegLogs={ffmpegLogs}
          filteredFfmpegStreamLogs={filteredFfmpegStreamLogs}
          totalFfmpegErrorsCount={totalFfmpegErrorsCount}
          ffmpegActiveSessions={ffmpegActiveSessions}
          isFfmpegLoading={isFfmpegLoading}
          isFfmpegAutoRefresh={isFfmpegAutoRefresh}
          onToggleAutoRefresh={() => setIsFfmpegAutoRefresh((prev) => !prev)}
          onRefreshLogs={() => fetchFfmpegLogs(false)}
          onClearFfmpegLogs={handleClearFfmpegLogsOnly}
          transcodeQueue={transcodeQueue}
          queueLoading={queueLoading}
          onRefreshQueue={fetchTranscodeQueue}
          onPrioritizeTask={handlePrioritizeTask}
          onCancelTask={handleCancelTask}
          ffmpegSearchQuery={ffmpegSearchQuery}
          onChangeSearchQuery={setFfmpegSearchQuery}
          ffmpegViewMode={ffmpegViewMode}
          onChangeViewMode={setFfmpegViewMode}
          isFfmpegErrorLine={isFfmpegErrorLine}
          isFfmpegWarnLine={isFfmpegWarnLine}
          ffmpegLogsEndRef={ffmpegLogsEndRef}
        />
      )}

      {/* TAB CONTENT 2: SCAN PERFORMANCE DASHBOARD */}
      {activeDiagnosticTab === 'performance' && (
        <ScanPerformanceDashboard onTriggerSync={onTriggerSync} />
      )}

      {/* SECONDARY DIAGNOSTIC TABS */}
      <ConsoleDiagnosticPanels
        activeDiagnosticTab={activeDiagnosticTab}
        treeData={treeData}
        totalScannedCounter={totalScannedCounter}
        isScannerPaused={isScannerPaused}
        pathAnalysisRecords={pathAnalysisRecords}
        onClearPathAnalysis={() => clearPathAnalysisHistory()}
        scanDebugRecords={scanDebugRecords}
        scanDebugSourceFilter={scanDebugSourceFilter}
        onChangeScanDebugSourceFilter={setScanDebugSourceFilter}
        onClearScanDebug={() => clearScanDebugHistory()}
        scannerLogs={scannerLogs}
        onTriggerSync={onTriggerSync}
        sambaConfig={sambaConfig}
        actualUserPath={actualUserPath}
        onOpenHelpModal={() => setIsHelpModalOpen(true)}
      />

      {/* General System Console Feed (Always accessible at bottom) */}
      <ConsoleSystemLogStream
        filteredLogs={filteredLogs}
        onlyShowFfmpegErrors={onlyShowFfmpegErrors}
        onToggleOnlyFfmpegErrors={() => setOnlyShowFfmpegErrors((prev) => !prev)}
        totalFfmpegErrorsCount={totalFfmpegErrorsCount}
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        selectedCategory={selectedCategory}
        onChangeCategory={setSelectedCategory}
        selectedLevel={selectedLevel}
        onChangeLevel={setSelectedLevel}
        copied={copied}
        onCopyLogs={handleCopyLogs}
        onExportLogs={handleExportLogs}
        onClearLogs={handleClearLogs}
        expandedLogId={expandedLogId}
        onToggleExpandLog={setExpandedLogId}
        isFfmpegLog={isFfmpegLog}
        isFfmpegErrorLine={isFfmpegErrorLine}
        isFfmpegWarnLine={isFfmpegWarnLine}
        logsEndRef={logsEndRef}
      />

      {/* Unified Path Diagnostics Modal */}
      {isPathTesterOpen && (
        <ErrorBoundary tabName="Path Diagnostics">
          <Suspense fallback={null}>
            <PathDiagnosticsHubModal
              isOpen={isPathTesterOpen}
              onClose={() => setIsPathTesterOpen(false)}
              initialTab="tester"
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Permission Help Modal */}
      <PermissionHelpModal
        isOpen={isHelpModalOpen}
        onClose={() => setIsHelpModalOpen(false)}
        diagnosticError={barrierErrorForModal}
      />
    </div>
  );
};

export default ConsoleTab;
