import React, { useState, useEffect, useRef, useMemo, Suspense, lazy } from 'react';
import { generateId } from '../utils/idGenerator';
import {
  Terminal,
  Search,
  Trash2,
  Download,
  Copy,
  Pause,
  Play,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  AlertOctagon,
  Info,
  Bug,
  Filter,
  ArrowDown,
  Sparkles,
  Zap,
  RotateCw,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
  Flame,
  Code,
  ExternalLink,
  HardDrive,
  ShieldCheck,
  ShieldAlert,
  Check,
  PlayCircle,
  Eye,
  HelpCircle,
  FolderLock,
  Layers,
  Activity,
  FileText,
  Folder,
  TrendingUp,
  Gauge,
  Film,
} from 'lucide-react';
import { ConsoleLogEntry, ConsoleLogLevel, ConsoleLogCategory, SyncIncident, SambaConfig } from '../types';
import { logger, LOG_LEVEL_RANKS } from '../utils/loggerService';
import type { ScannerProgressLogItem } from './console/ConsoleScanVisualizers';
import { ConsoleScannerLogsTab } from './console/ConsoleScannerLogsTab';
import { ConsoleFfmpegMonitorTab } from './console/ConsoleFfmpegMonitorTab';
import { ConsoleSystemLogStream } from './console/ConsoleSystemLogStream';
export type { ScannerProgressLogItem };

const D3SambaTreeVisualizer = lazy(() =>
  import('./console/ConsoleScanVisualizers').then((m) => ({ default: m.D3SambaTreeVisualizer }))
);
const ScanErrorsChart = lazy(() =>
  import('./console/ConsoleScanVisualizers').then((m) => ({ default: m.ScanErrorsChart }))
);
const ScanDiscoveryRatioChart = lazy(() =>
  import('./console/ConsoleScanVisualizers').then((m) => ({ default: m.ScanDiscoveryRatioChart }))
);

// Helpers for classifying and highlighting FFmpeg transcode logs
export const isFfmpegErrorLine = (text: string): boolean => {
  if (!text) return false;
  const lower = text.toLowerCase();
  const errorPatterns = [
    'error',
    'failed',
    'invalid data found',
    'non-monotonic dts',
    'non-monotonous',
    'hwaccel_init_failed',
    'conversion failed',
    'broken pipe',
    'sigterm',
    'exited with code',
    'decoder',
    'cannot find',
    'unsupported',
    'fatal',
    'corrupt',
    'stalled',
    'buffer full',
    'transcode failed',
    'interruption',
  ];
  return errorPatterns.some((pattern) => lower.includes(pattern));
};

export const isFfmpegWarnLine = (text: string): boolean => {
  if (!text) return false;
  const lower = text.toLowerCase();
  const warnPatterns = [
    'warn',
    'warning',
    'dropped',
    'frame dropped',
    'retry',
    'recovering',
    'past duration',
    'missing keyframe',
    'restarting ffmpeg',
  ];
  return warnPatterns.some((pattern) => lower.includes(pattern));
};

