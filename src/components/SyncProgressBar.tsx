import React, { useRef, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FolderSearch,
  HardDrive,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  FileCode,
  Database,
  RefreshCw,
  X,
  Clock,
  Timer,
  Shield,
  ShieldCheck,
  Maximize2,
  Wifi,
} from 'lucide-react';
import { SyncProgressState } from '../types';
import { SyncHierarchyMiniMap } from './sync/SyncHierarchyMiniMap';
import { SyncAuditAndChunkSections } from './sync/SyncAuditAndChunkSections';
import { SyncBreakdownModal } from './sync/SyncBreakdownModal';

export type { SyncProgressState } from '../types';

export interface RecursiveAuditProgress {
  isAuditing: boolean;
  currentDepth: number;
  maxDepthLimit: number;
  beyond25Count: number;
  totalAudited: number;
  currentFolder?: string;
  status: 'scanning' | 'auditing_deep' | 'verified_clean' | 'barrier_alert';
}

export interface BatchStatItem {
  batchIndex: number;
  successCount: number;
  failedCount: number;
  totalCount: number;
  durationMs?: number;
  status?: 'completed' | 'processing' | 'pending' | 'failed';
  timestamp?: string;
}

export interface FailedFilePathItem {
  path: string;
  error: string;
  timestamp?: string;
  batchIndex?: number;
  permissionDenied?: boolean;
}

interface SyncProgressBarProps {
  progress: SyncProgressState;
  onCancel?: () => void;
  onDismiss?: () => void;
  onRetry?: () => void;
  onForceSkip?: () => void;
  isSafeScan?: boolean;
  onToggleSafeScan?: (enabled: boolean) => void;
  className?: string;
}

const PHASES_ORDER: Array<{ key: SyncProgressState['phase']; label: string; shortLabel: string }> = [
  { key: 'scanning', label: 'Traversal', shortLabel: 'Scan' },
  { key: 'classifying', label: 'Classify', shortLabel: 'Classify' },
  { key: 'enriching', label: 'Metadata', shortLabel: 'Enrich' },
  { key: 'verifying', label: 'Artwork', shortLabel: 'Verify' },
  { key: 'indexing', label: 'Vault Index', shortLabel: 'Index' },
  { key: 'completed', label: 'Complete', shortLabel: 'Done' },
];

const PHASE_DETAILS: Record<
  SyncProgressState['phase'],
  { label: string; icon: React.ReactNode; color: string; badgeBg: string; border: string }
> = {
  idle: {
    label: 'Ready',
    icon: <HardDrive className="w-3.5 h-3.5" />,
    color: 'text-slate-400',
    badgeBg: 'bg-slate-800/80',
    border: 'border-slate-700',
  },
  scanning: {
    label: 'Directory Traversal (Rust WalkDir)',
    icon: <FolderSearch className="w-3.5 h-3.5 text-blue-400" />,
    color: 'text-blue-400',
    badgeBg: 'bg-blue-950/70',
    border: 'border-blue-500/40',
  },
  classifying: {
    label: 'Regex Category Classification',
    icon: <Layers className="w-3.5 h-3.5 text-cyan-400" />,
    color: 'text-cyan-400',
    badgeBg: 'bg-cyan-950/70',
    border: 'border-cyan-500/40',
  },
  enriching: {
    label: 'Batch Metadata Enrichment',
    icon: <Sparkles className="w-3.5 h-3.5 text-amber-400" />,
    color: 'text-amber-400',
    badgeBg: 'bg-amber-950/70',
    border: 'border-amber-500/40',
  },
  verifying: {
    label: 'Batch Artwork Verification',
    icon: <FileCode className="w-3.5 h-3.5 text-indigo-400" />,
    color: 'text-indigo-400',
    badgeBg: 'bg-indigo-950/70',
    border: 'border-indigo-500/40',
  },
  indexing: {
    label: 'SQLite Vault Indexing',
    icon: <Database className="w-3.5 h-3.5 text-emerald-400" />,
    color: 'text-emerald-400',
    badgeBg: 'bg-emerald-950/70',
    border: 'border-emerald-500/40',
  },
  completed: {
    label: 'Synchronization Complete',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
    color: 'text-emerald-400',
    badgeBg: 'bg-emerald-950/70',
    border: 'border-emerald-500/40',
  },
  error: {
    label: 'Transient Network Error / Warning',
    icon: <AlertCircle className="w-3.5 h-3.5 text-rose-400" />,
    color: 'text-rose-400',
    badgeBg: 'bg-rose-950/70',
    border: 'border-rose-500/40',
  },
};

