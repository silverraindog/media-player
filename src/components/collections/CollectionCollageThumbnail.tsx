import React, { useMemo } from 'react';
import { COLLECTION_FALLBACK_POSTER, UnifiedCollection } from '../../utils/collections';

export interface CollageTile {
  id: string;
  src: string;
  alt: string;
}

export function getCollectionCollageTiles(col: UnifiedCollection): CollageTile[] {
  const firstFour = col.items.slice(0, 4);
  if (firstFour.length === 0) return [];
  return firstFour.map((item) => ({
    id: item.id,
    src: item.posterUrl || item.fanartUrl || col.posterUrl || COLLECTION_FALLBACK_POSTER,
    alt: item.title || col.name,
  }));
}

interface CollectionCollageThumbnailProps {
  collection: UnifiedCollection;
  className?: string;
}

export const CollectionCollageThumbnail: React.FC<CollectionCollageThumbnailProps> = ({
  collection,
  className = '',
}) => {
  const tiles = useMemo(() => getCollectionCollageTiles(collection), [collection]);

  const handleImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (e.currentTarget.src !== COLLECTION_FALLBACK_POSTER) {
      e.currentTarget.src = COLLECTION_FALLBACK_POSTER;
    }
  };

  if (tiles.length >= 4) {
    return (
      <div className={`grid grid-cols-2 grid-rows-2 gap-0.5 bg-slate-950 ${className}`}>
        {tiles.map((tile) => (
          <div key={tile.id} className="relative w-full h-full overflow-hidden bg-slate-900">
            <img
              src={tile.src}
              alt={tile.alt}
              loading="lazy"
              onError={handleImgError}
              className="w-full h-full object-cover"
            />
          </div>
        ))}
      </div>
    );
  }

  if (tiles.length === 3) {
    return (
      <div className={`grid grid-cols-2 grid-rows-2 gap-0.5 bg-slate-950 ${className}`}>
        <div className="relative row-span-2 w-full h-full overflow-hidden bg-slate-900">
          <img
            src={tiles[0].src}
            alt={tiles[0].alt}
            loading="lazy"
            onError={handleImgError}
            className="w-full h-full object-cover"
          />
        </div>
        {tiles.slice(1).map((tile) => (
          <div key={tile.id} className="relative w-full h-full overflow-hidden bg-slate-900">
            <img
              src={tile.src}
              alt={tile.alt}
              loading="lazy"
              onError={handleImgError}
              className="w-full h-full object-cover"
            />
          </div>
        ))}
      </div>
    );
  }

  if (tiles.length === 2) {
    return (
      <div className={`grid grid-cols-2 gap-0.5 bg-slate-950 ${className}`}>
        {tiles.map((tile) => (
          <div key={tile.id} className="relative w-full h-full overflow-hidden bg-slate-900">
            <img
              src={tile.src}
              alt={tile.alt}
              loading="lazy"
              onError={handleImgError}
              className="w-full h-full object-cover"
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <img
      src={tiles[0]?.src || collection.posterUrl || COLLECTION_FALLBACK_POSTER}
      alt={collection.name}
      loading="lazy"
      onError={handleImgError}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};
