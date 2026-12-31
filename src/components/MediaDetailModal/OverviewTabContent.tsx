import React from 'react';
import { Info, Wand2 } from 'lucide-react';
import { MediaMetadata } from '../../types';
import { RelatedContent } from './RelatedContent';
import { SimilarMediaSection } from './SimilarMediaSection';
import { PersonalCurationPanel } from './PersonalCurationPanel';

interface OverviewTabContentProps {
  media: MediaMetadata;
  mediaLibrary?: MediaMetadata[];
  isGeneratingSynopsis: boolean;
  autoRemoveWatchlist: boolean;
  onToggleAutoRemove: () => void;
  onRegenerateMainSynopsis: () => void;
  setMedia: React.Dispatch<React.SetStateAction<MediaMetadata>>;
  setActiveSeasonTab: (season: number) => void;
  setSelectedEpisodeNumber: (epNum: number | null) => void;
  onSelectMedia?: (media: MediaMetadata) => void;
}

export const OverviewTabContent: React.FC<OverviewTabContentProps> = ({
  media,
  mediaLibrary,
  isGeneratingSynopsis,
  autoRemoveWatchlist,
  onToggleAutoRemove,
  onRegenerateMainSynopsis,
  setMedia,
  setActiveSeasonTab,
  setSelectedEpisodeNumber,
  onSelectMedia,
}) => {
  return (
    <>
      {/* Overview & Synopsis Section */}
      <div className="space-y-4 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-indigo-400" />
            <span>Synopsis & Overview</span>
          </span>
          <button
            type="button"
            disabled={isGeneratingSynopsis}
            onClick={onRegenerateMainSynopsis}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 text-[11px] font-semibold border border-indigo-500/30 transition cursor-pointer"
          >
            <Wand2 className={`w-3 h-3 ${isGeneratingSynopsis ? 'animate-spin' : ''}`} />
            <span>{isGeneratingSynopsis ? 'Generating Synopsis...' : 'AI Enrich'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer hover:text-white transition-colors">
            <input
              type="checkbox"
              className="form-checkbox rounded bg-slate-900 border-slate-700 text-indigo-500 focus:ring-indigo-500 focus:ring-offset-slate-950 transition-all cursor-pointer"
              checked={autoRemoveWatchlist}
              onChange={onToggleAutoRemove}
            />
            <span>Auto-remove from Watchlist after watching</span>
          </label>
        </div>

        {media.tagline && (
          <p className="text-indigo-300 italic font-medium text-xs">"{media.tagline}"</p>
        )}

        <p className="text-slate-200 leading-relaxed text-xs sm:text-sm font-normal">
          {media.overview}
        </p>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {media.genres.map((g, i) => (
            <span
              key={i}
              className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700/60 text-[11px]"
            >
              {g}
            </span>
          ))}
        </div>

        {media.cast && media.cast.length > 0 && (
          <div className="space-y-3 pt-3 border-t border-slate-800/40">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-2">
              Featured Cast
            </span>
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              {media.cast.slice(0, 8).map((member, idx) => (
                <div key={idx} className="flex flex-col min-w-[80px]">
                  <span className="text-slate-200 font-medium text-[12px]">
                    {member?.name || 'Cast Member'}
                  </span>
                  <span className="text-slate-500 text-[10px]">{member?.role || ''}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <PersonalCurationPanel mediaId={media.id} />

      <RelatedContent
        media={media}
        mediaLibrary={mediaLibrary}
        setMedia={setMedia}
        setActiveSeasonTab={setActiveSeasonTab}
        setSelectedEpisodeNumber={setSelectedEpisodeNumber}
        onSelectMedia={onSelectMedia}
      />

      <SimilarMediaSection
        media={media}
        mediaLibrary={mediaLibrary}
        setMedia={setMedia}
        setActiveSeasonTab={setActiveSeasonTab}
        setSelectedEpisodeNumber={setSelectedEpisodeNumber}
        onSelectMedia={onSelectMedia}
      />
    </>
  );
};
