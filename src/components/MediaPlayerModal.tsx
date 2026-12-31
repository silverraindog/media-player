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
import { MediaPlayerQueueBar } from './player/MediaPlayerQueueBar';
import { motion, useReducedMotion } from 'motion/react';
import { useMediaPlayerQueue } from './player/useMediaPlayerQueue';
import { PlayerHudOverlay } from './player/PlayerHudOverlay';
import { UpNextCountdownOverlay } from './player/UpNextCountdownOverlay';
import { usePlayerHotkeys, usePlayerHud } from './player/usePlayerHotkeys';
import { usePlayerHistoryResume } from './player/usePlayerHistoryResume';

const MediaPlayerDiagnosticOverlay = lazy(() =>
  import('./player/MediaPlayerDiagnosticOverlay').then((m) => ({ default: m.MediaPlayerDiagnosticOverlay }))
);

export type {
  NetworkProbeStats,
  VideoSrcDiagnostic,
  BufferHealthReport,
} from './player/playerDiagnosticTypes';
export { formatPlaybackTime } from './player/playerDiagnosticTypes';

export interface MediaPlayerModalProps {
  isOpen: boolean;
  media: MediaMetadata;
  initialEpisode?: EpisodeMetadata;
  initialTrack?: TrackMetadata;
  initialSeekSeconds?: number;
  onMinimizeToMiniPlayer?: (payload: {
    media: MediaMetadata;
    track?: TrackMetadata;
    currentSeconds: number;
    sleepTimerMinutes: number;
    sleepRemainingSeconds: number | null;
  }) => void;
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
  initialSeekSeconds,
  onMinimizeToMiniPlayer,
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
  const { hud, showHud } = usePlayerHud();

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

  const {
    sortedAlbumTracks,
    currentTrackQueuePos,
    prevTarget,
    nextUpTarget,
    shuffleEnabled,
    repeatMode,
    autoAdvance,
    handlePlayNext,
    handlePlayPrevious,
    handleToggleShuffle,
    handleCycleRepeat,
    handleToggleAutoAdvance,
    handlePlaybackEnded,
  } = useMediaPlayerQueue({
    media,
    mediaLibrary,
    currentEpisode,
    currentTrack,
    setCurrentEpisode,
    setCurrentTrack,
    setPlaybackError,
    setIsPlaying,
    onSelectMedia,
    audioRef,
    videoRef,
    playerContainerRef,
  });

  const {
    resolvedResumeSeconds,
    resumeBannerText,
    sleepTimerMinutes,
    setSleepTimerMinutes,
    sleepRemainingSeconds,
    setSleepRemainingSeconds,
    upNextCountdown,
    setUpNextCountdown,
    shouldStartUpNextCountdown,
    currentPlaybackRef,
    persistWatchHistory,
    persistSpeedForMedia,
  } = usePlayerHistoryResume({
    isOpen,
    media,
    currentEpisode,
    initialSeekSeconds,
    autoAdvance,
    hasNextUp: Boolean(nextUpTarget),
    onPlayNext: handlePlayNext,
    setIsPlaying,
    audioRef,
    videoRef,
    playerContainerRef,
  });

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

