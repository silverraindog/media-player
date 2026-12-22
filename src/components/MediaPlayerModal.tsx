import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense, lazy } from 'react';
import {
  MediaMetadata,
  EpisodeMetadata,
  TrackMetadata,
  SambaConfig,
  TranscodeConfig,
} from '../types';
import { MatroskaPlayer } from './MatroskaPlayer';
import { HLSPlayer } from './HLSPlayer';
import { getDirectMediaPlayUrl } from '../utils/directMediaPlay';
import { getMountedDisplayPath, extractCleanLocalPath } from '../utils/pathSanitizer';
import { transcodeService, TranscodeStatusInfo } from '../services/TranscodeService';
import { resolveBackendUrl } from '../lib/api';
import { cleanupTranscodedFile } from '../utils/tauriBridge';
import { ErrorBoundary } from './ErrorBoundary';
import { MediaPlayerHeader } from './player/MediaPlayerHeader';
import { MediaPlayerErrorBanner } from './player/MediaPlayerErrorBanner';
import { MediaPlayerPlaylistSidebar } from './player/MediaPlayerPlaylistSidebar';
import { MediaPlayerFooter } from './player/MediaPlayerFooter';
import { MediaPlayerOverlays } from './player/MediaPlayerOverlays';
import { usePlayerDiagnostics } from './player/usePlayerDiagnostics';
import { motion, AnimatePresence } from 'motion/react';
import { SlidersHorizontal, Bookmark, PictureInPicture2, Activity } from 'lucide-react';
import { WebAudioEqualizerPanel } from './player/WebAudioEqualizerPanel';
import { ChapterMarkersModal } from './player/ChapterMarkersModal';
import { TranscodeQueuePanel } from './player/TranscodeQueuePanel';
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
  onTestConnection,
  onNavigateToMountHub,
  transcodeConfig,
}) => {
  const [currentEpisode, setCurrentEpisode] = useState<EpisodeMetadata | undefined>(initialEpisode);
  const [currentTrack, setCurrentTrack] = useState<TrackMetadata | undefined>(initialTrack);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showEqualizer, setShowEqualizer] = useState(false);
  const [showChaptersModal, setShowChaptersModal] = useState(false);
  const [showTranscodeQueue, setShowTranscodeQueue] = useState(false);
  const [directCurrentTime, setDirectCurrentTime] = useState(0);
  const isPipSupported =
    typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const tauriTempOutputsRef = useRef<Set<string>>(new Set());

  const [hardwareAccel, setHardwareAccel] = useState(transcodeConfig?.hwAccel?.enabled ?? true);
  const [selectedCodec, setSelectedCodec] = useState<'h264' | 'hevc' | 'av1'>(transcodeConfig?.codec || 'h264');
  const [pipelineHealth, setPipelineHealth] = useState({ fps: 60, latency: 0 });
  const [lastPruneTime, setLastPruneTime] = useState(0);
  const [isForceStreamViaPipe, setIsForceStreamViaPipe] = useState(false);
  const [fallbackPlaybackUrl, setFallbackPlaybackUrl] = useState<string | null>(null);
  const [isBufferingCache, setIsBufferingCache] = useState(false);
  const [bufferSecondsRemaining, setBufferSecondsRemaining] = useState(10);

  const activeFilePath = useMemo(() => {
    let resolved = '';
    if (media.type === 'album') {
      resolved = currentTrack?.playbackUrl || media.playbackUrl || media.localBlobUrl || media.path || '';
    } else if (media.type === 'series') {
      resolved = currentEpisode?.playbackUrl || currentEpisode?.filePath || media.playbackUrl || media.localBlobUrl || media.path || '';
    } else {
      resolved = media.playbackUrl || media.localBlobUrl || media.path || '';
    }

    if (/^(blob|data|https?):/i.test(resolved.trim())) return resolved.trim();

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

  useEffect(() => {
    return () => {
      for (const tempPath of tauriTempOutputsRef.current) {
        cleanupTranscodedFile(tempPath).catch((err) => {
          console.warn('[MediaPlayerModal] Failed cleaning up transcoded temp file:', tempPath, err);
        });
      }
      tauriTempOutputsRef.current.clear();
    };
  }, []);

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

  useEffect(() => {
    if (transcodeStatus.state === 'transcoding') {
      setPipelineHealth((prev) => ({ ...prev, fps: prev.fps || 24 }));
    } else if (transcodeStatus.state === 'ready' || transcodeStatus.state === 'native') {
      setPipelineHealth({ fps: 60, latency: 0 });
    }
  }, [transcodeStatus.state]);

  useEffect(() => {
    const el = media.type === 'album' ? audioRef.current : videoRef.current;
    if (!el) return;

    const checkBufferHealth = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        if (el.buffered && el.buffered.length > 0) {
          const bufferedEnd = el.buffered.end(el.buffered.length - 1);
          const bufferRemaining = Math.max(0, bufferedEnd - el.currentTime);
          setBufferSecondsRemaining((prev) => (Math.abs(prev - bufferRemaining) >= 0.1 ? bufferRemaining : prev));
          const nextBuffering = bufferRemaining < 1.5 && !el.paused && !el.ended && el.readyState < 3;
          setIsBufferingCache((prev) => (prev === nextBuffering ? prev : nextBuffering));
        }
      } catch (err) {
        console.warn('[MediaPlayerModal] Buffer check warning:', err);
      }
    };

    const interval = setInterval(checkBufferHealth, 1000);
    return () => clearInterval(interval);
  }, [duration, media.type, playerEngine]);

  useEffect(() => {
    setCurrentEpisode(initialEpisode);
  }, [initialEpisode]);

  useEffect(() => {
    setCurrentTrack(initialTrack);
  }, [initialTrack]);

  useEffect(() => {
    if (!activeFilePath || /^(blob|data|https?):/i.test(activeFilePath)) {
      setIsProbing(false);
      return;
    }
    let isMounted = true;
    setIsProbing(true);
    const safetyTimer = setTimeout(() => {
      if (isMounted) setIsProbing(false);
    }, 10000);

    transcodeService
      .probe(activeFilePath)
      .then(() => {
        clearTimeout(safetyTimer);
        if (isMounted) setIsProbing(false);
      })
      .catch((err) => {
        clearTimeout(safetyTimer);
        console.error('[MediaPlayerModal] Probe failed:', err);
        if (isMounted) setIsProbing(false);
      });

    const unsubscribe = transcodeService.subscribe((path, status) => {
      if (path === activeFilePath) setTranscodeStatus(status);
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

  const handleNativeFallback = async (pathOverride?: string) => {
    try {
      const pathToUse = extractCleanLocalPath(pathOverride || activeFilePath, sambaConfig?.share || 'media');
      const isNetwork =
        pathToUse.toLowerCase().startsWith('/volumes/') || pathToUse.startsWith('//') || pathToUse.startsWith('\\\\');
      if (isNetwork) {
        const streamEndpoint = `/api/samba/stream?path=${encodeURIComponent(pathToUse)}`;
        const isTauriContainer =
          typeof window !== 'undefined' &&
          (window.location.protocol === 'tauri:' ||
            window.location.origin.includes('tauri.localhost') ||
            window.location.origin.includes('localhost:1420') ||
            Boolean((window as any).__TAURI__) ||
            Boolean((window as any).__TAURI_IPC__));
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

  const streamUrl = useMemo(() => {
    if (!activeFilePath) return '';
    if (/^(blob|data|https?):/i.test(activeFilePath)) return activeFilePath;

    const cleanLocalPath = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');
    const hwParam = hardwareAccel ? '&hwaccel=true' : '';
    if (useTranscode || transcodeStatus.state === 'ready') {
      const readyOut = transcodeStatus.outputPath;
      if (readyOut) {
        if (/^(https?|blob|data):/i.test(readyOut) || readyOut.startsWith('/api/')) {
          return resolveBackendUrl(readyOut);
        }
        if (readyOut.includes('sambavault-transcode-')) {
          const convert =
            (window as any).__TAURI__?.convertFileSrc ||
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
      return resolveBackendUrl(`/api/samba/transcode?path=${encodeURIComponent(targetPath)}${hwParam}`);
    }

    const relativeProxy = `/api/samba/stream?path=${encodeURIComponent(cleanLocalPath)}`;
    const isTauriContainer =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'tauri:' ||
        window.location.origin.includes('tauri.localhost') ||
        window.location.origin.includes('localhost:1420') ||
        Boolean((window as any).__TAURI__) ||
        Boolean((window as any).__TAURI_IPC__));
    if (isTauriContainer && !isForceStreamViaPipe) {
      const backendPort = (window as any).__EXPRESS_PORT__ || 3000;
      return `http://localhost:${backendPort}${relativeProxy}`;
    }
    return isTauriContainer ? `http://localhost:${(window as any).__EXPRESS_PORT__ || 3000}${relativeProxy}` : relativeProxy;
  }, [activeFilePath, sambaConfig, useTranscode, isForceStreamViaPipe, transcodeStatus, hardwareAccel]);

  useEffect(() => {
    setPlaybackError(null);
    setDuration(0);
  }, [streamUrl]);

  const handleTimeUpdate = (time: number) => {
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

  const getActiveVideoElement = useCallback((): HTMLVideoElement | null => {
    if (videoRef.current) return videoRef.current;
    const v = playerContainerRef.current?.querySelector('video');
    return v ? (v as HTMLVideoElement) : null;
  }, []);

  const diagnostics = usePlayerDiagnostics({
    activeFilePath,
    streamUrl,
    fallbackPlaybackUrl,
    sambaConfig,
    playerEngine,
    showDiagnosticOverlay,
    diagView,
    videoRef,
    getActiveVideoElement,
    setPlaybackError,
  });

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
        ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'VIDEO', 'AUDIO'].includes(tag || '')
      ) {
        return;
      }
      const el = media.type === 'album' ? audioRef.current : videoRef.current;
      if (!el) return;
      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        if (el.paused) el.play().catch((err) => setPlaybackError(err.message || 'Could not play media.'));
        else el.pause();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        el.currentTime = Math.max(0, el.currentTime - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const maxTime = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : el.currentTime + 5;
        el.currentTime = Math.min(maxTime, el.currentTime + 5);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        el.muted = !el.muted;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPlaying, media.type, onClose]);

  const copyToClipboard = (text: string, key: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch((err) => {
        console.warn('[MediaPlayerModal] Clipboard write failed:', err);
      });
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4"
    >
      <motion.div
        ref={playerContainerRef}
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className="relative w-full max-w-6xl max-h-[92vh] flex flex-col bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100"
      >
        <MediaPlayerHeader
          media={media}
          currentEpisode={currentEpisode}
          currentTrack={currentTrack}
          activeFilePath={activeFilePath}
          showPlaylistSidebar={showPlaylistSidebar}
          onTogglePlaylistSidebar={() => setShowPlaylistSidebar((prev) => !prev)}
          playerEngine={playerEngine}
          useMatroskaEngine={useMatroskaEngine}
          isMkv={isMkv}
          onSelectEngine={(engine) => {
            setUseMatroskaEngine(engine === 'matroska');
            setPlayerEngine(engine);
          }}
          hardwareAccel={hardwareAccel}
          onToggleHardwareAccel={() => setHardwareAccel((prev) => !prev)}
          selectedCodec={selectedCodec}
          onChangeCodec={setSelectedCodec}
          showDiagnosticOverlay={showDiagnosticOverlay}
          diagView={diagView}
          onToggleNetMonitor={() => {
            if (showDiagnosticOverlay && diagView === 'network') {
              setShowDiagnosticOverlay(false);
            } else {
              setShowDiagnosticOverlay(true);
              setDiagView('network');
              diagnostics.runNetworkProbe();
            }
          }}
          onOpenVideoSrcMonitor={() => {
            setShowDiagnosticOverlay(true);
            setDiagView('videosrc');
            diagnostics.inspectVideoSrc();
          }}
          onToggleDiagnostics={() => setShowDiagnosticOverlay((prev) => !prev)}
          onForceTranscode={handleStartTranscode}
          onClose={onClose}
        />

        <div className="relative flex-1 flex flex-col md:flex-row min-h-[380px] sm:min-h-[480px] bg-black overflow-hidden">
          <div className="relative flex-1 flex flex-col items-center justify-center bg-black overflow-hidden">
            {showDiagnosticOverlay && (
              <ErrorBoundary tabName="Player Diagnostics">
                <Suspense fallback={null}>
                  <MediaPlayerDiagnosticOverlay
                    diagView={diagView}
                    setDiagView={setDiagView}
                    pipelineHealth={pipelineHealth}
                    bufferHealthReport={diagnostics.bufferHealthReport}
                    bufferSecondsRemaining={bufferSecondsRemaining}
                    autoReloadCount={diagnostics.autoReloadCount}
                    autoReloadNotice={diagnostics.autoReloadNotice}
                    transcodeStatus={transcodeStatus}
                    triggerAutoReload={diagnostics.triggerAutoReload}
                    pathHealth={diagnostics.pathHealth}
                    activeFilePath={activeFilePath}
                    sambaConfig={sambaConfig}
                    handleNativeFallback={handleNativeFallback}
                    setUseTranscode={setUseTranscode}
                    setPlaybackError={setPlaybackError}
                    networkStats={diagnostics.networkStats}
                    isProbingNetwork={diagnostics.isProbingNetwork}
                    runNetworkProbe={diagnostics.runNetworkProbe}
                    streamUrl={streamUrl}
                    copyToClipboard={copyToClipboard}
                    copiedKey={copiedKey}
                    videoSrcReport={diagnostics.videoSrcReport}
                    inspectVideoSrc={diagnostics.inspectVideoSrc}
                    setFallbackPlaybackUrl={setFallbackPlaybackUrl}
                    setPlayerEngine={setPlayerEngine}
                    playerEngine={playerEngine}
                  />
                </Suspense>
              </ErrorBoundary>
            )}

            <MediaPlayerOverlays
              isProbing={isProbing}
              transcodeStatus={transcodeStatus}
              onCancelTranscode={() => {
                setUseTranscode(false);
                transcodeService.setStatus(activeFilePath, { state: 'native', progressPercent: 0, message: 'Cancelled' });
              }}
              autoReloadNotice={diagnostics.autoReloadNotice}
              autoReloadCount={diagnostics.autoReloadCount}
              isBufferingCache={isBufferingCache}
              bufferSecondsRemaining={bufferSecondsRemaining}
            />

            {playbackError && (
              <MediaPlayerErrorBanner
                playbackError={playbackError}
                activeFilePath={activeFilePath}
                sambaShare={sambaConfig?.share}
                onNativeFallback={(pathOverride) => handleNativeFallback(pathOverride)}
                onForcePipeStreaming={() => {
                  setIsForceStreamViaPipe(true);
                  setPlayerEngine('direct');
                  setPlaybackError(null);
                }}
                onAttemptTranscode={() => {
                  setUseTranscode(true);
                  setPlayerEngine('hls');
                  setPlaybackError(null);
                }}
                onNavigateToMountHub={onNavigateToMountHub}
                onDismiss={() => setPlaybackError(null)}
              />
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
                    onTimeUpdate={(e) => {
                      setDirectCurrentTime(e.currentTarget.currentTime);
                      handleTimeUpdate(e.currentTarget.currentTime);
                    }}
                  />
                </div>
                <WebAudioEqualizerPanel
                  mediaElement={videoRef.current}
                  isOpen={showEqualizer}
                  onClose={() => setShowEqualizer(false)}
                />
                <AnimatePresence>
                  {showTranscodeQueue && (
                    <motion.div
                      key="direct-transcode-queue-drawer"
                      initial={{ opacity: 0, y: 16, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 12, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute right-4 bottom-20 z-50"
                    >
                      <TranscodeQueuePanel compact onClose={() => setShowTranscodeQueue(false)} />
                    </motion.div>
                  )}
                </AnimatePresence>
                <ChapterMarkersModal
                  isOpen={showChaptersModal}
                  onClose={() => setShowChaptersModal(false)}
                  mediaId={media.id}
                  mediaTitle={media.title}
                  currentSeconds={directCurrentTime}
                  onSeek={(secs) => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = secs;
                      setDirectCurrentTime(secs);
                    }
                  }}
                />
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 text-xs text-slate-400">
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
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.05, y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                    onClick={() => {
                      setShowTranscodeQueue(false);
                      setShowEqualizer((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                      showEqualizer
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/40'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Equalizer</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.05, y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setShowChaptersModal(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>Bookmarks</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.05, y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setShowEqualizer(false);
                      setShowTranscodeQueue((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                      showTranscodeQueue
                        ? 'bg-cyan-600 text-white shadow-md shadow-cyan-500/40'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>Queue</span>
                  </motion.button>
                  {isPipSupported && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.05, y: -1 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        const vid = videoRef.current;
                        if (!vid) return;
                        if (document.pictureInPictureElement) {
                          document.exitPictureInPicture().catch(() => {});
                        } else {
                          vid.requestPictureInPicture().catch(() => {});
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5" />
                      <span>PiP</span>
                    </motion.button>
                  )}
                  <span>•</span>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      setPlayerEngine('hls');
                      setPlaybackError(null);
                    }}
                    className="text-indigo-400 hover:text-indigo-300 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                  >
                    Switch to FFmpeg HLS Transcoder
                  </motion.button>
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
                currentEpisodeTitle={
                  currentEpisode
                    ? `S${String(currentEpisode.seasonNumber).padStart(2, '0')}E${String(currentEpisode.episodeNumber).padStart(2, '0')}: ${currentEpisode.title}`
                    : undefined
                }
                initialHwAccel={hardwareAccel}
                initialCodec={selectedCodec}
                initialForceTranscode={useTranscode || transcodeStatus.state === 'ready'}
                fallbackStreamUrl={streamUrl}
                onClose={onClose}
                onFallbackDirect={() => setPlayerEngine('direct')}
                onSwitchToDirect={() => setPlayerEngine('direct')}
              />
            )}
          </div>

          {showPlaylistSidebar && (
            <MediaPlayerPlaylistSidebar
              media={media}
              currentEpisode={currentEpisode}
              currentTrack={currentTrack}
              onSelectEpisode={(ep) => {
                setCurrentEpisode(ep);
                setPlaybackError(null);
              }}
              onSelectTrack={(trk) => {
                setCurrentTrack(trk);
                setPlaybackError(null);
              }}
              onClose={() => setShowPlaylistSidebar(false)}
            />
          )}
        </div>

        <MediaPlayerFooter
          sambaConfig={sambaConfig}
          activeFilePath={activeFilePath}
          hardwareAccel={hardwareAccel}
          useTranscode={useTranscode}
          connectionStatus={connectionStatus}
          isTestingConnection={isTestingConnection}
          onRunConnectionTest={onTestConnection ? handleRunConnectionTest : undefined}
          onOpenMountSettings={
            onNavigateToMountHub
              ? () => {
                  onClose();
                  onNavigateToMountHub();
                }
              : undefined
          }
        />
      </motion.div>
    </motion.div>
  );
};
