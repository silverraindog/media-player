import React from 'react';
import { Zap, FolderOpen, HardDrive } from 'lucide-react';
import { SambaConfig } from '../../types';

interface SystemMountsSidebarProps {
  connectionDetails: any;
  systemVolumes: any[];
  isDesktopApp: boolean;
  setSambaConfig: (config: SambaConfig | ((prev: SambaConfig) => SambaConfig)) => void;
  onShowSuccess: (msg: string) => void;
}

export const SystemMountsSidebar: React.FC<SystemMountsSidebarProps> = ({
  connectionDetails,
  systemVolumes,
  isDesktopApp,
  setSambaConfig,
  onShowSuccess,
}) => {
  return (
    <div className="space-y-6">
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-400" />
          Connection Diagnostics
        </h3>

        {connectionDetails ? (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Server Target:</span>
              <span className="font-mono text-slate-200">{connectionDetails.server}:{connectionDetails.port}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Share Resource:</span>
              <span className="font-mono text-slate-200">/{connectionDetails.share}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Protocol:</span>
              <span className="text-slate-200">{connectionDetails.protocol || 'SMB3'}</span>
            </div>
            {connectionDetails.latencyMs && (
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Round-Trip Latency:</span>
                <span className="text-emerald-400 font-mono">{connectionDetails.latencyMs} ms</span>
              </div>
            )}
            <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 text-xs">
              <p className={connectionDetails.connected ? 'text-emerald-400' : 'text-rose-400'}>
                {connectionDetails.message || connectionDetails.error || (connectionDetails.connected ? 'Probe completed successfully.' : 'Probe failed.')}
              </p>
            </div>
          </div>
        ) : (
          <div className="text-center py-6 text-slate-500 text-xs">
            Click <strong>"Test Connection"</strong> to run a network socket probe against the configured Samba server.
          </div>
        )}
      </div>

      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-blue-400" />
            Detected System Mounts
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            {systemVolumes ? systemVolumes.length : 0} detected
          </span>
        </div>

        {systemVolumes && systemVolumes.length > 0 ? (
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {systemVolumes.map((vol, idx) => (
              <div
                key={idx}
                onClick={() => {
                  if (vol.name) {
                    const targetPath = vol.path || `/Volumes/${vol.name}`;
                    setSambaConfig((prev) => ({
                      ...prev,
                      share: vol.name,
                      mountPath: targetPath,
                      baseMountPath: targetPath,
                    }));
                    onShowSuccess(`Adopted system volume: "${vol.name}" as active mount path`);
                  }
                }}
                className="p-2.5 bg-slate-950 hover:bg-slate-800/80 border border-slate-800 rounded-lg cursor-pointer transition-colors flex items-center justify-between text-xs group"
              >
                <div className="flex items-center gap-2 truncate">
                  <HardDrive className="w-4 h-4 text-slate-400 group-hover:text-blue-400 flex-shrink-0 transition-colors" />
                  <span className="font-medium text-slate-200 truncate">{vol.name}</span>
                </div>
                <span className="text-slate-500 font-mono text-[11px] truncate max-w-[120px]">{vol.path}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-3 bg-slate-950/60 rounded-lg border border-slate-800 space-y-1.5 text-xs text-slate-400">
            <p>
              {isDesktopApp
                ? 'No external SMB network mounts currently detected in standard /Volumes directory.'
                : 'Desktop bridge active. Mount your Samba share in Finder (⌘K) to index files at full local bus speed.'}
            </p>
            <p className="text-[11px] text-blue-300">
              Tip: Register your custom local directory in the <strong>Custom Mount Paths</strong> section above.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
