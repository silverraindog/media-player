import React from 'react';
import {
  HardDrive,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  RotateCw,
  FolderSearch,
  Terminal,
  Zap,
  Layers,
  Eye,
  EyeOff,
  X,
  AlertTriangle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Compass,
  Code,
  ChevronDown,
  Wand2,
  History,
  Activity,
  Copy,
} from 'lucide-react';
import { LastScanSummary, SambaConfig } from '../../types';

export interface SambaExplorerToolbarProps {
  sambaConfig: SambaConfig;
  lastPathError: { path: string; message?: string } | null;
  onDismissLastPathError: () => void;
  onTriggerDebugPathResolution: (path: string) => void;
  scanErrors: string[];
  onClearResolvedErrors: () => void;
  onResolveAllErrors: () => void;
  onCopyScanErrorPath: (path: string) => void;
  onSyncSamba: (customPath?: string, depthLimit?: number) => void;
  verifiedFoldersCount: number;
  totalFoldersCount: number;
  syncHealthPercentage: number;
  isMountedInFinder: boolean;
  onOpenClassifierModal?: () => void;
  onOpenBatchRenamer: () => void;
  diagnosticsMenuRef: React.RefObject<HTMLDivElement | null>;
  isDiagnosticsMenuOpen: boolean;
  onToggleDiagnosticsMenu: () => void;
  onCloseDiagnosticsMenu: () => void;
  onOpenPathInspector: () => void;
  onOpenIntegrityModal: () => void;
  onGlobalSanitize: () => void;
  onOpenSanitizationHistory: () => void;
  onOpenVerboseResolution: (path: string) => void;
  isPreviewMode: boolean;
  onTogglePreviewMode: () => void;
  isSafeScan: boolean;
  onToggleSafeScan?: (nextValue: boolean) => void;
  onQuickSync?: () => void;
  isQuickSyncing: boolean;
  isSyncing: boolean;
  sampleLibraryGeneratorEnabled: boolean;
  isGeneratingLibrary: boolean;
  onOpenGenerateLibraryConfirm: () => void;
  onVerifyArtworkOnShare: () => void;
  isVerifyingArtwork: boolean;
  onGlobalSanitizePaths: () => void;
  isSanitizingPaths: boolean;
  onRefreshSamba: () => void;
  internalLastScanSummary: LastScanSummary | null;
  isLastScanSummaryDismissed: boolean;
  onShowLastScanSummary: () => void;
  verifyStatusMessage: string | null;
  sanitizeToast: string | null;
  customScanPath: string;
  onChangeCustomScanPath: (path: string) => void;
  currentDepthLimit: number;
  onChangeDepthLimit: (depth: number) => void;
}

