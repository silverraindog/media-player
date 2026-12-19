import React from 'react';
import { Laptop, RefreshCw, Server, ShieldAlert, ShieldCheck, Terminal, X } from 'lucide-react';
import type { SambaConfig } from '../../types';

export interface WhoAmIDiagnosticModalProps {
  isOpen: boolean;
  onClose: () => void;
  sambaConfig: SambaConfig;
  permissionPath: string;
  isQueryingWhoAmI: boolean;
  whoAmIData: any;
  processUserInfo: any;
  onRunWhoAmI: () => void;
  onFixAllPermissions: () => void;
}

export const WhoAmIDiagnosticModal: React.FC<WhoAmIDiagnosticModalProps> = ({
  isOpen,
  onClose,
  sambaConfig,
  permissionPath,
  isQueryingWhoAmI,
  whoAmIData,
  processUserInfo,
  onRunWhoAmI,
  onFixAllPermissions,
}) => {
  if (!isOpen) return null;

  const targetPath = sambaConfig.mountPath || permissionPath || `/Volumes/${sambaConfig.share || 'media'}`;
  const resolvedMountPath =
    whoAmIData?.smbConnectionContext?.resolvedMountPath ||
    sambaConfig.mountPath ||
    `/Volumes/${sambaConfig.share || 'media'}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col my-8 max-h-[90vh]">
        <div className="p-4 sm:p-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <Terminal className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">WhoAmI Active Connection Diagnostic</h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono font-bold">
                  SMB &amp; POSIX PROBE
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Queries active mount to display which system user is being used for SMB connections and local{' '}
                <code className="text-emerald-300 font-mono">/Volumes</code> path access.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6 flex-1 text-xs">
          <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="font-bold text-white block">Active Mount Target Path:</span>
              <code className="text-emerald-300 font-mono text-[11px]">{targetPath}</code>
            </div>
            <button
              onClick={onRunWhoAmI}
              disabled={isQueryingWhoAmI}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900 text-slate-950 font-bold rounded-lg flex items-center gap-2 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isQueryingWhoAmI ? 'animate-spin' : ''}`} />
              <span>{isQueryingWhoAmI ? 'Probing Target...' : 'Re-run WhoAmI Check'}</span>
            </button>
          </div>

          {whoAmIData?.success ? (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 leading-relaxed font-mono">
                <p className="font-bold text-emerald-300 mb-1">✓ Connection Identity &amp; Path Summary:</p>
                <p>{whoAmIData.summary}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                  <span className="font-bold text-indigo-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                    <Laptop className="w-3.5 h-3.5 text-indigo-400" /> POSIX Process System User
                  </span>
                  <div className="space-y-1 font-mono text-slate-300">
                    <div className="flex justify-between border-b border-slate-800/80 pb-1">
                      <span className="text-slate-400">Username:</span>
                      <span className="font-bold text-white">{whoAmIData.systemUser?.username || whoAmIData.processUser || 'nobody'}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/80 pb-1">
                      <span className="text-slate-400">UID / GID:</span>
                      <span className="text-emerald-300">{whoAmIData.systemUser?.uid ?? whoAmIData.uid ?? 65534} / {whoAmIData.systemUser?.gid ?? whoAmIData.gid ?? 65534}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/80 pb-1">
                      <span className="text-slate-400">Groups:</span>
                      <span className="text-amber-300">{whoAmIData.systemUser?.groups || '65534(nogroup)'}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/80 pb-1">
                      <span className="text-slate-400">Platform:</span>
                      <span className="text-slate-200">{whoAmIData.systemUser?.platform || whoAmIData.platform || 'linux'} ({whoAmIData.systemUser?.hostname || 'host'})</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Home Dir:</span>
                      <span className="text-slate-400 truncate max-w-[160px]" title={whoAmIData.systemUser?.homeDir || '/nonexistent'}>
                        {whoAmIData.systemUser?.homeDir || '/nonexistent'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                  <span className="font-bold text-cyan-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-cyan-400" /> Active SMB Connection Context
                  </span>
                  <div className="space-y-1 font-mono text-slate-300">
                    <div className="flex justify-between border-b border-slate-800/80 pb-1">
                      <span className="text-slate-400">Protocol:</span>
                      <span className="font-bold text-cyan-300">{whoAmIData.smbConnectionContext?.protocol || 'SMB3 / CIFS'}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/80 pb-1">
                      <span className="text-slate-400">Authenticated As:</span>
                      <span className="font-bold text-emerald-300">{whoAmIData.smbConnectionContext?.authenticatedAs || whoAmIData.systemUser?.username || 'node'}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/80 pb-1">
                      <span className="text-slate-400">Share Name:</span>
                      <span className="text-slate-200">{sambaConfig.share || 'media'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Resolved Path:</span>
                      <span className="text-slate-300 truncate max-w-[160px]" title={resolvedMountPath}>
                        {resolvedMountPath}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {whoAmIData.pathAudits && whoAmIData.pathAudits.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider font-mono flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>/Volumes Directory Access Audit Matrix</span>
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 font-mono text-[11px]">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-900 border-b border-slate-800 text-[10px] text-slate-400 uppercase">
                          <th className="p-2.5">Directory Path</th>
                          <th className="p-2.5">Status</th>
                          <th className="p-2.5">Mode</th>
                          <th className="p-2.5">Read</th>
                          <th className="p-2.5">Write</th>
                          <th className="p-2.5">Exec</th>
                          <th className="p-2.5 text-right">Items</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {whoAmIData.pathAudits.map((audit: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-900/50">
                            <td className="p-2.5 font-bold text-slate-200 truncate max-w-[200px]" title={audit.path}>
                              {audit.path}
                            </td>
                            <td className="p-2.5">
                              {audit.exists ? (
                                <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold">
                                  EXISTS
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400">
                                  MISSING
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 text-amber-300">{audit.modeHex || '-'}</td>
                            <td className="p-2.5">
                              {audit.readable ? (
                                <span className="text-emerald-400 font-bold">✓ Yes</span>
                              ) : (
                                <span className="text-rose-400 font-bold">✕ No</span>
                              )}
                            </td>
                            <td className="p-2.5">
                              {audit.writable ? (
                                <span className="text-emerald-400 font-bold">✓ Yes</span>
                              ) : (
                                <span className="text-amber-400 font-bold">Read-Only</span>
                              )}
                            </td>
                            <td className="p-2.5">
                              {audit.executable ? (
                                <span className="text-emerald-400 font-bold">✓ Yes</span>
                              ) : (
                                <span className="text-slate-500">No</span>
                              )}
                            </td>
                            <td className="p-2.5 text-right font-bold text-slate-300">{audit.itemCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : isQueryingWhoAmI ? (
            <div className="p-12 text-center bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <RefreshCw className="w-8 h-8 text-emerald-400 mx-auto animate-spin" />
              <h4 className="text-sm font-bold text-white">Querying Mount Connection Identity...</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Inspecting process POSIX credentials and performing read/write tests across target mount directories.
              </p>
            </div>
          ) : (
            <div className="p-12 text-center bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <Terminal className="w-8 h-8 text-emerald-400 mx-auto" />
              <h4 className="text-sm font-bold text-white">WhoAmI Diagnostic Tool Ready</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Click <strong>&ldquo;Re-run WhoAmI Check&rdquo;</strong> above to test access as system user{' '}
                <code className="text-emerald-300 font-mono font-bold">{processUserInfo?.processUser || 'node'}</code> across your SMB mounts.
              </p>
            </div>
          )}
        </div>

        <div className="p-3.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs">
          <button
            onClick={() => {
              onClose();
              onFixAllPermissions();
            }}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4 text-slate-950" />
            <span>Fix All Mount Permissions</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition cursor-pointer"
          >
            Close Diagnostic
          </button>
        </div>
      </div>
    </div>
  );
};
