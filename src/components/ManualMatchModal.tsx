import React from 'react';
import { X, Sparkles, Check, AlertCircle, Database, RefreshCw } from 'lucide-react';
import { MediaMetadata, MediaType } from '../types';
import { ManualMatchArtworkSection } from './manual-match/ManualMatchArtworkSection';
import { ManualMatchPreviewCard } from './manual-match/ManualMatchPreviewCard';
import { ManualMatchDetailsForm } from './manual-match/ManualMatchDetailsForm';
import { useManualMatchState } from './manual-match/useManualMatchState';

export interface ManualMatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  rawPathOrName?: string;
  onSaveMatchedMedia: (media: MediaMetadata) => void;
  initialMediaType?: MediaType;
}

export const ManualMatchModal: React.FC<ManualMatchModalProps> = ({
  isOpen,
  onClose,
  rawPathOrName = '',
  onSaveMatchedMedia,
  initialMediaType,
}) => {
  const {
    folderName,
    fileName,
    detectedSeason,
    detectedEpisode,
    mediaType,
    setMediaType,
    customTitle,
    setCustomTitle,
    customYear,
    setCustomYear,
    customSeasonNumber,
    setCustomSeasonNumber,
    customOverview,
    setCustomOverview,
    customTagline,
    setCustomTagline,
    customGenres,
    setCustomGenres,
    customRating,
    setCustomRating,
    customPosterUrl,
    setCustomPosterUrl,
    pictureSearchQuery,
    setPictureSearchQuery,
    isSearchingPictures,
    pictureResults,
    pictureSearchError,
    setPictureSearchError,
    isSearching,
    isFetchingSynopsisOnly,
    generatingEpIndex,
    searchError,
    setSearchError,
    episodeError,
    setEpisodeError,
    saveError,
    setSaveError,
    previewMedia,
    episodesList,
    expandedEpisodeIndex,
    setExpandedEpisodeIndex,
    saveStatus,
    handleManualSearch,
    handleTriggerLookup,
    handleFetchSynopsisWithGemini,
    handleAddEpisode,
    handleUpdateEpisode,
    handleDeleteEpisode,
    handleFetchSingleEpisodeSynopsis,
    handleSearchPictures,
    handleSaveChanges,
    handleApplyMatch,
  } = useManualMatchState({
    isOpen,
    rawPathOrName,
    initialMediaType,
    onSaveMatchedMedia,
    onClose,
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Manual Media Matcher & Synopsis Resolver</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-normal">
                  Folder & File Hierarchy
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Match unknown folder names, parse Season / Episode numbers, and generate or manually supply synopses
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`text-[11px] px-2.5 py-1 rounded-full font-semibold border ${
                saveStatus === 'Saved to Vault'
                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/60'
                  : saveStatus === 'Writing to Samba...'
                  ? 'bg-indigo-950/80 text-indigo-300 border-indigo-800/60 animate-pulse'
                  : 'bg-amber-950/80 text-amber-300 border-amber-800/60'
              }`}
            >
              {saveStatus}
            </span>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          <ManualMatchDetailsForm
            rawPathOrName={rawPathOrName}
            folderName={folderName}
            fileName={fileName}
            detectedSeason={detectedSeason}
            detectedEpisode={detectedEpisode}
            mediaType={mediaType}
            onChangeMediaType={setMediaType}
            customTitle={customTitle}
            onChangeCustomTitle={setCustomTitle}
            customYear={customYear}
            onChangeCustomYear={setCustomYear}
            customSeasonNumber={customSeasonNumber}
            onChangeCustomSeasonNumber={setCustomSeasonNumber}
            customOverview={customOverview}
            onChangeCustomOverview={setCustomOverview}
            customTagline={customTagline}
            onChangeCustomTagline={setCustomTagline}
            customGenres={customGenres}
            onChangeCustomGenres={setCustomGenres}
            customRating={customRating}
            onChangeCustomRating={setCustomRating}
            episodesList={episodesList}
            expandedEpisodeIndex={expandedEpisodeIndex}
            onToggleExpandEpisode={(idx) => setExpandedEpisodeIndex(expandedEpisodeIndex === idx ? null : idx)}
            generatingEpIndex={generatingEpIndex}
            episodeError={episodeError}
            onDismissEpisodeError={() => setEpisodeError(null)}
            onAddEpisode={handleAddEpisode}
            onUpdateEpisode={handleUpdateEpisode}
            onDeleteEpisode={handleDeleteEpisode}
            onFetchEpisodeSynopsis={handleFetchSingleEpisodeSynopsis}
            isFetchingSynopsisOnly={isFetchingSynopsisOnly}
            onFetchSynopsisWithGemini={handleFetchSynopsisWithGemini}
            isSearching={isSearching}
            searchError={searchError}
            onDismissSearchError={() => setSearchError(null)}
            onTriggerLookup={handleTriggerLookup}
            onSubmitSearch={handleManualSearch}
          />

          <ManualMatchArtworkSection
            customTitle={customTitle}
            pictureSearchQuery={pictureSearchQuery}
            onChangePictureSearchQuery={setPictureSearchQuery}
            isSearchingPictures={isSearchingPictures}
            onSearchPictures={handleSearchPictures}
            pictureSearchError={pictureSearchError}
            onDismissPictureError={() => setPictureSearchError(null)}
            pictureResults={pictureResults}
            customPosterUrl={customPosterUrl}
            onChangeCustomPosterUrl={setCustomPosterUrl}
          />

          {previewMedia && (
            <ManualMatchPreviewCard
              previewMedia={previewMedia}
              mediaType={mediaType}
              customYear={customYear}
              customTitle={customTitle}
              customTagline={customTagline}
              customOverview={customOverview}
              customGenres={customGenres}
              customPosterUrl={customPosterUrl}
            />
          )}

          {saveError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-950/50 border border-rose-800/70 text-rose-200 text-xs flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{saveError}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSaveError(null)}
                  aria-label="Dismiss save error"
                  className="p-1 text-rose-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={!customTitle.trim()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-indigo-600/30 transition cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>Save Changes</span>
            </button>
            <button
              type="button"
              onClick={handleApplyMatch}
              disabled={!customTitle.trim()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-emerald-600/30 transition cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Save & Apply Synopsis to Library</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
