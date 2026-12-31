import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { List, useDynamicRowHeight, RowComponentProps } from 'react-window';
import { useReducedMotion } from 'motion/react';
import { GenreAffinityScore, MediaMetadata, MediaSortOption, MediaType, SambaConfig } from '../types';
import type { PersonalCurationData } from '../utils/mediaCurationHelpers';
import { MediaLibraryCard } from './media/MediaLibraryCard';
import {
  EMPTY_AFFINITY,
  getResponsiveColumnCount,
  type MediaAffinityEntry,
  type VirtualizedMediaGridProps,
} from './media/mediaCardUtils';

export { MediaLibraryCard };
export type { MediaAffinityEntry, VirtualizedMediaGridProps };

interface VirtualRowExtraProps {
  rows: MediaMetadata[][];
  pushedIds: Record<string, boolean>;
  savedDbIds: Record<string, boolean>;
  watchlistIds: Set<string>;
  expandedCardIds: Record<string, boolean>;
  shouldReduceMotion: boolean;
  watchedItemsMap: Record<string, { isCompleted: boolean; progress: number }>;
  fileIntegrityMap: Record<string, 'verifying' | 'reachable' | 'corrupted'>;
  mediaAffinityById: Map<string, MediaAffinityEntry>;
  genreAffinityMap: Record<string, GenreAffinityScore>;
  sortBy: MediaSortOption;
  scanRootPath?: string;
  sambaConfig: SambaConfig;
  onToggleExpand: (id: string, e?: React.MouseEvent) => void;
  onToggleWatched: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onToggleWatchlist: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onOpenCategorizer: (title: string, type?: MediaType) => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onSelectGenreOrCategory: (genre: string) => void;
  onVerifyFileIntegrity: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onPushToSamba: (media: MediaMetadata) => void;
  onSaveToSqlite: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  curationMap?: Record<string, PersonalCurationData>;
  onSelectPersonalTag?: (tag: string) => void;
}

const VirtualizedMediaRow = ({
  ariaAttributes,
  index,
  style,
  rows,
  pushedIds,
  savedDbIds,
  watchlistIds,
  expandedCardIds,
  shouldReduceMotion,
  watchedItemsMap,
  fileIntegrityMap,
  mediaAffinityById,
  genreAffinityMap,
  sortBy,
  scanRootPath,
  sambaConfig,
  onToggleExpand,
  onToggleWatched,
  onToggleWatchlist,
  onOpenCategorizer,
  onPlayMedia,
  onOpenDetails,
  onSelectGenreOrCategory,
  onVerifyFileIntegrity,
  onPushToSamba,
  onSaveToSqlite,
  onOpenInNfoStudio,
  curationMap,
  onSelectPersonalTag,
}: RowComponentProps<VirtualRowExtraProps>) => {
  const rowItems = rows[index];
  if (!rowItems || rowItems.length === 0) return null;

  return (
    <div {...ariaAttributes} style={style}>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 pb-5 items-stretch">
        {rowItems.map((media) => (
          <MediaLibraryCard
            key={media.id}
            media={media}
            isPushed={Boolean(pushedIds[media.id])}
            isSavedDb={Boolean(savedDbIds[media.id])}
            isSavedWatchlist={watchlistIds.has(media.id)}
            isExpanded={Boolean(expandedCardIds[media.id])}
            shouldReduceMotion={shouldReduceMotion}
            watchInfo={watchedItemsMap[media.id] || watchedItemsMap[media.title.toLowerCase()]}
            fileIntegrityStatus={fileIntegrityMap[media.id]}
            affinity={mediaAffinityById.get(media.id) ?? EMPTY_AFFINITY}
            genreAffinityMap={genreAffinityMap}
            sortBy={sortBy}
            scanRootPath={scanRootPath}
            sambaConfig={sambaConfig}
            onToggleExpand={onToggleExpand}
            onToggleWatched={onToggleWatched}
            onToggleWatchlist={onToggleWatchlist}
            onOpenCategorizer={onOpenCategorizer}
            onPlayMedia={onPlayMedia}
            onOpenDetails={onOpenDetails}
            onSelectGenreOrCategory={onSelectGenreOrCategory}
            onVerifyFileIntegrity={onVerifyFileIntegrity}
            onPushToSamba={onPushToSamba}
            onSaveToSqlite={onSaveToSqlite}
            onOpenInNfoStudio={onOpenInNfoStudio}
            personalCuration={curationMap?.[media.id]}
            onSelectPersonalTag={onSelectPersonalTag}
          />
        ))}
      </div>
    </div>
  );
};

