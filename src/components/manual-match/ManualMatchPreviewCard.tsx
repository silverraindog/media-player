import React from 'react';
import { Check, Image } from 'lucide-react';
import type { MediaMetadata, MediaType } from '../../types';
import { downloadMediaArtwork } from '../../utils/zipDownloader';

interface ManualMatchPreviewCardProps {
  previewMedia: MediaMetadata;
  mediaType: MediaType;
  customYear: number;
  customTitle: string;
  customTagline: string;
  customOverview: string;
  customGenres: string;
  customPosterUrl: string;
}

export const ManualMatchPreviewCard: React.FC<ManualMatchPreviewCardProps> = ({
  previewMedia,
  mediaType,
  customYear,
  customTitle,
  customTagline,
  customOverview,
  customGenres,
  customPosterUrl,
}) => (
  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3 animate-in fade-in duration-200">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
        <Check className="w-4 h-4" />
        <span>Matched Synopsis & Metadata Preview</span>
      </span>
      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
        {mediaType.toUpperCase()} • {customYear}
      </span>
    </div>

    <div className="flex gap-4">
      <div className="w-20 h-28 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 shrink-0 hidden sm:block">
        <img
          src={customPosterUrl || previewMedia.posterUrl}
          alt={customTitle || previewMedia.title}
          className="w-full h-full object-cover"
        />
      </div>

      <div className="space-y-1.5 flex-1">
        <h3 className="text-sm font-bold text-white">{customTitle || previewMedia.title}</h3>
        {(customTagline || previewMedia.tagline) && (
          <p className="text-slate-400 italic text-xs font-medium">"{customTagline || previewMedia.tagline}"</p>
        )}
        <p className="text-slate-300 text-xs leading-relaxed line-clamp-3">
          {customOverview || previewMedia.overview}
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          {(customGenres ? customGenres.split(',') : previewMedia.genres)?.map((g, i) => (
            <span
              key={i}
              className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]"
            >
              {typeof g === 'string' ? g.trim() : g}
            </span>
          ))}

          <div className="flex items-center gap-1.5 ml-auto">
            {(customPosterUrl || previewMedia.posterUrl) && (
              <button
                type="button"
                onClick={() => {
                  const url = customPosterUrl || previewMedia.posterUrl;
                  const name = `${(customTitle || previewMedia.title || 'media').replace(/[/\\?%*:|"<>]/g, '_')}-poster.jpg`;
                  downloadMediaArtwork(url, name);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-950/80 hover:bg-indigo-900 text-indigo-300 border border-indigo-800/60 text-[11px] font-semibold transition cursor-pointer"
                title="Download high-resolution poster file directly"
              >
                <Image className="w-3 h-3" />
                <span>Download Art (.jpg)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  </div>
);
