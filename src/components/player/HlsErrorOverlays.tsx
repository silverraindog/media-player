import React from 'react';
import { RefreshCw, Play, AlertTriangle, RotateCcw, X } from 'lucide-react';

export interface HlsErrorOverlaysProps {
  hlsStatus: 'initializing' | 'streaming' | 'buffering' | 'error';
  isRecovering: boolean;
  isSlowInitializing: boolean;
  probeError: string | null;
  probeLoading: boolean;
  streamError: string | null;
  onSwitchDirect?: () => void;
  onForceSoftwareH264: () => void;
  onManualStartPlayback: () => void;
  onReprobe: () => void;
  onDismissProbeError: () => void;
  onRetryTranscode: () => void;
  onForceRestartStream: () => void;
  onDismissStreamError: () => void;
}

export const HlsErrorOverlays: React.FC<HlsErrorOverlaysProps> = ({
  hlsStatus,
  isRecovering,
  isSlowInitializing,
  probeError,
  probeLoading,
  streamError,
  onSwitchDirect,
  onForceSoftwareH264,
  onManualStartPlayback,
  onReprobe,
  onDismissProbeError,
  onRetryTranscode,
  onForceRestartStream,
  onDismissStreamError,
}) => {
  return (
    <>
      {(hlsStatus === 'initializing' || hlsStatus === 'buffering' || isRecovering) && (
        <div className="absolute inset-0 z-20 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center animate-spin mb-3">
            <RefreshCw className="w-6 h-6" />
          </div>
          <div className="text-sm font-semibold text-white">
            {isRecovering
              ? 'Restarting FFmpeg Stream & Resuming...'
              : hlsStatus === 'initializing'
                ? 'Spawning FFmpeg HLS Transcoder...'
                : 'Buffering HLS Segments...'}
          </div>
          <div className="text-xs text-slate-400 mt-1 max-w-sm">
            {isRecovering
              ? 'Auto-recovering from stream decode or network interruption'
              : 'Analyzing media format via ffprobe and dynamically generating MPEG-TS chunks'}
          </div>
          {isSlowInitializing && (
            <div className="mt-4 p-3 bg-indigo-950/80 border border-indigo-700/60 rounded-xl max-w-sm flex flex-col items-center gap-2">
              <span className="text-xs text-indigo-200 font-medium">
                Transcoding high-bitrate media into HLS stream chunks...
              </span>
              <div className="flex items-center gap-2 flex-wrap justify-center">
                {onSwitchDirect && (
                  <button
                    onClick={onSwitchDirect}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow transition-colors flex items-center gap-1"
                  >
                    <span>⚡ Switch to Direct / Express Stream</span>
                  </button>
                )}
                <button
                  onClick={onForceSoftwareH264}
                  className="px-2.5 py-1 bg-indigo-700 hover:bg-indigo-600 text-white rounded-lg text-xs font-medium transition-colors"
                >
                  Force Software H.264
                </button>
              </div>
            </div>
          )}
          {hlsStatus === 'initializing' && !isSlowInitializing && (
            <button
              onClick={onManualStartPlayback}
              className="mt-4 px-3 py-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-xs text-white font-medium border border-indigo-500 shadow transition-colors flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 fill-white" /> Start Playback
            </button>
          )}
        </div>
      )}

      {probeError && !streamError && (
        <div
          id="hls-probe-retry-banner"
          className="absolute inset-x-6 top-16 z-30 bg-amber-950/95 border border-amber-700/70 rounded-xl p-3.5 shadow-2xl flex items-start gap-3 text-amber-100 backdrop-blur-md"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs min-w-0">
            <div className="font-semibold text-white">Stream Metadata Probe Failed</div>
            <p className="mt-0.5 text-amber-200/90 break-words">{probeError}</p>
            <div className="flex items-center gap-2 mt-2.5 flex-wrap">
              <button
                onClick={onReprobe}
                disabled={probeLoading}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${probeLoading ? 'animate-spin' : ''}`} />
                Re-probe Streams
              </button>
              {onSwitchDirect && (
                <button
                  onClick={onSwitchDirect}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors"
                >
                  Direct Stream
                </button>
              )}
            </div>
          </div>
          <button
            onClick={onDismissProbeError}
            className="p-1 rounded-lg text-amber-300 hover:text-white hover:bg-amber-900/60 transition-colors shrink-0"
            title="Dismiss probe warning"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {streamError && (
        <div
          id="hls-stream-retry-banner"
          className="absolute inset-x-6 top-16 z-30 bg-rose-950/95 border border-rose-800 rounded-xl p-4 shadow-2xl flex items-start gap-3 text-rose-200 backdrop-blur-md"
        >
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs">
            <div className="font-bold text-sm text-white">HLS Playback Interruption</div>
            <p className="mt-1">{streamError}</p>
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              {onSwitchDirect && (
                <button
                  onClick={onSwitchDirect}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow transition-colors flex items-center gap-1"
                >
                  <span>⚡ Switch to Direct / Express Stream</span>
                </button>
              )}
              <button
                onClick={onRetryTranscode}
                className="px-3 py-1.5 bg-rose-700 hover:bg-rose-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Transcode (Software H.264)
              </button>
              <button
                onClick={onForceRestartStream}
                className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Force Restart Stream
              </button>
            </div>
          </div>
          <button
            onClick={onDismissStreamError}
            className="p-1 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition-colors shrink-0"
            title="Dismiss error banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
};
