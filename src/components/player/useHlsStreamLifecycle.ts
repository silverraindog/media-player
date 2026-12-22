import { useEffect, MutableRefObject } from 'react';
import Hls from 'hls.js';
import { hlsPrefetchWorkerService } from '../../services/hlsPrefetchWorkerService';
import { resolveBackendUrl } from '../../lib/api';
import type { StreamProbeData } from '../HLSPlayer';

interface HlsWithNetRetry extends Hls {
  __netRetryCount?: number;
}

interface VttCueWithOriginals extends VTTCue {
  originalStartTime?: number;
  originalEndTime?: number;
}

interface UseHlsStreamLifecycleParams {
  mediaId: string;
  streamSrc: string;
  forceRemount: number;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  hlsInstanceRef: MutableRefObject<Hls | null>;
  initialSeekPendingRef: MutableRefObject<number | null>;
  lastKnownTimeRef: MutableRefObject<number>;
  mediaRecoveryAttemptsRef: MutableRefObject<number>;
  settingsLoadedRef: MutableRefObject<boolean>;
  probeData: StreamProbeData | null;
  activeSubtitleTrack: number;
  subtitleOffset: number;
  safeSeek: (targetTime: number) => void;
  handleStreamFailure: (reason?: string) => Promise<void>;
  savePlaybackSettings: (keepalive?: boolean) => void;
  setHlsStatus: (status: 'initializing' | 'streaming' | 'buffering' | 'error') => void;
  setStreamError: (error: string | null) => void;
  setIsSlowInitializing: (slow: boolean) => void;
  setIsPlaying: (playing: boolean) => void;
  setDuration: (duration: number) => void;
  setBufferedEnd: (end: number) => void;
}

export function useHlsStreamLifecycle({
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
  safeSeek,
  handleStreamFailure,
  savePlaybackSettings,
  setHlsStatus,
  setStreamError,
  setIsSlowInitializing,
  setIsPlaying,
  setDuration,
  setBufferedEnd,
}: UseHlsStreamLifecycleParams) {
  // Initialize HLS.js or native HLS video playback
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
      const hls: HlsWithNetRetry = new Hls({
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
            // Headers cannot be modified in some XHR states
          }
        },
      });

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

        // Web Worker dynamic pre-fetch for high-bitrate content (>3 Mbps)
        try {
          const currentLevel = hls.levels[hls.currentLevel];
          const levelDetails = currentLevel?.details;
          const currentBitrate = currentLevel?.bitrate || probeData?.format?.bit_rate || 5000000;
          const isHighBitrate =
            currentBitrate >= 3000000 || Boolean(probeData?.video?.height && probeData.video.height >= 1080);

          if (levelDetails && levelDetails.fragments && data && data.frag) {
            const currentSn = data.frag.sn;
            const fragIndex = levelDetails.fragments.findIndex((f) => f.sn === currentSn);

            if (fragIndex >= 0) {
              const dynamicTarget = hlsPrefetchWorkerService.getDynamicPreFetchCount();
              const upcomingFrags = levelDetails.fragments.slice(
                fragIndex + 1,
                fragIndex + 1 + Math.max(8, dynamicTarget)
              );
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
        if (!data.fatal) return;

        switch (data.type) {
          case Hls.ErrorTypes.MEDIA_ERROR: {
            const attempts = mediaRecoveryAttemptsRef.current;
            mediaRecoveryAttemptsRef.current += 1;
            if (attempts === 0) {
              console.warn('[HLS.js] Fatal media error (attempt 1): calling recoverMediaError()...');
              try {
                hls.recoverMediaError();
              } catch {
                void handleStreamFailure('Media error recovery failed');
              }
            } else if (attempts === 1) {
              console.warn('[HLS.js] Fatal media error (attempt 2): swapping audio codec and recovering...');
              try {
                hls.swapAudioCodec();
                hls.recoverMediaError();
              } catch {
                void handleStreamFailure('Swap audio codec recovery failed');
              }
            } else {
              console.warn('[HLS.js] Fatal media error persists after internal recovery. Auto-recovering stream...');
              mediaRecoveryAttemptsRef.current = 0;
              void handleStreamFailure('Decode error persistent');
            }
            break;
          }
          case Hls.ErrorTypes.NETWORK_ERROR: {
            const netRetries = hls.__netRetryCount || 0;
            if (netRetries < 2) {
              hls.__netRetryCount = netRetries + 1;
              console.warn(`[HLS.js] Network error, reloading segments (attempt ${netRetries + 1}/2)...`);
              try {
                hls.startLoad();
              } catch {
                void handleStreamFailure('Network error');
              }
            } else {
              console.warn('[HLS.js] Fatal network error persists, auto-restarting FFmpeg stream...');
              void handleStreamFailure('Network error');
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
      });

      hlsInstanceRef.current = hls;
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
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
          void handleStreamFailure(`Native HLS error code ${errCode}`);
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
        if (track.cues) {
          for (let j = 0; j < track.cues.length; j++) {
            const cue = track.cues[j] as VttCueWithOriginals;
            if (!cue.originalStartTime) {
              cue.originalStartTime = cue.startTime;
              cue.originalEndTime = cue.endTime;
            }
            cue.startTime = (cue.originalStartTime ?? cue.startTime) + subtitleOffset / 1000;
            cue.endTime = (cue.originalEndTime ?? cue.endTime) + subtitleOffset / 1000;
          }
        }
      } else {
        track.mode = 'disabled';
      }
    }
  }, [activeSubtitleTrack, subtitleOffset]);
}
