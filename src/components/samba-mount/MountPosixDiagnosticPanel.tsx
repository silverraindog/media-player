import React from 'react';
import {
  FolderTree,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  AlertTriangle,
  XCircle,
  Info,
  Terminal,
  Copy,
  Check,
  Zap,
  Laptop,
} from 'lucide-react';
import { SambaConfig } from '../../types';

export interface MountAccessResultState {
  checked: boolean;
  accessible: boolean;
  accessDenied: boolean;
  exists: boolean;
  readable: boolean;
  writable: boolean;
  rawPath: string;
  resolvedPath: string;
  isDirectory?: boolean;
  fileCount?: number;
  errorCode?: string | null;
  message?: string;
}

export interface ProcessUserInfoState {
  processUser: string;
  uid: number;
  gid: number;
  platform: string;
  envUser: string;
  customMountsStatus: Record<
    string,
    { exists: boolean; readable: boolean; writable: boolean; fileCount: number; error: string | null }
  >;
  explanation: string;
}

interface MountPosixDiagnosticPanelProps {
  sambaConfig: SambaConfig;
  activeMountTarget: string;
  isCheckingMountAccess: boolean;
  mountAccessResult: MountAccessResultState | null;
  isTroubleshootOpen: boolean;
  setIsTroubleshootOpen: (open: boolean) => void;
  onCheckMountAccess: (targetOverride?: string) => void;
  onFixPermissionsForPath: (path: string) => void;
  isFixingPermissions: boolean;
  onVerifyHostPath: (path: string) => void;
  isVerifyingHostPath: boolean;
  copiedKey: string | null;
  onCopy: (text: string, key: string) => void;
  processUserInfo: ProcessUserInfoState | null;
  onRefreshProcessUserInfo: () => void;
}

