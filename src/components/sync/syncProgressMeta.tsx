import React from 'react';
import {
  FolderSearch,
  HardDrive,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  FileCode,
  Database,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { SyncProgressState } from '../../types';

export const SYNC_PHASES_ORDER: Array<{
  key: SyncProgressState['phase'];
  label: string;
  shortLabel: string;
}> = [
  { key: 'scanning', label: 'Traversal', shortLabel: 'Scan' },
  { key: 'classifying', label: 'Classify', shortLabel: 'Classify' },
  { key: 'enriching', label: 'Metadata', shortLabel: 'Enrich' },
  { key: 'verifying', label: 'Artwork', shortLabel: 'Verify' },
  { key: 'indexing', label: 'Vault Index', shortLabel: 'Index' },
  { key: 'completed', label: 'Complete', shortLabel: 'Done' },
];

export interface SyncPhaseDetailMeta {
  label: string;
  icon: React.ReactNode;
  color: string;
  badgeBg: string;
  border: string;
}

export const SYNC_PHASE_DETAILS: Record<SyncProgressState['phase'], SyncPhaseDetailMeta> = {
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

export function formatSyncEta(seconds: number): string {
  if (seconds <= 0) return '< 5s';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const remainingSecs = seconds % 60;
  if (mins < 60) return remainingSecs > 0 ? `${mins}m ${remainingSecs}s` : `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return `${hours}h ${remainingMins}m`;
}

export const SyncBatchSpark: React.FC<{
  showSpark: boolean;
  sparkKey: number;
  percent: number;
}> = ({ showSpark, sparkKey, percent }) => (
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
);
