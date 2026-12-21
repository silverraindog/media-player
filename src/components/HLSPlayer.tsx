import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { buildLocalPosterDataUri } from '../utils/artworkFallback';
import Hls from 'hls.js';
import { Play } from 'lucide-react';
import { logger } from '../utils/loggerService';
import { hlsPrefetchWorkerService } from '../services/hlsPrefetchWorkerService';
import { resolveBackendUrl } from '../lib/api';
import { HlsTopBar } from './player/HlsTopBar';
import { HlsProbeDetailsPanel } from './player/HlsProbeDetailsPanel';
import { HlsErrorOverlays } from './player/HlsErrorOverlays';
import { HlsControlBar } from './player/HlsControlBar';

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
      [key: string]: any;
    };
  }>;
  subtitleStreams?: Array<{
    index: number;
    codec_name: string;
    codec_long_name?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: any;
    };
  }>;
  chapters?: Array<{
    id: number;
    start_time: number;
    end_time: number;
    tags?: {
      title?: string;
      [key: string]: any;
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
  fallbackStreamUrl,
  onSwitchToDirect,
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

  // Keep resolvedSourcePath in sync with filePath prop
  useEffect(() => {
    if (filePath) setResolvedSourcePath(filePath);
  }, [filePath]);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showProbeDetails, setShowProbeDetails] = useState(false);

  // Transcoding presets & HW accel & Audio Track & Subtitle Track configuration
  const [activePreset, setActivePreset] = useState<string>(initialPreset);
  const [hwAccel, setHwAccel] = useState<boolean>(initialHwAccel);
  const [activeCodec, setActiveCodec] = useState<string>(initialCodec);
  const [forceTranscode, setForceTranscode] = useState<boolean>(initialForceTranscode);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number>(0);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState<number>(-1); // -1 = Disabled
  const [subtitleOffset, setSubtitleOffset] = useState<number>(0); // ms
  const [retryCount, setRetryCount] = useState<number>(0);
  const [forceRemount, setForceRemount] = useState<number>(0);
  const [hlsStatus, setHlsStatus] = useState<'initializing' | 'streaming' | 'buffering' | 'error'>('initializing');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isRecovering, setIsRecovering] = useState<boolean>(false);
  const [restartNonce, setRestartNonce] = useState<number>(0);
  const lastKnownTimeRef = useRef<number>(0);
  const initialSeekPendingRef = useRef<number | null>(null);
  const settingsLoadedRef = useRef(false);
  const lastFailureTimestampRef = useRef<number>(0);
  const mediaRecoveryAttemptsRef = useRef<number>(0);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const subtitleOffsetRef = useRef(subtitleOffset);
  const activeCodecRef = useRef(activeCodec);
  const streamSrcRef = useRef('');
  const titleRef = useRef(title);
  subtitleOffsetRef.current = subtitleOffset;
  activeCodecRef.current = activeCodec;
  titleRef.current = title;

  const lastSavedSettingsRef = useRef<{ mediaId: string; subtitleOffsetMs: number; lastWatchedSeconds: number } | null>(null);
  const lastProbedKeyRef = useRef<string | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);

  const savePlaybackSettings = useCallback((keepalive = false) => {
    if (!mediaId || !settingsLoadedRef.current) return;
    const payload = {
      subtitleOffsetMs: Math.round(subtitleOffsetRef.current),
      lastWatchedSeconds: Math.floor(lastKnownTimeRef.current),
    };
    const prev = lastSavedSettingsRef.current;
    if (
      prev &&
      prev.mediaId === mediaId &&
      prev.subtitleOffsetMs === payload.subtitleOffsetMs &&
      prev.lastWatchedSeconds === payload.lastWatchedSeconds
    ) {
      return;
    }
    lastSavedSettingsRef.current = { mediaId, ...payload };
    fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(mediaId)}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive,
      body: JSON.stringify(payload),
    }).catch((e) => {
      lastSavedSettingsRef.current = null;
      console.warn('Failed to save media settings', e);
    });
  }, [mediaId]);

  // 1. Fetch backend ffprobe metadata for this file (deduplicated against server-returned resolvedSourcePath)
  const fetchProbeData = useCallback(async (force = false) => {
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
      if (data.probe) {
        setProbeData(data.probe);
      }
      if (data.filePath && !resolvedSourcePath) {
        // Record resolved key first so the resulting state update does not re-probe the same file
        lastProbedKeyRef.current = `${mediaId}|${data.filePath}`;
        setResolvedSourcePath(data.filePath);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      lastProbedKeyRef.current = null;
      console.warn('[HLSPlayer] ffprobe fetch error:', err);
      setProbeError(err.message || 'Could not probe media streams');
    } finally {
      if (probeAbortRef.current === controller) {
        probeAbortRef.current = null;
        setProbeLoading(false);
      }
    }
  }, [mediaId, filePath, resolvedSourcePath]);

  useEffect(() => {
    void fetchProbeData();
    return () => {
      if (probeAbortRef.current) {
        probeAbortRef.current.abort();
        probeAbortRef.current = null;
      }
    };
  }, [fetchProbeData]);

  // Reset retry count and probe tracking when media changes
  useEffect(() => {
    setRetryCount(0);
    lastKnownTimeRef.current = 0;
    initialSeekPendingRef.current = null;
    lastSavedSettingsRef.current = null;
    lastProbedKeyRef.current = null;
    setStreamError(null);
    return () => {
      hlsPrefetchWorkerService.cancelPrefetch();
    };
  }, [mediaId]);

  // Safe seek helper: avoids out-of-bounds seeks that crash HTMLMediaElement pipelines
  const safeSeek = useCallback((targetTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    if (isNaN(targetTime) || !isFinite(targetTime) || targetTime < 0) return;

    const maxDuration = video.duration && isFinite(video.duration) && video.duration > 0
      ? Math.max(0, video.duration - 0.5)
      : (probeData?.format?.duration ? Math.max(0, probeData.format.duration - 0.5) : targetTime);

    const clamped = Math.min(targetTime, maxDuration);
    try {
      video.currentTime = clamped;
      setCurrentTime(clamped);
      lastKnownTimeRef.current = clamped;
    } catch (e) {
      console.warn('[HLSPlayer] Safe seek warning:', e);
    }
  }, [probeData]);

  // Fetch settings on mount (stores initial timestamp in pending ref without crashing video element)
  useEffect(() => {
    settingsLoadedRef.current = false;
    lastKnownTimeRef.current = 0;
    initialSeekPendingRef.current = null;
    let cancelled = false;
    fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(mediaId)}`))
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d.success && d.settings) {
          const loadedOffset = d.settings.subtitle_offset_ms || 0;
          const loadedSeconds = d.settings.last_watched_seconds > 0 ? d.settings.last_watched_seconds : 0;
          setSubtitleOffset(loadedOffset);
          if (loadedSeconds > 0) {
            initialSeekPendingRef.current = loadedSeconds;
            lastKnownTimeRef.current = loadedSeconds;
          }
          lastSavedSettingsRef.current = {
            mediaId,
            subtitleOffsetMs: Math.round(loadedOffset),
            lastWatchedSeconds: Math.floor(loadedSeconds),
          };
        }
      })
      .catch(e => console.warn('Failed to fetch media settings', e))
      .finally(() => {
        if (!cancelled) settingsLoadedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  // Persist subtitle changes independently of the frequently-updated playback clock.
  useEffect(() => {
    if (!settingsLoadedRef.current) return;
    const timer = setTimeout(() => {
      savePlaybackSettings();
    }, 1000);
    return () => clearTimeout(timer);
  }, [subtitleOffset, mediaId, savePlaybackSettings]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => savePlaybackSettings(), 15000);
    return () => clearInterval(timer);
  }, [isPlaying, savePlaybackSettings]);

  // Playback stabilization monitor: resets retryCount after 4 seconds of uninterrupted playing
  useEffect(() => {
    if (!isPlaying || isRecovering || hlsStatus !== 'streaming') return;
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
  }, [isPlaying, isRecovering, hlsStatus]);

  // Stream failure auto-recovery state machine
  const handleStreamFailure = useCallback(async (reason: string = 'Stream stall') => {
    const now = Date.now();
    // Debounce duplicate triggers within 2000ms
    if (now - lastFailureTimestampRef.current < 2000) {
      return;
    }
    lastFailureTimestampRef.current = now;

    if (videoRef.current && videoRef.current.currentTime > 0) {
      lastKnownTimeRef.current = videoRef.current.currentTime;
    }
    console.warn(`[HLSPlayer] Stream failure: ${reason}. Retry attempt: ${retryCount + 1}/3`);
    logger.warn(`[FFmpeg HLS Transcode] Stream interruption: ${reason} (Attempt ${retryCount + 1}/3)`, 'Transcode');

    // If max retries reached, halt auto-recovery loop and show actionable error UI
    if (retryCount >= 2) {
      console.error('[HLSPlayer] Maximum recovery retries reached (3). Halting auto-recovery loop.');
      logger.error(`[FFmpeg HLS Transcode Error] Transcode session failed after 3 recovery attempts: ${reason}`, 'Transcode', { mediaId, title: titleRef.current });
      setIsRecovering(false);
      setHlsStatus('error');
      const errorMsg = 'Playback interrupted: stream decoding or network error persisted after 3 recovery attempts. The source media or transcode settings may need adjustment.';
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

    // On recovery, automatically fall back to software H.264 transcoding
    if (activeCodecRef.current !== 'h264') {
      console.warn('[HLSPlayer] Stream recovery: Switching codec from', activeCodecRef.current, 'to h264 for maximum compatibility');
      setActiveCodec('h264');
    }
    if (hwAccel) {
      console.warn('[HLSPlayer] Stream recovery: Disabling hardware acceleration for retry attempt', nextCount);
      setHwAccel(false);
    }
    setForceTranscode(true);

    // Force video element re-creation on attempt 2 to purge corrupted WebGL/decoder pipeline
    if (nextCount >= 2) {
      setForceRemount(prev => prev + 1);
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
  }, [mediaId, hwAccel, retryCount]);

  // 2. Build HLS Master stream URL with explicit /index.m3u8 path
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

  // 3. Initialize HLS.js or native HLS video playback
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamSrc) return;

    setHlsStatus('initializing');
    setStreamError(null);

    setIsSlowInitializing(false);
    // Show slow initialization helper if transcode startup takes longer than 6 seconds
    const slowInitTimer = setTimeout(() => {
      setIsSlowInitializing(true);
    }, 6000);

    // Destroy existing instance if preset or params changed
    if (hlsInstanceRef.current) {
      hlsInstanceRef.current.destroy();
      hlsInstanceRef.current = null;
    }

    let detachNativeListeners: (() => void) | null = null;

    if (Hls.isSupported()) {
      const hls = new Hls({
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60,
        fragLoadingTimeOut: 30000,
        manifestLoadingTimeOut: 20000,
        levelLoadingTimeOut: 20000,
        fragLoadingMaxRetry: 8,
        manifestLoadingMaxRetry: 8,
        fragLoadingMaxRetryTimeout: 10000,
        maxBufferHole: 0.8,
        nudgeOffset: 0.2,
        nudgeMaxRetry: 5,
        startPosition: 0,
        xhrSetup: (xhr: XMLHttpRequest) => {
          try {
            xhr.setRequestHeader('Priority', 'u=1, i');
            xhr.setRequestHeader('Request-Priority', 'high');
            xhr.setRequestHeader('Cache-Control', 'no-cache');
          } catch {
            // Silently pass if headers cannot be modified for specific state
          }
        },
      });

      // Bind media first, then load source on MEDIA_ATTACHED
      hls.attachMedia(video);

      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        hls.loadSource(streamSrc);
      });

      hls.on(Hls.Events.MANIFEST_LOADED, () => {
        setHlsStatus('streaming');
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setHlsStatus('streaming');
        video.play().catch((err) => {
          console.warn('[HLSPlayer] Autoplay blocked or interrupted on manifest parse:', err);
          setIsPlaying(false);
        });
      });

      hls.on(Hls.Events.LEVEL_LOADED, (_e, data) => {
        setHlsStatus('streaming');
        if (data.details && data.details.totalduration) {
          setDuration(data.details.totalduration);
        }
        // Only seek if the target timestamp is already within the loaded/generated duration
        const totalAvail = data.details?.totalduration || 0;
        if (initialSeekPendingRef.current !== null && initialSeekPendingRef.current > 0) {
          const seekTo = initialSeekPendingRef.current;
          if (totalAvail > 0 && seekTo <= totalAvail) {
            initialSeekPendingRef.current = null;
            safeSeek(seekTo);
          }
        } else if (lastKnownTimeRef.current > 0 && Math.abs(video.currentTime - lastKnownTimeRef.current) > 2) {
          if (totalAvail > 0 && lastKnownTimeRef.current <= totalAvail) {
            safeSeek(lastKnownTimeRef.current);
          }
        }
      });

      hls.on(Hls.Events.FRAG_BUFFERED, (_e, data) => {
        setHlsStatus('streaming');
        if (video.buffered.length > 0) {
          setBufferedEnd(video.buffered.end(video.buffered.length - 1));
        }

        // Web Worker based dynamic pre-fetch service for high-bitrate content (>3 Mbps):
        // Dynamically adjusts pre-fetched segment count from 3 up to 8 during high-jitter intervals
        try {
          const currentLevel = hls.levels[hls.currentLevel];
          const levelDetails = currentLevel?.details;
          const currentBitrate = currentLevel?.bitrate || probeData?.format?.bit_rate || 5000000;
          const isHighBitrate = currentBitrate >= 3000000 || Boolean(probeData?.video?.height && probeData.video.height >= 1080);

          if (levelDetails && levelDetails.fragments && data && data.frag) {
            const currentSn = data.frag.sn;
            const fragIndex = levelDetails.fragments.findIndex((f) => f.sn === currentSn);

            if (fragIndex >= 0) {
              const dynamicTarget = hlsPrefetchWorkerService.getDynamicPreFetchCount();
              const upcomingFrags = levelDetails.fragments.slice(fragIndex + 1, fragIndex + 1 + Math.max(8, dynamicTarget));
              const upcomingUrls = upcomingFrags.map((f) => f.url).filter(Boolean);

              if (upcomingUrls.length > 0 && isHighBitrate) {
                hlsPrefetchWorkerService.prefetchNextSegments(upcomingUrls, currentBitrate, isHighBitrate);
              }
            }
          }
        } catch (prefetchErr) {
          console.warn('[HLSPlayer] Dynamic pre-fetch worker error:', prefetchErr);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        console.warn('[HLS.js Stream Event]:', data);
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.MEDIA_ERROR: {
              const attempts = mediaRecoveryAttemptsRef.current;
              mediaRecoveryAttemptsRef.current += 1;
              if (attempts === 0) {
                console.warn('[HLS.js] Fatal media error (attempt 1): calling recoverMediaError()...');
                try {
                  hls.recoverMediaError();
                } catch {
                  handleStreamFailure('Media error recovery failed');
                }
              } else if (attempts === 1) {
                console.warn('[HLS.js] Fatal media error (attempt 2): swapping audio codec and recovering...');
                try {
                  hls.swapAudioCodec();
                  hls.recoverMediaError();
                } catch {
                  handleStreamFailure('Swap audio codec recovery failed');
                }
              } else {
                console.warn('[HLS.js] Fatal media error persists after internal recovery. Auto-recovering stream...');
                mediaRecoveryAttemptsRef.current = 0;
                handleStreamFailure('Decode error persistent');
              }
              break;
            }
            case Hls.ErrorTypes.NETWORK_ERROR: {
              const netRetries = (hls as any).__netRetryCount || 0;
              if (netRetries < 2) {
                (hls as any).__netRetryCount = netRetries + 1;
                console.warn(`[HLS.js] Network error, reloading segments (attempt ${netRetries + 1}/2)...`);
                try {
                  hls.startLoad();
                } catch {
                  handleStreamFailure('Network error');
                }
              } else {
                console.warn('[HLS.js] Fatal network error persists, auto-restarting FFmpeg stream...');
                handleStreamFailure('Network error');
              }
              break;
            }
            default: {
              const msg = `HLS stream playback error: ${data.details || 'Transcoder stream stalled'}`;
              setHlsStatus('error');
              setStreamError(msg);
              hls.destroy();
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('sambavault-player-error', {
                    detail: {
                      source: 'hls-player',
                      code: data.details || 'HLS_FATAL_ERROR',
                      message: msg,
                      streamUrl: streamSrc,
                      fatal: true,
                    },
                  })
                );
              }
              break;
            }
          }
        }
      });

      hlsInstanceRef.current = hls;
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Native Apple Safari / iOS HLS
      video.src = streamSrc;
      video.load();
      const onLoadedMetadata = () => {
        setHlsStatus('streaming');
        if (initialSeekPendingRef.current !== null && initialSeekPendingRef.current > 0) {
          const seekTo = initialSeekPendingRef.current;
          initialSeekPendingRef.current = null;
          safeSeek(seekTo);
        } else if (lastKnownTimeRef.current > 0) {
          safeSeek(lastKnownTimeRef.current);
        }
        video.play().catch((err) => {
          console.warn('[HLSPlayer] Native HLS autoplay blocked or interrupted:', err);
          setIsPlaying(false);
        });
      };
      const onCanPlay = () => setHlsStatus('streaming');
      const onNativeError = () => {
        const errCode = video.error?.code;
        if (errCode === 2 || errCode === 3) {
          handleStreamFailure(`Native HLS error code ${errCode}`);
        } else {
          const msg = 'Native browser HLS pipeline could not play stream.';
          setHlsStatus('error');
          setStreamError(msg);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('sambavault-player-error', {
                detail: {
                  source: 'hls-native',
                  code: errCode || 'NATIVE_HLS_ERROR',
                  message: msg,
                  streamUrl: streamSrc,
                  fatal: true,
                },
              })
            );
          }
        }
      };

      video.addEventListener('loadedmetadata', onLoadedMetadata);
      video.addEventListener('canplay', onCanPlay);
      video.addEventListener('error', onNativeError);
      detachNativeListeners = () => {
        video.removeEventListener('loadedmetadata', onLoadedMetadata);
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('error', onNativeError);
      };
    } else {
      const msg = 'HLS streaming is not supported in this browser environment.';
      setHlsStatus('error');
      setStreamError(msg);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('sambavault-player-error', {
            detail: {
              source: 'hls-unsupported',
              code: 'HLS_UNSUPPORTED',
              message: msg,
              streamUrl: streamSrc,
              fatal: true,
            },
          })
        );
      }
    }

    return () => {
      clearTimeout(slowInitTimer);
      if (detachNativeListeners) {
        detachNativeListeners();
      }
      if (hlsInstanceRef.current) {
        hlsInstanceRef.current.destroy();
        hlsInstanceRef.current = null;
      }
    };
  }, [streamSrc, handleStreamFailure, safeSeek, forceRemount]);

  // Stop the specific server session when its source changes or the player closes.
  useEffect(() => {
    return () => {
      if (mediaId) {
        if (settingsLoadedRef.current) {
          savePlaybackSettings(true);
        }
        const query = streamSrc
          ? new URL(streamSrc, window.location.origin).searchParams.toString()
          : '';
        const stopUrl = `/api/media/stream/${encodeURIComponent(mediaId)}/stop${query ? `?${query}` : ''}`;
        fetch(resolveBackendUrl(stopUrl), {
          method: 'POST',
          keepalive: true,
        }).catch((err) => {
          console.warn('[HLSPlayer] Failed stopping stream session on cleanup:', err);
        });
      }
    };
  }, [mediaId, streamSrc, savePlaybackSettings]);

  // Update subtitle tracks visibility & offset
  useEffect(() => {
    if (!videoRef.current) return;
    const tracks = videoRef.current.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (i === activeSubtitleTrack) {
        track.mode = 'showing';
        // Apply offset to cues
        if (track.cues) {
          for (let j = 0; j < track.cues.length; j++) {
            const cue = track.cues[j] as VTTCue;
            if (!(cue as any).originalStartTime) {
                (cue as any).originalStartTime = cue.startTime;
                (cue as any).originalEndTime = cue.endTime;
            }
            cue.startTime = (cue as any).originalStartTime + (subtitleOffset / 1000);
            cue.endTime = (cue as any).originalEndTime + (subtitleOffset / 1000);
          }
        }
      } else {
        track.mode = 'disabled';
      }
    }
  }, [activeSubtitleTrack, subtitleOffset]);

  // Video event handlers
  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const currentPlaybackTime = videoRef.current.currentTime;
    lastKnownTimeRef.current = currentPlaybackTime;
    setCurrentTime(currentPlaybackTime);
    if (videoRef.current.buffered.length > 0) {
      setBufferedEnd(videoRef.current.buffered.end(videoRef.current.buffered.length - 1));
    }
  };

  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    const vidDuration = videoRef.current.duration;
    if (vidDuration && !isNaN(vidDuration) && isFinite(vidDuration)) {
      setDuration(vidDuration);
    } else if (probeData?.format?.duration) {
      setDuration(probeData.format.duration);
    }

    if (initialSeekPendingRef.current !== null && initialSeekPendingRef.current > 0) {
      const seekTo = initialSeekPendingRef.current;
      initialSeekPendingRef.current = null;
      safeSeek(seekTo);
    } else if (lastKnownTimeRef.current > 0) {
      safeSeek(lastKnownTimeRef.current);
    }
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch((err) => {
        console.warn('Playback error:', err);
      });
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const handleSeek = (newTime: number) => {
    if (!videoRef.current) return;
    const startTime = currentTime;
    const endTime = newTime;
    const animDuration = 180; // ms
    let startTimestamp: number | null = null;

    // Apply single safe seek to video player
    safeSeek(endTime);

    // Smoothly animate the scrub needle across timeline to avoid abrupt visual jumps
    const animate = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(elapsed / animDuration, 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      
      const needleTime = startTime + (endTime - startTime) * easedProgress;
      setCurrentTime(needleTime);

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        setCurrentTime(endTime);
      }
    };
    requestAnimationFrame(animate);
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    setIsMuted(newVol === 0);
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      videoRef.current.muted = newVol === 0;
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch((err) => {
        console.warn('[HLSPlayer] Failed entering fullscreen:', err);
      });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch((err) => {
        console.warn('[HLSPlayer] Failed exiting fullscreen:', err);
      });
      setIsFullscreen(false);
    }
  };

  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs) || !isFinite(secs)) return '00:00';
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const seconds = Math.floor(secs % 60);
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Auto-hide controls when mouse is inactive
  const triggerUserActivity = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) setShowControls(false);
    }, 3500);
  };

  const bufferSecondsAhead = Math.max(0, bufferedEnd - currentTime);

  return (
    <div
      ref={containerRef}
      onMouseMove={triggerUserActivity}
      className="relative w-full h-full flex flex-col bg-slate-950 select-none overflow-hidden text-slate-100 group"
    >
      {/* Top Floating Badge & Status */}
      <HlsTopBar
        showControls={showControls}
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
        onAdjustSubtitleOffset={(delta) => setSubtitleOffset((prev) => prev + delta)}
        activePreset={activePreset}
        onChangePreset={setActivePreset}
        onClose={onClose}
      />

      {/* FFprobe Specs Overlay Panel */}
      {showProbeDetails && (
        <HlsProbeDetailsPanel
          probeLoading={probeLoading}
          probeError={probeError}
          probeData={probeData}
          formatTime={formatTime}
          onClose={() => setShowProbeDetails(false)}
        />
      )}

      {/* Main Video Viewport or Audio Stage */}
      <div className="relative flex-1 flex items-center justify-center bg-black overflow-hidden">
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
                setIsPlaying(false);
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
          // Audio Album Art & Visualization Stage
          <div className="flex flex-col items-center justify-center p-8 w-full max-w-md text-center z-10">
            <div className="relative w-48 h-48 sm:w-60 sm:h-60 rounded-2xl overflow-hidden shadow-2xl border border-slate-800 bg-slate-900 mb-6 group">
              <img
                src={posterUrl || buildLocalPosterDataUri(title, 'album')}
                alt={title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent opacity-80" />
              <div className="absolute bottom-3 inset-x-3 flex items-center justify-center gap-1">
                {[40, 70, 90, 60, 30, 80, 50, 95, 45, 65, 85, 35].map((h, i) => (
                  <span
                    key={i}
                    className={`w-1 rounded-full bg-indigo-400 ${isPlaying ? 'animate-pulse' : 'opacity-40'}`}
                    style={{
                      height: `${isPlaying ? h : 15}%`,
                      transition: 'height 0.2s ease',
                      animationDelay: `${i * 100}ms`
                    }}
                  />
                ))}
              </div>
            </div>
            <h3 className="text-xl font-bold text-white truncate max-w-full">
              {currentTrackTitle || title}
            </h3>
            <p className="text-xs text-indigo-400 mt-1 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              FFmpeg HLS Transcode Stream
            </p>
          </div>
        ) : null}

        {/* Central Play Watermark Button when stream is ready but paused */}
        {!isPlaying && hlsStatus === 'streaming' && !isRecovering && (
          <button
            onClick={togglePlay}
            className="absolute z-20 w-16 h-16 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white flex items-center justify-center shadow-2xl shadow-indigo-500/50 backdrop-blur-sm transition-transform transform hover:scale-110 active:scale-95 cursor-pointer"
            title="Click to Play"
          >
            <Play className="w-8 h-8 ml-1 fill-white" />
          </button>
        )}

        {/* Underlying Video Element */}
        <video
          key={forceRemount}
          ref={videoRef}
          poster={posterUrl}
          className={`w-full h-full object-contain ${isAudio ? 'hidden' : 'block'}`}
          preload="auto"
          onPlay={() => setIsPlaying(true)}
          onPause={() => {
            setIsPlaying(false);
            savePlaybackSettings();
          }}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onCanPlay={() => setHlsStatus('streaming')}
          onLoadedData={() => setHlsStatus('streaming')}
          onPlaying={() => {
            setIsPlaying(true);
            setHlsStatus('streaming');
          }}
          onError={(e) => {
            const vid = e.currentTarget;
            const code = vid.error?.code;
            console.warn(`[HLSPlayer] Video element error (code ${code}):`, vid.error?.message);
            // When Hls.js is active, allow Hls.js to manage buffer and decode recovery through its events
            // Only trigger manual stream failure if Hls.js is not active (native HLS) or fatal stall
            if (!hlsInstanceRef.current && (code === 2 || code === 3)) {
              handleStreamFailure(`Native video error code ${code}`);
            }
          }}
          onClick={togglePlay}
          playsInline
        />
      </div>

      {/* Bottom Floating Control Bar */}
      <HlsControlBar
        showControls={showControls}
        isAudio={isAudio}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        bufferedEnd={bufferedEnd}
        bufferSecondsAhead={bufferSecondsAhead}
        volume={volume}
        isMuted={isMuted}
        playbackSpeed={playbackSpeed}
        isFullscreen={isFullscreen}
        probeData={probeData}
        formatTime={formatTime}
        onTogglePlay={togglePlay}
        onSeek={handleSeek}
        onToggleMute={toggleMute}
        onVolumeChange={handleVolumeChange}
        onSpeedChange={handleSpeedChange}
        onToggleFullscreen={toggleFullscreen}
      />
    </div>
  );
};