export const MountPosixDiagnosticPanel: React.FC<MountPosixDiagnosticPanelProps> = ({
  sambaConfig,
  activeMountTarget,
  isCheckingMountAccess,
  mountAccessResult,
  isTroubleshootOpen,
  setIsTroubleshootOpen,
  onCheckMountAccess,
  onFixPermissionsForPath,
  isFixingPermissions,
  onVerifyHostPath,
  isVerifyingHostPath,
  copiedKey,
  onCopy,
  processUserInfo,
  onRefreshProcessUserInfo,
}) => {
  return (
    <>
      <div className="bg-slate-900/90 border border-indigo-500/30 rounded-xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <FolderTree className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-white">Mount Path POSIX Diagnostic</h2>
                {isCheckingMountAccess ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700">
                    <RefreshCw className="w-3 h-3 animate-spin text-indigo-400" />
                    Checking fs.access...
                  </span>
                ) : mountAccessResult ? (
                  mountAccessResult.accessible ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      Verified
                    </span>
                  ) : mountAccessResult.accessDenied ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-xs">
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                      Access Denied ({mountAccessResult.errorCode || 'EACCES'})
                    </span>
                  ) : mountAccessResult.exists ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      Unreadable
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-rose-950/40 text-rose-300 border border-rose-800/50">
                      <XCircle className="w-3.5 h-3.5 text-rose-400" />
                      Path Not Found
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-800 text-slate-400 border border-slate-700">
                    Unchecked
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Runs explicit <code className="text-indigo-300 font-mono">fs.access</code> checks on active mount path to identify permission blocks and path mapping drift.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setIsTroubleshootOpen(!isTroubleshootOpen)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                isTroubleshootOpen
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-indigo-300 border-slate-700'
              }`}
              title="Click to view detailed path resolution and troubleshooting"
            >
              <Info className="w-3.5 h-3.5" />
              <span>{isTroubleshootOpen ? 'Hide Troubleshoot' : 'Troubleshoot'}</span>
            </button>

            <button
              type="button"
              onClick={() => onCheckMountAccess()}
              disabled={isCheckingMountAccess}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
              title="Execute explicit fs.access read/write check on current mount"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingMountAccess ? 'animate-spin' : ''}`} />
              <span>Re-check Access</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
          <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl space-y-1">
            <span className="text-[10px] text-slate-500 font-bold uppercase block">Configured Mount Target</span>
            <div className="text-white font-semibold break-all">
              {activeMountTarget || '[Not Set]'}
            </div>
          </div>
          <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl space-y-1">
            <span className="text-[10px] text-indigo-400 font-bold uppercase block">Resolved OS Absolute Path</span>
            <div className="text-indigo-200 font-semibold break-all">
              {mountAccessResult?.resolvedPath || activeMountTarget || 'Resolving...'}
            </div>
          </div>
        </div>

        {isTroubleshootOpen && (
          <div className="p-4 bg-slate-950/90 border border-indigo-500/30 rounded-xl space-y-4 text-xs font-mono animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-indigo-300 font-bold uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Terminal className="w-4 h-4 text-indigo-400" />
                Path Mapping &amp; Troubleshooting Details
              </span>
              <span className="text-[10px] text-slate-500">
                Generated via Node.js path.resolve &amp; fs.accessSync
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400">Raw Input Path:</span>
                <span className="text-amber-300 select-all font-bold">{mountAccessResult?.rawPath || activeMountTarget}</span>
              </div>
              <div className="flex items-center justify-between bg-indigo-950/30 p-2.5 rounded-lg border border-indigo-900/40">
                <span className="text-slate-400">Absolute Resolved OS Path:</span>
                <div className="flex items-center gap-2">
                  <span className="text-indigo-200 select-all font-bold">{mountAccessResult?.resolvedPath || activeMountTarget}</span>
                  <button
                    type="button"
                    onClick={() => onCopy(mountAccessResult?.resolvedPath || activeMountTarget, 'resolved_path')}
                    className="p-1 rounded hover:bg-slate-800 text-indigo-400 cursor-pointer"
                    title="Copy resolved path"
                  >
                    {copiedKey === 'resolved_path' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
              <div className="p-2 rounded bg-slate-900 border border-slate-800 flex flex-col">
                <span className="text-slate-500 text-[10px]">Exists on Disk</span>
                <span className={mountAccessResult?.exists ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                  {mountAccessResult?.exists ? '✓ True' : '✕ False'}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-slate-800 flex flex-col">
                <span className="text-slate-500 text-[10px]">Read (fs.constants.R_OK)</span>
                <span className={mountAccessResult?.readable ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                  {mountAccessResult?.readable ? '✓ Granted' : '✕ Denied'}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-slate-800 flex flex-col">
                <span className="text-slate-500 text-[10px]">Write (fs.constants.W_OK)</span>
                <span className={mountAccessResult?.writable ? 'text-blue-400 font-bold' : 'text-amber-400 font-bold'}>
                  {mountAccessResult?.writable ? '✓ Writable' : 'Read-Only'}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-slate-800 flex flex-col">
                <span className="text-slate-500 text-[10px]">Item Count / Type</span>
                <span className="text-slate-200 font-bold">
                  {mountAccessResult?.isDirectory ? `${mountAccessResult?.fileCount ?? 0} files` : 'File'}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800 text-[11px] text-slate-300 space-y-1.5 font-sans">
              <strong className="text-indigo-300 block font-mono uppercase text-[10px]">Troubleshooting Guidance:</strong>
              {activeMountTarget.startsWith('//') || activeMountTarget.startsWith('\\\\') || activeMountTarget.startsWith('smb://') ? (
                <p className="text-amber-300 leading-relaxed">
                  ⚠️ <strong>Network UNC Pointer Detected:</strong> You entered a network UNC path (<code className="font-mono text-xs">{activeMountTarget}</code>). Node.js and desktop file system APIs require a mounted POSIX directory. On macOS, mount your share via Finder (Cmd+K), which exposes it at <code className="font-mono text-xs">/Volumes/{sambaConfig.share || 'media'}</code>, or set the local folder path directly.
                </p>
              ) : !mountAccessResult?.exists ? (
                <p className="text-rose-300 leading-relaxed">
                  ❌ <strong>Path does not exist on host:</strong> The resolved path <code className="font-mono text-xs text-white">{mountAccessResult?.resolvedPath || activeMountTarget}</code> was not found on this machine's filesystem. Please verify spelling, user directory names, or mount status.
                </p>
              ) : mountAccessResult?.accessDenied ? (
                <p className="text-rose-300 leading-relaxed">
                  🛑 <strong>Access Denied (POSIX Permission Error):</strong> The target folder exists, but the process does not have read permissions ({mountAccessResult?.errorCode || 'EACCES'}). Click "Fix Permissions (chmod 775)" below or run <code className="font-mono text-xs">chmod -R 775 {mountAccessResult?.resolvedPath}</code> in Terminal.
                </p>
              ) : (
                <p className="text-emerald-300 leading-relaxed">
                  ✅ <strong>Path Mapping Verified:</strong> Absolute host path <code className="font-mono text-xs text-white">{mountAccessResult?.resolvedPath}</code> is verified readable by the system process. Folder traversal will succeed without permission blocks.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-1 font-sans">
              <button
                type="button"
                onClick={() => onFixPermissionsForPath(mountAccessResult?.resolvedPath || activeMountTarget)}
                disabled={isFixingPermissions}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Fix Permissions (chmod 775)</span>
              </button>

              <button
                type="button"
                onClick={() => onVerifyHostPath(mountAccessResult?.resolvedPath || activeMountTarget)}
                disabled={isVerifyingHostPath}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isVerifyingHostPath ? 'animate-spin' : ''}`} />
                <span>Re-verify Path</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {processUserInfo && (
        <div className="bg-slate-900/90 border border-indigo-500/30 rounded-xl p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                <Laptop className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-white">Access User & Mount System Diagnostics</h2>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    User: {processUserInfo.processUser}
                  </span>
                  {processUserInfo.uid !== -1 && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                      UID: {processUserInfo.uid} / GID: {processUserInfo.gid}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Answers what user account the app uses to read/write local mounts and SMB network drives.
                </p>
              </div>
            </div>
            <button
              onClick={onRefreshProcessUserInfo}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-center"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Access Check</span>
            </button>
          </div>

          <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-2 text-xs text-slate-300">
            <p className="leading-relaxed">
              <strong className="text-indigo-300 font-semibold">Local Mounts Access Context:</strong> Local folder operations under <code className="bg-slate-900 px-1 py-0.5 rounded font-mono text-indigo-200">/Volumes</code> (such as <code className="bg-slate-900 px-1 py-0.5 rounded font-mono text-indigo-200">/Volumes/media/Series</code> or custom paths) are executed directly as host POSIX user <code className="bg-slate-900 px-1 py-0.5 rounded font-mono text-emerald-300">{processUserInfo.processUser}</code> (UID {processUserInfo.uid !== -1 ? processUserInfo.uid : 'N/A'}).
            </p>
            <p className="leading-relaxed text-slate-400">
              <strong className="text-blue-300 font-semibold">Network SMB Access Context:</strong> Direct TCP SMB socket connections (ports 445/139) authenticate using your configured Samba credentials (<code className="bg-slate-900 px-1 py-0.5 rounded font-mono text-blue-300">{sambaConfig.isGuest ? 'guest / anonymous' : (sambaConfig.username || 'authenticated user')}</code>).
            </p>
          </div>

          {processUserInfo.customMountsStatus && Object.keys(processUserInfo.customMountsStatus).length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Target Directory Access Probe
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Object.entries(processUserInfo.customMountsStatus).map(([mPath, status]) => (
                  <div key={mPath} className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-white truncate max-w-[220px]" title={mPath}>
                        {mPath}
                      </span>
                      {status.exists ? (
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          FOUND ON DISK
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                          NOT MOUNTED / MISSING
                        </span>
                      )}
                    </div>

                    {status.exists ? (
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] ${status.readable ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-red-950 text-red-300 border border-red-800'}`}>
                          {status.readable ? '✓ Readable' : '✕ Permission Denied'}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] ${status.writable ? 'bg-blue-950 text-blue-300 border border-blue-800' : 'bg-amber-950 text-amber-300 border border-amber-800'}`}>
                          {status.writable ? '✓ Writable' : 'Read-Only'}
                        </span>
                        <span className="text-slate-400 ml-auto font-mono text-[10px]">
                          {status.fileCount} items
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1.5 text-[11px] text-slate-400">
                        <p className="text-amber-300 font-semibold flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0" />
                          <span>Path not mounted at local mount target</span>
                        </p>
                        <div className="p-2 bg-slate-900 rounded border border-slate-800 space-y-1 font-mono text-[10px]">
                          <div className="flex items-center justify-between text-slate-300">
                            <span>macOS Finder (Cmd+K):</span>
                            <button
                              onClick={() => onCopy(`smb://${sambaConfig.server || '192.168.1.25'}/${sambaConfig.share || 'media'}`, 'smb_mac')}
                              className="text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer font-sans"
                            >
                              {copiedKey === 'smb_mac' ? '✓ Copied' : 'Copy'}
                            </button>
                          </div>
                          <code className="text-emerald-300 block truncate">smb://{sambaConfig.server || '192.168.1.25'}/{sambaConfig.share || 'media'}</code>

                          <div className="flex items-center justify-between text-slate-300 pt-1">
                            <span>Windows Explorer:</span>
                            <button
                              onClick={() => onCopy(`\\\\${sambaConfig.server || '192.168.1.25'}\\${sambaConfig.share || 'media'}`, 'smb_win')}
                              className="text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer font-sans"
                            >
                              {copiedKey === 'smb_win' ? '✓ Copied' : 'Copy'}
                            </button>
                          </div>
                          <code className="text-blue-300 block truncate">\\\\{sambaConfig.server || '192.168.1.25'}\\{sambaConfig.share || 'media'}</code>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
