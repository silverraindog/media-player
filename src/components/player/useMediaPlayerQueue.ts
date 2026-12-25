import { useState, useEffect, useMemo, useCallback, type RefObject } from 'react';
import type { MediaMetadata, EpisodeMetadata, TrackMetadata } from '../../types';
import {
  type RepeatMode,
  sortAlbumTracks,
  getTrackKey,
  buildTrackQueueOrder,
  cycleRepeatMode,
  getNextQueuePosition,
  getPreviousQueuePosition,
  loadMusicQueuePrefs,
  saveMusicQueuePrefs,
} from '../../utils/musicQueueHelpers';

export type QueueTarget =
  | { kind: 'episode'; episode: EpisodeMetadata; label: string }
  | { kind: 'track'; track: TrackMetadata; label: string }
  | { kind: 'media'; mediaItem: MediaMetadata; label: string };

interface UseMediaPlayerQueueOptions {
  media: MediaMetadata;
  mediaLibrary: MediaMetadata[];
  currentEpisode: EpisodeMetadata | undefined;
  currentTrack: TrackMetadata | undefined;
  setCurrentEpisode: (episode: EpisodeMetadata | undefined) => void;
  setCurrentTrack: (track: TrackMetadata | undefined) => void;
  setPlaybackError: (err: string | null) => void;
  setIsPlaying: (playing: boolean) => void;
  onSelectMedia?: (m: MediaMetadata) => void;
  audioRef: RefObject<HTMLAudioElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  playerContainerRef: RefObject<HTMLDivElement | null>;
}

