import React from 'react';
import { Radio, CheckCircle, Zap, RefreshCw } from 'lucide-react';
import { SambaConfig } from '../../types';

export interface MediaPlayerFooterProps {
  sambaConfig: SambaConfig;
  activeFilePath: string;
  hardwareAccel: boolean;
  useTranscode: boolean;
  connectionStatus: string | null;
  isTestingConnection: boolean;
  onRunConnectionTest?: () => void;
  onOpenMountSettings?: () => void;
}

export const MediaPlayerFooter: React.FC<MediaPlayerFooterProps> = ({
  sambaConfig,
  activeFilePath,
  hardwareAccel,
  useTranscode,
  connectionStatus,
  isTestingConnection,
  onRunConnectionTest,
  onOpenMountSettings,
}) => {
  return (
    <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
      <div className="flex items-center gap-3 flex-wrap">
        <span className="flex items-center gap-1.5">
          <Radio className="w-3.5 h-3.5 text-emerald-400" />
          <span>
            Share:{' '}
            <strong className="text-slate-200">
              {sambaConfig.mountPath ||
                sambaConfig.baseMountPath ||
                sambaConfig.hostPath ||
                `//${sambaConfig.server}/${sambaConfig.share}`}
            </strong>
          </span>
          {activeFilePath && (
            <span
              className="text-slate-400 font-mono text-[11px] truncate max-w-[180px] sm:max-w-xs"
              title={activeFilePath}
            >
              ({activeFilePath.split('/').pop()})
            </span>
          )}
        </span>
        <span className="px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-800 text-[11px] flex items-center gap-1 font-mono">
          <CheckCircle className="w-3 h-3 text-emerald-400" />
          Direct File Source (No API proxy)
        </span>
        <span className="px-2 py-0.5 rounded bg-cyan-950/70 text-cyan-300 border border-cyan-800 text-[11px] flex items-center gap-1 font-mono">
          <Zap className="w-3 h-3 text-cyan-400" />
          Sliding-Window Buffer (HW Accel: {hardwareAccel ? 'GPU' : 'CPU'})
        </span>
        {useTranscode && (
          <span className="px-2 py-0.5 rounded bg-amber-900/60 text-amber-300 border border-amber-800 text-[11px]">
            Active Mode: Real-time Transcoding
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {connectionStatus && (
          <span className="text-[11px] text-slate-300 flex items-center gap-1">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
            {connectionStatus}
          </span>
        )}
        {onRunConnectionTest && (
          <button
            onClick={onRunConnectionTest}
            disabled={isTestingConnection}
            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs transition-colors flex items-center gap-1 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isTestingConnection ? 'animate-spin' : ''}`} />
            Test SMB
          </button>
        )}
        {onOpenMountSettings && (
          <button
            onClick={onOpenMountSettings}
            className="px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/30 rounded text-xs transition-colors"
          >
            Mount Settings
          </button>
        )}
      </div>
    </div>
  );
};
