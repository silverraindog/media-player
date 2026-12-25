export interface NetworkProbeStats {
  timestamp: number;
  testedUrl: string;
  httpStatus: number | null;
  statusText: string;
  acceptRanges: string | null;
  contentRange: string | null;
  contentLength: string | null;
  contentType: string | null;
  accessControlAllowOrigin: string | null;
  latencyMs: number | null;
  isPartialContent: boolean;
  hasAcceptRangesBytes: boolean;
  hasValidContentRange: boolean;
  corsHeadersExposed: boolean;
  error?: string | null;
  rawHeaders?: Record<string, string>;
}

export interface VideoSrcDiagnostic {
  domSrc: string;
  currentSrc: string;
  resolvedProtocol: string;
  isBlob: boolean;
  isMalformedAsset: boolean;
  isDoublePrefixed: boolean;
  isExpressStream: boolean;
  isHlsPlaylist: boolean;
  healthStatus: 'healthy' | 'warning' | 'error';
  diagnosisNotes: string[];
  lastChecked: number;
  videoErrorCode?: number | null;
  videoErrorMessage?: string | null;
  isSrcNotSupported?: boolean;
  incorrectBlobUsage?: boolean;
}

export interface BufferHealthReport {
  bufferedRanges: Array<{ start: number; end: number }>;
  totalBufferedDuration: number;
  bufferAheadSeconds: number;
  playbackRate: number;
  readyState: number;
  readyStateLabel: string;
  isStalled: boolean;
  stallDurationSeconds: number;
  stallDiagnosis:
    | 'Healthy Streaming'
    | 'Buffer Starvation (Network Latency)'
    | 'Decoder / Render Latency (Codec/GPU)'
    | 'Idle / Paused';
  autoReloadCount: number;
  lastAutoReloadNotice: string | null;
  lastAutoReloadTime: number | null;
}

export const formatPlaybackTime = (seconds: number): string => {
  if (!seconds || isNaN(seconds)) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};
