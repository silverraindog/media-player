import { useEffect } from 'react';
import type { MediaMetadata } from '../types';
import { backgroundSyncService } from '../services/backgroundSyncService';
import { metadataSearchWorkerClient } from '../services/metadataSearchWorkerClient';
import { mediaScannerWorkerPool } from '../workers/mediaScannerWorkerPool';

export function useAppBlobCleanupAndErrors(
  mediaLibrary: MediaMetadata[],
  createdBlobUrlsRef: React.MutableRefObject<Set<string>>,
  isPlayerOpen: boolean,
  setPlayerRecoveryError: React.Dispatch<React.SetStateAction<string | null>>
) {
  useEffect(() => {
    const activeBlobUrls = new Set<string>();
    for (const item of mediaLibrary) {
      if (typeof item.localBlobUrl === 'string' && item.localBlobUrl.startsWith('blob:')) {
        activeBlobUrls.add(item.localBlobUrl);
      }
      if (typeof item.playbackUrl === 'string' && item.playbackUrl.startsWith('blob:')) {
        activeBlobUrls.add(item.playbackUrl);
      }
      if (Array.isArray(item.seasons)) {
        for (const season of item.seasons) {
          if (Array.isArray(season.episodes)) {
            for (const ep of season.episodes) {
              if (typeof ep.playbackUrl === 'string' && ep.playbackUrl.startsWith('blob:')) {
                activeBlobUrls.add(ep.playbackUrl);
              }
            }
          }
        }
      }
      if (Array.isArray(item.tracks)) {
        for (const tr of item.tracks) {
          if (typeof tr.playbackUrl === 'string' && tr.playbackUrl.startsWith('blob:')) {
            activeBlobUrls.add(tr.playbackUrl);
          }
        }
      }
    }

    for (const blobUrl of Array.from(createdBlobUrlsRef.current)) {
      if (!activeBlobUrls.has(blobUrl)) {
        URL.revokeObjectURL(blobUrl);
        createdBlobUrlsRef.current.delete(blobUrl);
      }
    }
  }, [mediaLibrary, createdBlobUrlsRef]);

  useEffect(() => {
    const blobRef = createdBlobUrlsRef;
    return () => {
      for (const blobUrl of blobRef.current) {
        URL.revokeObjectURL(blobUrl);
      }
      blobRef.current.clear();
      mediaScannerWorkerPool.terminateAll();
      backgroundSyncService.stop();
      metadataSearchWorkerClient.terminate();
    };
  }, [createdBlobUrlsRef]);

  useEffect(() => {
    if (!isPlayerOpen) return;

    const handleGlobalPlayerError = (event: ErrorEvent) => {
      const msg = event?.message || 'Unexpected media player runtime error.';
      if (/video|audio|stream|media|hls|matroska|decode|source/i.test(msg)) {
        console.error('[StreamRecovery] Global stream error intercepted:', msg);
        setPlayerRecoveryError(msg);
      }
    };

    const handleCustomPlayerError = (event: Event) => {
      const detail = (event as CustomEvent<{ fatal?: boolean; message?: string }>)?.detail;
      if (!detail || detail.fatal === false) return;
      const msg = detail.message || 'Stream playback encountered a fatal interruption.';
      console.error('[StreamRecovery] Player error event intercepted:', detail);
      setPlayerRecoveryError(msg);
    };

    window.addEventListener('error', handleGlobalPlayerError);
    window.addEventListener('sambavault-player-error', handleCustomPlayerError);
    return () => {
      window.removeEventListener('error', handleGlobalPlayerError);
      window.removeEventListener('sambavault-player-error', handleCustomPlayerError);
    };
  }, [isPlayerOpen, setPlayerRecoveryError]);
}