export const VirtualizedMediaGrid: React.FC<VirtualizedMediaGridProps> = React.memo(({
  items,
  layoutKey,
  enableVirtualization = true,
  pushedIds,
  savedDbIds,
  watchlistIds,
  expandedCardIds,
  watchedItemsMap,
  fileIntegrityMap,
  mediaAffinityById,
  genreAffinityMap,
  sortBy,
  scanRootPath,
  sambaConfig,
  onToggleExpand,
  onToggleWatched,
  onToggleWatchlist,
  onOpenCategorizer,
  onPlayMedia,
  onOpenDetails,
  onSelectGenreOrCategory,
  onVerifyFileIntegrity,
  onPushToSamba,
  onSaveToSqlite,
  onOpenInNfoStudio,
  curationMap,
  onSelectPersonalTag,
}) => {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [columnCount, setColumnCount] = useState<number>(getResponsiveColumnCount);

  useEffect(() => {
    let rafId: number | null = null;
    const handleResize = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const nextCols = getResponsiveColumnCount();
        setColumnCount((prev) => (prev === nextCols ? prev : nextCols));
      });
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const rows = useMemo(() => {
    const chunked: MediaMetadata[][] = [];
    for (let i = 0; i < items.length; i += columnCount) {
      chunked.push(items.slice(i, i + columnCount));
    }
    return chunked;
  }, [items, columnCount]);

  const dynamicRowHeight = useDynamicRowHeight({
    defaultRowHeight: 560,
    key: `${columnCount}-${layoutKey}`,
  });

  const getRowKey = useCallback(
    (index: number, data: VirtualRowExtraProps) => {
      const row = data.rows[index];
      if (!row || row.length === 0) return `row-${index}`;
      return row.map((m) => m.id).join('|');
    },
    []
  );

  const rowProps: VirtualRowExtraProps = useMemo(
    () => ({
      rows,
      pushedIds,
      savedDbIds,
      watchlistIds,
      expandedCardIds,
      shouldReduceMotion,
      watchedItemsMap,
      fileIntegrityMap,
      mediaAffinityById,
      genreAffinityMap,
      sortBy,
      scanRootPath,
      sambaConfig,
      onToggleExpand,
      onToggleWatched,
      onToggleWatchlist,
      onOpenCategorizer,
      onPlayMedia,
      onOpenDetails,
      onSelectGenreOrCategory,
      onVerifyFileIntegrity,
      onPushToSamba,
      onSaveToSqlite,
      onOpenInNfoStudio,
      curationMap,
      onSelectPersonalTag,
    }),
    [
      rows,
      pushedIds,
      savedDbIds,
      watchlistIds,
      expandedCardIds,
      shouldReduceMotion,
      watchedItemsMap,
      fileIntegrityMap,
      mediaAffinityById,
      genreAffinityMap,
      sortBy,
      scanRootPath,
      sambaConfig,
      onToggleExpand,
      onToggleWatched,
      onToggleWatchlist,
      onOpenCategorizer,
      onPlayMedia,
      onOpenDetails,
      onSelectGenreOrCategory,
      onVerifyFileIntegrity,
      onPushToSamba,
      onSaveToSqlite,
      onOpenInNfoStudio,
      curationMap,
      onSelectPersonalTag,
    ]
  );

  if (!enableVirtualization) {
    return (
      <div
        id="media-results-grid"
        data-virtualized="false"
        data-total-items={items.length}
        data-row-count={rows.length}
        data-column-count={columnCount}
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch"
      >
        {items.map((media) => (
          <MediaLibraryCard
            key={media.id}
            media={media}
            isPushed={Boolean(pushedIds[media.id])}
            isSavedDb={Boolean(savedDbIds[media.id])}
            isSavedWatchlist={watchlistIds.has(media.id)}
            isExpanded={Boolean(expandedCardIds[media.id])}
            shouldReduceMotion={shouldReduceMotion}
            watchInfo={watchedItemsMap[media.id] || watchedItemsMap[media.title.toLowerCase()]}
            fileIntegrityStatus={fileIntegrityMap[media.id]}
            affinity={mediaAffinityById.get(media.id) ?? EMPTY_AFFINITY}
            genreAffinityMap={genreAffinityMap}
            sortBy={sortBy}
            scanRootPath={scanRootPath}
            sambaConfig={sambaConfig}
            onToggleExpand={onToggleExpand}
            onToggleWatched={onToggleWatched}
            onToggleWatchlist={onToggleWatchlist}
            onOpenCategorizer={onOpenCategorizer}
            onPlayMedia={onPlayMedia}
            onOpenDetails={onOpenDetails}
            onSelectGenreOrCategory={onSelectGenreOrCategory}
            onVerifyFileIntegrity={onVerifyFileIntegrity}
            onPushToSamba={onPushToSamba}
            onSaveToSqlite={onSaveToSqlite}
            onOpenInNfoStudio={onOpenInNfoStudio}
            personalCuration={curationMap?.[media.id]}
            onSelectPersonalTag={onSelectPersonalTag}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      id="media-results-grid"
      data-virtualized="true"
      data-total-items={items.length}
      data-row-count={rows.length}
      data-column-count={columnCount}
    >
      <List<VirtualRowExtraProps>
        rowCount={rows.length}
        rowHeight={dynamicRowHeight}
        rowComponent={VirtualizedMediaRow}
        rowProps={rowProps}
        rowKey={getRowKey}
        scrollElement="window"
        defaultHeight={720}
        overscanCount={2}
      />
    </div>
  );
});
