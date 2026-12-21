import React, { Suspense, lazy } from 'react';
import type {
  EpisodeMetadata,
  GenreAffinityScore,
  MediaMetadata,
  MediaType,
  SambaShareNode,
  TrackMetadata,
} from '../../types';
import type { UniverseCollection } from '../../utils/mediaSearchHelpers';

const WebSearchCategorizerModal = lazy(() =>
  import('../WebSearchCategorizerModal').then((m) => ({ default: m.WebSearchCategorizerModal }))
);
const GenreAffinityModal = lazy(() =>
  import('./GenreAffinityModal').then((m) => ({ default: m.GenreAffinityModal }))
);
const BulkSubtitlesModal = lazy(() =>
  import('../BulkSubtitlesModal').then((m) => ({ default: m.BulkSubtitlesModal }))
);
const FranchiseCollectionModal = lazy(() =>
  import('./FranchiseCollectionModal').then((m) => ({ default: m.FranchiseCollectionModal }))
);

export interface MediaSearchModalsProps {
  isCategorizerModalOpen: boolean;
  onCloseCategorizerModal: () => void;
  categorizerInitialQuery: string;
  categorizerInitialType: MediaType | 'all';
  mediaLibrary: MediaMetadata[];
  sambaTree?: SambaShareNode[];
  onOpenApiDebugger?: () => void;
  onOpenClassifierModal?: () => void;
  onImportMediaBatch?: (items: MediaMetadata[]) => void;
  onSaveFromCategorizer: (media: MediaMetadata) => void;
  onPlayMedia?: (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  onManualMatchFromCategorizer: (media: MediaMetadata) => void;
  showAffinityBreakdownModal: boolean;
  onCloseAffinityBreakdownModal: () => void;
  topAffinityGenres: GenreAffinityScore[];
  totalWatchEventsCount: number;
  isBulkSubtitlesModalOpen: boolean;
  onCloseBulkSubtitlesModal: () => void;
  watchedItemsMap: Record<string, { isCompleted: boolean; progress: number }>;
  selectedUniverseModal: UniverseCollection | null;
  onCloseUniverseModal: () => void;
  onOpenDetails: (media: MediaMetadata) => void;
}

export const MediaSearchModals: React.FC<MediaSearchModalsProps> = ({
  isCategorizerModalOpen,
  onCloseCategorizerModal,
  categorizerInitialQuery,
  categorizerInitialType,
  mediaLibrary,
  sambaTree,
  onOpenApiDebugger,
  onOpenClassifierModal,
  onImportMediaBatch,
  onSaveFromCategorizer,
  onPlayMedia,
  onOpenInNfoStudio,
  onManualMatchFromCategorizer,
  showAffinityBreakdownModal,
  onCloseAffinityBreakdownModal,
  topAffinityGenres,
  totalWatchEventsCount,
  isBulkSubtitlesModalOpen,
  onCloseBulkSubtitlesModal,
  watchedItemsMap,
  selectedUniverseModal,
  onCloseUniverseModal,
  onOpenDetails,
}) => (
  <>
    {isCategorizerModalOpen && (
      <Suspense fallback={null}>
        <WebSearchCategorizerModal
          isOpen={isCategorizerModalOpen}
          onClose={onCloseCategorizerModal}
          initialQuery={categorizerInitialQuery}
          initialType={categorizerInitialType}
          mediaLibrary={mediaLibrary}
          sambaTree={sambaTree}
          onOpenApiDebugger={onOpenApiDebugger}
          onOpenClassifierModal={onOpenClassifierModal}
          onImportMediaBatch={onImportMediaBatch}
          onSaveCategorizedMedia={onSaveFromCategorizer}
          onPlayMedia={onPlayMedia}
          onOpenInNfoStudio={onOpenInNfoStudio}
          onOpenManualMatch={onManualMatchFromCategorizer}
        />
      </Suspense>
    )}

    {showAffinityBreakdownModal && (
      <Suspense fallback={null}>
        <GenreAffinityModal
          isOpen={showAffinityBreakdownModal}
          topAffinityGenres={topAffinityGenres}
          totalWatchEventsCount={totalWatchEventsCount}
          onClose={onCloseAffinityBreakdownModal}
        />
      </Suspense>
    )}

    {isBulkSubtitlesModalOpen && (
      <Suspense fallback={null}>
        <BulkSubtitlesModal
          isOpen={isBulkSubtitlesModalOpen}
          onClose={onCloseBulkSubtitlesModal}
          mediaLibrary={mediaLibrary}
          sambaTree={sambaTree}
          watchedItemsMap={watchedItemsMap}
        />
      </Suspense>
    )}

    {selectedUniverseModal && (
      <Suspense fallback={null}>
        <FranchiseCollectionModal
          collection={selectedUniverseModal}
          onClose={onCloseUniverseModal}
          onOpenDetails={onOpenDetails}
          onPlayMedia={onPlayMedia}
        />
      </Suspense>
    )}
  </>
);
