import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import type Hls from 'hls.js';
import { motion, AnimatePresence } from 'motion/react';
import { Play } from 'lucide-react';
import { logger } from '../utils/loggerService';
import { resolveBackendUrl } from '../lib/api';
import { HlsTopBar } from './player/HlsTopBar';
import { HlsProbeDetailsPanel } from './player/HlsProbeDetailsPanel';
import { HlsErrorOverlays } from './player/HlsErrorOverlays';
import { HlsControlBar } from './player/HlsControlBar';
import { HlsAudioStage } from './player/HlsAudioStage';
import { HlsOverlayStack } from './player/HlsOverlayStack';
import { useHlsStreamLifecycle } from './player/useHlsStreamLifecycle';
import { useHlsPlaybackControls, formatHlsTime } from './player/useHlsPlaybackControls';
import { useHlsSettingsSync } from './player/useHlsSettingsSync';
import { clampSubtitleOffsetMs } from '../utils/subtitleSyncHelpers';
import { parseSubtitleFileToVtt } from '../utils/srtToVtt';
import { generateId } from '../utils/idGenerator';
import { formatPlaybackSpeed } from '../utils/playbackSpeedHelpers';
import type { LocalSubtitleTrack } from './player/HlsSubtitleSyncPanel';
import { PlayerHudOverlay } from './player/PlayerHudOverlay';
import { usePlayerHud } from './player/usePlayerHotkeys';
import { PlayerAbLoopControls } from './player/PlayerAbLoopControls';
import { EMPTY_AB_LOOP, shouldLoopSeek, type AbLoopState } from '../utils/abLoopAndCapture';
import { useMediaSession } from '../hooks/useMediaSession';
import {
  buildSubtitleCueCss,
  loadSubtitleAppearance,
  saveSubtitleAppearance,
  type SubtitleAppearanceConfig,
} from '../utils/subtitleAppearance';
import {
  SKIP_INTRO_SECONDS,
  computeSeekTarget,
  loadSkipIntervalSeconds,
  saveSkipIntervalSeconds,
  type SkipIntervalSeconds,
} from '../utils/playbackSkipHelpers';

export interface StreamProbeData {
  format: {
    format_name: string;
    format_long_name?: string;
    duration: number;
    size: number;
    bit_rate?: number;
  };
  video?: {
    codec_name: string;
    codec_long_name?: string;
    profile?: string;
    width: number;
    height: number;
    pix_fmt?: string;
    r_frame_rate?: string;
    fps?: number;
    bit_rate?: number;
    color_space?: string;
    color_transfer?: string;
    color_primaries?: string;
    color_range?: string;
    bits_per_raw_sample?: number;
    hdr_format?: string;
    dolby_vision_profile?: string;
  };
  audio?: {
    codec_name: string;
    codec_long_name?: string;
    channels?: number;
    sample_rate?: number;
    bit_rate?: number;
    channel_layout?: string;
  };
  audioStreams?: Array<{
    index: number;
    audioIndex: number;
    codec_name: string;
    codec_long_name?: string;
    channels?: number;
    sample_rate?: number;
    bit_rate?: number;
    channel_layout?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: unknown;
    };
  }>;
  subtitleStreams?: Array<{
    index: number;
    codec_name: string;
    codec_long_name?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: unknown;
    };
  }>;
  chapters?: Array<{
    id: number;
    start_time: number;
    end_time: number;
    tags?: {
      title?: string;
      [key: string]: unknown;
    };
  }>;
  needsVideoTranscode: boolean;
  needsAudioTranscode: boolean;
  needsTranscoding: boolean;
  reasons: string[];
}

interface HLSPlayerProps {
  mediaId: string;
  filePath?: string;
  title: string;
  posterUrl?: string;
  isAudio?: boolean;
  currentTrackTitle?: string;
  currentEpisodeTitle?: string;
  initialPreset?: string;
  initialHwAccel?: boolean;
  initialCodec?: string;
  initialForceTranscode?: boolean;
  onClose?: () => void;
  onFallbackDirect?: () => void;
  fallbackStreamUrl?: string;
  onSwitchToDirect?: () => void;
  onEnded?: () => void;
  initialSeekSeconds?: number;
  onProgressUpdate?: (currentSeconds: number, durationSeconds: number) => void;
}

