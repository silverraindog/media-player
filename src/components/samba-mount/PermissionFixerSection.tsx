import React from 'react';
import {
  ShieldCheck,
  FolderOpen,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Zap,
  ShieldAlert,
  Network,
  Terminal,
} from 'lucide-react';
import { SambaConfig } from '../../types';

interface PermissionFixerSectionProps {
  sambaConfig: SambaConfig;
  permissionPath: string;
  setPermissionPath: (val: string) => void;
  isVerifyingHostPath: boolean;
  hostPathVerifyResult: { checked: boolean; exists: boolean; message: string; details?: any } | null;
  isFixingPermissions: boolean;
  onFixPermissions: () => void;
  onFixAllPermissions: () => void;
  isRunningNetworkProbe: boolean;
  onRunNetworkProbe: () => void;
  networkProbeResult: { success: boolean; output: string } | null;
  onVerifyHostPath: (path: string) => void;
  permissionResult: { success: boolean; message: string; fixedDirs?: number; fixedFiles?: number } | null;
  permissionLogs: string[];
  onClearLogs: () => void;
}

export const PermissionFixerSection: React.FC<PermissionFixerSectionProps> = ({
  sambaConfig,
  permissionPath,
  setPermissionPath,
  isVerifyingHostPath,
  hostPathVerifyResult,
  isFixingPermissions,
  onFixPermissions,
  onFixAllPermissions,
  isRunningNetworkProbe,
  onRunNetworkProbe,
  networkProbeResult,
  onVerifyHostPath,
  permissionResult,
  permissionLogs,
  onClearLogs,
}) => {
  return (
    <div id="automated-permission-fixer" className="bg-slate-900/90 border border-amber-500/30 rounded-xl p-6 shadow-xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Automated Permission Fixer</h2>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
                POSIX 0775 Correction
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              One-click correction for common SMB read-only issues, read locks, and <code className="text-amber-300 font-mono">EACCES: Permission denied</code> errors during scan cycles.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
        <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
          Target Directory Path
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <FolderOpen className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={permissionPath}
              onChange={(e) => setPermissionPath(e.target.value)}
              placeholder="e.g. /Volumes/media or /mnt/samba"
              className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg pl-9 pr-3 py-2 text-xs text-white font-mono placeholder-slate-500"
            />
            <div className="absolute right-3 top-2.5">
              {isVerifyingHostPath ? (
                <RefreshCw className="w-4 h-4 text-slate-500 animate-spin" />
              ) : hostPathVerifyResult ? (
                hostPathVerifyResult.exists ? (
                  <span title="Path verified accessible">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  </span>
                ) : (
                  <span title={`Path broken: ${hostPathVerifyResult.message}`}>
                    <XCircle className="w-4 h-4 text-rose-500" />
                  </span>
                )
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onFixPermissions}
              disabled={isFixingPermissions || !permissionPath.trim()}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 active:bg-slate-800 disabled:opacity-50 text-amber-300 font-semibold text-xs rounded-lg transition border border-amber-500/30 flex items-center justify-center gap-1.5 cursor-pointer"
              title="Execute chmod 775 on target directory"
            >
              <Zap className={`w-3.5 h-3.5 text-amber-400 ${isFixingPermissions ? 'animate-spin' : ''}`} />
              <span>Fix Target</span>
            </button>

            <button
              type="button"
              onClick={onFixAllPermissions}
              disabled={isFixingPermissions}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 active:bg-amber-700 disabled:bg-amber-900 text-slate-950 font-bold text-xs rounded-lg transition shadow-md flex items-center justify-center gap-2 cursor-pointer"
              title="Bulk sweep all registered and detected Samba shares to fix read-only permission errors"
            >
              <ShieldAlert className={`w-4 h-4 text-slate-950 ${isFixingPermissions ? 'animate-spin' : ''}`} />
              <span>{isFixingPermissions ? 'Fixing All Permissions...' : 'Fix All Permissions'}</span>
            </button>

            <button
              type="button"
              onClick={onRunNetworkProbe}
              disabled={isRunningNetworkProbe}
              className="px-4 py-2 bg-indigo-950 hover:bg-indigo-900 active:bg-indigo-950 disabled:opacity-50 text-indigo-300 font-semibold text-xs rounded-lg transition border border-indigo-500/30 flex items-center justify-center gap-1.5 cursor-pointer"
              title="Run network probe diagnostics (nmblookup / smbclient)"
            >
              <Network className={`w-3.5 h-3.5 text-indigo-400 ${isRunningNetworkProbe ? 'animate-spin' : ''}`} />
              <span>{isRunningNetworkProbe ? 'Probing...' : 'Network Probe'}</span>
            </button>
          </div>
        </div>

        {networkProbeResult && (
          <div className={`mt-2 p-3 rounded-lg text-xs font-mono ${networkProbeResult.success ? 'bg-emerald-950/20 text-emerald-300 border border-emerald-800' : 'bg-rose-950/20 text-rose-300 border border-rose-800'}`}>
            <strong>{networkProbeResult.success ? 'Probe Success:' : 'Probe Failed:'}</strong>
            <pre className="whitespace-pre-wrap mt-1">{networkProbeResult.output}</pre>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
          <span className="text-[11px] text-slate-500">Target Presets:</span>
          <button
            type="button"
            onClick={() => {
              const p = (sambaConfig.hostPath || sambaConfig.mountPath || `/Volumes/${sambaConfig.share || 'media'}`).trim();
              setPermissionPath(p);
              onVerifyHostPath(p);
            }}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/60 rounded text-[11px] font-mono transition cursor-pointer"
          >
            Current Active Share
          </button>
          <button
            type="button"
            onClick={() => {
              setPermissionPath('/Volumes/media');
              onVerifyHostPath('/Volumes/media');
            }}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/60 rounded text-[11px] font-mono transition cursor-pointer"
          >
            /Volumes/media
          </button>
        </div>
      </div>

      {permissionResult && (
        <div className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
          permissionResult.success
            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
            : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
        }`}>
          <div className="flex items-center gap-2">
            {permissionResult.success ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-rose-400" />}
            <span>{permissionResult.message}</span>
          </div>
          {permissionResult.fixedDirs !== undefined && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800">
              {permissionResult.fixedDirs} dirs & {permissionResult.fixedFiles} files corrected
            </span>
          )}
        </div>
      )}

      {permissionLogs.length > 0 && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2 font-mono text-xs">
          <div className="flex items-center justify-between text-slate-400 text-[11px] pb-2 border-b border-slate-800">
            <span className="flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-amber-400" />
              <span>Permission Fixer Terminal Log</span>
            </span>
            <button
              onClick={onClearLogs}
              className="hover:text-white transition cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1 text-slate-300 text-[11px]">
            {permissionLogs.map((log, idx) => (
              <div key={idx} className={log.includes('[SUCCESS]') || log.includes('[OK]') ? 'text-emerald-400' : log.includes('[WARN]') ? 'text-amber-300' : log.includes('[ERROR]') ? 'text-rose-400' : 'text-slate-300'}>
                {log}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
