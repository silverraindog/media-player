import React from 'react';
import {
  Folder,
  Zap,
  Captions,
  RefreshCw,
  Download,
  Pencil,
} from 'lucide-react';
import { MediaMetadata, SambaShareNode } from '../../types';
import { CachedThumbnail } from '../CachedThumbnail';
import { PathHealthScoreIndicator } from './PathHealthScoreIndicator';
import { getFileExtension } from '../../utils/mediaExtractor';
import { thumbnailStorage } from '../../utils/thumbnailStorage';
import { parseSubtitleLanguage, SubtitleScanResult } from '../../utils/subtitleHelpers';

export interface SambaNodeDetailsCardProps {
  selectedNode: SambaShareNode | null;
  getMountPath: (path: string) => string;
  onCleanNodePath: (nodeId: string) => void;
  subtitleAvailabilityMap: Map<string, SubtitleScanResult>;
  onOpenDetails: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  onRecacheThumbnail: (node: SambaShareNode) => void;
  onDownloadBundleZip: (nodes: SambaShareNode[]) => void;
  onOpenQuickRename: (node: SambaShareNode) => void;
}

export const SambaNodeDetailsCard: React.FC<SambaNodeDetailsCardProps> = ({
  selectedNode,
  getMountPath,
  onCleanNodePath,
  subtitleAvailabilityMap,
  onOpenDetails,
  onOpenInNfoStudio,
  onRecacheThumbnail,
  onDownloadBundleZip,
  onOpenQuickRename,
}) => {
  const thumb = selectedNode ? thumbnailStorage.resolveForNode(selectedNode) : null;
  const selectedSubInfo = selectedNode
    ? subtitleAvailabilityMap.get(selectedNode.id) || subtitleAvailabilityMap.get(selectedNode.path)
    : undefined;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Folder className="w-4 h-4 text-cyan-400" />
          <span>Selected Object Details</span>
        </h3>
        {selectedNode && (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
            ID: {selectedNode.id}
          </span>
        )}
      </div>

      {selectedNode && thumb ? (
        <div className="space-y-3.5 text-xs">
          {/* Path & Technical Info */}
          <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2">
            <div className="text-slate-200 font-bold font-mono text-sm break-all flex items-start justify-between gap-2">
              <span>{selectedNode.name}</span>
              {selectedNode.type === 'file' && (
                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-400 font-mono uppercase shrink-0">
                  .{getFileExtension(selectedNode.name)}
                </span>
              )}
            </div>
            <div className="text-slate-400 font-mono text-[11px] break-all">
              Path: <span className="text-indigo-300">{getMountPath(selectedNode.path)}</span>
            </div>
            <div className="flex items-center gap-3 pt-1 text-[11px] text-slate-400">
              <span>
                Type: <strong className="text-white uppercase">{selectedNode.type}</strong>
              </span>
              {selectedNode.size && (
                <span>
                  Size: <strong className="text-white">{selectedNode.size}</strong>
                </span>
              )}
            </div>
          </div>

          {/* Path Health Score Indicator & Real-Time Diagnostics */}
          <PathHealthScoreIndicator
            path={selectedNode.path}
            showDetails={true}
            onAutoFix={() => onCleanNodePath(selectedNode.id)}
          />

          {/* Cached Thumbnail Storage Card */}
          <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-200 font-semibold text-xs">
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
                <span>Storage Layer Thumbnail</span>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 text-[10px] font-mono font-bold border border-emerald-800/40">
                Cached (0ms)
              </span>
            </div>

            <div className="flex gap-3.5 items-start">
              <CachedThumbnail
                node={selectedNode}
                size="md"
                showBadge={true}
                showMetadata={false}
                onClick={() => {
                  if (selectedNode.matchedMedia) {
                    onOpenDetails(selectedNode.matchedMedia);
                  }
                }}
              />

              <div className="flex-1 space-y-2 min-w-0">
                <div>
                  <h5 className="font-bold text-white text-sm truncate font-sans">{thumb.title}</h5>
                  <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                    Resolution: <span className="text-slate-200">{thumb.resolutionLabel}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                  <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                    <span className="text-slate-500 block text-[9px] uppercase">Format</span>
                    <span className="text-slate-300 uppercase">{thumb.format}</span>
                  </div>
                  <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                    <span className="text-slate-500 block text-[9px] uppercase">Source</span>
                    <span className="text-indigo-300 truncate block capitalize">
                      {thumb.source.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                    <span className="text-slate-500 block text-[9px] uppercase">Tier</span>
                    <span className="text-emerald-300 truncate block">
                      {thumb.cacheTier === 'memory_lru'
                        ? 'Memory LRU'
                        : thumb.cacheTier === 'persistent_local'
                        ? 'LocalStorage'
                        : 'SQLite DB'}
                    </span>
                  </div>
                  <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                    <span className="text-slate-500 block text-[9px] uppercase">Hits</span>
                    <span className="text-white font-bold">{thumb.hitCount}</span>
                  </div>
                </div>

                {/* Dominant Color Swatch */}
                <div className="flex items-center gap-2 text-[10px] text-slate-400">
                  <span>Color:</span>
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-slate-700 shadow-sm"
                    style={{ backgroundColor: thumb.colorDominant }}
                    title={`Dominant Color: ${thumb.colorDominant}`}
                  />
                  <span className="font-mono text-[10px] text-slate-300">{thumb.colorDominant}</span>
                </div>
              </div>
            </div>

            {/* Detected Subtitle Details Card */}
            {selectedSubInfo && selectedSubInfo.hasSubtitles && (
              <div className="p-3 bg-teal-950/40 border border-teal-800/50 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-teal-300 font-semibold text-xs">
                    <Captions className="w-3.5 h-3.5 text-teal-400" />
                    <span>Subtitles Available ({selectedSubInfo.count})</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-teal-900/70 text-teal-200 text-[9px] font-mono font-bold border border-teal-600/40">
                    Attached Track
                  </span>
                </div>
                <div className="space-y-1">
                  {selectedSubInfo.subtitleFiles.map((sub, i) => {
                    const lang = parseSubtitleLanguage(sub);
                    return (
                      <div
                        key={i}
                        className="flex items-center justify-between text-[11px] font-mono text-slate-300 bg-slate-900/90 px-2 py-1.5 rounded border border-slate-800"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {lang && (
                            <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-teal-900/80 text-teal-200 border border-teal-600/40 text-[9px] font-bold shrink-0">
                              <span>{lang.flag}</span>
                              <span>{lang.label}</span>
                            </span>
                          )}
                          <span className="truncate max-w-[180px]">{sub}</span>
                        </div>
                        <span className="text-[9px] uppercase px-1.5 py-0.2 rounded bg-teal-950 text-teal-300 border border-teal-800/50 font-bold shrink-0">
                          .{getFileExtension(sub)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Actions */}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/80">
              {selectedNode.matchedMedia ? (
                <>
                  <button
                    onClick={() => onOpenDetails(selectedNode.matchedMedia!)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition cursor-pointer"
                  >
                    Inspect Full Metadata
                  </button>
                  <button
                    onClick={() => onOpenInNfoStudio(selectedNode.matchedMedia!)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
                  >
                    XML Studio
                  </button>
                </>
              ) : (
                <button
                  onClick={() => onRecacheThumbnail(selectedNode)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3 text-slate-400" />
                  <span>Re-cache Thumbnail</span>
                </button>
              )}

              {/* Individual Artifact Download Button */}
              <button
                id="samba-details-download-artifact-btn"
                onClick={() => onDownloadBundleZip([selectedNode])}
                className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-950 hover:bg-indigo-900 text-indigo-300 border border-indigo-700/50 text-xs font-medium transition cursor-pointer"
                title="Download NFO XML and cover artwork package for this single item as a ZIP archive"
              >
                <Download className="w-3.5 h-3.5 text-indigo-400" />
                <span>Download ZIP</span>
              </button>

              {/* Quick Rename Button */}
              <button
                id="samba-details-quick-rename-btn"
                onClick={() => onOpenQuickRename(selectedNode)}
                className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-700/50 text-xs font-medium transition cursor-pointer"
                title="Rename this file on the Samba share and update SQLite vault database"
              >
                <Pencil className="w-3 h-3 text-emerald-400" />
                <span>Quick Rename</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-6 text-center text-slate-500 text-xs bg-slate-950/40 border border-slate-800 rounded-xl">
          Click any file or directory in the Samba tree to view details and metadata actions.
        </div>
      )}
    </div>
  );
};