  const handleTimeUpdate = (time: number, dur?: number) => {
    const effectiveDur = typeof dur === 'number' && Number.isFinite(dur) && dur > 0 ? dur : duration;
    currentPlaybackRef.current = { time, duration: effectiveDur };
    if (effectiveDur > 0 && media.type !== 'album') {
      persistWatchHistory(time, effectiveDur, false);
    }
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

  const handlePlaybackEndedWithCountdown = useCallback(() => {
    if (shouldStartUpNextCountdown) {
      setIsPlaying(false);
      setUpNextCountdown(10);
      return;
    }
    handlePlaybackEnded();
  }, [shouldStartUpNextCountdown, setUpNextCountdown, handlePlaybackEnded]);

  usePlayerHotkeys({
    isOpen,
    mediaType: media.type,
    showShortcuts,
    setShowShortcuts,
    onClose,
    hasNextUp: Boolean(nextUpTarget),
    hasPrevious: Boolean(prevTarget),
    onPlayNext: () => {
      setUpNextCountdown(null);
      handlePlayNext();
    },
    onPlayPrevious: () => {
      setUpNextCountdown(null);
      handlePlayPrevious();
    },
    audioRef,
    videoRef,
    setPlaybackError,
    showHud,
    onSpeedPersisted: persistSpeedForMedia,
  });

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
          onMinimize={
            media.type === 'album' && onMinimizeToMiniPlayer
              ? () => {
                  const el =
                    audioRef.current ||
                    (playerContainerRef.current?.querySelector('video,audio') as HTMLMediaElement | null);
                  onMinimizeToMiniPlayer({
                    media,
                    track: currentTrack,
                    currentSeconds: el?.currentTime || currentPlaybackRef.current.time || 0,
                    sleepTimerMinutes,
                    sleepRemainingSeconds,
                  });
                }
              : undefined
          }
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
                  handleTimeUpdate(secs, videoRef.current?.duration || duration);
                }}
                onDurationChange={(dur) => setDuration(dur)}
                initialSeekSeconds={resolvedResumeSeconds}
                onPlay={() => setIsPlaying(true)}
                onPause={() => {
                  setIsPlaying(false);
                  if (videoRef.current) {
                    persistWatchHistory(videoRef.current.currentTime, videoRef.current.duration || duration, true);
                  }
                }}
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
                onEnded={handlePlaybackEndedWithCountdown}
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
                initialSeekSeconds={resolvedResumeSeconds}
                onProgressUpdate={(curr, dur) => {
                  handleTimeUpdate(curr, dur);
                }}
                fallbackStreamUrl={streamUrl}
                onClose={onClose}
                onFallbackDirect={() => setPlayerEngine('direct')}
                onSwitchToDirect={() => setPlayerEngine('direct')}
                onEnded={handlePlaybackEndedWithCountdown}
              />
            )}
            <PlayerHudOverlay hud={hud} />
            <UpNextCountdownOverlay
              visible={upNextCountdown !== null && Boolean(nextUpTarget)}
              label={nextUpTarget?.label || ''}
              secondsRemaining={upNextCountdown ?? 0}
              totalSeconds={10}
              onPlayNow={() => {
                setUpNextCountdown(null);
                handlePlayNext();
              }}
              onCancel={() => setUpNextCountdown(null)}
            />
            {resumeBannerText && (
              <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 rounded-full bg-indigo-950/90 border border-indigo-400/40 text-indigo-200 text-xs font-medium shadow-lg">
                {resumeBannerText}
              </div>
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
            hasPrevious={Boolean(prevTarget)}
          />
        </div>

        <MediaPlayerQueueBar
          mediaType={media.type}
          nextUpLabel={nextUpTarget?.label || null}
          trackPosition={media.type === 'album' ? currentTrackQueuePos : undefined}
          totalTracks={media.type === 'album' ? sortedAlbumTracks.length : undefined}
          hasPrevious={Boolean(prevTarget)}
          hasNext={Boolean(nextUpTarget)}
          shuffleEnabled={shuffleEnabled}
          repeatMode={repeatMode}
          autoAdvance={autoAdvance}
          onPlayPrevious={handlePlayPrevious}
          onPlayNext={handlePlayNext}
          onToggleShuffle={handleToggleShuffle}
          onCycleRepeat={handleCycleRepeat}
          onToggleAutoAdvance={handleToggleAutoAdvance}
          sleepTimerMinutes={sleepTimerMinutes}
          sleepRemainingSeconds={sleepRemainingSeconds}
          onSelectSleepTimer={(mins) => {
            setSleepTimerMinutes(mins);
            setSleepRemainingSeconds(mins > 0 ? mins * 60 : null);
          }}
        />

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
