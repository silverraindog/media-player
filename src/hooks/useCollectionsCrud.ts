import { useCallback } from 'react';
import { MediaCollection } from '../types';
import { apiCall } from '../lib/api';

export function useCollectionsCrud(
  setCustomCollections: React.Dispatch<React.SetStateAction<MediaCollection[]>>,
  showToast: (msg: string) => void
) {
  const handleCreateCollection = useCallback(
    async (collection: MediaCollection) => {
      setCustomCollections((prev) => {
        const filtered = prev.filter((c) => c.id !== collection.id);
        const next = [collection, ...filtered];
        try {
          localStorage.setItem('media_vault_collections_cache', JSON.stringify(next));
        } catch (err) {
          console.warn('[App] Failed caching collections in localStorage:', err);
        }
        return next;
      });

      try {
        await apiCall('/api/collections', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(collection),
        });
      } catch (err) {
        console.warn('[App] Falling back to localDbFallback on collection create:', err);
        const { localDbFallback } = await import('../utils/localDatabaseFallback');
        localDbFallback.saveCollection(collection);
      }
      showToast(`Collection "${collection.name}" saved.`);
    },
    [setCustomCollections, showToast]
  );

  const handleUpdateCollection = useCallback(
    async (collection: MediaCollection) => {
      setCustomCollections((prev) => {
        const exists = prev.some((c) => c.id === collection.id);
        const next = exists
          ? prev.map((c) => (c.id === collection.id ? collection : c))
          : [collection, ...prev];
        try {
          localStorage.setItem('media_vault_collections_cache', JSON.stringify(next));
        } catch (err) {
          console.warn('[App] Failed caching updated collections in localStorage:', err);
        }
        return next;
      });

      try {
        await apiCall(`/api/collections/${encodeURIComponent(collection.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(collection),
        });
      } catch (err) {
        console.warn('[App] Falling back to localDbFallback on collection update:', err);
        const { localDbFallback } = await import('../utils/localDatabaseFallback');
        localDbFallback.saveCollection(collection);
      }
      showToast(`Collection "${collection.name}" updated.`);
    },
    [setCustomCollections, showToast]
  );

  const handleDeleteCollection = useCallback(
    async (id: string) => {
      setCustomCollections((prev) => {
        const next = prev.filter((c) => c.id !== id);
        try {
          localStorage.setItem('media_vault_collections_cache', JSON.stringify(next));
        } catch (err) {
          console.warn('[App] Failed caching remaining collections in localStorage:', err);
        }
        return next;
      });

      try {
        await apiCall(`/api/collections/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
      } catch (err) {
        console.warn('[App] Falling back to localDbFallback on collection delete:', err);
        const { localDbFallback } = await import('../utils/localDatabaseFallback');
        localDbFallback.deleteCollection(id);
      }
      showToast('Collection removed.');
    },
    [setCustomCollections, showToast]
  );

  return {
    handleCreateCollection,
    handleUpdateCollection,
    handleDeleteCollection,
  };
}
