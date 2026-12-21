export interface OfflineStatusSnapshot {
  isOfflineCached: boolean;
  lastFallbackRoute: string | null;
  lastUpdatedAt: string | null;
  dismissed: boolean;
}

type OfflineListener = (snapshot: OfflineStatusSnapshot) => void;

let snapshot: OfflineStatusSnapshot = {
  isOfflineCached: false,
  lastFallbackRoute: null,
  lastUpdatedAt: null,
  dismissed: false,
};

const listeners = new Set<OfflineListener>();

function emit(): void {
  const current = { ...snapshot };
  listeners.forEach((listener) => {
    try {
      listener(current);
    } catch (err) {
      console.warn('[offlineStatusStore] Listener error:', err);
    }
  });
}

export function getOfflineStatusSnapshot(): OfflineStatusSnapshot {
  return { ...snapshot };
}

export function subscribeOfflineStatus(listener: OfflineListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markOfflineCacheActive(route: string): void {
  const normalizedRoute = route || '/api/unknown';
  const wasOffline = snapshot.isOfflineCached;
  snapshot = {
    isOfflineCached: true,
    lastFallbackRoute: normalizedRoute,
    lastUpdatedAt: new Date().toISOString(),
    // Re-open banner if transitioning from online -> offline, otherwise preserve dismiss choice
    dismissed: wasOffline ? snapshot.dismissed : false,
  };
  emit();
}

export function clearOfflineCacheActive(): void {
  if (!snapshot.isOfflineCached && !snapshot.dismissed && !snapshot.lastFallbackRoute) {
    return;
  }
  snapshot = {
    isOfflineCached: false,
    lastFallbackRoute: null,
    lastUpdatedAt: null,
    dismissed: false,
  };
  emit();
}

export function dismissOfflineBanner(): void {
  if (snapshot.dismissed) return;
  snapshot = {
    ...snapshot,
    dismissed: true,
  };
  emit();
}
