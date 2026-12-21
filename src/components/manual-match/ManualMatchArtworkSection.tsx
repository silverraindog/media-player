import React from 'react';
import { AlertCircle, Check, Image, RefreshCw, Search, X } from 'lucide-react';

interface ManualMatchArtworkSectionProps {
  customTitle: string;
  pictureSearchQuery: string;
  onChangePictureSearchQuery: (q: string) => void;
  isSearchingPictures: boolean;
  onSearchPictures: () => void;
  pictureSearchError: string | null;
  onDismissPictureError: () => void;
  pictureResults: string[];
  customPosterUrl: string;
  onChangeCustomPosterUrl: (url: string) => void;
}

export const ManualMatchArtworkSection: React.FC<ManualMatchArtworkSectionProps> = ({
  customTitle,
  pictureSearchQuery,
  onChangePictureSearchQuery,
  isSearchingPictures,
  onSearchPictures,
  pictureSearchError,
  onDismissPictureError,
  pictureResults,
  customPosterUrl,
  onChangeCustomPosterUrl,
}) => (
  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
        <Image className="w-4 h-4" />
        <span>Search & Select Picture / Poster</span>
      </span>
      <span className="text-[10px] text-slate-400">
        Find online artwork or enter image URL
      </span>
    </div>

    <div className="flex flex-col sm:flex-row gap-2">
      <div className="relative flex-1">
        <input
          type="text"
          value={pictureSearchQuery}
          onChange={(e) => onChangePictureSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSearchPictures();
            }
          }}
          placeholder={`Search pictures for "${customTitle || 'title'}"...`}
          className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-3.5 pr-3 py-2 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-500"
        />
      </div>
      <button
        type="button"
        disabled={isSearchingPictures || (!pictureSearchQuery.trim() && !customTitle.trim())}
        onClick={onSearchPictures}
        className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0"
      >
        <Search className={`w-3.5 h-3.5 ${isSearchingPictures ? 'animate-spin' : ''}`} />
        <span>{isSearchingPictures ? 'Searching...' : 'Search Pictures'}</span>
      </button>
    </div>

    {pictureSearchError && (
      <div
        role="alert"
        className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-800/60 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{pictureSearchError}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isSearchingPictures}
            onClick={onSearchPictures}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={onDismissPictureError}
            aria-label="Dismiss picture search error"
            className="p-1 text-amber-300 hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    )}

    {pictureResults.length > 0 && (
      <div className="space-y-1.5 pt-1">
        <label className="text-[10px] text-slate-400 block font-semibold">
          Found Picture Options (click to select as cover):
        </label>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-56 overflow-y-auto p-2 bg-slate-900/60 rounded-xl border border-slate-800">
          {pictureResults.map((url, idx) => {
            const isSelected = customPosterUrl === url;
            return (
              <div
                key={idx}
                onClick={() => onChangeCustomPosterUrl(url)}
                className={`relative group rounded-lg overflow-hidden border-2 cursor-pointer transition aspect-[2/3] bg-slate-950 ${
                  isSelected
                    ? 'border-cyan-400 ring-2 ring-cyan-500/50 shadow-md'
                    : 'border-slate-800 hover:border-slate-600'
                }`}
              >
                <img
                  src={url}
                  alt={`Poster ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                {isSelected && (
                  <div className="absolute top-1 right-1 bg-cyan-500 text-black p-0.5 rounded-full">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-black/75 p-1 text-[9px] text-center text-white opacity-0 group-hover:opacity-100 transition">
                  {isSelected ? 'Active Cover' : 'Choose this'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    )}

    <div className="space-y-1 pt-1">
      <label className="text-[10px] text-slate-400 block">
        Or enter / paste direct picture image URL:
      </label>
      <div className="flex gap-2">
        <input
          type="text"
          value={customPosterUrl}
          onChange={(e) => onChangeCustomPosterUrl(e.target.value)}
          placeholder="https://... (direct poster or cover image URL)"
          className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white text-xs font-mono focus:outline-none focus:border-cyan-500"
        />
        {customPosterUrl && (
          <button
            type="button"
            onClick={() => onChangeCustomPosterUrl('')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white text-xs cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  </div>
);
