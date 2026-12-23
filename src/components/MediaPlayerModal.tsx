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
import { DirectStreamPlayerStage } from './player/DirectStreamPlayerStage';
import { resolveMediaStreamUrl, resolveNativeFallbackUrl } from './player/mediaStreamUrl';
import { usePlayerDiagnostics } from './player/usePlayerDiagnostics';
import { MediaPlayerShortcutsOverlay } from './player/MediaPlayerShortcutsOverlay';
import { motion, useReducedMotion } from 'motion/react';
import { SkipForward } from 'lucide-react';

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
  onTestConnection?: (sambaConfig?: SambaConfig) => Promise<unknown> | unknown;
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
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(media.type === 'series' || media.type === 'album');
  const [directCurrentTime, setDirectCurrentTime] = useState(0);
  const prefersReducedMotion = useReducedMotion();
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

  type NextUpTarget =
    | { kind: 'episode'; episode: EpisodeMetadata; label: string }
    | { kind: 'track'; track: TrackMetadata; label: string }
    | { kind: 'media'; mediaItem: MediaMetadata; label: string };

  const nextUpTarget: NextUpTarget | null = useMemo(() => {
    if (media.type === 'series' && Array.isArray(media.seasons) && media.seasons.length > 0) {
      const sortedSeasons = [...media.seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);
      const allEpisodes: EpisodeMetadata[] = [];
      for (const s of sortedSeasons) {
        if (Array.isArray(s.episodes)) {
          const sortedEps = [...s.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
          allEpisodes.push(...sortedEps);
        }
      }
      if (allEpisodes.length > 0) {
        const curIdx = currentEpisode
          ? allEpisodes.findIndex(
              (ep) =>
                ep.seasonNumber === currentEpisode.seasonNumber &&
                ep.episodeNumber === currentEpisode.episodeNumber
            )
          : 0;
        if (curIdx >= 0 && curIdx + 1 < allEpisodes.length) {
          const nextEp = allEpisodes[curIdx + 1];
          return {
            kind: 'episode',
            episode: nextEp,
            label: `S${String(nextEp.seasonNumber).padStart(2, '0')}E${String(nextEp.episodeNumber).padStart(2, '0')}: ${nextEp.title}`,
          };
        }
      }
    }

    if (media.type === 'album' && Array.isArray(media.tracks) && media.tracks.length > 0) {
      const sortedTracks = [...media.tracks].sort(
        (a, b) => (a.discNumber || 1) - (b.discNumber || 1) || a.trackNumber - b.trackNumber
      );
      const curIdx = currentTrack
        ? sortedTracks.findIndex(
            (t) => t.trackNumber === currentTrack.trackNumber && (t.discNumber || 1) === (currentTrack.discNumber || 1)
          )
        : 0;
      if (curIdx >= 0 && curIdx + 1 < sortedTracks.length) {
        const nextTrack = sortedTracks[curIdx + 1];
        return {
          kind: 'track',
          track: nextTrack,
          label: `Track ${nextTrack.trackNumber}: ${nextTrack.title}`,
        };
      }
    }

    if (onSelectMedia && mediaLibrary.length > 1) {
      const curMediaIdx = mediaLibrary.findIndex((item) => item.id === media.id);
      if (curMediaIdx >= 0 && curMediaIdx + 1 < mediaLibrary.length) {
        const nextMedia = mediaLibrary[curMediaIdx + 1];
        return {
          kind: 'media',
          mediaItem: nextMedia,
          label: nextMedia.year ? `${nextMedia.title} (${nextMedia.year})` : nextMedia.title,
        };
      }
    }

    return null;
  }, [media, currentEpisode, currentTrack, mediaLibrary, onSelectMedia]);

  const handlePlayNext = useCallback(() => {
    if (!nextUpTarget) return;
    setPlaybackError(null);
    if (nextUpTarget.kind === 'episode') {
      setCurrentEpisode(nextUpTarget.episode);
    } else if (nextUpTarget.kind === 'track') {
      setCurrentTrack(nextUpTarget.track);
    } else if (onSelectMedia) {
      setCurrentEpisode(undefined);
      setCurrentTrack(undefined);
      onSelectMedia(nextUpTarget.mediaItem);
    }
  }, [nextUpTarget, onSelectMedia]);

  const handlePlaybackEnded = useCallback(() => {
    setIsPlaying(false);
    if (autoAdvance && nextUpTarget) {
      handlePlayNext();
    }
  }, [autoAdvance, nextUpTarget, handlePlayNext]);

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
    } catch (err: unknown) {
      setPlaybackError(err instanceof Error ? err.message : 'Transcoding failed');
    }
  };

  const handleNativeFallback = async (pathOverride?: string) => {
    try {
      const url = resolveNativeFallbackUrl(pathOverride || activeFilePath, sambaConfig);
      setFallbackPlaybackUrl(url);
      setPlayerEngine('direct');
      setPlaybackError(null);
    } catch (err: unknown) {
      console.error('[MediaPlayerModal] Native fallback failed:', err);
      setPlaybackError('Native fallback failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const streamUrl = useMemo(
    () =>
      resolveMediaStreamUrl({
        activeFilePath,
        sambaConfig,
        useTranscode,
        transcodeStatus,
        hardwareAccel,
      }),
    [activeFilePath, sambaConfig, useTranscode, transcodeStatus, hardwareAccel]
  );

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
        if (showShortcuts) {
          setShowShortcuts(false);
          return;
        }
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
      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
        return;
      }
      if ((e.key === 'n' || e.key === 'N') && nextUpTarget) {
        e.preventDefault();
        handlePlayNext();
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
  }, [isOpen, isPlaying, media.type, onClose, showShortcuts, nextUpTarget, handlePlayNext]);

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
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4"
    >
      <motion.div
        ref={playerContainerRef}
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 360, damping: 30 }
        }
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
          showShortcuts={showShortcuts}
          onToggleShortcuts={() => setShowShortcuts((prev) => !prev)}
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
              <DirectStreamPlayerStage
                videoRef={videoRef}
                src={fallbackPlaybackUrl || streamUrl}
                poster={media.fanartUrl || media.posterUrl}
                mediaId={media.id}
                mediaTitle={media.title}
                fallbackPlaybackUrl={fallbackPlaybackUrl}
                directCurrentTime={directCurrentTime}
                onDirectTimeUpdate={(secs) => {
                  setDirectCurrentTime(secs);
                  handleTimeUpdate(secs);
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                showEqualizer={showEqualizer}
                onToggleEqualizer={() => {
                  setShowTranscodeQueue(false);
                  setShowEqualizer((prev) => !prev);
                }}
                onCloseEqualizer={() => setShowEqualizer(false)}
                showTranscodeQueue={showTranscodeQueue}
                onToggleTranscodeQueue={() => {
                  setShowEqualizer(false);
                  setShowTranscodeQueue((prev) => !prev);
                }}
                onCloseTranscodeQueue={() => setShowTranscodeQueue(false)}
                showChaptersModal={showChaptersModal}
                onOpenChaptersModal={() => setShowChaptersModal(true)}
                onCloseChaptersModal={() => setShowChaptersModal(false)}
                isPipSupported={isPipSupported}
                onSwitchToHls={() => {
                  setPlayerEngine('hls');
                  setPlaybackError(null);
                }}
                onEnded={handlePlaybackEnded}
              />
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
                onEnded={handlePlaybackEnded}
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

          <MediaPlayerShortcutsOverlay
            isOpen={showShortcuts}
            onClose={() => setShowShortcuts(false)}
            hasNextUp={Boolean(nextUpTarget)}
          />
        </div>

        {nextUpTarget && (
          <div className="px-4 py-2 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-400 font-semibold shrink-0">
                Next Up
              </span>
              <span className="text-slate-200 font-medium truncate">{nextUpTarget.label}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAutoAdvance((prev) => !prev)}
                className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                  autoAdvance
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
              >
                Auto-Advance: {autoAdvance ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={handlePlayNext}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                title="Play next item (N)"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Play Next</span>
                <kbd className="px-1 py-0.2 bg-indigo-700/80 rounded text-[10px] font-mono">N</kbd>
              </button>
            </div>
          </div>
        )}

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
