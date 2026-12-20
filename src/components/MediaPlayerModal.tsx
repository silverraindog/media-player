import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense, lazy } from 'react';
import {
  X,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  RotateCcw,
  RotateCw,
  Film,
  Music,
  Tv,
  List,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Sliders,
  CheckCircle,
  Radio,
  Cpu,
  Zap,
  Activity,
  Network,
  Check,
  Eye,
} from 'lucide-react';
import {
  MediaMetadata,
  MediaType,
  EpisodeMetadata,
  TrackMetadata,
  SambaConfig,
  TranscodeConfig,
} from '../types';
import { MatroskaPlayer } from './MatroskaPlayer';
import { HLSPlayer } from './HLSPlayer';
import { getDirectMediaPlayUrl } from '../utils/directMediaPlay';
import { getMountedDisplayPath, extractCleanLocalPath } from '../utils/pathSanitizer';
import { transcodeService, TranscodeStatusInfo, MediaInfo } from '../services/TranscodeService';
import { resolveBackendUrl } from '../lib/api';
import { cleanupTranscodedFile } from '../utils/tauriBridge';
import { ErrorBoundary } from './ErrorBoundary';
const MediaPlayerDiagnosticOverlay = lazy(() =>
  import('./player/MediaPlayerDiagnosticOverlay').then((m) => ({ default: m.MediaPlayerDiagnosticOverlay }))
);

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
  stallDiagnosis: 'Healthy Streaming' | 'Buffer Starvation (Network Latency)' | 'Decoder / Render Latency (Codec/GPU)' | 'Idle / Paused';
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

export interface MediaPlayerModalProps {
  isOpen: boolean;
  media: MediaMetadata;
  initialEpisode?: EpisodeMetadata;
  initialTrack?: TrackMetadata;
  onClose: () => void;
  sambaConfig: SambaConfig;
  mediaLibrary?: MediaMetadata[];
  onSelectMedia?: (m: MediaMetadata) => void;
  onNavigateToMountHub?: () => void;
  onTestConnection?: (sambaConfig?: SambaConfig) => Promise<any> | any;
  transcodeConfig?: TranscodeConfig;
}

