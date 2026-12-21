import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw, X } from 'lucide-react';
import { resolveBackendUrl } from '../lib/api';
import {
  clearOfflineCacheActive,
  dismissOfflineBanner,
  getOfflineStatusSnapshot,
  OfflineStatusSnapshot,
  subscribeOfflineStatus,
} from '../utils/offlineStatusStore';

export const OfflineCacheBanner: React.FC = () => {
  const [status, setStatus] = useState<OfflineStatusSnapshot>(() => getOfflineStatusSnapshot());
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);

  useEffect(() => {
    return subscribeOfflineStatus((next) => {
      setStatus(next);
      if (!next.isOfflineCached) {
        setRetryFeedback(null);
      }
    });
  }, []);

  if (!status.isOfflineCached || status.dismissed) {
    return null;
  }

  const handleRetryConnection = async () => {
    setIsRetrying(true);
    setRetryFeedback(null);
    try {
      const res = await window.fetch(resolveBackendUrl('/api/health'), {
        method: 'GET',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (!data || !data.offline) {
          clearOfflineCacheActive();
          return;
        }
      }
      setRetryFeedback(`Backend returned HTTP ${res.status}. Still serving local cache.`);
    } catch (err: any) {
      console.warn('[OfflineCacheBanner] Reconnect probe failed:', err);
      setRetryFeedback('Local server is still unreachable.');
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div
      id="offline-cache-banner"
      role="status"
      aria-live="polite"
      className="bg-amber-950/60 border-b border-amber-500/30 text-amber-100"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
          <p className="text-amber-100/95 leading-snug">
            <span className="font-semibold text-amber-200">Offline cache mode:</span>{' '}
            Showing saved media, watch history, watchlist, and collections from local storage
            {status.lastFallbackRoute ? ` (${status.lastFallbackRoute})` : ''}.
            {retryFeedback && (
              <span className="ml-2 text-amber-300 font-medium">{retryFeedback}</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRetryConnection}
            disabled={isRetrying}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-medium transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>{isRetrying ? 'Checking...' : 'Retry Connection'}</span>
          </button>
          <button
            type="button"
            onClick={() => dismissOfflineBanner()}
            aria-label="Dismiss offline cache notice"
            className="p-1 rounded-md text-amber-300/80 hover:text-amber-100 hover:bg-amber-500/20 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