export const SyncProgressBar: React.FC<SyncProgressBarProps> = ({
  progress,
  onCancel,
  onDismiss,
  onRetry,
  onForceSkip,
  isSafeScan = false,
  onToggleSafeScan,
  className = '',
}) => {
  const lastBatchRef = useRef<{ index: number; time: number } | null>(null);
  const batchDurationsRef = useRef<number[]>([]);
  const [internalEtaSeconds, setInternalEtaSeconds] = useState<number | null>(null);
  const [avgBatchDurationMs, setAvgBatchDurationMs] = useState<number | null>(null);

  const [networkHealth, setNetworkHealth] = useState<{ latencyMs: number; status: 'good' | 'poor' | 'unknown' }>({
    latencyMs: 0,
    status: 'unknown',
  });

  const runNetworkHealthCheck = async () => {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const latencyMs = Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start));
      if (!res.ok) {
        setNetworkHealth({ latencyMs, status: 'poor' });
        return;
      }
      setNetworkHealth({
        latencyMs,
        status: latencyMs < 500 ? 'good' : 'poor',
      });
    } catch (err) {
      console.warn('[SyncProgressBar] Health check probe failed:', err);
      setNetworkHealth({ latencyMs: 0, status: 'unknown' });
    }
  };

  useEffect(() => {
    if (progress.isActive && progress.phase === 'scanning') {
      void runNetworkHealthCheck();
    }
  }, [progress.isActive, progress.phase]);

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'batches' | 'failed_paths'>('batches');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [failedSearchFilter, setFailedSearchFilter] = useState('');

  const totalBatchesCount = progress.totalBatches || Math.max(1, Math.ceil((progress.totalCount || 100) / (progress.chunkSize || 50)));
  const currentBatchIdx = progress.batchIndex || Math.max(1, Math.min(totalBatchesCount, Math.ceil(((progress.processedCount || 1) / (progress.totalCount || 1)) * totalBatchesCount)));

  const computedBatchStats = React.useMemo(() => {
    if (progress.batchStats && progress.batchStats.length > 0) {
      return progress.batchStats;
    }
    const stats: BatchStatItem[] = [];
    const chunkSize = progress.chunkSize || 50;
    for (let i = 1; i <= totalBatchesCount; i++) {
      const isPast = i < currentBatchIdx;
      const isCurrent = i === currentBatchIdx;
      const items = isPast ? chunkSize : isCurrent ? progress.processedCount % chunkSize || chunkSize : 0;
      const duration = isPast ? avgBatchDurationMs || 1200 : isCurrent ? 800 : 0;
      stats.push({
        batchIndex: i,
        totalCount: chunkSize,
        successCount: isPast ? items : isCurrent ? Math.max(0, items - (progress.failedFilePaths?.length || 0)) : 0,
        failedCount: isCurrent ? progress.failedFilePaths?.length || 0 : 0,
        durationMs: duration,
        status: isPast ? 'completed' : isCurrent ? 'processing' : 'pending',
        timestamp: new Date(Date.now() - (totalBatchesCount - i) * 1500).toLocaleTimeString(),
      });
    }
    return stats;
  }, [progress.batchStats, totalBatchesCount, currentBatchIdx, progress.processedCount, progress.chunkSize, progress.failedFilePaths, avgBatchDurationMs]);

  const computedFailedPaths = React.useMemo(() => {
    if (progress.failedFilePaths && progress.failedFilePaths.length > 0) {
      return progress.failedFilePaths;
    }
    if (progress.errorMessage) {
      return [
        {
          path: progress.currentPath || '/Volumes/media/Unreadable_Directory',
          error: progress.errorMessage || 'EACCES: Permission denied / Read-only SMB share lock',
          timestamp: new Date().toLocaleTimeString(),
          batchIndex: currentBatchIdx,
          permissionDenied: progress.errorMessage.toLowerCase().includes('permission') || progress.errorMessage.toLowerCase().includes('eacces'),
        },
      ];
    }
    return [];
  }, [progress.failedFilePaths, progress.errorMessage, progress.currentPath, currentBatchIdx]);

  const [showSpark, setShowSpark] = useState(false);
  const [sparkKey, setSparkKey] = useState(0);
  const prevBatchRef = useRef<number | undefined>(progress.batchIndex);
  const prevProcessedRef = useRef<number>(progress.processedCount);
  const prevPhaseRef = useRef<string>(progress.phase);

  useEffect(() => {
    const batchChanged =
      typeof progress.batchIndex === 'number' &&
      typeof prevBatchRef.current === 'number' &&
      progress.batchIndex > prevBatchRef.current;
    const completedNow =
      (progress.phase === 'completed' && prevPhaseRef.current !== 'completed') ||
      (progress.processedCount > 0 && progress.processedCount === progress.totalCount && prevProcessedRef.current < progress.totalCount);

    if (batchChanged || completedNow) {
      setSparkKey(Date.now());
      setShowSpark(true);
      const timer = setTimeout(() => setShowSpark(false), 1200);
      prevBatchRef.current = progress.batchIndex;
      prevProcessedRef.current = progress.processedCount;
      prevPhaseRef.current = progress.phase;
      return () => clearTimeout(timer);
    }

    prevBatchRef.current = progress.batchIndex;
    prevProcessedRef.current = progress.processedCount;
    prevPhaseRef.current = progress.phase;
  }, [progress.batchIndex, progress.processedCount, progress.totalCount, progress.phase]);

  const lastUpdateRef = useRef<number>(Date.now());
  const lastProcessedRef = useRef<number>(0);
  const lastStepRef = useRef<number>(0);
  const [isStalled, setIsStalled] = useState(false);
  const [stallDuration, setStallDuration] = useState(0);

  useEffect(() => {
    if (!progress.isActive || progress.phase === 'completed' || progress.phase === 'idle') return;
    if (progress.processedCount !== lastProcessedRef.current || progress.currentStep !== lastStepRef.current) {
      lastUpdateRef.current = Date.now();
      lastProcessedRef.current = progress.processedCount;
      lastStepRef.current = progress.currentStep;
      setIsStalled(false);
    }
  }, [progress.processedCount, progress.currentStep, progress.isActive, progress.phase]);

  useEffect(() => {
    if (!progress.isActive || progress.phase === 'completed' || progress.phase === 'idle') {
      setIsStalled(false);
      setStallDuration(0);
      return;
    }

    lastUpdateRef.current = Date.now();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const timeSinceUpdate = Date.now() - lastUpdateRef.current;
      if (timeSinceUpdate > 15000) {
        setIsStalled(true);
        setStallDuration(Math.floor(timeSinceUpdate / 1000));
      } else {
        setIsStalled(false);
        setStallDuration(0);
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [progress.isActive, progress.phase]);

  const scanStartTimeRef = useRef<number | null>(null);
  const scanStartProcessedRef = useRef<number>(0);
  const [itemsPerSec, setItemsPerSec] = useState<number | null>(null);

  useEffect(() => {
    if (!progress.isActive || progress.phase === 'completed' || progress.phase === 'idle') {
      scanStartTimeRef.current = null;
      setItemsPerSec(null);
      return;
    }

    if (scanStartTimeRef.current === null) {
      scanStartTimeRef.current = Date.now();
      scanStartProcessedRef.current = progress.processedCount;
    }

    const elapsedMs = Date.now() - scanStartTimeRef.current;
    const deltaItems = progress.processedCount - scanStartProcessedRef.current;

    if (elapsedMs > 500 && deltaItems > 0) {
      const speed = (deltaItems / elapsedMs) * 1000;
      setItemsPerSec(Math.round(speed * 10) / 10);

      const remainingItems = progress.totalCount - progress.processedCount;
      if (remainingItems > 0 && speed > 0 && internalEtaSeconds === null) {
        setInternalEtaSeconds(Math.max(1, Math.round(remainingItems / speed)));
      }
    }
  }, [progress.processedCount, progress.totalCount, progress.isActive, progress.phase]);

  useEffect(() => {
    if (!progress.isActive || progress.phase === 'completed' || progress.phase === 'idle') {
      lastBatchRef.current = null;
      batchDurationsRef.current = [];
      setInternalEtaSeconds(null);
      setAvgBatchDurationMs(null);
      return;
    }

    const now = Date.now();
    const currentBatch = progress.batchIndex;

    if (typeof currentBatch === 'number' && currentBatch > 0) {
      if (lastBatchRef.current !== null && currentBatch > lastBatchRef.current.index) {
        const deltaMs = now - lastBatchRef.current.time;
        if (deltaMs >= 25 && deltaMs <= 90000) {
          batchDurationsRef.current.push(deltaMs);
          if (batchDurationsRef.current.length > 10) batchDurationsRef.current.shift();

          const avg = batchDurationsRef.current.reduce((sum, d) => sum + d, 0) / batchDurationsRef.current.length;
          setAvgBatchDurationMs(Math.round(avg));

          const totalBatches = progress.totalBatches || 0;
          if (totalBatches > currentBatch) {
            const remainingBatches = totalBatches - currentBatch;
            setInternalEtaSeconds(Math.max(1, Math.round((remainingBatches * avg) / 1000)));
          } else {
            setInternalEtaSeconds(0);
          }
        }
      }
      lastBatchRef.current = { index: currentBatch, time: now };
    }
  }, [progress.batchIndex, progress.totalBatches, progress.isActive, progress.phase]);

  const effectiveEta = typeof progress.etaSeconds === 'number' ? progress.etaSeconds : internalEtaSeconds;
  const effectiveAvgMs = progress.averageBatchTimeMs || avgBatchDurationMs;

  const formatEta = (seconds: number): string => {
    if (seconds <= 0) return '< 5s';
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const remainingSecs = seconds % 60;
    if (mins < 60) return remainingSecs > 0 ? `${mins}m ${remainingSecs}s` : `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remainingMins = mins % 60;
    return `${hours}h ${remainingMins}m`;
  };

  if (!progress.isActive && progress.phase === 'idle') {
    return null;
  }

  const percent = Math.min(
    100,
    Math.max(
      0,
      progress.phase === 'completed'
        ? 100
        : progress.totalCount > 0
        ? Math.round((progress.processedCount / progress.totalCount) * 100)
        : progress.totalSteps > 0
        ? Math.round((progress.currentStep / progress.totalSteps) * 100)
        : progress.isActive
        ? 15
        : 100
    )
  );

  const currentPhaseInfo = PHASE_DETAILS[progress.phase] || PHASE_DETAILS.scanning;
  const currentPhaseIndex = PHASES_ORDER.findIndex((p) => p.key === progress.phase);

  const handleCopyPath = (pathKey: string, text: string) => {
    navigator.clipboard.writeText(text).catch((err) => {
      console.warn('[SyncProgressBar] Failed copying path to clipboard:', err);
    });
    setCopiedPath(pathKey);
    setTimeout(() => setCopiedPath(null), 2000);
  };

  return (
    <AnimatePresence>
      <motion.div
        id="samba-sync-progress-bar"
        initial={{ opacity: 0, y: -16 }}
        animate={{
          opacity: 1,
          y: 0,
          boxShadow:
            progress.isActive && progress.phase !== 'completed'
              ? [
                  '0 0 12px rgba(99, 102, 241, 0.25)',
                  '0 0 28px rgba(99, 102, 241, 0.55)',
                  '0 0 12px rgba(99, 102, 241, 0.25)',
                ]
              : '0 0 0px transparent',
        }}
        exit={{ opacity: 0, y: -16 }}
        transition={{
          y: { duration: 0.35, ease: [0.16, 1, 0.3, 1] },
          boxShadow: { duration: 1.8, repeat: Infinity, ease: 'easeInOut' },
        }}
        className={`bg-slate-900/95 border-b px-4 py-3 shadow-2xl backdrop-blur-md relative overflow-hidden transition-all duration-500 ${
          progress.phase === 'scanning' ? 'border-blue-500/60 ring-1 ring-blue-500/40' : 'border-indigo-500/30'
        } ${className}`}
      >
        {progress.isActive && progress.phase !== 'completed' && (
          <motion.div
            className={`absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r ${
              progress.phase === 'scanning'
                ? 'from-blue-600 via-cyan-300 to-blue-600 animate-pulse'
                : 'from-transparent via-indigo-500 to-transparent'
            }`}
            animate={{ opacity: progress.phase === 'scanning' ? [0.4, 1, 0.4] : [0.3, 1, 0.3] }}
            transition={{ duration: progress.phase === 'scanning' ? 1.2 : 2, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}

        <div className="max-w-7xl mx-auto space-y-2.5">
          {/* Top Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <motion.div
                key={progress.phase}
                initial={{ scale: 0.8, rotate: -10, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                className={`p-1.5 rounded-lg ${currentPhaseInfo.badgeBg} border ${currentPhaseInfo.border} flex items-center justify-center shrink-0 shadow-sm ${
                  progress.phase === 'scanning' ? 'ring-2 ring-blue-500/50 animate-pulse' : ''
                }`}
              >
                {progress.phase === 'scanning' ? (
                  <motion.div
                    animate={{ scale: [1, 1.2, 1], opacity: [0.8, 1, 0.8] }}
                    transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                  >
                    {currentPhaseInfo.icon}
                  </motion.div>
                ) : progress.phase === 'enriching' ? (
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 2.5, repeat: Infinity, ease: 'linear' }}
                  >
                    {currentPhaseInfo.icon}
                  </motion.div>
                ) : (
                  currentPhaseInfo.icon
                )}
              </motion.div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={progress.phase}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      transition={{ duration: 0.2 }}
                      className={`font-semibold tracking-wide uppercase text-[11px] flex items-center gap-1.5 ${currentPhaseInfo.color}`}
                    >
                      {currentPhaseInfo.label}
                      {progress.phase === 'scanning' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping inline-block" />
                      )}
                    </motion.span>
                  </AnimatePresence>

                  {progress.totalBatches && progress.totalBatches > 1 && (
                    <motion.span
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="px-1.5 py-0.5 rounded bg-indigo-950/80 text-[10px] font-mono text-indigo-300 border border-indigo-700/50 shadow-sm"
                    >
                      Batch {progress.batchIndex || 1}/{progress.totalBatches}
                    </motion.span>
                  )}

                  <motion.button
                    type="button"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setIsDetailModalOpen(true)}
                    className="px-2.5 py-0.5 rounded-full bg-indigo-950/90 hover:bg-indigo-900/90 text-indigo-300 border border-indigo-500/50 text-[10px] font-mono flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                    title="Click to expand detailed modal showing per-batch success counts and specific failed file paths"
                  >
                    <Maximize2 className="w-3 h-3 text-indigo-400" />
                    <span className="font-semibold">Scan Breakdown</span>
                    {computedFailedPaths.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-700/50 text-[9px] font-bold">
                        {computedFailedPaths.length} failed
                      </span>
                    )}
                  </motion.button>

                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border flex items-center gap-1.5 ${
                      networkHealth.status === 'good'
                        ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-400'
                        : 'bg-amber-950/50 border-amber-500/30 text-amber-400'
                    }`}
                  >
                    <Wifi className="w-2.5 h-2.5" />
                    {networkHealth.status === 'unknown' ? 'Offline' : `${networkHealth.latencyMs}ms`}
                  </span>

                  {effectiveEta !== null && effectiveEta > 0 && progress.phase !== 'completed' && progress.phase !== 'idle' && (
                    <motion.span
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="px-2.5 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-500/60 text-cyan-300 text-[10px] font-mono flex items-center gap-1.5 shadow-sm"
                    >
                      <Clock className="w-2.5 h-2.5 text-cyan-400 animate-pulse" />
                      <span>ETA: ~{formatEta(effectiveEta)}</span>
                      {itemsPerSec ? (
                        <span className="text-cyan-400 font-semibold text-[9px] hidden lg:inline">
                          ({itemsPerSec} items/s)
                        </span>
                      ) : effectiveAvgMs ? (
                        <span className="text-cyan-500/80 text-[9px] hidden lg:inline">
                          ({(effectiveAvgMs / 1000).toFixed(1)}s/batch)
                        </span>
                      ) : null}
                    </motion.span>
                  )}

                  {progress.retryCount && progress.retryCount > 0 ? (
                    <motion.span
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="px-2 py-0.5 rounded-full bg-amber-950/90 border border-amber-500/60 text-amber-300 text-[10px] font-mono flex items-center gap-1 shadow-sm"
                    >
                      <RefreshCw className="w-2.5 h-2.5 animate-spin text-amber-400" />
                      <span>
                        Retry {progress.retryCount}/{progress.maxRetries || 3}
                        {progress.retryDelayRemaining ? ` (${progress.retryDelayRemaining}ms)` : ''}
                      </span>
                    </motion.span>
                  ) : null}

                  {onToggleSafeScan ? (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => onToggleSafeScan(!isSafeScan)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono flex items-center gap-1.5 transition-all cursor-pointer shadow-sm border ${
                        isSafeScan
                          ? 'bg-emerald-950/90 border-emerald-500/60 text-emerald-300 hover:bg-emerald-900/90 shadow-emerald-950/30 ring-1 ring-emerald-500/20'
                          : 'bg-slate-800/90 border-slate-700 text-slate-400 hover:text-slate-200 hover:bg-slate-750'
                      }`}
                    >
                      {isSafeScan ? <ShieldCheck className="w-3 h-3 text-emerald-400" /> : <Shield className="w-3 h-3 text-slate-400" />}
                      <span className="font-semibold">{isSafeScan ? 'Safe Scan: ON' : 'Safe Scan: OFF'}</span>
                    </motion.button>
                  ) : isSafeScan ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono flex items-center gap-1.5 bg-emerald-950/90 border border-emerald-500/60 text-emerald-300">
                      <ShieldCheck className="w-3 h-3 text-emerald-400" />
                      <span className="font-semibold">Safe Scan</span>
                    </span>
                  ) : null}
                </div>

                <AnimatePresence mode="wait">
                  <motion.p
                    key={progress.currentPath}
                    initial={{ opacity: 0.7 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.15 }}
                    className={`font-mono text-xs truncate max-w-md md:max-w-2xl transition-all duration-300 ${
                      progress.isActive && progress.phase !== 'completed' ? 'text-indigo-300 animate-pulse font-medium' : 'text-slate-300'
                    }`}
                  >
                    {progress.phaseDescription || progress.currentPath || 'Processing Samba media hierarchy...'}
                  </motion.p>
                </AnimatePresence>
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="text-right">
                <div className="flex items-center justify-end gap-1.5">
                  {isStalled && progress.isActive && (
                    <motion.div
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex items-center gap-2 mr-4"
                    >
                      <span className="flex items-center gap-1.5 text-[10px] font-bold text-amber-400 bg-amber-950/40 px-2 py-0.5 rounded border border-amber-500/30 animate-pulse">
                        <Timer className="w-3 h-3" />
                        Stalled ({stallDuration}s)
                      </span>
                      <button
                        onClick={() => setIsDetailModalOpen(true)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold transition-all border border-slate-700"
                      >
                        <AlertCircle className="w-3 h-3" />
                        Inspect
                      </button>
                      {onRetry && (
                        <button
                          onClick={onRetry}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold transition-all shadow-lg shadow-indigo-500/20 active:scale-95 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Retry Batch
                        </button>
                      )}
                      {onForceSkip && (
                        <button
                          onClick={onForceSkip}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold transition-all shadow-lg shadow-amber-500/20 active:scale-95 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          Force Skip
                        </button>
                      )}
                    </motion.div>
                  )}
                  <motion.span
                    key={percent}
                    initial={{ scale: 1.1, color: '#818cf8' }}
                    animate={{ scale: 1, color: '#ffffff' }}
                    transition={{ duration: 0.3 }}
                    className="text-base font-bold font-mono"
                  >
                    {percent}%
                  </motion.span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono flex items-center justify-end gap-1.5">
                  {progress.totalCount > 0 ? (
                    <span>
                      {progress.processedCount} / {progress.totalCount} files
                    </span>
                  ) : (
                    <span>Deep traversing...</span>
                  )}
                  {effectiveEta !== null && effectiveEta > 0 && progress.phase !== 'completed' && progress.phase !== 'idle' && (
                    <span className="text-cyan-400 text-[10px] font-mono hidden sm:inline">
                      (~{formatEta(effectiveEta)} left)
                    </span>
                  )}
                </div>
              </div>

              {onCancel && progress.isActive && progress.phase !== 'completed' && (
                <button
                  onClick={onCancel}
                  title="Pause / Cancel Sync"
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors border border-transparent hover:border-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {onDismiss && (!progress.isActive || progress.phase === 'completed') && (
                <button
                  onClick={onDismiss}
                  title="Dismiss"
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Phase Stepper Pills */}
          <div className="hidden sm:flex items-center gap-1.5 pt-0.5">
            {PHASES_ORDER.map((phaseStep, idx) => {
              const isPast = currentPhaseIndex > idx;
              const isCurrent = currentPhaseIndex === idx;
              return (
                <div key={phaseStep.key} className="flex-1 flex items-center gap-1.5">
                  <div
                    className={`flex-1 h-1.5 rounded-full transition-all duration-500 overflow-hidden relative ${
                      isPast ? 'bg-emerald-500' : isCurrent ? 'bg-indigo-500 shadow-sm' : 'bg-slate-800/80'
                    }`}
                  >
                    {isCurrent && (
                      <motion.div
                        className="absolute inset-0 bg-white/40"
                        animate={{ x: ['-100%', '100%'] }}
                        transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <SyncHierarchyMiniMap
            currentPath={progress.currentPath}
            processedCount={progress.processedCount}
            totalCount={progress.totalCount}
            phase={progress.phase}
          />

          {/* Progress Bar Track */}
          <div className="relative w-full h-3 bg-slate-950/90 rounded-full overflow-hidden border border-slate-800/80 shadow-inner p-0.5">
            <motion.div
              className={`h-full rounded-full relative overflow-hidden shadow-sm ${
                progress.phase === 'error'
                  ? 'bg-rose-500'
                  : progress.phase === 'completed'
                  ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300'
                  : progress.phase === 'scanning'
                  ? 'bg-gradient-to-r from-blue-600 via-cyan-500 to-sky-400'
                  : progress.phase === 'classifying'
                  ? 'bg-gradient-to-r from-cyan-600 via-teal-500 to-emerald-400'
                  : progress.phase === 'enriching'
                  ? 'bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-400'
                  : 'bg-gradient-to-r from-blue-500 via-indigo-500 to-amber-400'
              }`}
              initial={false}
              animate={{
                width: `${Math.max(4, percent)}%`,
                filter:
                  progress.isActive && progress.phase !== 'completed'
                    ? ['brightness(1)', 'brightness(1.28)', 'brightness(1)']
                    : 'brightness(1)',
              }}
              transition={{
                width: { type: 'tween', ease: 'easeInOut', duration: 0.5 },
                filter: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' },
              }}
            >
              {progress.isActive && progress.phase !== 'completed' && progress.phase !== 'enriching' && (
                <motion.div
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent w-full"
                  animate={{ x: ['-100%', '200%'] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}
              {progress.phase === 'enriching' && (
                <motion.div
                  className="absolute inset-0 w-full h-full"
                  style={{
                    background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)',
                    backgroundSize: '200% 100%',
                  }}
                  animate={{ backgroundPosition: ['200% 0%', '-200% 0%'] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
                />
              )}
            </motion.div>

            <AnimatePresence>
              {showSpark && (
                <motion.div
                  key={sparkKey}
                  initial={{ opacity: 0, scale: 0.2 }}
                  animate={{ opacity: [0, 1, 0.8, 0], scale: [0.2, 1.8, 2.6] }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.0, ease: 'easeOut' }}
                  style={{ left: `${Math.min(98, Math.max(4, percent))}%` }}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none z-30 flex items-center justify-center"
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-r from-amber-300 via-emerald-400 to-cyan-300 opacity-90 blur-md animate-ping" />
                  <div className="absolute w-8 h-8 rounded-full border-2 border-white bg-amber-400/60 shadow-[0_0_24px_rgba(251,191,36,0.95)]" />
                  <Sparkles className="absolute w-6 h-6 text-amber-200 animate-spin fill-amber-300" />
                  <motion.div
                    className="absolute w-16 h-1 bg-gradient-to-r from-transparent via-white to-transparent rounded-full shadow-sm"
                    animate={{ rotate: [0, 180], scaleX: [0.2, 2.0, 0] }}
                    transition={{ duration: 0.8, ease: 'easeOut' }}
                  />
                  <motion.div
                    className="absolute h-16 w-1 bg-gradient-to-b from-transparent via-white to-transparent rounded-full shadow-sm"
                    animate={{ rotate: [0, 180], scaleY: [0.2, 2.0, 0] }}
                    transition={{ duration: 0.8, ease: 'easeOut' }}
                  />
                  <motion.div
                    initial={{ y: 0, opacity: 1, scale: 0.8 }}
                    animate={{ y: -24, opacity: 0, scale: 1.1 }}
                    transition={{ duration: 1.0, ease: 'easeOut' }}
                    className="absolute -top-7 px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-400/60 text-[10px] font-bold font-mono whitespace-nowrap shadow-lg flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
                    <span>Batch Spark!</span>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <SyncAuditAndChunkSections progress={progress} effectiveAvgMs={effectiveAvgMs} />
        </div>
      </motion.div>

      <AnimatePresence>
        {isDetailModalOpen && (
          <SyncBreakdownModal
            progress={progress}
            currentPhaseInfo={currentPhaseInfo}
            computedBatchStats={computedBatchStats}
            computedFailedPaths={computedFailedPaths}
            avgBatchDurationMs={avgBatchDurationMs}
            modalTab={modalTab}
            onChangeModalTab={setModalTab}
            failedSearchFilter={failedSearchFilter}
            onChangeFailedSearchFilter={setFailedSearchFilter}
            copiedPath={copiedPath}
            onCopyPath={handleCopyPath}
            onClose={() => setIsDetailModalOpen(false)}
          />
        )}
      </AnimatePresence>
    </AnimatePresence>
  );
};
