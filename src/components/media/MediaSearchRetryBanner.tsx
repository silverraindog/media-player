import React from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';

export interface MediaSearchRetryBannerProps {
  id?: string;
  message: string;
  onRetry: () => void;
  onDismiss: () => void;
}

export const MediaSearchRetryBanner: React.FC<MediaSearchRetryBannerProps> = ({
  id = 'media-search-retry-banner',
  message,
  onRetry,
  onDismiss,
}) => (
  <div
    id={id}
    role="alert"
    className="bg-rose-950/80 border border-rose-500/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100 shadow-lg"
  >
    <div className="flex items-center gap-2.5 min-w-0">
      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
      <span className="font-medium truncate">{message}</span>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onRetry}
        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        <span>Retry</span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="p-1.5 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition cursor-pointer"
        title="Dismiss error"
        aria-label="Dismiss error"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
);
