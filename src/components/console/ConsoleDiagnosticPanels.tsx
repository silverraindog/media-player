import React, { Suspense, lazy } from 'react';
import {
  Activity,
  Bug,
  Eye,
  Film,
  Flame,
  Info,
  Layers,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { SambaConfig } from '../../types';
import type { PathAnalysisRecord } from '../../utils/tauriBridge';
import type { ScanDiscoveredPathRecord } from '../../utils/scanPathDebugger';
import type { ScannerProgressLogItem } from './ConsoleScanVisualizers';
import { PathInspectorView } from '../PathInspectorView';
import { PathIntegrityDiagnosticPanel } from '../PathIntegrityDiagnosticPanel';
import { LibrarySelfHealingDaemon } from '../vault/LibrarySelfHealingDaemon';
import { TranscodeQueuePanel } from '../player/TranscodeQueuePanel';

const D3SambaTreeVisualizer = lazy(() =>
  import('./ConsoleScanVisualizers').then((m) => ({ default: m.D3SambaTreeVisualizer }))
);
const ScanErrorsChart = lazy(() =>
  import('./ConsoleScanVisualizers').then((m) => ({ default: m.ScanErrorsChart }))
);
const ScanDiscoveryRatioChart = lazy(() =>
  import('./ConsoleScanVisualizers').then((m) => ({ default: m.ScanDiscoveryRatioChart }))
);

export type ConsoleDiagnosticTabId =
  | 'performance'
  | 'scanner-logs'
  | 'ffmpeg-transcode'
  | 'tree'
  | 'analysis'
  | 'scan-debug'
  | 'folder-inspector'
  | 'info'
  | 'scan-errors-chart'
  | 'discovery-ratio'
  | 'integrity-check';

interface ConsoleDiagnosticTabBarProps {
  activeDiagnosticTab: ConsoleDiagnosticTabId;
  onSelectTab: (tab: ConsoleDiagnosticTabId) => void;
  totalScannedCounter: number;
  scannerLogsLength: number;
  totalFfmpegErrorsCount: number;
  ffmpegLogsLength: number;
  pathAnalysisCount: number;
  scanDebugCount: number;
}

export const ConsoleDiagnosticTabBar: React.FC<ConsoleDiagnosticTabBarProps> = ({
  activeDiagnosticTab,
  onSelectTab,
  totalScannedCounter,
  scannerLogsLength,
  totalFfmpegErrorsCount,
  ffmpegLogsLength,
  pathAnalysisCount,
  scanDebugCount,
}) => {
  const inactiveClass =
    'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800';
  const activeClass = 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20';

  return (
    <div className="flex items-center gap-2 border-b border-slate-800 pb-3 overflow-x-auto">
      <button
        type="button"
        onClick={() => onSelectTab('scanner-logs')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'scanner-logs' ? activeClass : inactiveClass
        }`}
      >
        <Activity className="w-3.5 h-3.5" />
        <span>Real-Time Scanner Logs</span>
        <span className="px-1.5 py-0.2 rounded-full bg-slate-950/60 text-[10px] font-mono">
          {totalScannedCounter > 0 ? totalScannedCounter : scannerLogsLength}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('ffmpeg-transcode')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'ffmpeg-transcode'
            ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/25 ring-1 ring-rose-400/50'
            : inactiveClass
        }`}
      >
        <Film
          className={`w-3.5 h-3.5 ${totalFfmpegErrorsCount > 0 ? 'text-rose-300 animate-pulse' : 'text-rose-400'}`}
        />
        <span>FFmpeg Transcode Session</span>
        {totalFfmpegErrorsCount > 0 ? (
          <span className="px-1.5 py-0.2 rounded-full bg-rose-950 text-rose-200 border border-rose-500 font-bold text-[10px] font-mono animate-pulse">
            {totalFfmpegErrorsCount} ERR
          </span>
        ) : (
          <span className="px-1.5 py-0.2 rounded-full bg-slate-950/60 text-[10px] font-mono text-slate-400">
            {ffmpegLogsLength}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('performance')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'performance' ? activeClass : inactiveClass
        }`}
      >
        <Flame className="w-3.5 h-3.5 text-amber-400" />
        <span>Scan Performance</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('tree')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'tree' ? activeClass : inactiveClass
        }`}
      >
        <Layers className="w-3.5 h-3.5 text-emerald-400" />
        <span>D3 Tree Visualizer</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('analysis')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'analysis' ? activeClass : inactiveClass
        }`}
      >
        <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
        <span>Path Analysis ({pathAnalysisCount})</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('scan-debug')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'scan-debug' ? activeClass : inactiveClass
        }`}
      >
        <Bug className="w-3.5 h-3.5 text-purple-400" />
        <span>Scan Debug History ({scanDebugCount})</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('scan-errors-chart')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'scan-errors-chart' ? activeClass : inactiveClass
        }`}
      >
        <Activity className="w-3.5 h-3.5 text-rose-400" />
        <span>Scan Errors Chart</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('discovery-ratio')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'discovery-ratio' ? activeClass : inactiveClass
        }`}
      >
        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
        <span>Files vs Media Ratio</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('folder-inspector')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'folder-inspector' ? activeClass : inactiveClass
        }`}
      >
        <Eye className="w-3.5 h-3.5 text-pink-400" />
        <span>Folder Inspector</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('info')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'info' ? activeClass : inactiveClass
        }`}
      >
        <Info className="w-3.5 h-3.5 text-blue-400" />
        <span>System Environment</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('integrity-check')}
        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
          activeDiagnosticTab === 'integrity-check' ? activeClass : inactiveClass
        }`}
      >
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
        <span>Integrity Check</span>
      </button>
    </div>
  );
};

export interface ConsoleTreeNode {
  name: string;
  isDir: boolean;
  error?: string;
  children: ConsoleTreeNode[];
}

interface ConsoleDiagnosticPanelsProps {
  activeDiagnosticTab: ConsoleDiagnosticTabId;
  treeData: ConsoleTreeNode;
  totalScannedCounter: number;
  isScannerPaused: boolean;
  pathAnalysisRecords: PathAnalysisRecord[];
  onClearPathAnalysis: () => void;
  scanDebugRecords: ScanDiscoveredPathRecord[];
  scanDebugSourceFilter: 'all' | 'performFastScan' | 'scanSambaVolume';
  onChangeScanDebugSourceFilter: (filter: 'all' | 'performFastScan' | 'scanSambaVolume') => void;
  onClearScanDebug: () => void;
  scannerLogs: ScannerProgressLogItem[];
  onTriggerSync?: () => Promise<void>;
  sambaConfig?: SambaConfig;
  actualUserPath: string;
  onOpenHelpModal: () => void;
}

export const ConsoleDiagnosticPanels: React.FC<ConsoleDiagnosticPanelsProps> = ({
  activeDiagnosticTab,
  treeData,
  totalScannedCounter,
  isScannerPaused,
  pathAnalysisRecords,
  onClearPathAnalysis,
  scanDebugRecords,
  scanDebugSourceFilter,
  onChangeScanDebugSourceFilter,
  onClearScanDebug,
  scannerLogs,
  onTriggerSync,
  sambaConfig,
  actualUserPath,
  onOpenHelpModal,
}) => {
  if (activeDiagnosticTab === 'tree') {
    return (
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
    );
  }

  if (activeDiagnosticTab === 'analysis') {
    return (
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h4 className="text-sm font-bold text-white">Path Resolution &amp; Traversability Records</h4>
            <p className="text-xs text-slate-400">Bridge audit history of UNC, POSIX, and local mount mappings</p>
          </div>
          <button
            type="button"
            onClick={onClearPathAnalysis}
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
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded ${
                      rec.exists ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'
                    }`}
                  >
                    {rec.exists ? 'EXISTS' : 'NOT FOUND'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                  <span>Resolved:</span>
                  <code className="text-slate-200">{rec.resolvedPath}</code>
                </div>
                {(rec.errorCode || rec.message) && (
                  <p className="text-rose-400 text-[10px]">
                    {rec.errorCode ? `[${rec.errorCode}] ` : ''}
                    {rec.message}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (activeDiagnosticTab === 'scan-debug') {
    return (
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h4 className="text-sm font-bold text-white">Discovered Paths Audit Log</h4>
            <p className="text-xs text-slate-400">Low-level record stream captured during fast and deep walks</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeScanDebugSourceFilter('all')}
              className={`px-2.5 py-1 rounded text-xs ${
                scanDebugSourceFilter === 'all' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => onChangeScanDebugSourceFilter('performFastScan')}
              className={`px-2.5 py-1 rounded text-xs ${
                scanDebugSourceFilter === 'performFastScan' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              Fast Scan
            </button>
            <button
              type="button"
              onClick={onClearScanDebug}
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
                <div
                  key={r.id}
                  className="p-2 bg-slate-950 rounded-lg border border-slate-800/80 font-mono text-[11px] flex items-center justify-between text-slate-300"
                >
                  <span className="truncate max-w-xl">{r.sanitizedRelativePath || r.rawPath}</span>
                  <span className="text-[10px] text-slate-500">{new Date(r.timestamp).toLocaleTimeString()}</span>
                </div>
              ))
          )}
        </div>
      </div>
    );
  }

  if (activeDiagnosticTab === 'scan-errors-chart') {
    return (
      <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading scan errors chart...</div>}>
        <ScanErrorsChart scannerLogs={scannerLogs} />
      </Suspense>
    );
  }

  if (activeDiagnosticTab === 'discovery-ratio') {
    return (
      <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading discovery ratio chart...</div>}>
        <ScanDiscoveryRatioChart onTriggerSync={onTriggerSync} sambaConfig={sambaConfig} />
      </Suspense>
    );
  }

  if (activeDiagnosticTab === 'folder-inspector') {
    return <PathInspectorView records={scanDebugRecords} onTriggerSync={onTriggerSync} />;
  }

  if (activeDiagnosticTab === 'integrity-check') {
    return (
      <div className="space-y-4">
        <LibrarySelfHealingDaemon />
        <PathIntegrityDiagnosticPanel />
      </div>
    );
  }

  if (activeDiagnosticTab === 'info') {
    return (
      <div className="space-y-4">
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
                onClick={onOpenHelpModal}
                className="text-indigo-400 hover:text-indigo-300 underline text-[11px] cursor-pointer"
              >
                View Setup Guide
              </button>
            </div>
          </div>
        </div>
        <TranscodeQueuePanel />
        <LibrarySelfHealingDaemon />
      </div>
    );
  }

  return null;
};
