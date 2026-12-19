import React from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Network,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';
import { extractCleanLocalPath } from '../../utils/pathSanitizer';
import type { SambaConfig } from '../../types';
import type {
  BufferHealthReport,
  NetworkProbeStats,
  VideoSrcDiagnostic,
} from '../MediaPlayerModal';

export type DiagnosticOverlayView = 'stats' | 'protocol' | 'network' | 'videosrc' | 'buffer';

export interface MediaPlayerDiagnosticOverlayProps {
  diagView: DiagnosticOverlayView;
  setDiagView: (view: DiagnosticOverlayView) => void;
  pipelineHealth: { fps: number; latency: number };
  bufferHealthReport: BufferHealthReport | null;
  bufferSecondsRemaining: number;
  autoReloadCount: number;
  autoReloadNotice: string | null;
  transcodeStatus: { state: string; progressPercent: number; message?: string };
  triggerAutoReload: (reason: string) => void;
  pathHealth: any;
  activeFilePath: string;
  sambaConfig: SambaConfig;
  handleNativeFallback: (pathOverride?: string) => void;
  setUseTranscode: (val: boolean) => void;
  setPlaybackError: (err: string | null) => void;
  networkStats: NetworkProbeStats | null;
  isProbingNetwork: boolean;
  runNetworkProbe: (overrideUrl?: string) => void;
  streamUrl: string;
  copyToClipboard: (text: string, key: string) => void;
  copiedKey: string | null;
  videoSrcReport: VideoSrcDiagnostic | null;
  inspectVideoSrc: () => void;
  setFallbackPlaybackUrl: (url: string | null) => void;
  setPlayerEngine: (engine: 'hls' | 'direct' | 'matroska') => void;
  playerEngine: string;
}