export const SambaExplorerToolbar: React.FC<SambaExplorerToolbarProps> = ({
  sambaConfig,
  lastPathError,
  onDismissLastPathError,
  onTriggerDebugPathResolution,
  scanErrors,
  onClearResolvedErrors,
  onResolveAllErrors,
  onCopyScanErrorPath,
  onSyncSamba,
  verifiedFoldersCount,
  totalFoldersCount,
  syncHealthPercentage,
  isMountedInFinder,
  onOpenClassifierModal,
  onOpenBatchRenamer,
  diagnosticsMenuRef,
  isDiagnosticsMenuOpen,
  onToggleDiagnosticsMenu,
  onCloseDiagnosticsMenu,
  onOpenPathInspector,
  onOpenIntegrityModal,
  onGlobalSanitize,
  onOpenSanitizationHistory,
  onOpenVerboseResolution,
  isPreviewMode,
  onTogglePreviewMode,
  isSafeScan,
  onToggleSafeScan,
  onQuickSync,
  isQuickSyncing,
  isSyncing,
  sampleLibraryGeneratorEnabled,
  isGeneratingLibrary,
  onOpenGenerateLibraryConfirm,
  onVerifyArtworkOnShare,
  isVerifyingArtwork,
  onGlobalSanitizePaths,
  isSanitizingPaths,
  onRefreshSamba,
  internalLastScanSummary,
  isLastScanSummaryDismissed,
  onShowLastScanSummary,
  verifyStatusMessage,
  sanitizeToast,
  customScanPath,
  onChangeCustomScanPath,
  currentDepthLimit,
  onChangeDepthLimit,
}) => {
  const defaultSharePath = `/Volumes/${sambaConfig.share || 'media'}`;

  return (
    <div className="bg-gradient-to-r from-slate-900 via-emerald-950/40 to-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
      {/* Dynamic Path Error Alert Banner with Debug Path Resolution Trigger */}
      {lastPathError && (
        <div className="mb-4 p-4 rounded-xl bg-amber-950/40 border border-amber-500/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-200 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-white">Filesystem Path Error Encountered:</span>
                <span className="font-mono text-amber-300 truncate max-w-md">{lastPathError.path}</span>
              </div>
              {lastPathError.message && (
                <p className="text-[11px] text-amber-400/80 mt-0.5">{lastPathError.message}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onTriggerDebugPathResolution(lastPathError.path)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs transition cursor-pointer shadow-md"
              title="Run Rust debug_path_resolution diagnostic to check fs::metadata and OsString artifacts"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Debug Path Resolution</span>
            </button>
            <button
              onClick={onDismissLastPathError}
              className="p-1 rounded-lg text-slate-400 hover:text-white transition cursor-pointer"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Scan Errors Panel */}
      {scanErrors.length > 0 && (
        <div className="mb-6 p-4 rounded-xl bg-rose-950/30 border border-rose-900/50">
          <div className="flex items-center gap-2 text-rose-300 font-semibold mb-3">
            <AlertTriangle className="w-4 h-4" />
            <span>Scan Errors ({scanErrors.length})</span>
            <button
              onClick={onClearResolvedErrors}
              className="ml-auto text-[10px] bg-rose-900/50 hover:bg-rose-800 text-rose-200 px-2 py-1 rounded border border-rose-700/50 transition-colors"
            >
              Clear All Resolved
            </button>
            <button
              onClick={onResolveAllErrors}
              className="text-[10px] bg-rose-700 hover:bg-rose-600 text-white px-2 py-1 rounded border border-rose-500/50 transition-colors"
            >
              Resolve All
            </button>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto pr-2">
            {scanErrors.map((err, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950/50 border border-rose-900/30 text-xs font-mono"
              >
                <span className="truncate text-rose-200/80">{err}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onTriggerDebugPathResolution(err)}
                    className="flex items-center gap-1 px-2 py-1 rounded bg-amber-950/80 hover:bg-amber-900 text-amber-300 border border-amber-500/40 text-[10px] font-bold transition cursor-pointer"
                    title="Run Rust debug_path_resolution (OsString and fs::metadata audit) on this failed path"
                  >
                    <Terminal className="w-3 h-3 text-amber-400" />
                    <span>Debug Stat</span>
                  </button>
                  <button
                    onClick={() => onCopyScanErrorPath(err)}
                    className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                    title="Copy Path"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => onSyncSamba(err)}
                    className="p-1.5 rounded hover:bg-rose-900 text-rose-400 hover:text-white transition cursor-pointer"
                    title="Retry Sync"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-medium mb-3">
            <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
            <span>Samba Network Share Browser</span>
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight font-mono text-emerald-300">
            {sambaConfig.enabled === false
              ? sambaConfig.hostPath || sambaConfig.mountPath || '/Volumes/media'
              : sambaConfig.hostPath || sambaConfig.mountPath
              ? sambaConfig.hostPath || sambaConfig.mountPath
              : sambaConfig.server
              ? `//${sambaConfig.server}/${sambaConfig.share || 'media'}`
              : 'Configure Samba Share'}
          </h2>
          <p className="mt-1 text-sm text-slate-300 max-w-2xl">
            Live filesystem representation of your Samba media library. Recursively scans any folder
            structure (series, movies, films, or flat files) and pulls canonical metadata.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sync Health Circular Progress Gauge */}
          <div
            id="samba-sync-health-gauge"
            className="flex items-center gap-2.5 bg-slate-950/80 border border-slate-800 hover:border-slate-700 rounded-xl px-3 py-1.5 shadow-inner transition-colors"
            title={`Sync Health Overview: ${verifiedFoldersCount} folders verified/synced (${syncHealthPercentage}%), ${Math.max(0, totalFoldersCount - verifiedFoldersCount)} pending sync or artwork write.`}
          >
            <div className="relative w-10 h-10 flex items-center justify-center">
              <svg className="w-10 h-10 transform -rotate-90">
                <circle
                  cx="20"
                  cy="20"
                  r="15"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  className="text-slate-800 fill-none"
                />
                <circle
                  cx="20"
                  cy="20"
                  r="15"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeDasharray={94.24}
                  strokeDashoffset={94.24 - (94.24 * syncHealthPercentage) / 100}
                  strokeLinecap="round"
                  className={`${
                    syncHealthPercentage >= 80
                      ? 'text-emerald-400'
                      : syncHealthPercentage >= 50
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  } fill-none transition-all duration-700`}
                />
              </svg>
              <span className="absolute text-[10px] font-extrabold text-white font-mono">
                {syncHealthPercentage}%
              </span>
            </div>
            <div className="flex flex-col text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-white leading-tight">Sync Health</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    syncHealthPercentage >= 80
                      ? 'bg-emerald-400'
                      : syncHealthPercentage >= 50
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  }`}
                />
              </div>
              <div className="flex items-center gap-1 text-[10px] text-slate-400 font-mono">
                <span className="text-emerald-400 font-semibold">{verifiedFoldersCount} synced</span>
                <span>•</span>
                <span className="text-amber-400 font-semibold">
                  {Math.max(0, totalFoldersCount - verifiedFoldersCount)} pending
                </span>
              </div>
            </div>
          </div>

          <span
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold ${
              isMountedInFinder
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-amber-950/40 text-amber-300 border border-amber-500/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isMountedInFinder ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <span>
              {isMountedInFinder ? `Mounted in /Volumes/${sambaConfig.share}` : 'Not in /Volumes'}
            </span>
          </span>

          {/* Smart Classifier & Folder Review Button */}
          {onOpenClassifierModal && (
            <button
              id="samba-open-classifier-btn"
              onClick={onOpenClassifierModal}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-950/60 hover:bg-purple-900/80 text-purple-200 border border-purple-800/50 text-xs font-semibold shadow transition cursor-pointer"
              title="Review regex category detection rules, confidence thresholds, and select specific folders to import"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>Classify Folders &amp; Rules</span>
            </button>
          )}

          {/* Batch Renamer Utility Button */}
          <button
            id="samba-batch-renamer-btn"
            onClick={onOpenBatchRenamer}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-950/60 hover:bg-indigo-900/80 text-indigo-200 border border-indigo-800/50 text-xs font-semibold shadow transition cursor-pointer"
            title="Batch rename multiple files using regex rules and standard patterns"
          >
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Batch Renamer</span>
          </button>

          {/* Consolidated Diagnostics & Path Tools Menu */}
          <div ref={diagnosticsMenuRef} className="relative">
            <button
              type="button"
              id="samba-diagnostics-menu-btn"
              onClick={(e) => {
                e.stopPropagation();
                onToggleDiagnosticsMenu();
              }}
              aria-expanded={isDiagnosticsMenuOpen}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition shadow cursor-pointer ${
                isDiagnosticsMenuOpen
                  ? 'bg-slate-700 text-white border-indigo-500/60'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              title="Path diagnostics, sanitizer, history, and inspector tools"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              <span>Diagnostics</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  isDiagnosticsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isDiagnosticsMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-64 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 z-40 space-y-0.5"
              >
                <button
                  type="button"
                  id="samba-json-inspector-btn"
                  onClick={() => {
                    onCloseDiagnosticsMenu();
                    onOpenPathInspector();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-cyan-200 hover:bg-slate-800 transition cursor-pointer"
                  title="Open JSON Path & Scan Inspector: View raw paths, resolved URLs, and sanitization status in real time"
                >
                  <Code className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>JSON Path Inspector</span>
                </button>

                <button
                  type="button"
                  id="samba-integrity-diagnostic-btn"
                  onClick={() => {
                    onCloseDiagnosticsMenu();
                    onOpenIntegrityModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-emerald-200 hover:bg-slate-800 transition cursor-pointer"
                  title="Run Path Integrity Diagnostic: Cross-reference vault paths against filesystem and detect unreachable paths or mismatches"
                >
                  <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Path Integrity Diagnostic</span>
                </button>

                <button
                  type="button"
                  id="samba-global-sanitizer-btn"
                  onClick={() => {
                    onCloseDiagnosticsMenu();
                    onGlobalSanitize();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-teal-200 hover:bg-slate-800 transition cursor-pointer"
                  title="Global Path Sanitizer: Bulk scan and automatically repair common path formatting errors like double-slashes and incorrect volume prefixes across the entire Samba tree"
                >
                  <Wand2 className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>Global Path Sanitizer</span>
                </button>

                <button
                  type="button"
                  id="samba-sanitization-history-btn"
                  onClick={() => {
                    onCloseDiagnosticsMenu();
                    onOpenSanitizationHistory();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-teal-200 hover:bg-slate-800 transition cursor-pointer"
                  title="Open Sanitization History Panel: Track transformation logs performed by sanitizeSambaPath on folder paths and verify if corrected from dirty states"
                >
                  <History className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>Sanitization History</span>
                </button>

                <div className="my-1 border-t border-slate-800" />

                <button
                  type="button"
                  id="samba-verbose-resolution-btn"
                  onClick={() => {
                    onCloseDiagnosticsMenu();
                    onOpenVerboseResolution(customScanPath || defaultSharePath);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-indigo-200 hover:bg-slate-800 transition cursor-pointer"
                  title="Verbose Path Resolution Log: View raw input, normalized string, and backend std::path::Path object to verify hidden characters like \\r or trailing spaces"
                >
                  <Terminal className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>Verbose Path Log</span>
                </button>

                <button
                  type="button"
                  id="samba-toolbar-debug-stat-btn"
                  onClick={() => {
                    onCloseDiagnosticsMenu();
                    onTriggerDebugPathResolution(customScanPath || defaultSharePath);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-amber-200 hover:bg-slate-800 transition cursor-pointer"
                  title="Debug Path Resolution: Run full fs::metadata and fs::read_dir check to inspect permissions, file count, and OsString artifacts"
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Debug Resolution</span>
                </button>
              </div>
            )}
          </div>

          {/* Preview Mode Toggle Button */}
          <button
            id="samba-preview-mode-btn"
            onClick={onTogglePreviewMode}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition shadow cursor-pointer ${
              isPreviewMode
                ? 'bg-cyan-950/70 hover:bg-cyan-900/90 text-cyan-200 border-cyan-500/50 shadow-cyan-950/40'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border-slate-700'
            }`}
            title="Toggle Preview Mode: shows a floating preview card with the first 5 filenames when hovering over any folder"
          >
            {isPreviewMode ? (
              <Eye className="w-3.5 h-3.5 text-cyan-400" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>Preview Mode: {isPreviewMode ? 'ON' : 'OFF'}</span>
          </button>

          {/* Safe Scan Mode Toggle Button */}
          {onToggleSafeScan && (
            <button
              id="samba-safe-scan-toggle-btn"
              onClick={() => onToggleSafeScan(!isSafeScan)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition shadow cursor-pointer select-none ${
                isSafeScan
                  ? 'bg-emerald-950/70 hover:bg-emerald-900/90 text-emerald-200 border-emerald-500/50 shadow-emerald-950/40 ring-1 ring-emerald-500/20'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border-slate-700'
              }`}
              title={
                isSafeScan
                  ? 'Safe Scan Active: Limits scan depth to top directory levels and bypasses heavy recursive external API lookups to prevent UI lockups or black screens. Click to turn OFF.'
                  : 'Safe Scan is OFF: Scans perform deep recursive traversal with canonical API queries. Click to turn ON.'
              }
            >
              {isSafeScan ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Shield className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>Safe Scan: {isSafeScan ? 'ON' : 'OFF'}</span>
            </button>
          )}

          {/* QuickSync Shallow Scan Button */}
          {onQuickSync && (
            <button
              id="samba-quicksync-btn"
              onClick={onQuickSync}
              disabled={isQuickSyncing || isSyncing}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-semibold shadow-lg shadow-emerald-500/20 transition cursor-pointer disabled:opacity-50 select-none"
              title="QuickSync: Shallow non-recursive scan of top-level Samba directories to detect new folders instantly without re-indexing existing files"
            >
              {isQuickSyncing ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin text-amber-300" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
              )}
              <span>{isQuickSyncing ? 'QuickSyncing...' : 'QuickSync (Shallow)'}</span>
            </button>
          )}

          {/* Sync Share Media Button */}
          <button
            id="samba-sync-share-btn"
            onClick={() => onSyncSamba(customScanPath || undefined, currentDepthLimit)}
            disabled={isSyncing || isQuickSyncing}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-50 border ${
              isSafeScan
                ? 'bg-slate-800 hover:bg-slate-750 text-emerald-200 border-emerald-500/40 hover:border-emerald-500/60'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-200 border-slate-700 hover:border-slate-600'
            }`}
            title={
              isSafeScan
                ? 'Safe Scan: Fast shallow directory scan using local heuristic classification without external API stalls'
                : `Recursively scan the Samba share up to depth limit ${currentDepthLimit}, detect movies/series across any folder layout, and pull metadata`
            }
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${
                isSyncing
                  ? 'animate-spin text-emerald-400'
                  : isSafeScan
                  ? 'text-emerald-400'
                  : 'text-slate-400'
              }`}
            />
            <span>
              {isSyncing
                ? isSafeScan
                  ? 'Safe Scanning...'
                  : 'Deep Scanning...'
                : isSafeScan
                ? 'Safe Sync Share'
                : 'Full Deep Sync'}
            </span>
          </button>

          {/* Populate/Generate Large Sample Library Button (disabled unless explicitly enabled on server) */}
          <button
            id="samba-generate-large-btn"
            onClick={onOpenGenerateLibraryConfirm}
            disabled={isGeneratingLibrary || isSyncing || !sampleLibraryGeneratorEnabled}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-950/60 hover:bg-purple-900/70 text-purple-200 text-xs font-semibold border border-purple-500/40 transition shadow cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title={
              sampleLibraryGeneratorEnabled
                ? 'Generate a sample multi-thousand media file catalog inside the configured share folder (requires confirmation)'
                : 'Disabled by default to protect your share folder. Set ENABLE_SAMPLE_LIBRARY_GENERATOR=true on the server to enable.'
            }
          >
            <Sparkles className={`w-3.5 h-3.5 text-purple-300 ${isGeneratingLibrary ? 'animate-spin' : ''}`} />
            <span>{isGeneratingLibrary ? 'Writing 2,500+ Files...' : 'Populate 2,500+ Files'}</span>
          </button>

          {/* Verify Share Artwork & Persistence Button */}
          <button
            id="samba-verify-artwork-btn"
            onClick={onVerifyArtworkOnShare}
            disabled={isVerifyingArtwork}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition shadow cursor-pointer disabled:opacity-50"
            title="Verify poster.jpg and fanart.jpg files on the Samba share filesystem and create missing artwork"
          >
            <RotateCw className={`w-3.5 h-3.5 text-amber-400 ${isVerifyingArtwork ? 'animate-spin' : ''}`} />
            <span>{isVerifyingArtwork ? 'Verifying Files...' : 'Verify Share Artwork'}</span>
          </button>

          {/* Global Path Sanitizer Button */}
          <button
            id="global-path-sanitizer-btn"
            onClick={onGlobalSanitizePaths}
            disabled={isSanitizingPaths}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-950/70 hover:bg-amber-900/80 text-amber-200 text-xs font-semibold border border-amber-500/40 transition shadow cursor-pointer disabled:opacity-50"
            title="Bulk sweep SQLite database and vault state to find and fix paths containing '%20' or double-slashes in one operation"
          >
            <Shield className={`w-3.5 h-3.5 text-amber-400 ${isSanitizingPaths ? 'animate-spin' : ''}`} />
            <span>{isSanitizingPaths ? 'Sanitizing Paths...' : 'Global Path Sanitizer'}</span>
          </button>

          <button
            id="samba-refresh-btn"
            onClick={onRefreshSamba}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition shadow cursor-pointer"
            title="Re-check /Volumes mount status"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
            <span>Check /Volumes</span>
          </button>

          {internalLastScanSummary && isLastScanSummaryDismissed && (
            <button
              id="samba-show-scan-summary-btn"
              onClick={onShowLastScanSummary}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 text-xs font-semibold border border-indigo-500/40 transition shadow cursor-pointer"
              title="Show Last Scan Summary Card"
            >
              <Activity className="w-3.5 h-3.5 text-indigo-400" />
              <span>Last Scan Summary</span>
            </button>
          )}
        </div>
      </div>

      {/* Verification Status Banner */}
      {verifyStatusMessage && (
        <div className="mt-3 py-2 px-3 rounded-xl bg-slate-950/80 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{verifyStatusMessage}</span>
        </div>
      )}

      {/* Global Path Sanitizer Toast Banner */}
      {sanitizeToast && (
        <div className="mt-3 py-2 px-3 rounded-xl bg-slate-950/80 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{sanitizeToast}</span>
        </div>
      )}

      {/* Custom Folder & Advanced Scan Path Bar */}
      <div className="mt-4 pt-4 border-t border-slate-800/80 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 text-slate-400 flex-wrap">
          <div className="flex items-center gap-2">
            <FolderSearch className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Path:</span>
            <input
              id="samba-custom-scan-path"
              type="text"
              value={customScanPath}
              onChange={(e) => onChangeCustomScanPath(e.target.value)}
              placeholder={`Default: ${defaultSharePath}`}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 font-mono text-xs focus:outline-none focus:border-indigo-500 w-56"
            />
            <button
              id="samba-inspect-verbose-path-btn"
              type="button"
              onClick={() => onOpenVerboseResolution(customScanPath || defaultSharePath)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-950/80 hover:bg-indigo-900 text-indigo-300 hover:text-white border border-indigo-500/40 text-[11px] font-semibold transition cursor-pointer shrink-0 shadow-xs"
              title="Verbose Path Resolution: Inspect raw input bytes, detect hidden characters (\\r, trailing spaces), and verify backend std::path::Path"
            >
              <Terminal className="w-3.5 h-3.5 text-indigo-400" />
              <span>Verbose Log</span>
            </button>

            <button
              id="samba-debug-path-stat-btn"
              type="button"
              onClick={() => onTriggerDebugPathResolution(customScanPath || defaultSharePath)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-950/80 hover:bg-amber-900 text-amber-300 hover:text-white border border-amber-500/40 text-[11px] font-semibold transition cursor-pointer shrink-0 shadow-xs"
              title="Debug Path Resolution: Run full fs::metadata and fs::read_dir check on path and inspect OsString artifacts"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              <span>Debug Stat</span>
            </button>
          </div>

          {/* Configurable Depth Limit Controls */}
          <div className="flex items-center gap-2 border-l border-slate-800 pl-3">
            <Compass className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <label htmlFor="samba-depth-limit-input" className="text-slate-300 font-medium">
              Depth Limit:
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="samba-depth-limit-input"
                type="number"
                min={1}
                max={60}
                value={currentDepthLimit}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(60, Number(e.target.value) || 30));
                  onChangeDepthLimit(val);
                }}
                className="bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-2 py-1 text-cyan-300 font-mono text-xs w-16 text-center focus:outline-none"
                title="Configure max directory recursion depth limit (1 to 60 levels) for deep folder structures"
              />
              <span className="text-[10px] text-slate-500 font-mono">levels</span>
            </div>

            {/* Quick Depth Presets */}
            <div className="flex items-center gap-1">
              {[12, 30, 50].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeDepthLimit(preset)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition ${
                    currentDepthLimit === preset
                      ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-800'
                  }`}
                >
                  {preset === 12 ? '12 (Fast)' : preset === 30 ? '30 (Std)' : '50 (Deep)'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap">
          {isSafeScan && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-mono text-[10px]">
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              Safe Scan Active (Shallow traversal, zero API stalls)
            </span>
          )}
          <span>
            Supports any folder naming (e.g. <em>Series</em>, <em>Anime</em>, <em>Films</em>).
          </span>
        </div>
      </div>
    </div>
  );
};
