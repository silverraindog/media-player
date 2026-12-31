import { useState, useEffect, useRef, useCallback } from 'react';
import type { SambaConfig } from '../../types';
import { extractCleanLocalPath } from '../../utils/pathSanitizer';
import type {
  NetworkProbeStats,
  VideoSrcDiagnostic,
  BufferHealthReport,
} from '../MediaPlayerModal';

function formatPlaybackClock(seconds: number): string {
  if (!seconds || isNaN(seconds)) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export interface UsePlayerDiagnosticsOptions {
  activeFilePath: string;
  streamUrl: string;
  fallbackPlaybackUrl: string | null;
  sambaConfig: SambaConfig;
  playerEngine: 'hls' | 'direct' | 'matroska';
  showDiagnosticOverlay: boolean;
  diagView: 'stats' | 'protocol' | 'network' | 'videosrc' | 'buffer';
  videoRef: React.RefObject<HTMLVideoElement | null>;
  getActiveVideoElement: () => HTMLVideoElement | null;
  setPlaybackError: (err: string | null) => void;
}

interface PathHealthState {
  error?: string;
  rawInput?: string;
  cleanInput?: string;
  result?: string;
  isRelative?: boolean;
  isTauriProtocol?: boolean;
  startsInVolumes?: boolean;
  timestamp?: number;
}

interface TauriDiagWindowCarrier {
  __TAURI__?: { convertFileSrc?: (path: string) => string };
  __TAURI_IPC__?: unknown;
  __EXPRESS_PORT__?: number;
}

export function usePlayerDiagnostics({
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
}: UsePlayerDiagnosticsOptions) {
  const [pathHealth, setPathHealth] = useState<PathHealthState | null>(null);
  const [networkStats, setNetworkStats] = useState<NetworkProbeStats | null>(null);
  const [isProbingNetwork, setIsProbingNetwork] = useState(false);
  const [videoSrcReport, setVideoSrcReport] = useState<VideoSrcDiagnostic | null>(null);
  const [bufferHealthReport, setBufferHealthReport] = useState<BufferHealthReport | null>(null);
  const [autoReloadCount, setAutoReloadCount] = useState<number>(0);
  const [autoReloadNotice, setAutoReloadNotice] = useState<string | null>(null);

  const stallStartTimeRef = useRef<number | null>(null);
  const isAutoReloadingRef = useRef<boolean>(false);
  const lastPlaybackTimeRef = useRef<number>(0);
  const lastTimeAdvanceRef = useRef<number>(Date.now());
  const isMountedRef = useRef<boolean>(true);
  const autoReloadTimersRef = useRef<number[]>([]);
  const autoReloadCleanupRef = useRef<(() => void) | null>(null);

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
    };
  }, []);

  // Protocol Debugger Monitor
  useEffect(() => {
    if (!showDiagnosticOverlay || diagView !== 'protocol') return;

    const tauri = (window as unknown as TauriDiagWindowCarrier).__TAURI__;
    const convert = tauri?.convertFileSrc;

    if (!convert) {
      setPathHealth({ error: 'convertFileSrc not found' });
      return;
    }

    const cleanInput = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');
    const result = convert(cleanInput);
    const isRelative = !result.startsWith('/') && !result.includes('://') && !result.startsWith('asset:');
    const isTauriProtocol =
      result.startsWith('tauri://') || result.startsWith('asset://') || result.startsWith('asset:');
    const startsInVolumes = cleanInput.startsWith('/Volumes');

    setPathHealth({
      rawInput: activeFilePath,
      cleanInput,
      result,
      isRelative,
      isTauriProtocol,
      startsInVolumes,
      timestamp: Date.now(),
    });
  }, [activeFilePath, showDiagnosticOverlay, diagView, sambaConfig]);

  const runNetworkProbe = useCallback(
    async (targetUrl?: string) => {
      let urlToProbe = targetUrl || streamUrl;
      if (!urlToProbe && activeFilePath) {
        const clean = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');
        urlToProbe = `/api/samba/stream?path=${encodeURIComponent(clean)}`;
      }
      if (!urlToProbe) return;

      const diagWin = typeof window !== 'undefined' ? (window as unknown as TauriDiagWindowCarrier) : null;
      if (
        diagWin &&
        urlToProbe.startsWith('/') &&
        (window.location.protocol === 'tauri:' ||
          window.location.origin.includes('tauri.localhost') ||
          Boolean(diagWin.__TAURI__) ||
          Boolean(diagWin.__TAURI_IPC__))
      ) {
        const backendPort = diagWin.__EXPRESS_PORT__ || 3000;
        urlToProbe = `http://localhost:${backendPort}${urlToProbe}`;
      }

      setIsProbingNetwork(true);
      const start = performance.now();

      try {
        const res = await window.fetch(urlToProbe, {
          method: 'GET',
          headers: { Range: 'bytes=0-1023' },
        });

        const elapsed = Math.round(performance.now() - start);
        const acceptRanges = res.headers.get('accept-ranges');
        const contentRange = res.headers.get('content-range');
        const contentLength = res.headers.get('content-length');
        const contentType = res.headers.get('content-type');
        const allowOrigin = res.headers.get('access-control-allow-origin');

        try {
          res.body?.cancel();
        } catch (err) {
          console.warn('[MediaPlayerModal] Failed cancelling probe response stream:', err);
        }

        const is206 = res.status === 206;
        const hasAcceptRangesBytes = acceptRanges?.toLowerCase().includes('bytes') ?? false;
        const hasValidContentRange = Boolean(
          contentRange && contentRange.toLowerCase().startsWith('bytes')
        );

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
          error:
            !is206 && res.status !== 200
              ? `Express returned HTTP ${res.status} (${res.statusText || 'Error'})`
              : null,
          rawHeaders: Object.fromEntries(res.headers.entries()),
        });
      } catch (err: unknown) {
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
          error:
            err instanceof Error
              ? err.message
              : 'Connection refused or CORS headers blocking range response inspection',
        });
      } finally {
        setIsProbingNetwork(false);
      }
    },
    [streamUrl, activeFilePath, sambaConfig]
  );

  const inspectVideoSrc = useCallback(() => {
    const el = getActiveVideoElement();
    const domSrc = el?.getAttribute('src') || el?.src || fallbackPlaybackUrl || streamUrl || '';
    const currentSrc = el?.currentSrc || domSrc;
    const videoError = el?.error;
    const videoErrorCode = videoError ? videoError.code : null;
    const videoErrorMessage = videoError ? videoError.message : null;
    const isSrcNotSupported = videoErrorCode === 4;

    const isBlob = domSrc.startsWith('blob:') || currentSrc.startsWith('blob:');
    const incorrectBlobUsage =
      isBlob && (!fallbackPlaybackUrl || fallbackPlaybackUrl.length < 10 || Boolean(videoError));
    const isAsset =
      domSrc.includes('asset:/') ||
      domSrc.includes('tauri:/') ||
      domSrc.includes('asset://') ||
      domSrc.includes('tauri://');
    const isHttp = domSrc.startsWith('http://') || domSrc.startsWith('https://');
    const isMalformedAsset =
      isAsset ||
      domSrc.includes('%2FVolumes%2F') ||
      /^\/Volumes\/.*asset:\//i.test(domSrc) ||
      domSrc.includes('/Volumes/Media/asset:') ||
      domSrc.includes('/Volumes/media/asset:') ||
      domSrc.includes('localhost/%2F');
    const isDoublePrefixed = isMalformedAsset;
    const isExpressStream = domSrc.includes('/api/samba/stream') || domSrc.includes('/api/media/stream');
    const isHlsPlaylist = domSrc.includes('.m3u8') || currentSrc.includes('.m3u8');

    const notes: string[] = [];
    let status: 'healthy' | 'warning' | 'error' = 'healthy';

    if (isSrcNotSupported) {
      status = 'error';
      notes.push(
        `CRITICAL: MEDIA_ERR_SRC_NOT_SUPPORTED (Error Code 4). Browser protocol misinterpreted file path or URI scheme ("${domSrc}").`
      );
    } else if (incorrectBlobUsage) {
      status = 'error';
      notes.push(
        'CRITICAL: Incorrect blob: scheme usage detected. Blob URL is missing or failed to decode binary stream.'
      );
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
      resolvedProtocol: domSrc ? domSrc.split(':')[0] + ':' : 'none',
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

  const triggerAutoReload = useCallback(
    (reason = 'Stall > 5 seconds') => {
      const el = getActiveVideoElement();
      if (!el || isAutoReloadingRef.current) return;

      isAutoReloadingRef.current = true;
      el.dataset.autoReloading = 'true';
      const savedTime = el.currentTime || 0;
      const targetSrc = el.getAttribute('src') || el.src || fallbackPlaybackUrl || streamUrl;

      console.warn(
        `[Auto-Reload] 🔄 Stream stalled (${reason}). Auto-reloading video.src at ${savedTime.toFixed(2)}s... Target: "${targetSrc}"`
      );

      setAutoReloadCount((prev) => prev + 1);
      setAutoReloadNotice(`Auto-reloading stream at ${formatPlaybackClock(savedTime)} (${reason})...`);

      el.src = '';
      try {
        el.load();
      } catch (err) {
        console.warn('[MediaPlayerModal] Failed resetting HTMLMediaElement pipeline:', err);
      }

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
          setAutoReloadNotice(`Stream re-established at ${formatPlaybackClock(savedTime)}`);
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
    },
    [getActiveVideoElement, fallbackPlaybackUrl, streamUrl]
  );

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
        totalBufferedDuration += e - s;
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

    let stallDiagnosis: BufferHealthReport['stallDiagnosis'] = 'Idle / Paused';
    if (isPlayingIntent) {
      if (isStalled || readyState < 3) {
        stallDiagnosis =
          bufferAheadSeconds < 0.2
            ? 'Buffer Starvation (Network Latency)'
            : 'Decoder / Render Latency (Codec/GPU)';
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

    if (isPlayingIntent && isStalled && stallDurationSeconds >= 5.0 && !isAutoReloadingRef.current) {
      if (autoReloadCount >= 3) {
        console.error(
          `[Buffer Monitor] Persistent stall (${stallDurationSeconds.toFixed(1)}s) after ${autoReloadCount} Auto-Reloads. Escalating to Stream Recovery monitor.`
        );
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
        console.warn(
          `[Buffer Monitor] ⚠️ Video stalled for ${stallDurationSeconds.toFixed(1)}s (>= 5.0s limit). Triggering Auto-Reload...`
        );
        triggerAutoReload(`Stalled for ${stallDurationSeconds.toFixed(1)}s`);
      }
    }
  }, [getActiveVideoElement, autoReloadCount, autoReloadNotice, triggerAutoReload, streamUrl]);

  useEffect(() => {
    inspectBufferHealth();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      inspectBufferHealth();
    }, 1000);
    return () => clearInterval(interval);
  }, [inspectBufferHealth]);

  useEffect(() => {
    const el = getActiveVideoElement();
    if (!el) return;

    const handleWaiting = () => {
      if (stallStartTimeRef.current === null) stallStartTimeRef.current = Date.now();
      inspectBufferHealth();
    };
    const handleStalled = () => {
      if (stallStartTimeRef.current === null) stallStartTimeRef.current = Date.now();
      inspectBufferHealth();
    };
    const handlePlaying = () => {
      stallStartTimeRef.current = null;
      lastTimeAdvanceRef.current = Date.now();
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

  const handleVideoError = useCallback(
    (e: Event) => {
      const videoEl = e.currentTarget as HTMLVideoElement;
      if (isAutoReloadingRef.current || videoEl.dataset.autoReloading === 'true' || !videoEl.getAttribute('src')) {
        return;
      }
      const err = videoEl.error;
      const errCode = err ? err.code : null;
      const errMsg = err ? err.message : 'Unknown error';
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
    },
    [setPlaybackError, inspectVideoSrc, streamUrl]
  );

  const handleVideoStalled = useCallback((e: Event) => {
    const videoEl = e.currentTarget as HTMLVideoElement;
    console.warn(
      `[Video Source Monitor] ⚠️ STALLED EVENT: src: "${videoEl.src}", currentSrc: "${videoEl.currentSrc}"`
    );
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
  }, [playerEngine, videoRef, handleVideoError, handleVideoStalled]);

  useEffect(() => {
    inspectVideoSrc();
    if (streamUrl) {
      runNetworkProbe(streamUrl);
    }
  }, [streamUrl, fallbackPlaybackUrl, playerEngine, inspectVideoSrc, runNetworkProbe]);

  useEffect(() => {
    if (!showDiagnosticOverlay) return;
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

  return {
    pathHealth,
    networkStats,
    isProbingNetwork,
    videoSrcReport,
    bufferHealthReport,
    autoReloadCount,
    autoReloadNotice,
    runNetworkProbe,
    inspectVideoSrc,
    triggerAutoReload,
  };
}