export const MediaPlayerDiagnosticOverlay: React.FC<MediaPlayerDiagnosticOverlayProps> = ({
  diagView,
  setDiagView,
  pipelineHealth,
  bufferHealthReport,
  bufferSecondsRemaining,
  autoReloadCount,
  autoReloadNotice,
  transcodeStatus,
  triggerAutoReload,
  pathHealth,
  activeFilePath,
  sambaConfig,
  handleNativeFallback,
  setUseTranscode,
  setPlaybackError,
  networkStats,
  isProbingNetwork,
  runNetworkProbe,
  streamUrl,
  copyToClipboard,
  copiedKey,
  videoSrcReport,
  inspectVideoSrc,
  setFallbackPlaybackUrl,
  setPlayerEngine,
  playerEngine,
}) => {
  return (
    <div className="absolute top-16 left-4 z-40 bg-black/85 backdrop-blur-md border border-slate-700/80 rounded-xl p-3 sm:p-4 w-80 sm:w-96 md:w-[450px] max-h-[82vh] overflow-y-auto text-xs font-mono text-slate-300 shadow-2xl">
      {/* Overlay Header & Tabs */}
      <div className="flex items-center justify-between mb-3 border-b border-slate-700/80 pb-2">
        <h4 className="font-semibold text-white flex items-center gap-1.5 truncate">
          <Activity className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="truncate">
            {diagView === 'stats' && 'Live Playback Metrics'}
            {diagView === 'buffer' && 'Buffer Health & Stall Inspector'}
            {diagView === 'protocol' && 'Tauri Protocol Debugger'}
            {diagView === 'network' && 'HTTP 206 Network Monitor'}
            {diagView === 'videosrc' && 'HTML <video src> Inspector'}
          </span>
        </h4>
        <div className="flex gap-1 bg-slate-900 border border-slate-800 p-0.5 rounded-lg shrink-0">
          <button
            onClick={() => setDiagView('stats')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${diagView === 'stats' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}
          >
            Stats
          </button>
          <button
            onClick={() => setDiagView('buffer')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${diagView === 'buffer' ? 'bg-emerald-600/40 text-emerald-200 border border-emerald-500/50' : 'text-slate-400 hover:text-slate-200'}`}
            title="Buffer Health & Stall Diagnosis"
          >
            <Activity className="w-3 h-3 text-emerald-400" />
            <span>Buffer</span>
          </button>
          <button
            onClick={() => setDiagView('protocol')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${diagView === 'protocol' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}
          >
            Proto
          </button>
          <button
            onClick={() => {
              setDiagView('network');
              if (!networkStats) runNetworkProbe();
            }}
            className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${diagView === 'network' ? 'bg-cyan-600/40 text-cyan-200 border border-cyan-500/50' : 'text-slate-400 hover:text-slate-200'}`}
            title="Network Monitor: Content-Range and Accept-Ranges"
          >
            <Network className="w-3 h-3" />
            <span>Net</span>
          </button>
          <button
            onClick={() => {
              setDiagView('videosrc');
              inspectVideoSrc();
            }}
            className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${diagView === 'videosrc' ? 'bg-amber-600/40 text-amber-200 border border-amber-500/50' : 'text-slate-400 hover:text-slate-200'}`}
            title="Resolved DOM video element src logger"
          >
            <Eye className="w-3 h-3" />
            <span>DOM Src</span>
          </button>
        </div>
      </div>

      {/* 1. Stats View */}
      {diagView === 'stats' && (
        <div className="space-y-1.5">
          <div className="flex justify-between"><span>FPS:</span><span className="text-emerald-400">{pipelineHealth.fps}</span></div>
          <div className="flex justify-between"><span>Latency:</span><span className="text-amber-400">{pipelineHealth.latency}ms</span></div>
          <div className="flex justify-between"><span>Buffer Ahead:</span><span className="text-indigo-400">{bufferHealthReport ? `${bufferHealthReport.bufferAheadSeconds.toFixed(1)}s` : `${bufferSecondsRemaining.toFixed(1)}s`}</span></div>
          <div className="flex justify-between"><span>Playback Rate:</span><span className="text-cyan-300">{bufferHealthReport ? `${bufferHealthReport.playbackRate}x` : '1.0x'}</span></div>
          <div className="flex justify-between"><span>Auto-Reloads:</span><span className="text-amber-400">{autoReloadCount}</span></div>
          <div className="flex justify-between"><span>Status:</span><span className="text-slate-100 truncate">{transcodeStatus.state}</span></div>
          <div className="flex justify-between"><span>Progress:</span><span className="text-white">{transcodeStatus.progressPercent}%</span></div>
        </div>
      )}

      {/* 2. Buffer Health & Stall Diagnosis View */}
      {diagView === 'buffer' && (
        <div className="space-y-2.5 text-[11px]">
          {bufferHealthReport ? (
            <>
              <div className={`p-2.5 rounded-lg border text-[11px] font-mono ${
                bufferHealthReport.stallDiagnosis === 'Healthy Streaming'
                  ? 'bg-emerald-950/70 border-emerald-800 text-emerald-200'
                  : bufferHealthReport.stallDiagnosis === 'Buffer Starvation (Network Latency)'
                  ? 'bg-amber-950/80 border-amber-700 text-amber-200'
                  : bufferHealthReport.stallDiagnosis === 'Decoder / Render Latency (Codec/GPU)'
                  ? 'bg-rose-950/80 border-rose-700 text-rose-200'
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }`}>
                <div className="flex items-center justify-between font-bold mb-1">
                  <span className="flex items-center gap-1.5">
                    {bufferHealthReport.stallDiagnosis === 'Healthy Streaming' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                    {bufferHealthReport.stallDiagnosis === 'Buffer Starvation (Network Latency)' && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />}
                    {bufferHealthReport.stallDiagnosis === 'Decoder / Render Latency (Codec/GPU)' && <XCircle className="w-4 h-4 text-rose-400 shrink-0" />}
                    {bufferHealthReport.stallDiagnosis === 'Idle / Paused' && <Activity className="w-4 h-4 text-slate-400 shrink-0" />}
                    <span>{bufferHealthReport.stallDiagnosis}</span>
                  </span>
                  <span className="text-[10px] opacity-80">{bufferHealthReport.isStalled ? `Stalled (${bufferHealthReport.stallDurationSeconds.toFixed(1)}s)` : 'Active'}</span>
                </div>
                <p className="text-[10px] opacity-90 leading-relaxed">
                  {bufferHealthReport.stallDiagnosis === 'Healthy Streaming' && 'Stream buffer is receiving data normally and video frames are advancing smoothly.'}
                  {bufferHealthReport.stallDiagnosis === 'Buffer Starvation (Network Latency)' && 'Buffer ahead is 0.0s. The Express stream or network share is not supplying video chunks fast enough to keep up with playback rate.'}
                  {bufferHealthReport.stallDiagnosis === 'Decoder / Render Latency (Codec/GPU)' && `Buffer has ${bufferHealthReport.bufferAheadSeconds.toFixed(1)}s ahead loaded, but video playback is stalled. Root cause: browser video decoder latency or GPU rendering overhead.`}
                  {bufferHealthReport.stallDiagnosis === 'Idle / Paused' && 'Video playback is paused or idle.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between items-center">
                  <span className="text-slate-400">Buffer Ahead:</span>
                  <span className={`font-mono font-bold ${bufferHealthReport.bufferAheadSeconds > 3 ? 'text-emerald-400' : bufferHealthReport.bufferAheadSeconds > 0.5 ? 'text-amber-400' : 'text-rose-400'}`}>
                    {bufferHealthReport.bufferAheadSeconds.toFixed(2)}s
                  </span>
                </div>
                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between items-center">
                  <span className="text-slate-400">Playback Rate:</span>
                  <span className="text-cyan-300 font-mono font-semibold">{bufferHealthReport.playbackRate}x</span>
                </div>
                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between items-center">
                  <span className="text-slate-400">Total Buffered:</span>
                  <span className="text-indigo-300 font-mono">{bufferHealthReport.totalBufferedDuration.toFixed(1)}s</span>
                </div>
                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between items-center">
                  <span className="text-slate-400">Ready State:</span>
                  <span className="text-slate-200 font-mono text-[9px] truncate max-w-[110px]" title={bufferHealthReport.readyStateLabel}>
                    {bufferHealthReport.readyStateLabel}
                  </span>
                </div>
              </div>

              <div className="p-2 bg-slate-950 rounded border border-slate-800 text-[10px] space-y-1">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-semibold">Auto-Reload Tracker:</span>
                  <span className="text-amber-400 font-mono font-bold">{autoReloadCount} reload(s)</span>
                </div>
                {autoReloadNotice && (
                  <div className="p-1.5 bg-amber-950/60 border border-amber-800 rounded text-amber-200 font-mono text-[9px]">
                    {autoReloadNotice}
                  </div>
                )}
                <button
                  onClick={() => triggerAutoReload('Manual trigger from diagnostic overlay')}
                  className="w-full mt-1 px-2 py-1 bg-indigo-700 hover:bg-indigo-600 text-white rounded font-medium text-[10px] transition-colors flex items-center justify-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Force Auto-Reload Stream Now</span>
                </button>
              </div>

              <div className="p-2 bg-slate-950 rounded border border-slate-800 font-mono text-[10px]">
                <span className="text-slate-400 font-semibold block mb-1">
                  Buffered Time Ranges ({bufferHealthReport.bufferedRanges.length}):
                </span>
                {bufferHealthReport.bufferedRanges.length > 0 ? (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {bufferHealthReport.bufferedRanges.map((r, idx) => (
                      <div key={idx} className="flex justify-between py-0.5 border-b border-slate-900 text-[9px]">
                        <span className="text-slate-400">Range #{idx + 1}:</span>
                        <span className="text-slate-200">{r.start.toFixed(1)}s - {r.end.toFixed(1)}s (Length: {(r.end - r.start).toFixed(1)}s)</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-500 italic">No buffered ranges found in media memory</span>
                )}
              </div>
            </>
          ) : (
            <div className="p-3 bg-slate-950 rounded border border-slate-800 text-center text-slate-400">
              <RefreshCw className="w-4 h-4 mx-auto mb-1 animate-spin text-emerald-400" />
              <p>Analyzing video element buffer health & ranges...</p>
            </div>
          )}
        </div>
      )}

      {/* 3. Protocol Debugger View */}
      {diagView === 'protocol' && (
        <div className="space-y-2 text-[11px]">
          {pathHealth ? (
            <>
              <div className="break-all p-1.5 bg-slate-950 rounded border border-slate-800 font-mono text-[10px]">
                <span className="text-slate-400 block mb-0.5 font-semibold">Tauri Asset Result:</span>
                {pathHealth.result.split('/').map((seg: string, i: number, arr: string[]) => (
                  <span key={i} className={seg === 'localhost' || seg === 'Volumes' ? 'text-rose-400 font-bold bg-rose-950/50 px-0.5 rounded' : 'text-slate-200'}>
                    {seg}{i < arr.length - 1 ? '/' : ''}
                  </span>
                ))}
              </div>
              <div className="flex justify-between items-center text-[10px]">
                <span className="text-slate-400">Interpretation:</span>
                <span className={pathHealth.isRelative ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                  {pathHealth.isRelative ? 'RELATIVE (Error)' : 'ABSOLUTE (Valid)'}
                </span>
              </div>
              <div className="flex justify-between items-center text-[10px]">
                <span className="text-slate-400">Protocol:</span>
                <span className="text-cyan-400">{pathHealth.isTauriProtocol ? 'Tauri/Asset' : 'Direct HTTP'}</span>
              </div>
              <div className="flex justify-between items-center text-[10px]">
                <span className="text-slate-400">Network Bypass:</span>
                <span className="text-emerald-400 font-medium">Express Stream (Non-blocking)</span>
              </div>

              <div className="flex flex-col gap-1.5 mt-2">
                <button
                  onClick={() => {
                    const fixed = extractCleanLocalPath(pathHealth?.result || activeFilePath, sambaConfig?.share || 'media');
                    if (import.meta.env.DEV) {
                      console.log('[Protocol Debugger] Re-sanitized local path:', fixed);
                    }
                    handleNativeFallback(fixed);
                  }}
                  className="w-full px-2 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded font-medium text-xs transition-colors"
                >
                  Re-Sanitize & Test Fallback
                </button>
                <button
                  onClick={() => {
                    setUseTranscode(true);
                    setPlaybackError(null);
                  }}
                  className="w-full px-2 py-1 bg-indigo-700 hover:bg-indigo-600 text-white rounded font-medium text-xs transition-colors"
                >
                  Force Transcode (H.264 / AAC)
                </button>
              </div>
            </>
          ) : (
            <div>Monitoring...</div>
          )}
        </div>
      )}

      {/* 4. Network Monitor View */}
      {diagView === 'network' && (
        <div className="space-y-2.5 text-[11px]">
          <div className="flex items-center justify-between pb-1 border-b border-slate-800">
            <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
              <Server className="w-3.5 h-3.5 text-cyan-400" />
              <span>Range Headers Probe</span>
            </div>
            <button
              onClick={() => runNetworkProbe()}
              disabled={isProbingNetwork}
              className="px-2 py-0.5 bg-cyan-700 hover:bg-cyan-600 disabled:opacity-50 text-white rounded text-[10px] flex items-center gap-1 font-medium transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${isProbingNetwork ? 'animate-spin' : ''}`} />
              <span>{isProbingNetwork ? 'Testing...' : 'Probe Range Now'}</span>
            </button>
          </div>

          <div className="p-2 bg-slate-950 rounded border border-slate-800 font-mono text-[10px] break-all">
            <div className="flex items-center justify-between mb-1">
              <span className="text-slate-400 font-semibold">Target Streaming Endpoint:</span>
              <button
                onClick={() => copyToClipboard(networkStats?.testedUrl || streamUrl, 'targetUrl')}
                className="text-slate-400 hover:text-white flex items-center gap-0.5 text-[9px]"
                title="Copy URL"
              >
                {copiedKey === 'targetUrl' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'targetUrl' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <span className="text-cyan-300">{networkStats?.testedUrl || streamUrl || 'No active stream URL'}</span>
          </div>

          {networkStats ? (
            <>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex flex-col gap-0.5">
                  <span className="text-slate-400">HTTP Status:</span>
                  <span className={`font-bold flex items-center gap-1 ${networkStats.isPartialContent ? 'text-emerald-400' : networkStats.httpStatus === 200 ? 'text-amber-400' : 'text-rose-400'}`}>
                    {networkStats.isPartialContent ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : <AlertTriangle className="w-3 h-3" />}
                    {networkStats.httpStatus ? `${networkStats.httpStatus} ${networkStats.statusText}` : 'Unreachable'}
                  </span>
                </div>

                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex flex-col gap-0.5">
                  <span className="text-slate-400">Range Slicing:</span>
                  <span className={`font-bold ${networkStats.isPartialContent ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {networkStats.isPartialContent ? '206 Partial Content (OK)' : '200 OK (Full File / Unsliced)'}
                  </span>
                </div>
              </div>

              <div className="space-y-1 p-2 bg-slate-950 rounded border border-slate-800 text-[10px] font-mono">
                <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
                  <span className="text-slate-400">Accept-Ranges:</span>
                  <span className={networkStats.hasAcceptRangesBytes ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {networkStats.acceptRanges || 'MISSING (Seeking Disabled)'}
                  </span>
                </div>
                <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
                  <span className="text-slate-400">Content-Range:</span>
                  <span className={networkStats.hasValidContentRange ? 'text-emerald-400 font-bold truncate max-w-[200px]' : 'text-rose-400 font-bold'}>
                    {networkStats.contentRange || 'MISSING (Header Blocked)'}
                  </span>
                </div>
                <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
                  <span className="text-slate-400">Content-Length:</span>
                  <span className="text-slate-200">{networkStats.contentLength ? `${networkStats.contentLength} bytes` : 'Unknown'}</span>
                </div>
                <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
                  <span className="text-slate-400">Content-Type:</span>
                  <span className="text-slate-200 truncate max-w-[200px]">{networkStats.contentType || 'application/octet-stream'}</span>
                </div>
                <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
                  <span className="text-slate-400">Roundtrip Latency:</span>
                  <span className="text-cyan-300 font-semibold">{networkStats.latencyMs ?? '--'} ms</span>
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-400">CORS Expose:</span>
                  <span className={networkStats.corsHeadersExposed ? 'text-emerald-400' : 'text-amber-400'}>
                    {networkStats.corsHeadersExposed ? 'Range Headers Exposed' : 'Check Access-Control-Expose-Headers'}
                  </span>
                </div>
              </div>

              <div className="p-2 bg-slate-950 rounded border border-slate-800 font-mono text-[10px]">
                <span className="text-slate-400 font-semibold block mb-1">Raw Response Headers:</span>
                <div className="max-h-40 overflow-y-auto">
                  {Object.entries(networkStats.rawHeaders || {}).map(([key, value]) => (
                    <div key={key} className="py-0.5 border-b border-slate-800/50">
                      <span className="text-indigo-400">{key}:</span> <span className="text-slate-200">{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {networkStats.isPartialContent && networkStats.hasAcceptRangesBytes ? (
                <div className="p-2 bg-emerald-950/50 border border-emerald-800/80 rounded text-[10px] text-emerald-300 flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Range Slicing Confirmed Healthy</p>
                    <p className="text-emerald-400/80 mt-0.5">
                      Express server is accepting <code className="text-emerald-200">Range: bytes=0-1023</code> and returning HTTP 206 with correct Content-Range and Accept-Ranges headers. Browser video timeline seeking is enabled.
                    </p>
                  </div>
                </div>
              ) : networkStats.error ? (
                <div className="p-2 bg-rose-950/60 border border-rose-800 rounded text-[10px] text-rose-300 flex items-start gap-1.5">
                  <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Range Request Warning</p>
                    <p className="text-rose-400/80 mt-0.5">{networkStats.error}</p>
                  </div>
                </div>
              ) : (
                <div className="p-2 bg-amber-950/60 border border-amber-800 rounded text-[10px] text-amber-300 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Non-Range Response (HTTP 200)</p>
                    <p className="text-amber-300/80 mt-0.5">
                      Server returned the full file rather than partial chunk. Ensure the Express endpoint handles the <code>Range</code> header with status 206.
                    </p>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-4 bg-slate-950 rounded border border-slate-800 text-center text-slate-400">
              <RefreshCw className="w-4 h-4 mx-auto mb-1 animate-spin text-cyan-400" />
              <p>Probing streaming endpoint range headers...</p>
            </div>
          )}
        </div>
      )}

      {/* 5. Resolved HTML <video> src Inspector */}
      {diagView === 'videosrc' && (
        <div className="space-y-2.5 text-[11px]">
          <div className="flex items-center justify-between pb-1 border-b border-slate-800">
            <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
              <Eye className="w-3.5 h-3.5 text-amber-400" />
              <span>HTML &lt;video&gt; DOM Inspector</span>
            </div>
            <button
              onClick={() => inspectVideoSrc()}
              className="px-2 py-0.5 bg-amber-700 hover:bg-amber-600 text-white rounded text-[10px] flex items-center gap-1 font-medium transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Re-inspect DOM</span>
            </button>
          </div>

          {videoSrcReport ? (
            <>
              {videoSrcReport.isSrcNotSupported ? (
                <div className="p-2.5 bg-rose-950/90 border border-rose-700 rounded-lg text-rose-200">
                  <div className="flex items-center gap-1.5 font-bold text-rose-300 text-[11px]">
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>MEDIA_ERR_SRC_NOT_SUPPORTED (ERROR 4)</span>
                  </div>
                  <p className="text-[10px] text-rose-300 mt-1">
                    The media engine triggered an error because the protocol misinterpreted the file path or encountered an unsupported scheme / codec (e.g. incorrect blob usage or malformed asset URI).
                  </p>
                </div>
              ) : videoSrcReport.isMalformedAsset ? (
                <div className="p-2.5 bg-rose-950/80 border border-rose-700 rounded-lg text-rose-200">
                  <div className="flex items-center gap-1.5 font-bold text-rose-300 text-[11px]">
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>MALFORMED ASSET URL DETECTED</span>
                  </div>
                  <p className="text-[10px] text-rose-300 mt-1">
                    The DOM <code>&lt;video&gt;</code> element received an invalid or double-prefixed URI (e.g., <code>/Volumes/Media/asset:...</code> or repeated <code>localhost</code>/<code>%2F</code>). This triggers Tauri main-thread tokio deadlocks and causes playback failure.
                  </p>
                  <button
                    onClick={() => {
                      const sanitized = extractCleanLocalPath(videoSrcReport.domSrc || activeFilePath, sambaConfig?.share || 'media');
                      if (import.meta.env.DEV) {
                        console.log('[DOM Src Inspector] Stripping prefixes and forcing clean Express stream proxy:', sanitized);
                      }
                      setFallbackPlaybackUrl(null);
                      setPlayerEngine('direct');
                      setPlaybackError(null);
                      runNetworkProbe(`/api/samba/stream?path=${encodeURIComponent(sanitized)}`);
                      setTimeout(inspectVideoSrc, 300);
                    }}
                    className="mt-2 w-full px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded font-semibold text-[10px] transition-colors"
                  >
                    Strip Prefixes & Switch to Express Stream
                  </button>
                </div>
              ) : videoSrcReport.isBlob ? (
                <div className="p-2.5 bg-amber-950/70 border border-amber-700/80 rounded-lg text-amber-200">
                  <div className="flex items-center gap-1.5 font-bold text-amber-300 text-[11px]">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>LOCAL BLOB FALLBACK ACTIVE</span>
                  </div>
                  <p className="text-[10px] text-amber-300 mt-1">
                    The player defaulted to a <code>blob:</code> in-memory buffer URL. Seeking may be constrained by buffer size and uses client RAM.
                  </p>
                  <button
                    onClick={() => {
                      setFallbackPlaybackUrl(null);
                      setPlayerEngine('direct');
                      setPlaybackError(null);
                      setTimeout(inspectVideoSrc, 300);
                    }}
                    className="mt-2 w-full px-2.5 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded font-medium text-[10px] transition-colors"
                  >
                    Reset Blob & Use Native Express Stream Proxy
                  </button>
                </div>
              ) : videoSrcReport.isExpressStream ? (
                <div className="p-2 bg-emerald-950/60 border border-emerald-800 rounded-lg text-emerald-200">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-300 text-[11px]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>OPTIMAL ASYNC STREAM PROXY</span>
                  </div>
                  <p className="text-[10px] text-emerald-400/80 mt-0.5">
                    Targeting <code>/api/samba/stream</code>. Tauri asset protocol bypassed to protect macOS main thread from Samba I/O latency.
                  </p>
                </div>
              ) : videoSrcReport.isHlsPlaylist ? (
                <div className="p-2 bg-indigo-950/60 border border-indigo-800 rounded-lg text-indigo-200">
                  <div className="flex items-center gap-1.5 font-bold text-indigo-300 text-[11px]">
                    <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>FFMPEG HLS STREAM PLAYLIST</span>
                  </div>
                  <p className="text-[10px] text-indigo-400/80 mt-0.5">
                    Streaming transcoded H.264/AAC segments on the fly.
                  </p>
                </div>
              ) : null}

              <div className="p-2 bg-slate-950 rounded border border-slate-800 font-mono text-[10px] break-all">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-400 font-semibold">Resolved &lt;video src&gt;:</span>
                  <button
                    onClick={() => copyToClipboard(videoSrcReport.domSrc, 'domSrc')}
                    className="text-slate-400 hover:text-white flex items-center gap-0.5 text-[9px]"
                    title="Copy URL"
                  >
                    {copiedKey === 'domSrc' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'domSrc' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                {videoSrcReport.domSrc ? (
                  <div>
                    {videoSrcReport.domSrc.split('/').map((seg, i, arr) => {
                      const isBad = seg.includes('asset:') || seg.includes('localhost') || (seg === 'Volumes' && i > 1);
                      return (
                        <span
                          key={i}
                          className={isBad ? 'text-rose-400 font-bold bg-rose-950/60 px-0.5 rounded' : 'text-slate-200'}
                        >
                          {seg}{i < arr.length - 1 ? '/' : ''}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-slate-500 italic">No src attribute found on video DOM element</span>
                )}
              </div>

              {videoSrcReport.currentSrc && videoSrcReport.currentSrc !== videoSrcReport.domSrc && (
                <div className="p-2 bg-slate-950 rounded border border-slate-800 font-mono text-[10px] break-all">
                  <span className="text-slate-400 block mb-0.5 font-semibold">DOM currentSrc:</span>
                  <span className="text-slate-300">{videoSrcReport.currentSrc}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-400">Scheme:</span>
                  <span className="text-cyan-300 font-mono font-semibold">{videoSrcReport.resolvedProtocol}</span>
                </div>
                <div className="p-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-400">Engine:</span>
                  <span className="text-indigo-300 font-semibold">{playerEngine.toUpperCase()}</span>
                </div>
              </div>

              <div className="space-y-1 p-2 bg-slate-950 rounded border border-slate-800 text-[10px]">
                <span className="text-slate-400 font-semibold block mb-0.5">Sanitization & Diagnostics:</span>
                {videoSrcReport.diagnosisNotes.map((note, idx) => (
                  <div key={idx} className="text-slate-300 flex items-start gap-1">
                    <span className="text-cyan-400 shrink-0">•</span>
                    <span>{note}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="p-3 bg-slate-950 rounded border border-slate-800 text-center text-slate-400">
              <RefreshCw className="w-4 h-4 mx-auto mb-1 animate-spin text-amber-400" />
              <p>Inspecting active DOM &lt;video&gt; element...</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