export function useMediaPlayerQueue({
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
}: UseMediaPlayerQueueOptions) {
  const [autoAdvance, setAutoAdvance] = useState(media.type === 'series' || media.type === 'album');
  const [shuffleEnabled, setShuffleEnabled] = useState<boolean>(() =>
    media.type === 'album' ? loadMusicQueuePrefs().shuffle : false
  );
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() =>
    media.type === 'album' ? loadMusicQueuePrefs().repeatMode : 'off'
  );

  const sortedAlbumTracks = useMemo(
    () => (media.type === 'album' ? sortAlbumTracks(media.tracks) : []),
    [media.type, media.tracks]
  );

  const activeAlbumTrackIndex = useMemo(() => {
    if (sortedAlbumTracks.length === 0) return -1;
    if (!currentTrack) return 0;
    const key = getTrackKey(currentTrack);
    const idx = sortedAlbumTracks.findIndex((t) => getTrackKey(t) === key);
    return idx >= 0 ? idx : 0;
  }, [sortedAlbumTracks, currentTrack]);

  const [trackQueueOrder, setTrackQueueOrder] = useState<number[]>(() =>
    buildTrackQueueOrder(
      media.type === 'album' && Array.isArray(media.tracks) ? media.tracks.length : 0,
      shuffleEnabled,
      0
    )
  );

  useEffect(() => {
    if (media.type !== 'album' || sortedAlbumTracks.length === 0) {
      setTrackQueueOrder([]);
      return;
    }
    const anchor = activeAlbumTrackIndex >= 0 ? activeAlbumTrackIndex : 0;
    setTrackQueueOrder(buildTrackQueueOrder(sortedAlbumTracks.length, shuffleEnabled, anchor));
    // Rebuild queue order only when album ID, track count, or shuffle state changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media.id, media.type, sortedAlbumTracks.length, shuffleEnabled]);

  const currentTrackQueuePos = useMemo(() => {
    if (trackQueueOrder.length === 0 || activeAlbumTrackIndex < 0) return 0;
    const pos = trackQueueOrder.indexOf(activeAlbumTrackIndex);
    return pos >= 0 ? pos : 0;
  }, [trackQueueOrder, activeAlbumTrackIndex]);

  const sortedSeriesEpisodes = useMemo(() => {
    if (media.type !== 'series' || !Array.isArray(media.seasons) || media.seasons.length === 0) {
      return [];
    }
    const sortedSeasons = [...media.seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);
    const allEpisodes: EpisodeMetadata[] = [];
    for (const s of sortedSeasons) {
      if (Array.isArray(s.episodes)) {
        const sortedEps = [...s.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
        allEpisodes.push(...sortedEps);
      }
    }
    return allEpisodes;
  }, [media.type, media.seasons]);

  const prevTarget: QueueTarget | null = useMemo(() => {
    if (media.type === 'series' && sortedSeriesEpisodes.length > 0) {
      const curIdx = currentEpisode
        ? sortedSeriesEpisodes.findIndex(
            (ep) =>
              ep.seasonNumber === currentEpisode.seasonNumber &&
              ep.episodeNumber === currentEpisode.episodeNumber
          )
        : 0;
      if (curIdx > 0) {
        const prevEp = sortedSeriesEpisodes[curIdx - 1];
        return {
          kind: 'episode',
          episode: prevEp,
          label: `S${String(prevEp.seasonNumber).padStart(2, '0')}E${String(prevEp.episodeNumber).padStart(2, '0')}: ${prevEp.title}`,
        };
      }
    }

    if (media.type === 'album' && sortedAlbumTracks.length > 0 && trackQueueOrder.length > 0) {
      const prevPos = getPreviousQueuePosition(currentTrackQueuePos, trackQueueOrder.length, repeatMode);
      if (prevPos !== null) {
        const prevTrack = sortedAlbumTracks[trackQueueOrder[prevPos]];
        if (prevTrack) {
          return {
            kind: 'track',
            track: prevTrack,
            label: `Track ${prevTrack.trackNumber}: ${prevTrack.title}`,
          };
        }
      }
    }

    return null;
  }, [media.type, sortedSeriesEpisodes, currentEpisode, sortedAlbumTracks, trackQueueOrder, currentTrackQueuePos, repeatMode]);

  const nextUpTarget: QueueTarget | null = useMemo(() => {
    if (media.type === 'series' && sortedSeriesEpisodes.length > 0) {
      const curIdx = currentEpisode
        ? sortedSeriesEpisodes.findIndex(
            (ep) =>
              ep.seasonNumber === currentEpisode.seasonNumber &&
              ep.episodeNumber === currentEpisode.episodeNumber
          )
        : 0;
      if (curIdx >= 0 && curIdx + 1 < sortedSeriesEpisodes.length) {
        const nextEp = sortedSeriesEpisodes[curIdx + 1];
        return {
          kind: 'episode',
          episode: nextEp,
          label: `S${String(nextEp.seasonNumber).padStart(2, '0')}E${String(nextEp.episodeNumber).padStart(2, '0')}: ${nextEp.title}`,
        };
      }
    }

    if (media.type === 'album' && sortedAlbumTracks.length > 0 && trackQueueOrder.length > 0) {
      const nextPos = getNextQueuePosition(currentTrackQueuePos, trackQueueOrder.length, repeatMode);
      if (nextPos !== null) {
        const nextTrack = sortedAlbumTracks[trackQueueOrder[nextPos]];
        if (nextTrack) {
          return {
            kind: 'track',
            track: nextTrack,
            label: `Track ${nextTrack.trackNumber}: ${nextTrack.title}`,
          };
        }
      }
      return null;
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
  }, [media.id, media.type, sortedSeriesEpisodes, currentEpisode, sortedAlbumTracks, trackQueueOrder, currentTrackQueuePos, repeatMode, mediaLibrary, onSelectMedia]);

  const applyQueueTarget = useCallback(
    (target: QueueTarget | null) => {
      if (!target) return;
      setPlaybackError(null);
      if (target.kind === 'episode') {
        setCurrentEpisode(target.episode);
      } else if (target.kind === 'track') {
        setCurrentTrack(target.track);
      } else if (onSelectMedia) {
        setCurrentEpisode(undefined);
        setCurrentTrack(undefined);
        onSelectMedia(target.mediaItem);
      }
    },
    [onSelectMedia, setCurrentEpisode, setCurrentTrack, setPlaybackError]
  );

  const handlePlayNext = useCallback(() => {
    applyQueueTarget(nextUpTarget);
  }, [applyQueueTarget, nextUpTarget]);

  const handlePlayPrevious = useCallback(() => {
    applyQueueTarget(prevTarget);
  }, [applyQueueTarget, prevTarget]);

  const handleToggleShuffle = useCallback(() => {
    setShuffleEnabled((prev) => {
      const next = !prev;
      saveMusicQueuePrefs({ shuffle: next });
      return next;
    });
  }, []);

  const handleCycleRepeat = useCallback(() => {
    setRepeatMode((prev) => {
      const next = cycleRepeatMode(prev);
      saveMusicQueuePrefs({ repeatMode: next });
      return next;
    });
  }, []);

  const handleToggleAutoAdvance = useCallback(() => {
    setAutoAdvance((prev) => !prev);
  }, []);

  const handlePlaybackEnded = useCallback(() => {
    if (media.type === 'album' && repeatMode === 'one') {
      const activeMediaEl =
        audioRef.current ||
        videoRef.current ||
        (playerContainerRef.current?.querySelector('video,audio') as HTMLMediaElement | null);
      if (activeMediaEl) {
        activeMediaEl.currentTime = 0;
        activeMediaEl.play().catch((err) => {
          console.warn('[MediaPlayerModal] Repeat-one replay failed:', err);
          setIsPlaying(false);
        });
        setIsPlaying(true);
        return;
      }
    }
    setIsPlaying(false);
    if (autoAdvance && nextUpTarget) {
      handlePlayNext();
    }
  }, [media.type, repeatMode, autoAdvance, nextUpTarget, handlePlayNext, audioRef, videoRef, playerContainerRef, setIsPlaying]);

  return {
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
  };
}
