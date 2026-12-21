import React from 'react';
import { X, Play } from 'lucide-react';
import { MediaMetadata, EpisodeMetadata, TrackMetadata } from '../../types';

export interface MediaPlayerPlaylistSidebarProps {
  media: MediaMetadata;
  currentEpisode?: EpisodeMetadata;
  currentTrack?: TrackMetadata;
  onSelectEpisode: (ep: EpisodeMetadata) => void;
  onSelectTrack: (trk: TrackMetadata) => void;
  onClose: () => void;
}

export const MediaPlayerPlaylistSidebar: React.FC<MediaPlayerPlaylistSidebarProps> = ({
  media,
  currentEpisode,
  currentTrack,
  onSelectEpisode,
  onSelectTrack,
  onClose,
}) => {
  return (
    <div className="w-full md:w-80 bg-slate-900 border-l border-slate-800 flex flex-col max-h-[40vh] md:max-h-none overflow-hidden">
      <div className="p-3 bg-slate-800/80 border-b border-slate-700/80 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          {media.type === 'album' ? 'Album Tracks' : 'Series Episodes'}
        </span>
        <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {media.type === 'series' &&
          media.seasons &&
          media.seasons.length > 0 &&
          media.seasons.map((season) => (
            <div key={season.seasonNumber} className="mb-3">
              <div className="px-2 py-1 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {season.name || `Season ${season.seasonNumber}`}
              </div>
              <div className="space-y-1 mt-1">
                {season.episodes?.map((ep) => {
                  const isCurrent =
                    currentEpisode?.seasonNumber === ep.seasonNumber &&
                    currentEpisode?.episodeNumber === ep.episodeNumber;
                  return (
                    <button
                      key={`${ep.seasonNumber}-${ep.episodeNumber}`}
                      onClick={() => onSelectEpisode(ep)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${
                        isCurrent
                          ? 'bg-indigo-600 text-white font-medium'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <div className="truncate pr-2">
                        <span className="font-mono text-slate-400 mr-2">
                          E{String(ep.episodeNumber).padStart(2, '0')}
                        </span>
                        <span>{ep.title}</span>
                      </div>
                      {isCurrent && <Play className="w-3.5 h-3.5 text-white shrink-0 fill-current" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

        {media.type === 'album' && media.tracks && media.tracks.length > 0 && (
          <div className="space-y-1">
            {media.tracks.map((trk) => {
              const isCurrent = currentTrack?.trackNumber === trk.trackNumber;
              return (
                <button
                  key={trk.trackNumber}
                  onClick={() => onSelectTrack(trk)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${
                    isCurrent
                      ? 'bg-emerald-600 text-white font-medium'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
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
  );
};
