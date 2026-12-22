import React from 'react';
import { AlertTriangle, Check, Image as ImageIcon, Search, X } from 'lucide-react';

interface PictureSearchModalProps {
  isOpen: boolean;
  title: string;
  pictureQuery: string;
  setPictureQuery: (v: string) => void;
  isSearchingPics: boolean;
  foundPics: string[];
  selectedPicUrl: string;
  setSelectedPicUrl: (url: string) => void;
  customPicUrlInput: string;
  setCustomPicUrlInput: (url: string) => void;
  pictureError: string | null;
  picSaveSuccess: boolean;
  onExecuteSearch: () => void;
  onSaveChoice: () => void;
  onClose: () => void;
}

export const PictureSearchModal: React.FC<PictureSearchModalProps> = ({
  isOpen,
  title,
  pictureQuery,
  setPictureQuery,
  isSearchingPics,
  foundPics,
  selectedPicUrl,
  setSelectedPicUrl,
  customPicUrlInput,
  setCustomPicUrlInput,
  pictureError,
  picSaveSuccess,
  onExecuteSearch,
  onSaveChoice,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-bold text-white">Search & Select Picture for "{title}"</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          <div className="flex gap-2">
            <input
              type="text"
              value={pictureQuery}
              onChange={(e) => setPictureQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onExecuteSearch();
                }
              }}
              placeholder="Search by title or keyword..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              disabled={isSearchingPics || !pictureQuery.trim()}
              onClick={onExecuteSearch}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Search className={`w-3.5 h-3.5 ${isSearchingPics ? 'animate-spin' : ''}`} />
              <span>{isSearchingPics ? 'Searching...' : 'Search'}</span>
            </button>
          </div>

          {pictureError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-100 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="truncate">{pictureError}</span>
              </div>
              <button
                type="button"
                onClick={onExecuteSearch}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {foundPics.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 block">
                Select a Picture:
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto p-2 bg-slate-950/80 rounded-xl border border-slate-800">
                {foundPics.map((url, idx) => {
                  const isChosen = selectedPicUrl === url || customPicUrlInput === url;
                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        setSelectedPicUrl(url);
                        setCustomPicUrlInput(url);
                      }}
                      className={`relative rounded-xl overflow-hidden border-2 cursor-pointer transition aspect-[2/3] bg-slate-900 group ${
                        isChosen
                          ? 'border-cyan-400 ring-2 ring-cyan-500/50 shadow-lg'
                          : 'border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <img src={url} alt={`Option ${idx + 1}`} className="w-full h-full object-cover" />
                      {isChosen && (
                        <div className="absolute top-1.5 right-1.5 bg-cyan-500 text-black p-0.5 rounded-full">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-300 block">
              Or paste direct image URL:
            </label>
            <input
              type="text"
              value={customPicUrlInput}
              onChange={(e) => {
                setCustomPicUrlInput(e.target.value);
                setSelectedPicUrl(e.target.value);
              }}
              placeholder="https://... (direct image URL)"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-cyan-500"
            />
          </div>

          {(customPicUrlInput || selectedPicUrl) && (
            <div className="flex items-center gap-3 p-2 bg-slate-950/60 rounded-xl border border-slate-800">
              <img
                src={customPicUrlInput || selectedPicUrl}
                alt="Chosen preview"
                className="w-12 h-16 object-cover rounded-lg border border-slate-700 shrink-0"
              />
              <div className="text-xs text-slate-300 truncate">
                <span className="text-cyan-400 font-semibold block">Selected Artwork</span>
                <span className="text-[11px] text-slate-400 truncate block font-mono">
                  {customPicUrlInput || selectedPicUrl}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl text-slate-400 hover:text-white text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!customPicUrlInput.trim() && !selectedPicUrl.trim()}
            onClick={onSaveChoice}
            className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-cyan-600/30 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{picSaveSuccess ? 'Saved Picture!' : 'Save Picture to Media'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