export const isFfmpegLog = (entry: ConsoleLogEntry | string): boolean => {
  const text = typeof entry === 'string'
    ? entry
    : `${entry.category} ${entry.message} ${JSON.stringify(entry.details || '')}`;
  const lower = text.toLowerCase();
  return (
    lower.includes('ffmpeg') ||
    lower.includes('transcode') ||
    lower.includes('hls') ||
    lower.includes('ffprobe') ||
    lower.includes('libx264') ||
    lower.includes('videotoolbox') ||
    lower.includes('nvenc') ||
    lower.includes('vaapi') ||
    lower.includes('mpegts') ||
    (typeof entry !== 'string' && entry.category === 'Transcode')
  );
};
import {
  resolveSambaPathToLocalMount,
  PathAnalysisRecord,
  getPathAnalysisHistory,
  subscribePathAnalysis,
  clearPathAnalysisHistory,
  verifyPath,
} from '../utils/tauriBridge';
import {
  ScanDiscoveredPathRecord,
  getScanDebugHistory,
  subscribeScanDebug,
  clearScanDebugHistory,
} from '../utils/scanPathDebugger';
import { PathInspectorView } from './PathInspectorView';
import { PathIntegrityDiagnosticPanel } from './PathIntegrityDiagnosticPanel';
import { ErrorBoundary } from './ErrorBoundary';
const PathDiagnosticsHubModal = lazy(() =>
  import('./PathDiagnosticsHubModal').then((m) => ({ default: m.PathDiagnosticsHubModal }))
);
import { ScanPerformanceDashboard } from './ScanPerformanceDashboard';
import { PermissionHelpModal } from './PermissionHelpModal';
import { permissionsManager } from '../utils/permissionsManager';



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

  const [diagnosticPath, setDiagnosticPath] = useState(actualUserPath);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticResult, setDiagnosticResult] = useState<any>(null);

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
  const [activeDiagnosticTab, setActiveDiagnosticTab] = useState<
    'performance' | 'scanner-logs' | 'ffmpeg-transcode' | 'tree' | 'analysis' | 'scan-debug' | 'folder-inspector' | 'info' | 'scan-errors-chart' | 'discovery-ratio' | 'integrity-check'
  >('scanner-logs');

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
  const treeData = useMemo(() => {
    const root: any = { name: 'Samba Root', isDir: true, children: [] };
    const sampleItems = scannerLogs.slice(0, 80);

    sampleItems.forEach((item) => {
      const parts = item.sanitizedPath.split('/').filter(Boolean);
      let curr = root;
      parts.forEach((p, idx) => {
        let child = curr.children?.find((c: any) => c.name === p);
        if (!child) {
          child = {
            name: p,
            isDir: idx < parts.length - 1 || item.isDir,
            error: item.systemErrorCode,
            children: [],
          };
          if (!curr.children) curr.children = [];
          curr.children.push(child);
        }
        curr = child;
      });
    });

    return root;
  }, [scannerLogs]);

  // Run Path Diagnostic
  const handleRunDiagnostic = async () => {
    setDiagnosticLoading(true);
    try {
      const res = await verifyPath(diagnosticPath);
      setDiagnosticResult(res);
    } catch (e: any) {
      setDiagnosticResult({ exists: false, error: e?.message || String(e) });
    } finally {
      setDiagnosticLoading(false);
    }
  };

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
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('scanner-logs')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'scanner-logs'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Real-Time Scanner Logs</span>
          <span className="px-1.5 py-0.2 rounded-full bg-slate-950/60 text-[10px] font-mono">
            {totalScannedCounter > 0 ? totalScannedCounter : scannerLogs.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('ffmpeg-transcode')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'ffmpeg-transcode'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/25 ring-1 ring-rose-400/50'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Film className={`w-3.5 h-3.5 ${totalFfmpegErrorsCount > 0 ? 'text-rose-300 animate-pulse' : 'text-rose-400'}`} />
          <span>FFmpeg Transcode Session</span>
          {totalFfmpegErrorsCount > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-950 text-rose-200 border border-rose-500 font-bold text-[10px] font-mono animate-pulse">
              {totalFfmpegErrorsCount} ERR
            </span>
          ) : (
            <span className="px-1.5 py-0.2 rounded-full bg-slate-950/60 text-[10px] font-mono text-slate-400">
              {ffmpegLogs.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('performance')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'performance'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-amber-400" />
          <span>Scan Performance</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('tree')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'tree'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-emerald-400" />
          <span>D3 Tree Visualizer</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('analysis')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'analysis'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          <span>Path Analysis ({pathAnalysisRecords.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('scan-debug')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'scan-debug'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Bug className="w-3.5 h-3.5 text-purple-400" />
          <span>Scan Debug History ({scanDebugRecords.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('scan-errors-chart')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'scan-errors-chart'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Activity className="w-3.5 h-3.5 text-rose-400" />
          <span>Scan Errors Chart</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('discovery-ratio')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'discovery-ratio'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          <span>Files vs Media Ratio</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('folder-inspector')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'folder-inspector'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Eye className="w-3.5 h-3.5 text-pink-400" />
          <span>Folder Inspector</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('info')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'info'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Info className="w-3.5 h-3.5 text-blue-400" />
          <span>System Environment</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDiagnosticTab('integrity-check')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
            activeDiagnosticTab === 'integrity-check'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Integrity Check</span>
        </button>
      </div>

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

      {/* TAB CONTENT 3: D3 TREE VISUALIZER */}
      {activeDiagnosticTab === 'tree' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h4 className="text-sm font-bold text-white">Hierarchical Directory Tree</h4>
              <p className="text-xs text-slate-400">Interactive D3 node layout of traversed Samba structure</p>
            </div>
          </div>
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading tree visualizer...</div>}>
            <D3SambaTreeVisualizer data={treeData} scannedCount={totalScannedCounter} isActive={!isScannerPaused} />
          </Suspense>
        </div>
      )}

      {/* TAB CONTENT 4: PATH ANALYSIS */}
      {activeDiagnosticTab === 'analysis' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h4 className="text-sm font-bold text-white">Path Resolution &amp; Traversability Records</h4>
              <p className="text-xs text-slate-400">Bridge audit history of UNC, POSIX, and local mount mappings</p>
            </div>
            <button
              type="button"
              onClick={() => clearPathAnalysisHistory()}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs rounded-xl transition"
            >
              Clear Analysis
            </button>
          </div>

          <div className="space-y-2">
            {pathAnalysisRecords.length === 0 ? (
              <div className="p-8 text-center text-slate-500 font-mono text-xs">No analysis records yet.</div>
            ) : (
              pathAnalysisRecords.map((rec) => (
                <div key={rec.id} className="p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-indigo-400">{rec.rawInput}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded ${rec.exists ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'}`}>
                      {rec.exists ? 'EXISTS' : 'NOT FOUND'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2">
                    <span>Resolved:</span>
                    <code className="text-slate-200">{rec.resolvedPath}</code>
                  </div>
                  {(rec.errorCode || rec.message) && (
                    <p className="text-rose-400 text-[10px]">{rec.errorCode ? `[${rec.errorCode}] ` : ''}{rec.message}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT 5: SCAN DEBUG HISTORY */}
      {activeDiagnosticTab === 'scan-debug' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h4 className="text-sm font-bold text-white">Discovered Paths Audit Log</h4>
              <p className="text-xs text-slate-400">Low-level record stream captured during fast and deep walks</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScanDebugSourceFilter('all')}
                className={`px-2.5 py-1 rounded text-xs ${scanDebugSourceFilter === 'all' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setScanDebugSourceFilter('performFastScan')}
                className={`px-2.5 py-1 rounded text-xs ${scanDebugSourceFilter === 'performFastScan' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}
              >
                Fast Scan
              </button>
              <button
                type="button"
                onClick={() => clearScanDebugHistory()}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs rounded transition"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="max-h-[350px] overflow-y-auto space-y-1.5">
            {scanDebugRecords.length === 0 ? (
              <div className="p-8 text-center text-slate-500 font-mono text-xs">No scan debug records.</div>
            ) : (
              scanDebugRecords
                .filter((r) => scanDebugSourceFilter === 'all' || r.source === scanDebugSourceFilter)
                .map((r) => (
                  <div key={r.id} className="p-2 bg-slate-950 rounded-lg border border-slate-800/80 font-mono text-[11px] flex items-center justify-between text-slate-300">
                    <span className="truncate max-w-xl">{r.sanitizedRelativePath || r.rawPath}</span>
                    <span className="text-[10px] text-slate-500">{new Date(r.timestamp).toLocaleTimeString()}</span>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT 5.5: SCAN ERRORS CHART */}
      {activeDiagnosticTab === 'scan-errors-chart' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading scan errors chart...</div>}>
          <ScanErrorsChart scannerLogs={scannerLogs} />
        </Suspense>
      )}

      {/* TAB CONTENT 5.6: FILES SCANNED VS NEW MEDIA DISCOVERED RATIO CHART */}
      {activeDiagnosticTab === 'discovery-ratio' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading discovery ratio chart...</div>}>
          <ScanDiscoveryRatioChart onTriggerSync={onTriggerSync} sambaConfig={sambaConfig} />
        </Suspense>
      )}

      {/* TAB CONTENT 6: FOLDER INSPECTOR */}
      {activeDiagnosticTab === 'folder-inspector' && (
        <PathInspectorView records={scanDebugRecords} onTriggerSync={onTriggerSync} />
      )}

      {/* TAB CONTENT 6.5: PATH INTEGRITY DIAGNOSTIC */}
      {activeDiagnosticTab === 'integrity-check' && (
        <PathIntegrityDiagnosticPanel />
      )}

      {/* TAB CONTENT 7: SYSTEM ENVIRONMENT */}
      {activeDiagnosticTab === 'info' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <h4 className="text-sm font-bold text-white">System &amp; Samba Environment Status</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
              <span className="text-slate-400 font-bold block">Current Samba Path Config:</span>
              <p className="text-cyan-300 break-all">{actualUserPath}</p>
              <span className="text-slate-500 text-[10px]">Server: {sambaConfig?.server || 'Not configured'}</span>
            </div>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
              <span className="text-slate-400 font-bold block">macOS Full Disk Access (TCC):</span>
              <p className="text-emerald-400">Protection active. Requires FDA in System Settings.</p>
              <button
                type="button"
                onClick={() => setIsHelpModalOpen(true)}
                className="text-indigo-400 hover:text-indigo-300 underline text-[11px] cursor-pointer"
              >
                View Setup Guide
              </button>
            </div>
          </div>
        </div>
      )}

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
