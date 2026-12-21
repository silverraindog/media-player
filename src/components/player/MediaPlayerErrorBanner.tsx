import React from 'react';
import { AlertTriangle, ExternalLink, X } from 'lucide-react';
import { extractCleanLocalPath } from '../../utils/pathSanitizer';

export interface MediaPlayerErrorBannerProps {
  playbackError: string;
  activeFilePath: string;
  sambaShare?: string;
  onNativeFallback: (pathOverride?: string) => void;
  onForcePipeStreaming: () => void;
  onAttemptTranscode: () => void;
  onNavigateToMountHub?: () => void;
  onDismiss: () => void;
}

export const MediaPlayerErrorBanner: React.FC<MediaPlayerErrorBannerProps> = ({
  playbackError,
  activeFilePath,
  sambaShare,
  onNativeFallback,
  onForcePipeStreaming,
  onAttemptTranscode,
  onNavigateToMountHub,
  onDismiss,
}) => {
  const hasSchemeWrapper =
    activeFilePath.includes('asset:') ||
    activeFilePath.includes('tauri:') ||
    activeFilePath.includes('localhost') ||
    activeFilePath.includes('%2F');

  return (
    <div className="absolute top-4 inset-x-4 z-20 bg-rose-950/90 border border-rose-800 text-rose-200 px-4 py-3 rounded-xl flex items-start gap-3 backdrop-blur-md shadow-lg">
      <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
      <div className="flex-1 text-sm">
        <p className="font-semibold">Playback Notice</p>
        <p className="text-xs text-rose-300 mt-0.5">{playbackError}</p>

        {hasSchemeWrapper && (
          <div className="mt-2 p-2 bg-amber-950/50 border border-amber-800 rounded">
            <p className="text-xs text-amber-200 font-semibold">
              Diagnostic: Path contains URI or scheme wrappers ({activeFilePath.substring(0, 45)}...)
            </p>
            <button
              onClick={() => {
                const sanitized = extractCleanLocalPath(activeFilePath, sambaShare || 'media');
                if (import.meta.env.DEV) {
                  console.log('[Diagnostic Validator] Re-sanitized path:', sanitized);
                }
                onNativeFallback(sanitized);
              }}
              className="mt-1 px-2.5 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded text-xs font-medium transition-colors"
            >
              Click to Re-Sanitize & Fallback
            </button>
          </div>
        )}

        <div className="flex items-center gap-3 mt-2 flex-wrap">
          <button
            onClick={() => onNativeFallback()}
            className="px-2.5 py-1 bg-cyan-700 hover:bg-cyan-600 text-white rounded text-xs font-medium transition-colors"
          >
            Native Fallback (Direct Stream)
          </button>
          <button
            onClick={onForcePipeStreaming}
            className="px-2.5 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded text-xs font-medium transition-colors"
          >
            Force Pipe Streaming (Emergency)
          </button>
          <button
            onClick={onAttemptTranscode}
            className="px-2.5 py-1 bg-rose-700 hover:bg-rose-600 text-white rounded text-xs font-medium transition-colors"
          >
            Attempt Transcode (H.264 / AAC)
          </button>
          {onNavigateToMountHub && (
            <button
              onClick={onNavigateToMountHub}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs font-medium transition-colors flex items-center gap-1"
            >
              Samba Mount Settings <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
      <button onClick={onDismiss} className="text-rose-400 hover:text-rose-200">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
