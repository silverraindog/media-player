import React from 'react';
import { X, Info, Users, Clapperboard, AlertTriangle, RefreshCw } from 'lucide-react';
import { MediaMetadata, SambaConfig, EpisodeMetadata, TrackMetadata } from '../types';
import { EpisodeInspector } from './MediaDetailModal/EpisodeInspector';
import { MediaDetailHeader } from './MediaDetailModal/MediaDetailHeader';
import { MediaDetailFooter } from './MediaDetailModal/MediaDetailFooter';
import { TrackList } from './MediaDetailModal/TrackList';
import { VersionHub } from './MediaDetailModal/VersionHub';
import { PictureSearchModal } from './MediaDetailModal/PictureSearchModal';
import { CastDirectoryTab } from './MediaDetailModal/CastDirectoryTab';
import { OverviewTabContent } from './MediaDetailModal/OverviewTabContent';
import { useMediaDetailActions } from './MediaDetailModal/useMediaDetailActions';
import { downloadMediaBundleZip } from '../utils/zipDownloader';

interface MediaDetailModalProps {
  media: MediaMetadata | null;
  onClose: () => void;
  onPushToSamba: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  onPlayMedia?: (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => void;
  onUpdateMedia?: (media: MediaMetadata) => void;
  onOpenManualMatcher?: (media: MediaMetadata) => void;
  sambaConfig: SambaConfig;
  mediaLibrary?: MediaMetadata[];
  onSelectMedia?: (media: MediaMetadata) => void;
}

interface MediaDetailModalContentProps extends Omit<MediaDetailModalProps, 'media'> {
  media: MediaMetadata;
}

const MediaDetailModalContent: React.FC<MediaDetailModalContentProps> = ({
  media: initialMedia,
  onClose,
  onPushToSamba,
  onOpenInNfoStudio,
  onPlayMedia,
  onUpdateMedia,
  onOpenManualMatcher,
  sambaConfig,
  mediaLibrary,
  onSelectMedia,
}) => {
  const {
    media,
    setMedia,
    activeTab,
    setActiveTab,
    activeSeasonTab,
    setActiveSeasonTab,
    setSelectedEpisodeNumber,
    selectedEpisode,
    copiedNfo,
    copiedEpNfo,
    isPushed,
    isSavedSqlite,
    trackedEpNum,
    progressSaveNotice,
    getEpisodeProgress,
    isGeneratingSynopsis,
    isBulkRefreshing,
    isGeneratingFanart,
    isFetchingArt,
    isForceRefreshing,
    generatingEpNum,
    editingEpNum,
    setEditingEpNum,
    customEpPlot,
    setCustomEpPlot,
    omdbCastData,
    isLoadingCast,
    modalError,
    retryAction,
    clearModalErrorForRetry,
    dismissModalError,
    pictureError,
    autoRemoveWatchlist,
    isPictureSearchOpen,
    setIsPictureSearchOpen,
    pictureQuery,
    setPictureQuery,
    isSearchingPics,
    foundPics,
    selectedPicUrl,
    setSelectedPicUrl,
    customPicUrlInput,
    setCustomPicUrlInput,
    picSaveSuccess,
    handleToggleAutoRemove,
    handleOpenPictureSearch,
    handleExecutePictureSearch,
    handleSavePictureChoice,
    handleCopyNfo,
    handleCopyEpisodeNfo,
    handlePush,
    handleSelectVersionBranch,
    handleSaveToSqlite,
    handleUpdateEpisodeWatchProgress,
    handleTrackEpisodeProgress,
    handleRegenerateMainSynopsis,
    handleGenerateEpisodeSynopsis,
    handleSaveCustomEpisodePlot,
    handleGenerateFanart,
    handleFetchOfficialArt,
    handleBulkRefresh,
    handleForceRefresh,
  } = useMediaDetailActions({
    initialMedia,
    mediaLibrary,
    onUpdateMedia,
    onSelectMedia,
    onPushToSamba,
  });

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div
        id="media-detail-modal"
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl relative animate-in fade-in zoom-in-95 duration-200"
      >
        <button
          id="btn-close-detail-modal"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-slate-950/80 hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <MediaDetailHeader
          media={media}
          onPlayMedia={onPlayMedia}
          onOpenManualMatcher={onOpenManualMatcher}
          onClose={onClose}
          handleSelectVersionBranch={handleSelectVersionBranch}
          onBulkRefresh={handleBulkRefresh}
          isRefreshing={isBulkRefreshing}
          onGenerateFanart={handleGenerateFanart}
          isGeneratingFanart={isGeneratingFanart}
          onFetchOfficialArt={handleFetchOfficialArt}
          isFetchingArt={isFetchingArt}
          onForceRefresh={handleForceRefresh}
          isForceRefreshing={isForceRefreshing}
          onSearchPicture={handleOpenPictureSearch}
        />

        <PictureSearchModal
          isOpen={isPictureSearchOpen}
          title={media.title}
          pictureQuery={pictureQuery}
          setPictureQuery={setPictureQuery}
          isSearchingPics={isSearchingPics}
          foundPics={foundPics}
          selectedPicUrl={selectedPicUrl}
          setSelectedPicUrl={setSelectedPicUrl}
          customPicUrlInput={customPicUrlInput}
          setCustomPicUrlInput={setCustomPicUrlInput}
          pictureError={pictureError}
          picSaveSuccess={picSaveSuccess}
          onExecuteSearch={handleExecutePictureSearch}
          onSaveChoice={handleSavePictureChoice}
          onClose={() => setIsPictureSearchOpen(false)}
        />

        {/* Navigation Tabs Bar */}
        <div className="flex items-center gap-2 px-6 pt-3 pb-2 bg-slate-900 border-b border-slate-800 shrink-0 overflow-x-auto">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'overview'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            <span>Overview</span>
          </button>
          <button
            onClick={() => setActiveTab('cast')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'cast'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-cyan-400" />
            <span>Cast & Crew</span>
          </button>
          <button
            onClick={() => setActiveTab('versions')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'versions'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5 text-purple-400" />
            <span>Versions</span>
          </button>
          {media.type === 'series' && media.seasons && media.seasons.length > 0 && (
            <button
              onClick={() => setActiveTab('episodes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'episodes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-800 hover:bg-slate-750 text-slate-300'
              }`}
            >
              <span>Episodes</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('tracks')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'tracks'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300'
            }`}
          >
            <span>Audio & Subtitles</span>
          </button>
        </div>

        {/* Modal Body - Scrollable */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {modalError && (
            <div
              id="media-detail-retry-banner"
              role="alert"
              className="bg-rose-950/80 border border-rose-500/40 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="truncate">{modalError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {retryAction && (
                  <button
                    type="button"
                    onClick={async () => {
                      clearModalErrorForRetry();
                      await retryAction();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissModalError}
                  className="p-1 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {progressSaveNotice && (
            <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs">
              {progressSaveNotice}
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewTabContent
              media={media}
              mediaLibrary={mediaLibrary}
              isGeneratingSynopsis={isGeneratingSynopsis}
              autoRemoveWatchlist={autoRemoveWatchlist}
              onToggleAutoRemove={handleToggleAutoRemove}
              onRegenerateMainSynopsis={handleRegenerateMainSynopsis}
              setMedia={setMedia}
              setActiveSeasonTab={setActiveSeasonTab}
              setSelectedEpisodeNumber={setSelectedEpisodeNumber}
              onSelectMedia={onSelectMedia}
            />
          )}

          {activeTab === 'cast' && (
            <CastDirectoryTab
              media={media}
              omdbCastData={omdbCastData}
              isLoadingCast={isLoadingCast}
            />
          )}

          {activeTab === 'versions' && (
            <VersionHub media={media} handleSelectVersionBranch={handleSelectVersionBranch} />
          )}

          {activeTab === 'episodes' && media.type === 'series' && media.seasons && media.seasons.length > 0 && (
            <EpisodeInspector
              media={media}
              activeSeasonTab={activeSeasonTab}
              setActiveSeasonTab={setActiveSeasonTab}
              setSelectedEpisodeNumber={setSelectedEpisodeNumber}
              selectedEpisode={selectedEpisode}
              trackedEpNum={trackedEpNum}
              getEpisodeProgress={getEpisodeProgress}
              onPlayMedia={onPlayMedia}
              handleGenerateEpisodeSynopsis={handleGenerateEpisodeSynopsis}
              handleSaveCustomEpisodePlot={handleSaveCustomEpisodePlot}
              handleUpdateEpisodeWatchProgress={handleUpdateEpisodeWatchProgress}
              handleTrackEpisodeProgress={handleTrackEpisodeProgress}
              handleCopyEpisodeNfo={handleCopyEpisodeNfo}
              editingEpNum={editingEpNum}
              setEditingEpNum={setEditingEpNum}
              customEpPlot={customEpPlot}
              setCustomEpPlot={setCustomEpPlot}
              generatingEpNum={generatingEpNum}
              copiedEpNfo={copiedEpNfo}
              sambaConfig={sambaConfig}
            />
          )}

          {activeTab === 'tracks' && (
            <TrackList media={media} onPlayMedia={onPlayMedia} />
          )}
        </div>

        <MediaDetailFooter
          media={media}
          handleCopyNfo={handleCopyNfo}
          copiedNfo={copiedNfo}
          handleSaveToSqlite={handleSaveToSqlite}
          isSavedSqlite={isSavedSqlite}
          onOpenInNfoStudio={onOpenInNfoStudio}
          onClose={onClose}
          handlePush={handlePush}
          isPushed={isPushed}
          downloadMediaBundleZip={downloadMediaBundleZip}
        />
      </div>
    </div>
  );
};

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({ media, ...rest }) => {
  if (!media) return null;
  return <MediaDetailModalContent media={media} {...rest} />;
};
