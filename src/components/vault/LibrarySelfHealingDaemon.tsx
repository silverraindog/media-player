import React, { useState } from 'react';
import { ShieldCheck, RefreshCw, Sparkles, AlertTriangle } from 'lucide-react';
import { resolveBackendUrl } from '../../lib/api';

interface IntegritySummary {
  totalMediaItems: number;
  brokenPathCount: number;
  missingOnDiskCount: number;
  unmountedVolumeCount: number;
  staleBlobCount: number;
  malformedPathCount: number;
  orphanedMetadataCount: number;
  danglingCollectionRefsCount: number;
}

interface CleanupSummary {
  success?: boolean;
  message?: string;
  removedOrphansCount?: number;
  clearedBlobUrlsCount?: number;
  removedBrokenMediaCount?: number;
}

export const LibrarySelfHealingDaemon: React.FC = () => {
  const [isScanning, setIsScanning] = useState(false);
  const [isHealing, setIsHealing] = useState(false);
  const [summary, setSummary] = useState<IntegritySummary | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [cleanupResult, setCleanupResult] = useState<CleanupSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runIntegrityScan = async () => {
    setIsScanning(true);
    setError(null);
    setCleanupResult(null);
    try {
      const res = await fetch(resolveBackendUrl('/api/vault/integrity-check'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data?.report?.summary) {
        setSummary(data.report.summary as IntegritySummary);
        setCheckedAt(data.report.checkedAt || new Date().toISOString());
      } else {
        throw new Error('Unexpected integrity check response payload');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Integrity check failed');
    } finally {
      setIsScanning(false);
    }
  };

  const runCleanupPass = async () => {
    setIsHealing(true);
    setError(null);
    try {
      const res = await fetch(resolveBackendUrl('/api/vault/integrity-cleanup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          removeAllOrphans: true,
          clearStaleBlobUrls: true,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as CleanupSummary;
      setCleanupResult(data);
      await runIntegrityScan();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Integrity cleanup failed');
    } finally {
      setIsHealing(false);
    }
  };

  const hasHealTargets =
    summary !== null && (summary.orphanedMetadataCount > 0 || summary.staleBlobCount > 0);

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Vault Integrity Check &amp; Auto-Repair</span>
          </h3>
          <p className="text-slate-400 text-xs mt-0.5">
            Scans SQLite tables via <span className="font-mono text-slate-300">/api/vault/integrity-check</span> and cleans orphaned rows and stale blob URLs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void runIntegrityScan()}
            disabled={isScanning || isHealing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Scanning...' : 'Scan Vault'}</span>
          </button>
          {hasHealTargets && (
            <button
              type="button"
              onClick={() => void runCleanupPass()}
              disabled={isScanning || isHealing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Sparkles className={`w-3.5 h-3.5 ${isHealing ? 'animate-spin' : ''}`} />
              <span>{isHealing ? 'Repairing...' : 'Clean Orphans & Blobs'}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-2.5 bg-rose-950/50 border border-rose-700/50 rounded-xl text-rose-300 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {cleanupResult && (
        <div className="p-2.5 bg-emerald-950/40 border border-emerald-600/40 rounded-xl text-emerald-300 text-xs">
          {cleanupResult.message || 'Cleanup completed.'}
        </div>
      )}

      {summary && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-slate-950 border border-slate-800 p-3 rounded-xl">
              <span className="text-[11px] text-slate-400 block">Media Items</span>
              <span className="text-lg font-bold font-mono text-white">{summary.totalMediaItems}</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 p-3 rounded-xl">
              <span className="text-[11px] text-slate-400 block">Orphaned Metadata</span>
              <span
                className={`text-lg font-bold font-mono ${
                  summary.orphanedMetadataCount > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {summary.orphanedMetadataCount}
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 p-3 rounded-xl">
              <span className="text-[11px] text-slate-400 block">Stale Blob URLs</span>
              <span
                className={`text-lg font-bold font-mono ${
                  summary.staleBlobCount > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {summary.staleBlobCount}
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 p-3 rounded-xl">
              <span className="text-[11px] text-slate-400 block">Broken Paths</span>
              <span
                className={`text-lg font-bold font-mono ${
                  summary.brokenPathCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {summary.brokenPathCount}
              </span>
            </div>
          </div>
          {checkedAt && (
            <p className="text-[10px] font-mono text-slate-500">
              Last checked: {new Date(checkedAt).toLocaleString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