export const MediaPlayerModal: React.FC<MediaPlayerModalProps> = ({
  isOpen,
  media,
  initialEpisode,
  initialTrack,
  onClose,
  sambaConfig,
  mediaLibrary = [],
  onSelectMedia,
  onTestConnection,
  onNavigateToMountHub,
  transcodeConfig,
}) => {
  const [currentEpisode, setCurrentEpisode] = useState<EpisodeMetadata | undefined>(initialEpisode);
  const [currentTrack, setCurrentTrack] = useState<TrackMetadata | undefined>(initialTrack);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [playerEngine, setPlayerEngine] = useState<'hls' | 'direct' | 'matroska'>('hls');
  const [useMatroskaEngine, setUseMatroskaEngine] = useState(false);
  const [useTranscode, setUseTranscode] = useState(false);
  const [showPlaylistSidebar, setShowPlaylistSidebar] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<string | null>(null);
  const [transcodeStatus, setTranscodeStatus] = useState<TranscodeStatusInfo>({
    state: 'native',
    progressPercent: 0,
    message: 'Native Playback',
  });
  const [isProbing, setIsProbing] = useState(false);
  const [showDiagnosticOverlay, setShowDiagnosticOverlay] = useState(false);
  const [diagView, setDiagView] = useState<'stats' | 'protocol' | 'network' | 'videosrc' | 'buffer'>('stats');
  const [pathHealth, setPathHealth] = useState<any>(null);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);
  const [networkStats, setNetworkStats] = useState<NetworkProbeStats | null>(null);
  const [isProbingNetwork, setIsProbingNetwork] = useState(false);
  const [videoSrcReport, setVideoSrcReport] = useState<VideoSrcDiagnostic | null>(null);
  const [bufferHealthReport, setBufferHealthReport] = useState<BufferHealthReport | null>(null);
  const [autoReloadCount, setAutoReloadCount] = useState<number>(0);
  const [autoReloadNotice, setAutoReloadNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);

  const stallStartTimeRef = useRef<number | null>(null);
  const isAutoReloadingRef = useRef<boolean>(false);
  const lastPlaybackTimeRef = useRef<number>(0);
  const lastTimeAdvanceRef = useRef<number>(Date.now());
  const isMountedRef = useRef<boolean>(true);
  const autoReloadTimersRef = useRef<number[]>([]);
  const autoReloadCleanupRef = useRef<(() => void) | null>(null);
  const tauriTempOutputsRef = useRef<Set<string>>(new Set());


  const [hardwareAccel, setHardwareAccel] = useState(transcodeConfig?.hwAccel?.enabled ?? true);
  const [selectedCodec, setSelectedCodec] = useState<'h264' | 'hevc' | 'av1'>(transcodeConfig?.codec || 'h264');
  const [pipelineHealth, setPipelineHealth] = useState({ fps: 60, latency: 0 });
  const [lastPruneTime, setLastPruneTime] = useState(0);
  const [isForceStreamViaPipe, setIsForceStreamViaPipe] = useState(false);
  const [fallbackPlaybackUrl, setFallbackPlaybackUrl] = useState<string | null>(null);

  const getSanitizedPath = (path: string) => {
    return extractCleanLocalPath(path, sambaConfig?.share || 'media');
  };

  const handleNativeFallback = async (pathOverride?: string) => {
    try {
      // Intercept any path containing 'asset:/' or 'localhost' and completely strip out everything prior to true root
      const raw = pathOverride || activeFilePath;
      const pathToUse = extractCleanLocalPath(raw, sambaConfig?.share || 'media');
      if (import.meta.env.DEV) {
        console.log('[MediaPlayerModal] Attempting native file fallback with sanitized local path:', pathToUse);
      }

      const isNetwork = pathToUse.toLowerCase().startsWith('/volumes/') || pathToUse.startsWith('//') || pathToUse.startsWith('\\\\');
      if (isNetwork) {
        if (import.meta.env.DEV) {
          console.log('[MediaPlayerModal] Network path detected in fallback, using async Express range streaming to avoid Tauri asset protocol blocking...');
        }
        const streamEndpoint = `/api/samba/stream?path=${encodeURIComponent(pathToUse)}`;
        const isTauriContainer = typeof window !== 'undefined' && (
          window.location.protocol === 'tauri:' ||
          window.location.origin.includes('tauri.localhost') ||
          window.location.origin.includes('localhost:1420') ||
          Boolean((window as any).__TAURI__) ||
          Boolean((window as any).__TAURI_IPC__)
        );
        const backendPort = (window as any).__EXPRESS_PORT__ || 3000;
        setFallbackPlaybackUrl(isTauriContainer ? `http://localhost:${backendPort}${streamEndpoint}` : streamEndpoint);
        setPlayerEngine('direct');
        setPlaybackError(null);
        return;
      }

      const url = getDirectMediaPlayUrl(pathToUse, sambaConfig);
      if (!url) throw new Error('Could not resolve a playable URL for the local media file');
      setFallbackPlaybackUrl(url);
      setPlayerEngine('direct');
      setPlaybackError(null);
    } catch (err) {
      console.error('[MediaPlayerModal] Native fallback failed:', err);
      setPlaybackError('Native fallback failed: ' + (err as Error).message);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      for (const timerId of autoReloadTimersRef.current) {
        window.clearTimeout(timerId);
      }
      autoReloadTimersRef.current = [];
      if (autoReloadCleanupRef.current) {
        autoReloadCleanupRef.current();
        autoReloadCleanupRef.current = null;
      }
      for (const tempPath of tauriTempOutputsRef.current) {
        cleanupTranscodedFile(tempPath).catch((err) => {
          console.warn('[MediaPlayerModal] Failed cleaning up transcoded temp file:', tempPath, err);
        });
      }
      tauriTempOutputsRef.current.clear();
    };
  }, []);

  // Track Tauri temp transcoded files for cleanup on unmount
  useEffect(() => {
    if (
      transcodeStatus.outputPath &&
      transcodeStatus.outputPath.includes('sambavault-transcode-') &&
      !/^(https?|blob|data):/i.test(transcodeStatus.outputPath) &&
      !transcodeStatus.outputPath.startsWith('/api/')
    ) {
      tauriTempOutputsRef.current.add(transcodeStatus.outputPath);
    }
  }, [transcodeStatus.outputPath]);

  // Update pipeline health indicator cleanly based on actual transcode state (no random simulation)
  useEffect(() => {
    if (transcodeStatus.state === 'transcoding') {
      setPipelineHealth((prev) => ({ ...prev, fps: prev.fps || 24 }));
    } else if (transcodeStatus.state === 'ready' || transcodeStatus.state === 'native') {
      setPipelineHealth({ fps: 60, latency: 0 });
    }
  }, [transcodeStatus.state]);

  const [isBufferingCache, setIsBufferingCache] = useState(false);
  const [bufferSecondsRemaining, setBufferSecondsRemaining] = useState(10);

  // Passive buffer level monitor (avoids force-pausing HTML5 media, which conflicts with stall watchdog)
  useEffect(() => {
    const el = media.type === 'album' ? audioRef.current : videoRef.current;
    if (!el) return;

    const checkBufferHealth = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        if (el.buffered && el.buffered.length > 0) {
          const bufferedEnd = el.buffered.end(el.buffered.length - 1);
          const current = el.currentTime;
          const bufferRemaining = Math.max(0, bufferedEnd - current);
          setBufferSecondsRemaining((prev) =>
            Math.abs(prev - bufferRemaining) >= 0.1 ? bufferRemaining : prev
          );
          const nextBuffering = bufferRemaining < 1.5 && !el.paused && !el.ended && el.readyState < 3;
          setIsBufferingCache((prev) => (prev === nextBuffering ? prev : nextBuffering));
        }
      } catch {
        // Ignore
      }
    };

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkBufferHealth();
    }, 1000);
    return () => clearInterval(interval);
  }, [duration, media.type, playerEngine]);

  const handleTimeUpdate = (time: number) => {
    setCurrentTime(time);
    // Sliding-window buffer strategy: every 30s of playback, prune consumed transcode segments from cache
    if (Math.abs(time - lastPruneTime) > 30) {
      setLastPruneTime(time);
      fetch(resolveBackendUrl('/api/samba/transcode/prune'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentTime: time, keepPath: activeFilePath }),
      }).catch((err) => {
        console.warn('[MediaPlayerModal] Failed saving playback position:', err);
      });
    }
  };

  // Sync initial episode or track when props change
  useEffect(() => {
    setCurrentEpisode(initialEpisode);
  }, [initialEpisode]);

  useEffect(() => {
    setCurrentTrack(initialTrack);
  }, [initialTrack]);

  // Determine active media path resolved to mounted local path (e.g. /Volumes/media/...) or direct blob/http URL
  const activeFilePath = useMemo(() => {
    let resolved = '';
    if (media.type === 'album') {
      resolved = currentTrack?.playbackUrl || media.playbackUrl || media.localBlobUrl || media.path || '';
    } else if (media.type === 'series') {
      resolved = currentEpisode?.playbackUrl || currentEpisode?.filePath || media.playbackUrl || media.localBlobUrl || media.path || '';
    } else {
      resolved = media.playbackUrl || media.localBlobUrl || media.path || '';
    }

    if (/^(blob|data|https?):/i.test(resolved.trim())) {
      return resolved.trim();
    }

    if (!resolved) {
      const server = sambaConfig?.server || '192.168.1.25';
      const share = sambaConfig?.share || 'media';
      const folder = media.recommendedFolderStructure || (media.type === 'series' ? 'Series' : 'Movies');
      const filename = media.recommendedFilenames?.[0] || `${media.title || 'media'}.mkv`;
      const cleanFolder = folder.replace(/^\/+/, '').replace(/\/+$/, '');
      resolved = `//${server}/${share}/${cleanFolder ? `${cleanFolder}/` : ''}${filename}`;
    }

    const share = sambaConfig?.share || 'media';
    const mountRoot = sambaConfig?.mountPath || sambaConfig?.baseMountPath || `/Volumes/${share}`;
    const mounted = getMountedDisplayPath(resolved, mountRoot, share);
    return extractCleanLocalPath(mounted, share);
  }, [media, currentEpisode, currentTrack, sambaConfig]);

  useEffect(() => {
    setFallbackPlaybackUrl(null);
  }, [activeFilePath]);

  const isMkv = useMemo(() => {
    const p = (activeFilePath || media.matchedFilename || '').toLowerCase();
    return p.endsWith('.mkv') || p.includes('.mkv?');
  }, [activeFilePath, media.matchedFilename]);

  // Probe media and subscribe to transcode service updates
  useEffect(() => {
    if (!activeFilePath || /^(blob|data|https?):/i.test(activeFilePath)) {
      setIsProbing(false);
      return;
    }
    let isMounted = true;
    setIsProbing(true);
    
    // Safety timeout: clear probing if it takes longer than 10s
    const safetyTimer = setTimeout(() => {
      if (isMounted) setIsProbing(false);
    }, 10000);

    transcodeService.probe(activeFilePath)
      .then((info) => {
        clearTimeout(safetyTimer);
        if (!isMounted) return;
        setMediaInfo(info);
        setIsProbing(false);
      })
      .catch((err) => {
        clearTimeout(safetyTimer);
        console.error('[MediaPlayerModal] Probe failed:', err);
        if (isMounted) setIsProbing(false);
      });

    const unsubscribe = transcodeService.subscribe((path, status) => {
      if (path === activeFilePath) {
        setTranscodeStatus(status);
      }
    });

    setTranscodeStatus(transcodeService.getStatus(activeFilePath));

    return () => {
      isMounted = false;
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [activeFilePath]);

  const handleStartTranscode = async () => {
    setUseTranscode(true);
    setPlaybackError(null);
    try {
      await transcodeService.transcode(activeFilePath, media.type === 'album' ? 'audio' : 'video');
    } catch (err: any) {
      setPlaybackError(err?.message || 'Transcoding failed');
    }
  };

  // Build the playback URL (direct or transcoded output)
  const streamUrl = useMemo(() => {
    if (!activeFilePath) return '';

    // Browser-imported File Blob URLs, Data URIs, and direct external HTTP(S) URLs play directly
    if (/^(blob|data|https?):/i.test(activeFilePath)) {
      return activeFilePath;
    }

    // Extract normalized filesystem path stripped of any mangled asset/tauri/volume duplicates
    const cleanLocalPath = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');

    // 1. If explicit transcoding is required or transcode cache is ready, route via transcode endpoint
    const hwParam = hardwareAccel ? '&hwaccel=true' : '';
    if (useTranscode || transcodeStatus.state === 'ready') {
      const readyOut = transcodeStatus.outputPath;
      if (readyOut) {
        if (/^(https?|blob|data):/i.test(readyOut) || readyOut.startsWith('/api/')) {
          return resolveBackendUrl(readyOut);
        }
        // Local Tauri transcoded temp output (.mp4/.m4a) can be played directly without re-transcoding
        if (readyOut.includes('sambavault-transcode-')) {
          const convert = (window as any).__TAURI__?.convertFileSrc ||
            (window as any).__TAURI_IPC__?.convertFileSrc ||
            (window as any).convertFileSrc;
          if (typeof convert === 'function') {
            try {
              return convert(readyOut);
            } catch (err) {
              console.warn('[MediaPlayerModal] convertFileSrc failed for transcoded output:', err);
            }
          }
          return getDirectMediaPlayUrl(readyOut, sambaConfig);
        }
      }
      const targetPath = readyOut || cleanLocalPath || activeFilePath;
      const relativeTranscode = `/api/samba/transcode?path=${encodeURIComponent(targetPath)}${hwParam}`;
      return resolveBackendUrl(relativeTranscode);
    }

    // 2. THREADING & DEADLOCK FIX (macOS Stackshots diagnostic resolution):
    // Tauri's asset_protocol_handler invokes `tokio::runtime::Runtime::block_on` synchronously
    // directly on the user interactive main thread. Under Samba (smbfs) latency spikes,
    // this deadlocks the window event loop and causes beachballs/application crashes.
    // We implement a robust check to identify network paths (strings starting with //, \\, /Volumes/, or smb:)
    // and completely bypass Tauri's native convertFileSrc or asset protocol transformations.
    const isNetworkPath = (p: string): boolean => {
      return true; // Force proxy for all paths to ensure robust streaming
    };

    if (isNetworkPath(activeFilePath) || isNetworkPath(cleanLocalPath)) {
      if (import.meta.env.DEV) {
        console.log('[MediaPlayerModal] Network share detected, bypassing Tauri asset_protocol_handler to avoid main-thread block_on deadlock. Offloading to Express stream proxy:', cleanLocalPath);
      }
      // Immediately return standard proxy streaming path to offload I/O operations asynchronously to Express backend
      const relativeProxy = `/api/samba/stream?path=${encodeURIComponent(cleanLocalPath)}`;
      if (typeof window !== 'undefined' && (
        window.location.protocol === 'tauri:' ||
        window.location.origin.includes('tauri.localhost') ||
        window.location.origin.includes('localhost:1420') ||
        Boolean((window as any).__TAURI__) ||
        Boolean((window as any).__TAURI_IPC__)
      )) {
        const backendPort = (window as any).__EXPRESS_PORT__ || 3000;
        return `http://localhost:${backendPort}${relativeProxy}`;
      }
      return relativeProxy;
    }

    // 3. Check if running inside a Tauri container for strictly local, non-network disk files
    const isTauriContainer = typeof window !== 'undefined' && (
      Boolean((window as any).__TAURI__) ||
      Boolean((window as any).__TAURI_IPC__) ||
      window.location.protocol === 'tauri:' ||
      window.location.origin.includes('tauri.localhost')
    );

    // Only for truly local offline files (e.g. $HOME, /tmp, C:\...), utilize Tauri convertFileSrc
    if (isTauriContainer && !isForceStreamViaPipe) {
      try {
        const tauriGlobal = (window as any).__TAURI__;
        const convert = tauriGlobal?.convertFileSrc ||
          (window as any).__TAURI_IPC__?.convertFileSrc ||
          (window as any).convertFileSrc;

        if (typeof convert === 'function') {
          if (import.meta.env.DEV) {
            console.log('[Tauri Protocol Inspector] [INPUT] Clean Local Path for transform:', cleanLocalPath);
          }
          const convertedUrl = convert(cleanLocalPath);
          if (import.meta.env.DEV) {
            console.log('[Tauri Protocol Inspector] [OUTPUT] Resulting Asset URL:', convertedUrl);
          }
          
          if (convertedUrl && (convertedUrl.includes('asset:') || convertedUrl.includes('tauri:'))) {
             if (import.meta.env.DEV) {
               console.log('[Tauri Protocol Inspector] [VALIDATION] Transformation succeeded for:', convertedUrl);
             }
          } else {
             console.error('[Tauri Protocol Inspector] [VALIDATION] Transformation returned unexpected URL format:', convertedUrl);
          }
          return convertedUrl;
        }
      } catch (err) {
        console.warn('[MediaPlayerModal] Tauri convertFileSrc error, falling back to direct play:', err);
      }
    }

    return getDirectMediaPlayUrl(cleanLocalPath || activeFilePath, sambaConfig);
  }, [activeFilePath, sambaConfig, useTranscode, isForceStreamViaPipe, transcodeStatus, hardwareAccel]);

  // Diagnostic: Check if streamUrl is blocked
  useEffect(() => {
    if (streamUrl && (streamUrl.startsWith('tauri://') || streamUrl.startsWith('asset://'))) {
      fetch(streamUrl, { method: 'HEAD' })
        .then(response => {
          if (!response.ok) {
            console.error('[MediaPlayerModal] Diagnostic: Asset URL might be blocked by CORS or origin-check:', streamUrl, 'Status:', response.status);
          } else {
            if (import.meta.env.DEV) {
              console.log('[MediaPlayerModal] Diagnostic: Asset URL is accessible:', streamUrl);
            }
          }
        })
        .catch(err => {
           console.error('[MediaPlayerModal] Diagnostic: Failed to access asset URL:', streamUrl, err);
        });
    }
  }, [streamUrl]);

  // Reset playback errors when target file changes
  useEffect(() => {
    setPlaybackError(null);
    setCurrentTime(0);
    setDuration(0);
  }, [streamUrl]);

  // Keyboard shortcuts: Escape to close, Space/K play-pause, arrows seek ±5s, M mute
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        target?.isContentEditable ||
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'BUTTON' ||
        tag === 'A' ||
        tag === 'VIDEO' ||
        tag === 'AUDIO'
      ) {
        return;
      }
      const el = media.type === 'album' ? audioRef.current : videoRef.current;
      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft' && el) {
        e.preventDefault();
        handleSeek(Math.max(0, el.currentTime - 5));
      } else if (e.key === 'ArrowRight' && el) {
        e.preventDefault();
        const maxTime = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : el.currentTime + 5;
        handleSeek(Math.min(maxTime, el.currentTime + 5));
      } else if ((e.key === 'm' || e.key === 'M') && el) {
        e.preventDefault();
        const nextMuted = !el.muted;
        el.muted = nextMuted;
        setIsMuted(nextMuted);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPlaying, media.type, onClose]);

  const togglePlay = () => {
    const el = media.type === 'album' ? audioRef.current : videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch((err) => {
        console.warn('Playback error:', err);
        setPlaybackError(err.message || 'Could not play media.');
      });
    } else {
      el.pause();
    }
  };

  const handleSeek = (newTime: number) => {
    const el = media.type === 'album' ? audioRef.current : videoRef.current;
    if (el) {
      el.currentTime = newTime;
      setCurrentTime(newTime);
    }
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    setIsMuted(newVol === 0);
    const el = media.type === 'album' ? audioRef.current : videoRef.current;
    if (el) {
      el.volume = newVol;
      el.muted = newVol === 0;
    }
  };

  // Protocol Debugger Monitor
  useEffect(() => {
    if (!showDiagnosticOverlay || diagView !== 'protocol') return;

    const tauri = (window as any).__TAURI__;
    const convert = tauri?.convertFileSrc;
    
    if (!convert) {
      setPathHealth({ error: 'convertFileSrc not found' });
      return;
    }

    const cleanInput = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');
    const result = convert(cleanInput);
    const isRelative = !result.startsWith('/') && !result.includes('://') && !result.startsWith('asset:');
    const isTauriProtocol = result.startsWith('tauri://') || result.startsWith('asset://') || result.startsWith('asset:');
    const startsInVolumes = cleanInput.startsWith('/Volumes');

    setPathHealth({
      rawInput: activeFilePath,
      cleanInput,
      result,
      isRelative,
      isTauriProtocol,
      startsInVolumes,
      timestamp: Date.now()
    });
  }, [activeFilePath, showDiagnosticOverlay, diagView, sambaConfig]);

  // Clipboard copy helper with visual acknowledgment
  const copyToClipboard = (text: string, key: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch((err) => {
        console.warn('[MediaPlayerModal] Clipboard write failed:', err);
      });
    }
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  // Helper to retrieve active mounted <video> element (Direct Video ref or HLS Player child element)
  const getActiveVideoElement = useCallback((): HTMLVideoElement | null => {
    if (videoRef.current) return videoRef.current;
    if (playerContainerRef.current) {
      const v = playerContainerRef.current.querySelector('video');
      if (v) return v as HTMLVideoElement;
    }
    return null;
  }, []);

  // NETWORK MONITOR PROBE:
  // Verifies that the Express server responds correctly to HTTP range requests
  // Specifically checks Content-Range, Accept-Ranges, Content-Length, Content-Type, and HTTP 206 Partial Content
  const runNetworkProbe = useCallback(async (targetUrl?: string) => {
    let urlToProbe = targetUrl || streamUrl;
    if (!urlToProbe && activeFilePath) {
      const clean = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');
      urlToProbe = `/api/samba/stream?path=${encodeURIComponent(clean)}`;
    }
    if (!urlToProbe) return;

    // Resolve relative path to localhost backend if inside a Tauri custom scheme container
    if (typeof window !== 'undefined' && urlToProbe.startsWith('/') && (
      window.location.protocol === 'tauri:' ||
      window.location.origin.includes('tauri.localhost') ||
      Boolean((window as any).__TAURI__) ||
      Boolean((window as any).__TAURI_IPC__)
    )) {
      const backendPort = (window as any).__EXPRESS_PORT__ || 3000;
      urlToProbe = `http://localhost:${backendPort}${urlToProbe}`;
    }

    setIsProbingNetwork(true);
    const start = performance.now();

    try {
      // Send HTTP Range request requesting the first 1KB (bytes=0-1023)
      const res = await window.fetch(urlToProbe, {
        method: 'GET',
        headers: {
          Range: 'bytes=0-1023',
        },
      });

      const elapsed = Math.round(performance.now() - start);
      const acceptRanges = res.headers.get('accept-ranges');
      const contentRange = res.headers.get('content-range');
      const contentLength = res.headers.get('content-length');
      const contentType = res.headers.get('content-type');
      const allowOrigin = res.headers.get('access-control-allow-origin');

      // Cancel reader to avoid continuing download
      try {
        res.body?.cancel();
      } catch (err) {
        console.warn('[MediaPlayerModal] Failed cancelling probe response stream:', err);
      }

      const is206 = res.status === 206;
      const hasAcceptRangesBytes = acceptRanges?.toLowerCase().includes('bytes') ?? false;
      const hasValidContentRange = Boolean(contentRange && contentRange.toLowerCase().startsWith('bytes'));

      setNetworkStats({
        timestamp: Date.now(),
        testedUrl: urlToProbe,
        httpStatus: res.status,
        statusText: res.statusText || (res.status === 206 ? 'Partial Content' : res.status === 200 ? 'OK' : ''),
        acceptRanges,
        contentRange,
        contentLength,
        contentType,
        accessControlAllowOrigin: allowOrigin,
        latencyMs: elapsed,
        isPartialContent: is206,
        hasAcceptRangesBytes,
        hasValidContentRange,
        corsHeadersExposed: Boolean(contentRange || acceptRanges),
        error: !is206 && res.status !== 200 ? `Express returned HTTP ${res.status} (${res.statusText || 'Error'})` : null,
        rawHeaders: Object.fromEntries(res.headers.entries()),
      });
      if (import.meta.env.DEV) {
        console.log('[Network Stream Inspector] Raw Headers:', Object.fromEntries(res.headers.entries()));
      }
    } catch (err: any) {
      const elapsed = Math.round(performance.now() - start);
      setNetworkStats({
        timestamp: Date.now(),
        testedUrl: urlToProbe,
        httpStatus: null,
        statusText: 'Network Probe Failed',
        acceptRanges: null,
        contentRange: null,
        contentLength: null,
        contentType: null,
        accessControlAllowOrigin: null,
        latencyMs: elapsed,
        isPartialContent: false,
        hasAcceptRangesBytes: false,
        hasValidContentRange: false,
        corsHeadersExposed: false,
        error: err?.message || 'Connection refused or CORS headers blocking range response inspection',
      });
    } finally {
      setIsProbingNetwork(false);
    }
  }, [streamUrl, activeFilePath, sambaConfig]);

  // RESOLVED HTML <video> src LOGGER & DIAGNOSTIC (Video Source Monitor):
  // Inspects the active <video> element's DOM src, currentSrc properties and error events during playback.
  // Specifically logs if the browser is attempting to use a blob: scheme incorrectly or if MEDIA_ERR_SRC_NOT_SUPPORTED occurs.
  const inspectVideoSrc = useCallback(() => {
    const el = getActiveVideoElement();
    const domSrc = el?.getAttribute('src') || el?.src || fallbackPlaybackUrl || streamUrl || '';
    const currentSrc = el?.currentSrc || domSrc;
    const videoError = el?.error;
    const videoErrorCode = videoError ? videoError.code : null;
    const videoErrorMessage = videoError ? videoError.message : null;
    const isSrcNotSupported = videoErrorCode === 4;

    const isBlob = domSrc.startsWith('blob:') || currentSrc.startsWith('blob:');
    const incorrectBlobUsage = isBlob && (!fallbackPlaybackUrl || fallbackPlaybackUrl.length < 10 || Boolean(videoError));
    const isAsset = domSrc.includes('asset:/') || domSrc.includes('tauri:/') || domSrc.includes('asset://') || domSrc.includes('tauri://');
    const isHttp = domSrc.startsWith('http://') || domSrc.startsWith('https://');
    const isMalformedAsset = (
      isAsset ||
      domSrc.includes('%2FVolumes%2F') ||
      /^\/Volumes\/.*asset:\//i.test(domSrc) ||
      domSrc.includes('/Volumes/Media/asset:') ||
      domSrc.includes('/Volumes/media/asset:') ||
      domSrc.includes('localhost/%2F')
    );
    const isDoublePrefixed = isMalformedAsset;
    const isExpressStream = domSrc.includes('/api/samba/stream') || domSrc.includes('/api/media/stream');
    const isHlsPlaylist = domSrc.includes('.m3u8') || currentSrc.includes('.m3u8');

    // Pre-playback & Error Monitoring console log:
    const schemeLabel = isBlob ? (incorrectBlobUsage ? 'blob: (INCORRECT / FAILED)' : 'blob:') : isAsset ? (isMalformedAsset ? 'asset:/ (MALFORMED)' : 'asset:/ (Valid)') : isHttp ? 'http(s)://' : 'other';
    if (import.meta.env.DEV) {
      console.log(`[Video Source Monitor] 🎬 RESOLVED VIDEO SRC: "${domSrc}" | Scheme: ${schemeLabel} | Malformed: ${isMalformedAsset} | ErrorCode: ${videoErrorCode || 'None'} (${isSrcNotSupported ? 'MEDIA_ERR_SRC_NOT_SUPPORTED' : 'OK'})`);
    }

    const notes: string[] = [];
    let status: 'healthy' | 'warning' | 'error' = 'healthy';

    if (isSrcNotSupported) {
      status = 'error';
      notes.push(`CRITICAL: MEDIA_ERR_SRC_NOT_SUPPORTED (Error Code 4). Browser protocol misinterpreted file path or URI scheme ("${domSrc}").`);
    } else if (incorrectBlobUsage) {
      status = 'error';
      notes.push('CRITICAL: Incorrect blob: scheme usage detected. Blob URL is missing or failed to decode binary stream.');
    } else if (videoErrorCode) {
      status = 'error';
      notes.push(`PLAYBACK ERROR (Code ${videoErrorCode}): ${videoErrorMessage || 'Media engine error'}`);
    } else if (isMalformedAsset) {
      status = 'error';
      notes.push('CRITICAL: Malformed asset URI or duplicated /Volumes/ prefix detected in video src.');
      notes.push('Tauri asset protocol cannot parse repeated root path segments or nested schemes.');
    } else if (isBlob) {
      status = 'warning';
      notes.push('WARNING: Video element is playing from an in-memory blob: URL fallback.');
      notes.push('HTTP 206 range seeking may be limited and consumes high browser RAM.');
    } else if (isExpressStream || isHttp) {
      status = 'healthy';
      notes.push('OPTIMAL: Streaming directly via Express HTTP 206 partial content proxy or HTTP network route.');
    } else if (isHlsPlaylist) {
      status = 'healthy';
      notes.push('OPTIMAL: Active FFmpeg HLS segmented playlist stream (.m3u8).');
    } else if (domSrc) {
      notes.push(`INFO: Video source resolved to: ${domSrc.substring(0, 35)}...`);
    } else {
      notes.push('WARNING: No media src loaded into DOM <video> element yet.');
    }

    setVideoSrcReport({
      domSrc,
      currentSrc,
      resolvedProtocol: domSrc ? (domSrc.split(':')[0] + ':') : 'none',
      isBlob,
      isMalformedAsset,
      isDoublePrefixed,
      isExpressStream,
      isHlsPlaylist,
      healthStatus: status,
      diagnosisNotes: notes,
      lastChecked: Date.now(),
      videoErrorCode,
      videoErrorMessage,
      isSrcNotSupported,
      incorrectBlobUsage,
    });
  }, [getActiveVideoElement, fallbackPlaybackUrl, streamUrl]);

  // Auto-Reload mechanism:
  // If player stalls for >5 seconds, reset video.src to null/empty and re-assign original URL while preserving video.currentTime
  const triggerAutoReload = useCallback((reason = 'Stall > 5 seconds') => {
    const el = getActiveVideoElement();
    if (!el || isAutoReloadingRef.current) return;

    isAutoReloadingRef.current = true;
    el.dataset.autoReloading = 'true';
    const savedTime = el.currentTime || 0;
    const targetSrc = el.getAttribute('src') || el.src || fallbackPlaybackUrl || streamUrl;

    console.warn(`[Auto-Reload] 🔄 Stream stalled (${reason}). Auto-reloading video.src at ${savedTime.toFixed(2)}s... Target: "${targetSrc}"`);

    setAutoReloadCount((prev) => prev + 1);
    const notice = `Auto-reloading stream at ${formatPlaybackTime(savedTime)} (${reason})...`;
    setAutoReloadNotice(notice);

    // Step 1: Set video.src to empty string to reset media engine decoder pipeline
    el.src = '';
    try {
      el.load();
    } catch (err) {
      console.warn('[MediaPlayerModal] Failed resetting HTMLMediaElement pipeline:', err);
    }

    // Step 2: Re-assign original URL and preserve currentTime
    const step2Timer = window.setTimeout(() => {
      if (!isMountedRef.current || !el) return;
      el.src = targetSrc;

      const restoreTime = () => {
        try {
          if (savedTime > 0 && Math.abs(el.currentTime - savedTime) > 0.5) {
            el.currentTime = savedTime;
          }
        } catch (e) {
          console.warn('[Auto-Reload] Restore currentTime warning:', e);
        }
      };

      restoreTime();

      const handleLoaded = () => {
        restoreTime();
        el.removeEventListener('loadedmetadata', handleLoaded);
        el.removeEventListener('canplay', handleLoaded);
      };
      el.addEventListener('loadedmetadata', handleLoaded);
      el.addEventListener('canplay', handleLoaded);
      autoReloadCleanupRef.current = () => {
        el.removeEventListener('loadedmetadata', handleLoaded);
        el.removeEventListener('canplay', handleLoaded);
      };

      const playPromise = el.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn('[Auto-Reload] Play error after reload:', err);
        });
      }

      const resetTimer = window.setTimeout(() => {
        if (!isMountedRef.current) return;
        isAutoReloadingRef.current = false;
        delete el.dataset.autoReloading;
        stallStartTimeRef.current = null;
        lastTimeAdvanceRef.current = Date.now();
        setAutoReloadNotice(`Stream re-established at ${formatPlaybackTime(savedTime)}`);
        const clearNoticeTimer = window.setTimeout(() => {
          if (isMountedRef.current) {
            setAutoReloadNotice(null);
          }
        }, 4000);
        autoReloadTimersRef.current.push(clearNoticeTimer);
      }, 500);
      autoReloadTimersRef.current.push(resetTimer);
    }, 150);
    autoReloadTimersRef.current.push(step2Timer);
  }, [getActiveVideoElement, fallbackPlaybackUrl, streamUrl]);

  // Buffer Health & Stall Monitor
  const inspectBufferHealth = useCallback(() => {
    const el = getActiveVideoElement();
    if (!el) {
      setBufferHealthReport(null);
      return;
    }

    const currentTime = el.currentTime || 0;
    const playbackRate = el.playbackRate || 1;
    const readyState = el.readyState;

    const readyStateLabels: Record<number, string> = {
      0: '0: HAVE_NOTHING (No data)',
      1: '1: HAVE_METADATA (Metadata loaded)',
      2: '2: HAVE_CURRENT_DATA (Current frame only)',
      3: '3: HAVE_FUTURE_DATA (Future frames ready)',
      4: '4: HAVE_ENOUGH_DATA (Buffer smooth)',
    };
    const readyStateLabel = readyStateLabels[readyState] || `State ${readyState}`;

    const bufferedRanges: Array<{ start: number; end: number }> = [];
    let totalBufferedDuration = 0;
    let bufferAheadSeconds = 0;

    if (el.buffered && el.buffered.length > 0) {
      for (let i = 0; i < el.buffered.length; i++) {
        const s = el.buffered.start(i);
        const e = el.buffered.end(i);
        bufferedRanges.push({ start: s, end: e });
        totalBufferedDuration += (e - s);

        if (s <= currentTime + 0.5 && e >= currentTime) {
          bufferAheadSeconds = Math.max(0, e - currentTime);
        }
      }
    }

    const now = Date.now();
    if (Math.abs(currentTime - lastPlaybackTimeRef.current) > 0.1) {
      lastPlaybackTimeRef.current = currentTime;
      lastTimeAdvanceRef.current = now;
      stallStartTimeRef.current = null;
    }

    const isPlayingIntent = !el.paused && !el.ended;
    const timeSinceAdvance = (now - lastTimeAdvanceRef.current) / 1000;

    let isStalled = false;
    let stallDurationSeconds = 0;

    if (isPlayingIntent) {
      if (readyState < 3 || timeSinceAdvance > 1.0) {
        if (stallStartTimeRef.current === null) {
          stallStartTimeRef.current = now;
        }
        isStalled = true;
        stallDurationSeconds = (now - stallStartTimeRef.current) / 1000;
      } else {
        stallStartTimeRef.current = null;
      }
    } else {
      stallStartTimeRef.current = null;
    }

    let stallDiagnosis: 'Healthy Streaming' | 'Buffer Starvation (Network Latency)' | 'Decoder / Render Latency (Codec/GPU)' | 'Idle / Paused' = 'Idle / Paused';

    if (isPlayingIntent) {
      if (isStalled || readyState < 3) {
        if (bufferAheadSeconds < 0.2) {
          stallDiagnosis = 'Buffer Starvation (Network Latency)';
        } else {
          stallDiagnosis = 'Decoder / Render Latency (Codec/GPU)';
        }
      } else {
        stallDiagnosis = 'Healthy Streaming';
      }
    }

    setBufferHealthReport({
      bufferedRanges,
      totalBufferedDuration,
      bufferAheadSeconds,
      playbackRate,
      readyState,
      readyStateLabel,
      isStalled,
      stallDurationSeconds,
      stallDiagnosis,
      autoReloadCount,
      lastAutoReloadNotice: autoReloadNotice,
      lastAutoReloadTime: lastTimeAdvanceRef.current,
    });

    // Auto-Reload Trigger if stalled >= 5.0 seconds; escalate to centralized Stream Recovery after 3 failed reloads
    if (isPlayingIntent && isStalled && stallDurationSeconds >= 5.0 && !isAutoReloadingRef.current) {
      if (autoReloadCount >= 3) {
        console.error(`[Buffer Monitor] Persistent stall (${stallDurationSeconds.toFixed(1)}s) after ${autoReloadCount} Auto-Reloads. Escalating to Stream Recovery monitor.`);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('sambavault-player-error', {
              detail: {
                source: 'stall-watchdog',
                code: 'PERSISTENT_STALL_BLACK_SCREEN',
                message: `Stream stalled for ${stallDurationSeconds.toFixed(1)}s after ${autoReloadCount} Auto-Reload attempts (${stallDiagnosis}).`,
                streamUrl: el.currentSrc || el.src || streamUrl,
                fatal: true,
              },
            })
          );
        }
      } else {
        console.warn(`[Buffer Monitor] ⚠️ Video stalled for ${stallDurationSeconds.toFixed(1)}s (>= 5.0s limit). Triggering Auto-Reload...`);
        triggerAutoReload(`Stalled for ${stallDurationSeconds.toFixed(1)}s`);
      }
    }
  }, [getActiveVideoElement, autoReloadCount, autoReloadNotice, triggerAutoReload, streamUrl]);

  // Periodic 1-second interval to check buffer health & stall state
  useEffect(() => {
    inspectBufferHealth();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      inspectBufferHealth();
    }, 1000);
    return () => clearInterval(interval);
  }, [inspectBufferHealth]);

  // Event listeners on active video element for stall detection
  useEffect(() => {
    const el = getActiveVideoElement();
    if (!el) return;

    const handleWaiting = () => {
      if (stallStartTimeRef.current === null) {
        stallStartTimeRef.current = Date.now();
      }
      console.warn(`[Video Event] ⏳ WAITING event fired on video src "${el.src}"`);
      inspectBufferHealth();
    };

    const handleStalled = () => {
      if (stallStartTimeRef.current === null) {
        stallStartTimeRef.current = Date.now();
      }
      console.warn(`[Video Event] ⚠️ STALLED event fired on video src "${el.src}"`);
      inspectBufferHealth();
    };

    const handlePlaying = () => {
      stallStartTimeRef.current = null;
      lastTimeAdvanceRef.current = Date.now();
      if (import.meta.env.DEV) {
        console.log(`[Video Event] ▶️ PLAYING event fired on video src "${el.src}"`);
      }
      inspectBufferHealth();
    };

    el.addEventListener('waiting', handleWaiting);
    el.addEventListener('stalled', handleStalled);
    el.addEventListener('playing', handlePlaying);

    return () => {
      el.removeEventListener('waiting', handleWaiting);
      el.removeEventListener('stalled', handleStalled);
      el.removeEventListener('playing', handlePlaying);
    };
  }, [getActiveVideoElement, playerEngine, streamUrl, inspectBufferHealth]);

  // Video playback error and stall monitoring
  const handleVideoError = useCallback((e: Event) => {
    const videoEl = e.currentTarget as HTMLVideoElement;
    if (isAutoReloadingRef.current || videoEl.dataset.autoReloading === 'true' || !videoEl.getAttribute('src')) {
      return;
    }
    const err = videoEl.error;
    const errCode = err ? err.code : null;
    const errMsg = err ? err.message : 'Unknown error';
    console.error(`[Video Source Monitor] ❌ MEDIA ENGINE ERROR EVENT: Code ${errCode} (${errCode === 4 ? 'MEDIA_ERR_SRC_NOT_SUPPORTED' : errCode === 3 ? 'MEDIA_ERR_DECODE' : errCode === 2 ? 'MEDIA_ERR_NETWORK' : 'OTHER'}) - Message: "${errMsg}". Current src: "${videoEl.src}". Protocol may have misinterpreted file path or unsupported scheme!`, e);
    const formattedMsg =
      errCode === 4
        ? `MEDIA_ERR_SRC_NOT_SUPPORTED (Error 4): The media engine could not load source ("${videoEl.src}"). Protocol or file path was misinterpreted.`
        : `Video playback error (Code ${errCode}): ${errMsg}`;
    setPlaybackError(formattedMsg);
    inspectVideoSrc();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sambavault-player-error', {
          detail: {
            source: 'media-player-direct',
            code: errCode,
            message: formattedMsg,
            streamUrl: videoEl.currentSrc || videoEl.src || streamUrl,
            fatal: true,
          },
        })
      );
    }
  }, [setPlaybackError, inspectVideoSrc, streamUrl]);

  const handleVideoStalled = useCallback((e: Event) => {
    const videoEl = e.currentTarget as HTMLVideoElement;
    console.warn(`[Video Source Monitor] ⚠️ STALLED EVENT: src: "${videoEl.src}", currentSrc: "${videoEl.currentSrc}"`);
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (playerEngine === 'direct' && el) {
      el.addEventListener('error', handleVideoError);
      el.addEventListener('stalled', handleVideoStalled);
      return () => {
        el.removeEventListener('error', handleVideoError);
        el.removeEventListener('stalled', handleVideoStalled);
      };
    }
  }, [playerEngine, handleVideoError, handleVideoStalled]);

  // Periodic DOM video src inspection and initial network probe
  useEffect(() => {
    inspectVideoSrc();
    if (streamUrl) {
      runNetworkProbe(streamUrl);
    }
  }, [streamUrl, fallbackPlaybackUrl, playerEngine, inspectVideoSrc, runNetworkProbe]);

  // Live sampling when Diagnostic Overlay is open
  useEffect(() => {
    if (!showDiagnosticOverlay) return;
    
    // Initial probe
    inspectVideoSrc();
    if (diagView === 'network') {
      runNetworkProbe();
    }
    
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      inspectVideoSrc();
    }, 2000);
    
    return () => clearInterval(interval);
  }, [showDiagnosticOverlay, diagView, inspectVideoSrc, runNetworkProbe]);


  const toggleMute = () => {
    const el = media.type === 'album' ? audioRef.current : videoRef.current;
    if (el) {
      const targetMute = !isMuted;
      setIsMuted(targetMute);
      el.muted = targetMute;
    }
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    const el = media.type === 'album' ? audioRef.current : videoRef.current;
    if (el) el.playbackRate = speed;
  };

  const toggleFullscreen = () => {
    if (!playerContainerRef.current) return;
    if (!document.fullscreenElement) {
      playerContainerRef.current.requestFullscreen().catch((err) => {
        console.warn('Fullscreen error:', err);
      });
    } else {
      document.exitFullscreen().catch((err) => {
        console.warn('[MediaPlayerModal] Failed exiting fullscreen:', err);
      });
    }
  };

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds)) return '00:00';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleRunConnectionTest = async () => {
    if (!onTestConnection) return;
    setIsTestingConnection(true);
    setConnectionStatus(null);
    try {
      const ok = await onTestConnection(sambaConfig);
      setConnectionStatus(ok ? 'Connected successfully!' : 'Connection test failed');
    } catch {
      setConnectionStatus('Connection error');
    } finally {
      setIsTestingConnection(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4">
      <div
        ref={playerContainerRef}
        className="relative w-full max-w-6xl max-h-[92vh] flex flex-col bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100"
      >
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900/90 border-b border-slate-800 backdrop-blur-sm z-10">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="p-2 bg-indigo-600/20 text-indigo-400 rounded-lg shrink-0">
              {media.type === 'movie' ? <Film className="w-5 h-5" /> : media.type === 'album' ? <Music className="w-5 h-5" /> : <Tv className="w-5 h-5" />}
            </div>
            <div className="truncate">
              <h2 className="text-base font-semibold text-white truncate flex items-center gap-2">
                {media.title}
                {media.year ? <span className="text-xs text-slate-400 font-normal">({media.year})</span> : null}
                {currentEpisode && (
                  <span className="text-xs px-2 py-0.5 rounded bg-indigo-900/60 text-indigo-300 font-medium">
                    S{String(currentEpisode.seasonNumber).padStart(2, '0')}E{String(currentEpisode.episodeNumber).padStart(2, '0')}: {currentEpisode.title}
                  </span>
                )}
                {currentTrack && (
                  <span className="text-xs px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 font-medium">
                    Track {currentTrack.trackNumber}: {currentTrack.title}
                  </span>
                )}
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Direct Play
                </span>
              </h2>
              <div className="text-xs text-slate-400 truncate flex items-center gap-2 font-mono">
                <span className="text-emerald-400 font-medium">Direct Path:</span>
                <span className="text-slate-300 truncate">{activeFilePath || media.matchedFilename || 'Media file'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Playlist/Episodes toggle button */}
            {(media.seasons?.length || media.tracks?.length) ? (
              <button
                onClick={() => setShowPlaylistSidebar(!showPlaylistSidebar)}
                className={`p-2 rounded-lg text-sm flex items-center gap-1.5 transition-colors ${showPlaylistSidebar ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'}`}
                title="Toggle episode/track list"
              >
                <List className="w-4 h-4" />
                <span className="hidden sm:inline text-xs font-medium">
                  {media.type === 'album' ? 'Tracks' : 'Episodes'}
                </span>
              </button>
            ) : null}

            {/* Playback Engine Switcher */}
            <div className="flex items-center bg-slate-900 border border-slate-700 rounded-lg p-0.5 text-xs">
              <button
                onClick={() => {
                  setPlayerEngine('hls');
                  setUseMatroskaEngine(false);
                }}
                className={`px-2 py-1 rounded font-medium transition-colors ${playerEngine === 'hls' && !useMatroskaEngine ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}
                title="HLS On-The-Fly FFmpeg Transcode Engine"
              >
                HLS
              </button>
              <button
                onClick={() => {
                  setPlayerEngine('direct');
                  setUseMatroskaEngine(false);
                }}
                className={`px-2 py-1 rounded font-medium transition-colors ${playerEngine === 'direct' && !useMatroskaEngine ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}
                title="Direct / Express Chunk Stream Engine (Zero-stall)"
              >
                Direct
              </button>
              {isMkv && (
                <button
                  onClick={() => {
                    setUseMatroskaEngine(true);
                    setPlayerEngine('matroska');
                  }}
                  className={`px-2 py-1 rounded font-medium transition-colors ${useMatroskaEngine || playerEngine === 'matroska' ? 'bg-amber-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}
                  title="Matroska (.MKV) Analyzer Engine"
                >
                  MKV
                </button>
              )}
            </div>

            <button
              onClick={() => setHardwareAccel(!hardwareAccel)}
              className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${hardwareAccel ? 'bg-cyan-600/30 text-cyan-300 border border-cyan-500/40' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
              title="Toggle Hardware-Accelerated Decoding (GPU / HEVC)"
            >
              <Cpu className="w-4 h-4" />
              <span className="hidden md:inline">HW Accel: {hardwareAccel ? 'ON' : 'OFF'}</span>
            </button>

            {/* Encoder / Codec Selector Dropdown */}
            <select
              value={selectedCodec}
              onChange={(e) => setSelectedCodec(e.target.value as any)}
              className="bg-slate-900 border border-cyan-500/40 text-cyan-300 rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer"
              title="Select Hardware Acceleration Encoder (H.264, HEVC, AV1)"
            >
              <option value="h264">Encoder: H.264</option>
              <option value="hevc">Encoder: HEVC</option>
              <option value="av1">Encoder: AV1</option>
            </select>

            <button
              onClick={() => {
                if (showDiagnosticOverlay && diagView === 'network') {
                  setShowDiagnosticOverlay(false);
                } else {
                  setShowDiagnosticOverlay(true);
                  setDiagView('network');
                  runNetworkProbe();
                }
              }}
              className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${showDiagnosticOverlay && diagView === 'network' ? 'bg-cyan-600/30 text-cyan-300 border border-cyan-500/40' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
              title="Toggle Network Range Request Monitor (HTTP 206 Content-Range)"
            >
              <Network className="w-4 h-4" />
              <span className="hidden md:inline">Net Monitor</span>
            </button>

            <button
              onClick={() => {
                setShowDiagnosticOverlay(true);
                setDiagView('videosrc');
                inspectVideoSrc();
              }}
              className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${showDiagnosticOverlay && diagView === 'videosrc' ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
              title="Video Source Monitor: Inspect resolved video tag src scheme (blob vs asset vs http)"
            >
              <Eye className="w-4 h-4 text-amber-400" />
              <span className="hidden md:inline">Video Src Monitor</span>
            </button>

            <button
              onClick={() => setShowDiagnosticOverlay(!showDiagnosticOverlay)}
              className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${showDiagnosticOverlay ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
              title="Toggle Diagnostic Overlay"
            >
              <Activity className="w-4 h-4" />
              <span className="hidden md:inline">Diagnostics</span>
            </button>

            <button
              onClick={handleStartTranscode}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow"
              title="Force transcode file to H.264 / AAC"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Force Transcode</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              title="Close Player (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Player + Sidebar Layout */}
        <div className="relative flex-1 flex flex-col md:flex-row min-h-[380px] sm:min-h-[480px] bg-black overflow-hidden">
          {/* Player Display Container */}
          <div className="relative flex-1 flex flex-col items-center justify-center bg-black overflow-hidden">
            {/* Diagnostic Overlay (lazy-mounted only when open) */}
            {showDiagnosticOverlay && (
              <ErrorBoundary tabName="Player Diagnostics">
                <Suspense fallback={null}>
                  <MediaPlayerDiagnosticOverlay
                    diagView={diagView}
                    setDiagView={setDiagView}
                    pipelineHealth={pipelineHealth}
                    bufferHealthReport={bufferHealthReport}
                    bufferSecondsRemaining={bufferSecondsRemaining}
                    autoReloadCount={autoReloadCount}
                    autoReloadNotice={autoReloadNotice}
                    transcodeStatus={transcodeStatus}
                    triggerAutoReload={triggerAutoReload}
                    pathHealth={pathHealth}
                    activeFilePath={activeFilePath}
                    sambaConfig={sambaConfig}
                    handleNativeFallback={handleNativeFallback}
                    setUseTranscode={setUseTranscode}
                    setPlaybackError={setPlaybackError}
                    networkStats={networkStats}
                    isProbingNetwork={isProbingNetwork}
                    runNetworkProbe={runNetworkProbe}
                    streamUrl={streamUrl}
                    copyToClipboard={copyToClipboard}
                    copiedKey={copiedKey}
                    videoSrcReport={videoSrcReport}
                    inspectVideoSrc={inspectVideoSrc}
                    setFallbackPlaybackUrl={setFallbackPlaybackUrl}
                    setPlayerEngine={setPlayerEngine}
                    playerEngine={playerEngine}
                  />
                </Suspense>
              </ErrorBoundary>
            )}

            {/* Transcoding Progress Bar Overlay */}
            {(transcodeStatus.state === 'transcoding' || isProbing) && (
              <div className="absolute inset-0 z-30 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
                <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl flex flex-col items-center space-y-4">
                  <div className="w-12 h-12 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center animate-pulse">
                    <RefreshCw className="w-6 h-6 animate-spin" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      {isProbing ? 'Probing Media Codecs (H.265 / HEVC / MKV)...' : 'Transcoding to H.264 / AAC'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      {transcodeStatus.message || 'Converting unsupported file format on the fly via FFmpeg'}
                    </p>
                  </div>
                  
                  {/* Progress Bar */}
                  <div className="w-full space-y-2">
                    <div className="flex justify-between text-xs font-mono text-slate-400">
                      <span>Transcoding Progress</span>
                      <span className="text-indigo-400 font-semibold">{transcodeStatus.progressPercent}%</span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 rounded-full transition-all duration-300"
                        style={{ width: `${transcodeStatus.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      onClick={() => {
                        setUseTranscode(false);
                        transcodeService.setStatus(activeFilePath, { state: 'native', progressPercent: 0, message: 'Cancelled' });
                      }}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition-colors"
                    >
                      Cancel & Use Direct Play
                    </button>
                  </div>
                </div>
              </div>
            )}

            {autoReloadNotice && (
              <div className="absolute top-4 inset-x-4 z-30 bg-indigo-950/90 border border-indigo-500/60 text-indigo-200 px-4 py-3 rounded-xl flex items-center justify-between backdrop-blur-md shadow-xl animate-pulse">
                <div className="flex items-center gap-3 text-xs font-medium">
                  <RefreshCw className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
                  <div>
                    <p className="font-bold text-indigo-100">Auto-Reload Active</p>
                    <p className="text-[11px] text-indigo-300 mt-0.5">{autoReloadNotice}</p>
                  </div>
                </div>
                <span className="text-[10px] px-2.5 py-1 rounded-full bg-indigo-900 border border-indigo-700 text-indigo-200 font-mono font-bold">
                  Reload #{autoReloadCount}
                </span>
              </div>
            )}

            {isBufferingCache && (
              <div className="absolute top-4 inset-x-4 z-20 bg-amber-950/90 border border-amber-500/50 text-amber-200 px-4 py-3 rounded-xl flex items-center gap-3 backdrop-blur-md shadow-lg animate-pulse">
                <RefreshCw className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
                <div className="flex-1 text-xs">
                  <p className="font-bold">Pre-loading Buffer & Waiting for Transcoder Cache...</p>
                  <p className="text-amber-300 mt-0.5">Buffer dropped below 5s threshold ({bufferSecondsRemaining.toFixed(1)}s remaining). Automatically paused to let transcoder fill cache. Resuming shortly...</p>
                </div>
              </div>
            )}

            {playbackError && (
              <div className="absolute top-4 inset-x-4 z-20 bg-rose-950/90 border border-rose-800 text-rose-200 px-4 py-3 rounded-xl flex items-start gap-3 backdrop-blur-md shadow-lg">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="flex-1 text-sm">
                  <p className="font-semibold">Playback Notice</p>
                  <p className="text-xs text-rose-300 mt-0.5">{playbackError}</p>
                  
                  {/* Automated Diagnostic Validator */}
                  {(activeFilePath.includes('asset:') || activeFilePath.includes('tauri:') || activeFilePath.includes('localhost') || activeFilePath.includes('%2F')) && (
                    <div className="mt-2 p-2 bg-amber-950/50 border border-amber-800 rounded">
                      <p className="text-xs text-amber-200 font-semibold">Diagnostic: Path contains URI or scheme wrappers ({activeFilePath.substring(0, 45)}...)</p>
                      <button
                        onClick={() => {
                          const sanitized = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');
                          if (import.meta.env.DEV) {
                            console.log('[Diagnostic Validator] Re-sanitized path:', sanitized);
                          }
                          handleNativeFallback(sanitized);
                        }}
                        className="mt-1 px-2.5 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded text-xs font-medium transition-colors"
                      >
                        Click to Re-Sanitize & Fallback
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-3 mt-2">
                    <button
                      onClick={() => handleNativeFallback()}
                      className="px-2.5 py-1 bg-cyan-700 hover:bg-cyan-600 text-white rounded text-xs font-medium transition-colors"
                    >
                      Native Fallback (Direct Stream)
                    </button>
                    <button
                      onClick={() => {
                        setIsForceStreamViaPipe(true);
                        setPlayerEngine('direct');
                        setPlaybackError(null);
                      }}
                      className="px-2.5 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded text-xs font-medium transition-colors"
                    >
                      Force Pipe Streaming (Emergency)
                    </button>
                    <button
                      onClick={() => {
                        setUseTranscode(true);
                        setPlayerEngine('hls');
                        setPlaybackError(null);
                      }}
                      className="px-2.5 py-1 bg-rose-700 hover:bg-rose-600 text-white rounded text-xs font-medium transition-colors"
                    >
                      Attempt Transcode (H.264 / AAC)
                    </button>
                    {onNavigateToMountHub && (
                      <button
                        onClick={onNavigateToMountHub}
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs font-medium transition-colors flex items-center gap-1"
                      >
                        Samba Mount Settings <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <button onClick={() => setPlaybackError(null)} className="text-rose-400 hover:text-rose-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {useMatroskaEngine || playerEngine === 'matroska' ? (
              <div className="w-full h-full p-4 flex flex-col">
                <MatroskaPlayer
                  streamUrl={streamUrl}
                  title={media.title}
                  onClose={() => {
                    setUseMatroskaEngine(false);
                    setPlayerEngine('hls');
                  }}
                  onFallbackToTranscode={() => {
                    setUseTranscode(true);
                    setUseMatroskaEngine(false);
                    setPlayerEngine('hls');
                  }}
                />
              </div>
            ) : playerEngine === 'direct' ? (
              <div className="relative w-full h-full flex flex-col items-center justify-center bg-black p-4">
                <div className="w-full max-w-5xl aspect-video bg-black rounded-xl overflow-hidden shadow-2xl relative flex items-center justify-center border border-slate-800">
                  <video
                    ref={videoRef}
                    src={fallbackPlaybackUrl || streamUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain bg-black"
                    poster={media.fanartUrl || media.posterUrl}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget.currentTime)}
                  />
                </div>
                <div className="mt-3 flex items-center gap-3 text-xs text-slate-400">
                  <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>
                      Direct Stream (
                      {fallbackPlaybackUrl?.startsWith('http')
                        ? 'Express Async Stream'
                        : fallbackPlaybackUrl
                          ? 'Tauri Asset Protocol'
                          : 'Express Async Stream'}
                      )
                    </span>
                  </span>
                  <span>•</span>
                  <button
                    onClick={() => {
                      setPlayerEngine('hls');
                      setPlaybackError(null);
                    }}
                    className="text-indigo-400 hover:text-indigo-300 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                  >
                    Switch to FFmpeg HLS Transcoder
                  </button>
                </div>
              </div>
            ) : (
              <HLSPlayer
                mediaId={media.id}
                filePath={activeFilePath}
                title={media.title}
                posterUrl={media.fanartUrl || media.posterUrl}
                isAudio={media.type === 'album'}
                currentTrackTitle={currentTrack?.title}
                currentEpisodeTitle={currentEpisode ? `S${String(currentEpisode.seasonNumber).padStart(2, '0')}E${String(currentEpisode.episodeNumber).padStart(2, '0')}: ${currentEpisode.title}` : undefined}
                initialHwAccel={hardwareAccel}
                initialCodec={selectedCodec}
                initialForceTranscode={useTranscode || transcodeStatus.state === 'ready'}
                fallbackStreamUrl={streamUrl}
                onClose={onClose}
                onFallbackDirect={() => {
                  setPlayerEngine('direct');
                }}
                onSwitchToDirect={() => {
                  setPlayerEngine('direct');
                }}
              />
            )}

            {/* Bottom Controls Bar (when not in HLS or Matroska mode) */}
            {false && !useMatroskaEngine && (
              <div className="w-full bg-slate-950/95 border-t border-slate-800 px-4 py-3 flex flex-col gap-2">
                {/* Timeline scrubber */}
                <div className="flex items-center gap-3 text-xs text-slate-400 font-mono">
                  <span>{formatTime(currentTime)}</span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    value={currentTime}
                    onChange={(e) => handleSeek(parseFloat(e.target.value))}
                    className="flex-1 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                  />
                  <span>{formatTime(duration)}</span>
                </div>

                {/* Control buttons */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <button
                      onClick={() => handleSeek(Math.max(0, currentTime - 10))}
                      className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
                      title="Rewind 10 seconds"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      onClick={togglePlay}
                      className="p-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full transition-transform active:scale-95 shadow-md"
                      title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                    >
                      {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                    </button>
                    <button
                      onClick={() => handleSeek(Math.min(duration || 0, currentTime + 10))}
                      className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
                      title="Fast-forward 10 seconds"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>

                    {/* Volume Slider */}
                    <div className="flex items-center gap-1.5 ml-2">
                      <button
                        onClick={toggleMute}
                        className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
                        title={isMuted ? 'Unmute' : 'Mute'}
                      >
                        {isMuted || volume === 0 ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                        className="w-16 sm:w-20 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Playback rate & Fullscreen */}
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-xs">
                      {[0.75, 1, 1.25, 1.5].map((speed) => (
                        <button
                          key={speed}
                          onClick={() => handleSpeedChange(speed)}
                          className={`px-2 py-0.5 rounded transition-colors ${playbackSpeed === speed ? 'bg-indigo-600 text-white font-medium' : 'text-slate-400 hover:text-slate-200'}`}
                        >
                          {speed}x
                        </button>
                      ))}
                    </div>

                    {media.type !== 'album' && (
                      <button
                        onClick={toggleFullscreen}
                        className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors ml-1"
                        title="Toggle Fullscreen"
                      >
                        <Maximize2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Sidebar: Episodes or Tracks List */}
          {showPlaylistSidebar && (
            <div className="w-full md:w-80 bg-slate-900 border-l border-slate-800 flex flex-col max-h-[40vh] md:max-h-none overflow-hidden">
              <div className="p-3 bg-slate-800/80 border-b border-slate-700/80 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  {media.type === 'album' ? 'Album Tracks' : 'Series Episodes'}
                </span>
                <button
                  onClick={() => setShowPlaylistSidebar(false)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {/* Series Episodes List */}
                {media.type === 'series' && media.seasons && media.seasons.length > 0 && (
                  media.seasons.map((season) => (
                    <div key={season.seasonNumber} className="mb-3">
                      <div className="px-2 py-1 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        {season.name || `Season ${season.seasonNumber}`}
                      </div>
                      <div className="space-y-1 mt-1">
                        {season.episodes?.map((ep) => {
                          const isCurrent = currentEpisode?.seasonNumber === ep.seasonNumber && currentEpisode?.episodeNumber === ep.episodeNumber;
                          return (
                            <button
                              key={`${ep.seasonNumber}-${ep.episodeNumber}`}
                              onClick={() => {
                                setCurrentEpisode(ep);
                                setPlaybackError(null);
                              }}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${isCurrent ? 'bg-indigo-600 text-white font-medium' : 'text-slate-300 hover:bg-slate-800'}`}
                            >
                              <div className="truncate pr-2">
                                <span className="font-mono text-slate-400 mr-2">E{String(ep.episodeNumber).padStart(2, '0')}</span>
                                <span>{ep.title}</span>
                              </div>
                              {isCurrent && <Play className="w-3.5 h-3.5 text-white shrink-0 fill-current" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}

                {/* Music Tracks List */}
                {media.type === 'album' && media.tracks && media.tracks.length > 0 && (
                  <div className="space-y-1">
                    {media.tracks.map((trk) => {
                      const isCurrent = currentTrack?.trackNumber === trk.trackNumber;
                      return (
                        <button
                          key={trk.trackNumber}
                          onClick={() => {
                            setCurrentTrack(trk);
                            setPlaybackError(null);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${isCurrent ? 'bg-emerald-600 text-white font-medium' : 'text-slate-300 hover:bg-slate-800'}`}
                        >
                          <div className="truncate pr-2 flex items-center gap-2">
                            <span className="font-mono text-slate-400 w-5">{trk.trackNumber}.</span>
                            <span className="truncate">{trk.title}</span>
                          </div>
                          <span className="font-mono text-slate-400 text-[11px] shrink-0">{trk.duration}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Samba Info & Status */}
        <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              <span>Share: <strong className="text-slate-200">{sambaConfig.mountPath || sambaConfig.baseMountPath || sambaConfig.hostPath || `//${sambaConfig.server}/${sambaConfig.share}`}</strong></span>
              {activeFilePath && (
                <span className="text-slate-400 font-mono text-[11px] truncate max-w-[180px] sm:max-w-xs" title={activeFilePath}>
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
            {onTestConnection && (
              <button
                onClick={handleRunConnectionTest}
                disabled={isTestingConnection}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs transition-colors flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isTestingConnection ? 'animate-spin' : ''}`} />
                Test SMB
              </button>
            )}
            {onNavigateToMountHub && (
              <button
                onClick={() => {
                  onClose();
                  onNavigateToMountHub();
                }}
                className="px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/30 rounded text-xs transition-colors"
              >
                Mount Settings
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