export const HLSPlayer: React.FC<HLSPlayerProps> = ({
  mediaId,
  filePath,
  title,
  posterUrl,
  isAudio = false,
  currentTrackTitle,
  currentEpisodeTitle,
  initialPreset = '',
  initialHwAccel = false,
  initialCodec = 'h264',
  initialForceTranscode = false,
  onClose,
  onFallbackDirect,
  onSwitchToDirect,
  onEnded,
  initialSeekSeconds,
  onProgressUpdate,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hlsInstanceRef = useRef<Hls | null>(null);
  const [isSlowInitializing, setIsSlowInitializing] = useState(false);

  // Stream & probe state
  const [probeData, setProbeData] = useState<StreamProbeData | null>(null);
  const [probeLoading, setProbeLoading] = useState(true);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [resolvedSourcePath, setResolvedSourcePath] = useState<string>(filePath || '');

  useEffect(() => {
    if (filePath) setResolvedSourcePath(filePath);
  }, [filePath]);

  // Overlay panel visibility
  const [showProbeDetails, setShowProbeDetails] = useState(false);
  const [showEqualizer, setShowEqualizer] = useState(false);
  const [showSubtitleSync, setShowSubtitleSync] = useState(false);
  const [showChaptersModal, setShowChaptersModal] = useState(false);
  const [showHdrInspector, setShowHdrInspector] = useState(false);
  const [showTranscodeQueue, setShowTranscodeQueue] = useState(false);
  const [showLyricsDrawer, setShowLyricsDrawer] = useState(false);
  const [subtitleAppearance, setSubtitleAppearance] = useState<SubtitleAppearanceConfig>(() =>
    loadSubtitleAppearance()
  );
  const [skipIntervalSeconds, setSkipIntervalSeconds] = useState<SkipIntervalSeconds>(() =>
    loadSkipIntervalSeconds()
  );
  const [abLoop, setAbLoop] = useState<AbLoopState>(EMPTY_AB_LOOP);

  // Transcoding & track configuration
  const [activePreset, setActivePreset] = useState<string>(initialPreset);
  const [hwAccel, setHwAccel] = useState<boolean>(initialHwAccel);
  const [activeCodec, setActiveCodec] = useState<string>(initialCodec);
  const [forceTranscode, setForceTranscode] = useState<boolean>(initialForceTranscode);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number>(0);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState<number>(-1);
  const [subtitleOffset, setSubtitleOffset] = useState<number>(0);
  const [localSubtitles, setLocalSubtitles] = useState<LocalSubtitleTrack[]>([]);
  const [subtitleLoadError, setSubtitleLoadError] = useState<string | null>(null);
  const localSubtitleUrlsRef = useRef<Set<string>>(new Set());
  const [retryCount, setRetryCount] = useState<number>(0);
  const [forceRemount, setForceRemount] = useState<number>(0);
  const [hlsStatus, setHlsStatus] = useState<'initializing' | 'streaming' | 'buffering' | 'error'>('initializing');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isRecovering, setIsRecovering] = useState<boolean>(false);
  const [restartNonce, setRestartNonce] = useState<number>(0);

  const lastKnownTimeRef = useRef<number>(0);
  const initialSeekPendingRef = useRef<number | null>(null);
  const lastFailureTimestampRef = useRef<number>(0);
  const mediaRecoveryAttemptsRef = useRef<number>(0);
  const activeCodecRef = useRef(activeCodec);
  const streamSrcRef = useRef('');
  const titleRef = useRef(title);
  activeCodecRef.current = activeCodec;
  titleRef.current = title;

  const lastProbedKeyRef = useRef<string | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);

  const playback = useHlsPlaybackControls({
    videoRef,
    containerRef,
    probeData,
    forceRemount,
    initialSeekPendingRef,
    lastKnownTimeRef,
  });

  const { hud, showHud } = usePlayerHud();

  const { settingsLoadedRef, savePlaybackSettings } = useHlsSettingsSync({
    mediaId,
    isPlaying: playback.isPlaying,
    subtitleOffset,
    setSubtitleOffset,
    playbackSpeed: playback.playbackSpeed,
    setPlaybackSpeed: playback.handleSpeedChange,
    lastKnownTimeRef,
    initialSeekPendingRef,
    initialSeekSeconds,
  });

  useEffect(() => {
    const urlsRef = localSubtitleUrlsRef.current;
    return () => {
      for (const url of urlsRef) {
        URL.revokeObjectURL(url);
      }
      urlsRef.clear();
    };
  }, []);

  const handleUploadSubtitleFile = useCallback(
    async (file: File) => {
      setSubtitleLoadError(null);
      try {
        if (!/\.(srt|vtt)$/i.test(file.name)) {
          setSubtitleLoadError('Unsupported format. Please select a .srt or .vtt file.');
          return;
        }
        const rawText = await file.text();
        const parsed = parseSubtitleFileToVtt(file.name, rawText);
        const blob = new Blob([parsed.vttContent], { type: 'text/vtt;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        localSubtitleUrlsRef.current.add(blobUrl);
        const trackItem: LocalSubtitleTrack = {
          id: generateId('sub'),
          label: parsed.label,
          language: parsed.language,
          blobUrl,
          sourceFormat: parsed.sourceFormat,
        };
        const embeddedCount = probeData?.subtitleStreams?.length || 0;
        setLocalSubtitles((prev) => {
          const next = [...prev, trackItem];
          setActiveSubtitleTrack(embeddedCount + next.length - 1);
          return next;
        });
      } catch (err) {
        setSubtitleLoadError(err instanceof Error ? err.message : 'Failed to load subtitle file.');
      }
    },
    [probeData?.subtitleStreams?.length]
  );

  const handleRemoveLocalSubtitle = useCallback((id: string) => {
    setLocalSubtitles((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) {
        URL.revokeObjectURL(target.blobUrl);
        localSubtitleUrlsRef.current.delete(target.blobUrl);
      }
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) setActiveSubtitleTrack(-1);
      return next;
    });
  }, []);

  // 1. Fetch backend ffprobe metadata for this file
  const fetchProbeData = useCallback(
    async (force = false) => {
      const targetP = resolvedSourcePath || filePath || '';
      if (!mediaId && !targetP) return;
      const probeKey = `${mediaId}|${targetP}`;
      if (!force && lastProbedKeyRef.current === probeKey) return;
      lastProbedKeyRef.current = probeKey;

      if (probeAbortRef.current) {
        probeAbortRef.current.abort();
      }
      const controller = new AbortController();
      probeAbortRef.current = controller;

      setProbeLoading(true);
      setProbeError(null);
      try {
        const qPath = targetP ? `?path=${encodeURIComponent(targetP)}` : '';
        const res = await fetch(
          resolveBackendUrl(`/api/media/stream/${encodeURIComponent(mediaId)}/probe${qPath}`),
          { signal: controller.signal }
        );
        if (!res.ok) {
          const errJson = await res.json().catch((parseErr) => {
            console.warn('[HLSPlayer] Failed parsing ffprobe error response JSON:', parseErr);
            return {};
          });
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (data.probe) setProbeData(data.probe);
        if (data.filePath && !resolvedSourcePath) {
          lastProbedKeyRef.current = `${mediaId}|${data.filePath}`;
          setResolvedSourcePath(data.filePath);
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        lastProbedKeyRef.current = null;
        console.warn('[HLSPlayer] ffprobe fetch error:', err);
        setProbeError(err instanceof Error ? err.message : 'Could not probe media streams');
      } finally {
        if (probeAbortRef.current === controller) {
          probeAbortRef.current = null;
          setProbeLoading(false);
        }
      }
    },
    [mediaId, filePath, resolvedSourcePath]
  );

  useEffect(() => {
    void fetchProbeData();
    return () => {
      if (probeAbortRef.current) {
        probeAbortRef.current.abort();
        probeAbortRef.current = null;
      }
    };
  }, [fetchProbeData]);

  useEffect(() => {
    setRetryCount(0);
    lastKnownTimeRef.current = 0;
    initialSeekPendingRef.current = null;
    lastProbedKeyRef.current = null;
    setStreamError(null);
  }, [mediaId]);

  useEffect(() => {
    if (!playback.isPlaying || isRecovering || hlsStatus !== 'streaming') return;
    const timer = setTimeout(() => {
      mediaRecoveryAttemptsRef.current = 0;
      setRetryCount((prev) => {
        if (prev > 0) {
          console.log('[HLSPlayer] Stream stabilized without errors. Resetting retry count.');
          return 0;
        }
        return prev;
      });
    }, 4000);
    return () => clearTimeout(timer);
  }, [playback.isPlaying, isRecovering, hlsStatus]);

  const handleStreamFailure = useCallback(
    async (reason: string = 'Stream stall') => {
      const now = Date.now();
      if (now - lastFailureTimestampRef.current < 2000) return;
      lastFailureTimestampRef.current = now;

      if (videoRef.current && videoRef.current.currentTime > 0) {
        lastKnownTimeRef.current = videoRef.current.currentTime;
      }
      console.warn(`[HLSPlayer] Stream failure: ${reason}. Retry attempt: ${retryCount + 1}/3`);
      logger.warn(`[FFmpeg HLS Transcode] Stream interruption: ${reason} (Attempt ${retryCount + 1}/3)`, 'Transcode');

      if (retryCount >= 2) {
        console.error('[HLSPlayer] Maximum recovery retries reached (3). Halting auto-recovery loop.');
        logger.error(
          `[FFmpeg HLS Transcode Error] Transcode session failed after 3 recovery attempts: ${reason}`,
          'Transcode',
          { mediaId, title: titleRef.current }
        );
        setIsRecovering(false);
        setHlsStatus('error');
        const errorMsg =
          'Playback interrupted: stream decoding or network error persisted after 3 recovery attempts. The source media or transcode settings may need adjustment.';
        setStreamError(errorMsg);
        if (hlsInstanceRef.current) {
          hlsInstanceRef.current.destroy();
          hlsInstanceRef.current = null;
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('sambavault-player-error', {
              detail: {
                source: 'hls-player',
                code: 'HLS_MAX_RETRIES_EXHAUSTED',
                message: `${errorMsg} (${reason})`,
                streamUrl: streamSrcRef.current,
                fatal: true,
              },
            })
          );
        }
        return;
      }

      const nextCount = retryCount + 1;
      setRetryCount(nextCount);
      setIsRecovering(true);
      setHlsStatus('initializing');

      if (activeCodecRef.current !== 'h264') {
        setActiveCodec('h264');
      }
      if (hwAccel) {
        setHwAccel(false);
      }
      setForceTranscode(true);

      if (nextCount >= 2) {
        setForceRemount((prev) => prev + 1);
        if (hlsInstanceRef.current) {
          hlsInstanceRef.current.destroy();
          hlsInstanceRef.current = null;
        }
      }

      try {
        await fetch(resolveBackendUrl(`/api/media/stream/${encodeURIComponent(mediaId)}/stop`), {
          method: 'POST',
          keepalive: true,
        });
      } catch (err) {
        console.warn('[HLSPlayer] Failed stopping previous stream during recovery:', err);
      }

      setTimeout(() => {
        setStreamError(null);
        setRestartNonce((prev) => prev + 1);
        setIsRecovering(false);
      }, 1200);
    },
    [mediaId, hwAccel, retryCount]
  );

  const streamSrc = useMemo(() => {
    const params = new URLSearchParams();
    const effectivePath = resolvedSourcePath || filePath;
    if (effectivePath) params.set('path', effectivePath);
    if (activePreset) params.set('preset', activePreset);
    if (hwAccel) params.set('hwaccel', 'true');
    if (activeCodec) params.set('codec', activeCodec);
    if (forceTranscode || retryCount > 0) params.set('forceTranscode', 'true');
    if (activeAudioTrack > 0) params.set('audioTrack', String(activeAudioTrack));
    params.set('nonce', String(restartNonce));
    const qs = params.toString();
    const relativeUrl = `/api/media/stream/${encodeURIComponent(mediaId)}/index.m3u8${qs ? `?${qs}` : ''}`;
    return resolveBackendUrl(relativeUrl);
  }, [mediaId, resolvedSourcePath, filePath, activePreset, hwAccel, activeCodec, forceTranscode, retryCount, activeAudioTrack, restartNonce]);
  streamSrcRef.current = streamSrc;

  useHlsStreamLifecycle({
    mediaId,
    streamSrc,
    forceRemount,
    videoRef,
    hlsInstanceRef,
    initialSeekPendingRef,
    lastKnownTimeRef,
    mediaRecoveryAttemptsRef,
    settingsLoadedRef,
    probeData,
    activeSubtitleTrack,
    subtitleOffset,
    safeSeek: playback.safeSeek,
    handleStreamFailure,
    savePlaybackSettings,
    setHlsStatus,
    setStreamError,
    setIsSlowInitializing,
    setIsPlaying: playback.setIsPlaying,
    setDuration: playback.setDuration,
    setBufferedEnd: playback.setBufferedEnd,
  });

  useMediaSession({
    enabled: Boolean(mediaId || title),
    title: currentTrackTitle || currentEpisodeTitle || title,
    artist: isAudio ? title : 'SambaVault',
    album: isAudio ? title : '',
    artworkUrl: posterUrl,
    isPlaying: playback.isPlaying,
    duration: playback.duration,
    currentTime: playback.currentTime,
    playbackRate: playback.playbackSpeed,
    onPlay: () => {
      if (!playback.isPlaying) playback.togglePlay();
    },
    onPause: () => {
      if (playback.isPlaying) playback.togglePlay();
    },
    onSeekTo: (secs) => playback.handleSeek(secs),
    onSeekBackward: () => playback.handleSeek(Math.max(0, playback.currentTime - 10)),
    onSeekForward: () =>
      playback.handleSeek(Math.min(playback.duration || Infinity, playback.currentTime + 10)),
  });

  const bufferSecondsAhead = Math.max(0, playback.bufferedEnd - playback.currentTime);
  const keepChromeVisible =
    playback.showControls ||
    showEqualizer ||
    showSubtitleSync ||
    showProbeDetails ||
    showTranscodeQueue ||
    showLyricsDrawer;

  return (
    <div
      ref={containerRef}
      onMouseMove={playback.triggerUserActivity}
      className="sv-hls-subtitle-stage relative w-full h-full flex flex-col bg-slate-950 select-none overflow-hidden text-slate-100 group"
    >
      <style>{buildSubtitleCueCss('sv-hls-subtitle-stage', subtitleAppearance)}</style>
      <HlsTopBar
        showControls={keepChromeVisible}
        isAudio={isAudio}
        title={title}
        filePath={filePath}
        currentEpisodeTitle={currentEpisodeTitle}
        currentTrackTitle={currentTrackTitle}
        probeData={probeData}
        showProbeDetails={showProbeDetails}
        onToggleProbeDetails={() => setShowProbeDetails((prev) => !prev)}
        hwAccel={hwAccel}
        onToggleHwAccel={() => setHwAccel((prev) => !prev)}
        activeCodec={activeCodec}
        onChangeCodec={setActiveCodec}
        activeAudioTrack={activeAudioTrack}
        onChangeAudioTrack={setActiveAudioTrack}
        activeSubtitleTrack={activeSubtitleTrack}
        onChangeSubtitleTrack={setActiveSubtitleTrack}
        subtitleOffset={subtitleOffset}
        onAdjustSubtitleOffset={(delta) => setSubtitleOffset((prev) => clampSubtitleOffsetMs(prev + delta))}
        activePreset={activePreset}
        onChangePreset={setActivePreset}
        onClose={onClose}
      />

      <AnimatePresence>
        {showProbeDetails && (
          <HlsProbeDetailsPanel
            probeLoading={probeLoading}
            probeError={probeError}
            probeData={probeData}
            formatTime={formatHlsTime}
            onClose={() => setShowProbeDetails(false)}
          />
        )}
      </AnimatePresence>

      <div className="relative flex-1 flex items-center justify-center bg-black overflow-hidden">
        <PlayerHudOverlay hud={hud} />
        <HlsErrorOverlays
          hlsStatus={hlsStatus}
          isRecovering={isRecovering}
          isSlowInitializing={isSlowInitializing}
          probeError={probeError}
          probeLoading={probeLoading}
          streamError={streamError}
          onSwitchDirect={onSwitchToDirect || onFallbackDirect}
          onForceSoftwareH264={() => {
            setHwAccel(false);
            setActiveCodec('h264');
            setForceTranscode(true);
            setRestartNonce((p) => p + 1);
          }}
          onManualStartPlayback={() => {
            setHlsStatus('streaming');
            if (videoRef.current) {
              videoRef.current.play().catch((err) => {
                console.warn('[HLSPlayer] Manual play action blocked or failed:', err);
                playback.setIsPlaying(false);
              });
            }
          }}
          onReprobe={() => void fetchProbeData(true)}
          onDismissProbeError={() => setProbeError(null)}
          onRetryTranscode={() => {
            setRetryCount(0);
            setStreamError(null);
            setProbeError(null);
            setHwAccel(false);
            setActiveCodec('h264');
            setForceRemount((prev) => prev + 1);
            void fetchProbeData(true);
            setRestartNonce((prev) => prev + 1);
          }}
          onForceRestartStream={async () => {
            setStreamError(null);
            setHlsStatus('initializing');
            try {
              await fetch(resolveBackendUrl(`/api/media/stream/${encodeURIComponent(mediaId)}/stop`), {
                method: 'POST',
                keepalive: true,
              });
            } catch (err) {
              console.warn('[HLSPlayer] Failed stopping stream during manual restart:', err);
            }
            setRestartNonce((prev) => prev + 1);
          }}
          onDismissStreamError={() => setStreamError(null)}
        />

        {isAudio ? (
          <HlsAudioStage
            title={title}
            posterUrl={posterUrl}
            currentTrackTitle={currentTrackTitle}
            isPlaying={playback.isPlaying}
            mediaElement={videoRef.current}
          />
        ) : null}

        <AnimatePresence>
          {!playback.isPlaying && hlsStatus === 'streaming' && !isRecovering && (
            <motion.button
              key="central-play-btn"
              type="button"
              initial={{ opacity: 0, scale: 0.78 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.93 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              onClick={playback.togglePlay}
              className="absolute z-20 w-16 h-16 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white flex items-center justify-center shadow-2xl shadow-indigo-500/50 hover:shadow-indigo-400/60 backdrop-blur-sm cursor-pointer"
              title="Click to Play"
            >
              <Play className="w-8 h-8 ml-1 fill-white" />
            </motion.button>
          )}
        </AnimatePresence>

        <video
          key={forceRemount}
          ref={videoRef}
          poster={posterUrl}
          className={`w-full h-full object-contain ${isAudio ? 'hidden' : 'block'}`}
          preload="auto"
          onPlay={() => playback.setIsPlaying(true)}
          onPause={() => {
            playback.setIsPlaying(false);
            savePlaybackSettings();
            if (onProgressUpdate && videoRef.current) {
              onProgressUpdate(videoRef.current.currentTime, videoRef.current.duration || probeData?.format?.duration || 0);
            }
          }}
          onTimeUpdate={() => {
            if (videoRef.current && shouldLoopSeek(abLoop, videoRef.current.currentTime) && abLoop.pointA !== null) {
              playback.handleSeek(abLoop.pointA);
              return;
            }
            playback.handleTimeUpdate();
            if (onProgressUpdate && videoRef.current) {
              onProgressUpdate(videoRef.current.currentTime, videoRef.current.duration || probeData?.format?.duration || 0);
            }
          }}
          onLoadedMetadata={playback.handleLoadedMetadata}
          onCanPlay={() => setHlsStatus('streaming')}
          onLoadedData={() => setHlsStatus('streaming')}
          onPlaying={() => {
            playback.setIsPlaying(true);
            setHlsStatus('streaming');
          }}
          onError={(e) => {
            const vid = e.currentTarget;
            const code = vid.error?.code;
            console.warn(`[HLSPlayer] Video element error (code ${code}):`, vid.error?.message);
            if (!hlsInstanceRef.current && (code === 2 || code === 3)) {
              void handleStreamFailure(`Native video error code ${code}`);
            }
          }}
          onEnded={onEnded}
          onClick={playback.togglePlay}
          playsInline
        >
          {localSubtitles.map((sub, idx) => (
            <track
              key={sub.id}
              kind="subtitles"
              label={sub.label}
              srcLang={sub.language}
              src={sub.blobUrl}
              default={activeSubtitleTrack === (probeData?.subtitleStreams?.length || 0) + idx}
            />
          ))}
        </video>
      </div>

      <HlsOverlayStack
        mediaElement={videoRef.current}
        mediaId={mediaId}
        mediaTitle={title}
        isAudio={isAudio}
        currentTrackTitle={currentTrackTitle}
        probeData={probeData}
        currentTime={playback.currentTime}
        showEqualizer={showEqualizer}
        onCloseEqualizer={() => setShowEqualizer(false)}
        showSubtitleSync={showSubtitleSync}
        onCloseSubtitleSync={() => setShowSubtitleSync(false)}
        activeSubtitleTrack={activeSubtitleTrack}
        onChangeSubtitleTrack={setActiveSubtitleTrack}
        subtitleOffset={subtitleOffset}
        onChangeSubtitleOffset={(nextMs) => setSubtitleOffset(clampSubtitleOffsetMs(nextMs))}
        localSubtitles={localSubtitles}
        onUploadSubtitleFile={(file) => void handleUploadSubtitleFile(file)}
        onRemoveLocalSubtitle={handleRemoveLocalSubtitle}
        subtitleLoadError={subtitleLoadError}
        subtitleAppearance={subtitleAppearance}
        onChangeSubtitleAppearance={(nextCfg) => {
          setSubtitleAppearance(nextCfg);
          saveSubtitleAppearance(nextCfg);
        }}
        showLyricsDrawer={showLyricsDrawer}
        onCloseLyricsDrawer={() => setShowLyricsDrawer(false)}
        showTranscodeQueue={showTranscodeQueue}
        onCloseTranscodeQueue={() => setShowTranscodeQueue(false)}
        showChaptersModal={showChaptersModal}
        onCloseChaptersModal={() => setShowChaptersModal(false)}
        showHdrInspector={showHdrInspector}
        onCloseHdrInspector={() => setShowHdrInspector(false)}
        onSeek={playback.handleSeek}
      />

      <HlsControlBar
        showControls={keepChromeVisible}
        isAudio={isAudio}
        isPlaying={playback.isPlaying}
        currentTime={playback.currentTime}
        duration={playback.duration}
        bufferedEnd={playback.bufferedEnd}
        bufferSecondsAhead={bufferSecondsAhead}
        volume={playback.volume}
        isMuted={playback.isMuted}
        playbackSpeed={playback.playbackSpeed}
        isFullscreen={playback.isFullscreen}
        probeData={probeData}
        formatTime={formatHlsTime}
        onTogglePlay={playback.togglePlay}
        onSeek={playback.handleSeek}
        onToggleMute={() => {
          const nextMuted = !playback.isMuted;
          playback.toggleMute();
          showHud(nextMuted ? 'mute' : 'volume', nextMuted ? 'Muted' : `Vol ${Math.round(playback.volume * 100)}%`);
        }}
        onVolumeChange={(v) => {
          playback.handleVolumeChange(v);
          showHud(v === 0 ? 'mute' : 'volume', v === 0 ? 'Muted' : `Vol ${Math.round(v * 100)}%`);
        }}
        onSpeedChange={(spd) => {
          playback.handleSpeedChange(spd);
          showHud('speed', formatPlaybackSpeed(spd));
        }}
        onToggleFullscreen={playback.toggleFullscreen}
        onToggleEqualizer={() => {
          setShowTranscodeQueue(false);
          setShowSubtitleSync(false);
          setShowLyricsDrawer(false);
          setShowEqualizer((prev) => !prev);
        }}
        showEqualizer={showEqualizer}
        onToggleSubtitleSync={() => {
          setShowTranscodeQueue(false);
          setShowEqualizer(false);
          setShowLyricsDrawer(false);
          setShowSubtitleSync((prev) => !prev);
        }}
        showSubtitleSync={showSubtitleSync}
        subtitleOffset={subtitleOffset}
        onOpenChapters={() => setShowChaptersModal(true)}
        onOpenHdrInspector={() => setShowHdrInspector(true)}
        onToggleTranscodeQueue={() => {
          setShowEqualizer(false);
          setShowSubtitleSync(false);
          setShowLyricsDrawer(false);
          setShowTranscodeQueue((prev) => !prev);
        }}
        showTranscodeQueue={showTranscodeQueue}
        onTogglePiP={() => void playback.togglePiP()}
        isPipSupported={playback.isPipSupported}
        isPipActive={playback.isPipActive}
        skipIntervalSeconds={skipIntervalSeconds}
        onChangeSkipInterval={(secs) => {
          const saved = saveSkipIntervalSeconds(secs);
          setSkipIntervalSeconds(saved);
        }}
        onSkipIntro={() => {
          const target = computeSeekTarget(playback.currentTime, SKIP_INTRO_SECONDS, playback.duration);
          playback.handleSeek(target);
          showHud('seek-forward', `Skip Intro +${SKIP_INTRO_SECONDS}s`);
        }}
        onToggleLyricsDrawer={() => {
          setShowEqualizer(false);
          setShowTranscodeQueue(false);
          setShowSubtitleSync(false);
          setShowLyricsDrawer((prev) => !prev);
        }}
        showLyricsDrawer={showLyricsDrawer}
        abLoopSlot={
          <PlayerAbLoopControls
            videoRef={videoRef}
            mediaTitle={title}
            currentTime={playback.currentTime}
            duration={playback.duration}
            abLoop={abLoop}
            onChangeAbLoop={setAbLoop}
            compact
          />
        }
      />
    </div>
  );
};
