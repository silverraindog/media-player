import React from 'react';
import {
  Layers,
  FolderOpen,
  FolderTree,
  Tv,
  Sparkles,
  Folder,
  Code,
  RotateCw,
  Check,
  AlertTriangle,
  Clock,
  CloudDownload,
  Captions,
  Wand2,
  ShieldCheck,
  Zap,
  CheckCircle2,
} from 'lucide-react';
import { SambaShareNode } from '../../types';
import { getFileCategory, getFileExtension } from '../../utils/mediaExtractor';
import { thumbnailStorage } from '../../utils/thumbnailStorage';
import { checkPathDirtyState } from '../../utils/sambaExplorerHelpers';
import { SubtitleScanResult } from '../../utils/subtitleHelpers';
import { logger } from '../../utils/loggerService';
import { SambaFileIcon } from './SambaFileIcon';
import { PathHealthScoreIndicator } from './PathHealthScoreIndicator';

interface SambaTreeNodeRowProps {
  node: SambaShareNode;
  depth?: number;
  expandedFolderIds: Record<string, boolean>;
  selectedNodeId: string | null;
  selectedNodeIds: Set<string>;
  activeFilterExtension: string | null;
  treeSearchQuery: string;
  matchingNodeIds: Set<string>;
  subtitleAvailabilityMap: Map<string, SubtitleScanResult>;
  downloadStates: Record<string, 'pending' | 'downloading' | 'cached' | 'error'>;
  isPreviewMode: boolean;
  onSelectNode: (node: SambaShareNode) => void;
  onToggleFolder: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, node: SambaShareNode) => void;
  onFolderMouseEnter: (node: SambaShareNode, x: number, y: number) => void;
  onFolderMouseMove: (node: SambaShareNode, x: number, y: number) => void;
  onFolderMouseLeave: () => void;
  onToggleNodeSelection: (node: SambaShareNode, e: React.MouseEvent) => void;
  onCleanNodePath: (nodeId: string) => void;
  onTriggerFileDownload: (node: SambaShareNode) => void;
  onOpenSanitizationHistory: () => void;
  countTotalFilesInFolder: (node: SambaShareNode) => number;
  countTotalFoldersInFolder: (node: SambaShareNode) => number;
}

export const SambaTreeNodeRow: React.FC<SambaTreeNodeRowProps> = ({
  node,
  depth = 0,
  expandedFolderIds,
  selectedNodeId,
  selectedNodeIds,
  activeFilterExtension,
  treeSearchQuery,
  matchingNodeIds,
  subtitleAvailabilityMap,
  downloadStates,
  isPreviewMode,
  onSelectNode,
  onToggleFolder,
  onContextMenu,
  onFolderMouseEnter,
  onFolderMouseMove,
  onFolderMouseLeave,
  onToggleNodeSelection,
  onCleanNodePath,
  onTriggerFileDownload,
  onOpenSanitizationHistory,
  countTotalFilesInFolder,
  countTotalFoldersInFolder,
}) => {
  const isExpanded = Boolean(expandedFolderIds[node.id]);
  const isSelected = selectedNodeId === node.id;
  const isFolder = node.type === 'folder';
  const ext = !isFolder ? getFileExtension(node.name) : null;
  const matchesActiveExt = activeFilterExtension ? ext === activeFilterExtension : true;
  const category = !isFolder ? getFileCategory(node.name) : null;
  const isMediaFile = ['video', 'disc_images', 'audio', 'books'].includes(category || '');
  const thumb =
    (!isFolder && isMediaFile) || node.hasPoster || node.matchedMedia
      ? thumbnailStorage.get(node.path || node.name)
      : null;

  const subtitleInfo =
    subtitleAvailabilityMap.get(node.id) || subtitleAvailabilityMap.get(node.path);

  const dirtyInfo = checkPathDirtyState(node.path);
  const dState = downloadStates[node.path] || 'pending';

  return (
    <div className="select-none text-xs">
      <div
        id={`tree-node-${node.id}`}
        onClick={() => {
          onSelectNode(node);
          if (isFolder) onToggleFolder(node.id);
        }}
        onContextMenu={(e) => onContextMenu(e, node)}
        onMouseEnter={(e) => {
          if (isPreviewMode && isFolder) {
            onFolderMouseEnter(node, e.clientX, e.clientY);
          }
        }}
        onMouseMove={(e) => {
          if (isPreviewMode && isFolder) {
            onFolderMouseMove(node, e.clientX, e.clientY);
          }
        }}
        onMouseLeave={() => {
          onFolderMouseLeave();
        }}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        className={`flex items-center justify-between py-1.5 pr-3 rounded-lg cursor-pointer transition ${
          isSelected
            ? 'bg-indigo-600/30 text-white border border-indigo-500/40'
            : !isFolder && activeFilterExtension && !matchesActiveExt
            ? 'opacity-40 hover:opacity-80 hover:bg-slate-800/50 text-slate-400'
            : !isFolder && activeFilterExtension && matchesActiveExt
            ? 'bg-emerald-950/40 text-emerald-200 border border-emerald-500/40 font-semibold'
            : 'hover:bg-slate-800/80 text-slate-300'
        }`}
      >
        <div className="flex items-center gap-2 truncate">
          <input
            type="checkbox"
            checked={selectedNodeIds.has(node.id)}
            onChange={(e) => onToggleNodeSelection(node, e as any)}
            onClick={(e) => e.stopPropagation()}
            className="w-3.5 h-3.5 rounded border-slate-700 text-indigo-600 focus:ring-indigo-500/50 bg-slate-950 cursor-pointer shrink-0"
            title={`Select ${node.name} for bulk actions (Delete, Add to Library, Move)`}
          />

          {isFolder ? (
            node.isFranchiseRoot || node.name.toLowerCase() === 'franchises' ? (
              <Layers className="w-4 h-4 text-amber-400 shrink-0" />
            ) : node.isFranchiseContainer ? (
              isExpanded ? (
                <FolderOpen className="w-4 h-4 text-purple-400 shrink-0" />
              ) : (
                <FolderTree className="w-4 h-4 text-purple-400 shrink-0" />
              )
            ) : node.mediaType === 'series' && node.path.includes('Franchises') ? (
              isExpanded ? (
                <FolderOpen className="w-4 h-4 text-indigo-400 shrink-0" />
              ) : (
                <Tv className="w-4 h-4 text-indigo-400 shrink-0" />
              )
            ) : node.name.toLowerCase().includes('extras') ||
              node.name.toLowerCase().includes('specials') ? (
              isExpanded ? (
                <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              )
            ) : isExpanded ? (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Folder className="w-4 h-4 text-amber-400 shrink-0" />
            )
          ) : thumb ? (
            <div
              className="w-3.5 h-4.5 rounded overflow-hidden bg-slate-800 shrink-0 border border-slate-700/60 shadow-xs"
              title={`Cached Thumbnail: ${thumb.title}`}
            >
              <img
                src={thumb.thumbnailUrl}
                alt=""
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            </div>
          ) : (
            <SambaFileIcon fileName={node.name} />
          )}

          <span
            className={`font-mono truncate ${
              !isFolder && ['mkv', 'dts'].includes(ext?.toLowerCase() || '')
                ? 'text-amber-200'
                : ''
            }`}
          >
            {node.name}
          </span>
          {!isFolder && ['mkv', 'dts'].includes(ext?.toLowerCase() || '') && (
            <span className="text-[9px] bg-red-900/40 text-red-300 px-1 py-0.5 ml-1 rounded border border-red-800/50 shrink-0">
              Requires Transcode
            </span>
          )}
          {!isFolder && !['mkv', 'dts'].includes(ext?.toLowerCase() || '') && (
            <span className="text-[9px] bg-emerald-900/40 text-emerald-300 px-1 py-0.5 ml-1 rounded border border-emerald-800/50 shrink-0">
              Native
            </span>
          )}

          {node.isFranchiseRoot && (
            <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 text-[9px] font-bold border border-amber-800/50">
              FRANCHISES
            </span>
          )}

          {node.isFranchiseContainer && (
            <span className="px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 text-[9px] font-bold border border-purple-800/50">
              FRANCHISE
            </span>
          )}

          {node.mediaType === 'series' &&
            node.path.includes('Franchises') &&
            !node.isFranchiseContainer && (
              <span className="px-1.5 py-0.2 rounded bg-indigo-950 text-indigo-300 text-[9px] font-bold border border-indigo-800/50">
                SERIES
              </span>
            )}

          {isFolder &&
            (node.name.toLowerCase().includes('extras') ||
              node.name.toLowerCase().includes('specials')) && (
              <span className="px-1.5 py-0.2 rounded bg-amber-950/70 text-amber-300 text-[9px] font-bold border border-amber-700/50">
                EXTRAS
              </span>
            )}

          {ext && !isFolder && (
            <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 text-[10px] font-mono border border-slate-800 uppercase">
              .{ext}
            </span>
          )}

          {treeSearchQuery.trim() && matchingNodeIds.has(node.id) && (
            <span className="px-1.5 py-0.2 rounded bg-indigo-950 text-indigo-300 text-[9px] font-bold border border-indigo-500/50 shadow-xs animate-pulse">
              MATCH
            </span>
          )}

          {node.path && (
            <PathHealthScoreIndicator
              path={node.path}
              size="sm"
              onAutoFix={() => onCleanNodePath(node.id)}
            />
          )}

          {!isFolder && (
            <span
              id={`raw-path-chip-${node.id}`}
              className="px-1.5 py-0.5 rounded bg-slate-900/90 text-cyan-300 text-[9px] font-mono border border-cyan-500/30 flex items-center gap-1 shrink-0 shadow-xs cursor-help"
              title={`Unresolved Raw Scan Path: ${node.path}`}
            >
              <Code className="w-2.5 h-2.5 text-cyan-400 shrink-0" />
              <span>Raw Path</span>
            </span>
          )}

          {!isFolder &&
            (dState === 'downloading' ? (
              <span
                id={`download-badge-${node.id}`}
                className="px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 text-[9px] font-bold border border-blue-500/50 flex items-center gap-1 shrink-0 shadow-xs animate-pulse"
                title="File stream is actively downloading and writing to local cache..."
              >
                <RotateCw className="w-2.5 h-2.5 text-blue-400 animate-spin shrink-0" />
                <span>DOWNLOADING</span>
              </span>
            ) : dState === 'cached' ? (
              <span
                id={`download-badge-${node.id}`}
                className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 text-[9px] font-bold border border-emerald-500/50 flex items-center gap-1 shrink-0 shadow-xs"
                title="Verified: File successfully written and cached on local host storage."
              >
                <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                <span>CACHED</span>
              </span>
            ) : dState === 'error' ? (
              <span
                id={`download-badge-${node.id}`}
                className="px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 text-[9px] font-bold border border-rose-500/50 flex items-center gap-1 shrink-0 shadow-xs"
                title="Error: File download was triggered but failed to write to local cache."
              >
                <AlertTriangle className="w-2.5 h-2.5 text-rose-400 shrink-0" />
                <span>ERROR</span>
              </span>
            ) : (
              <span
                id={`download-badge-${node.id}`}
                className="px-1.5 py-0.5 rounded bg-slate-900/90 text-slate-400 text-[9px] font-semibold border border-slate-700/30 flex items-center gap-1 shrink-0 shadow-xs"
                title="Download pending: File is available on Samba share but not yet local."
              >
                <Clock className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                <span>PENDING</span>
              </span>
            ))}

          {!isFolder && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTriggerFileDownload(node);
              }}
              disabled={dState === 'downloading'}
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-indigo-950 text-slate-300 hover:text-indigo-200 border border-slate-700 hover:border-indigo-500/50 text-[10px] font-semibold flex items-center gap-1 transition shadow-xs cursor-pointer shrink-0 disabled:opacity-40"
              title="Trigger local media file download and verify cache write integrity"
            >
              <CloudDownload className="w-3 h-3 text-indigo-400 shrink-0" />
              <span>Download Media</span>
            </button>
          )}

          {subtitleInfo?.hasSubtitles && (
            <span
              id={`subtitles-badge-${node.id}`}
              className="px-1.5 py-0.5 rounded bg-teal-950/90 text-teal-300 text-[9px] font-bold border border-teal-500/40 flex items-center gap-1 shadow-xs shrink-0"
              title={`Subtitles found (${subtitleInfo.count}): ${subtitleInfo.subtitleFiles.join(', ')}`}
            >
              <Captions className="w-2.5 h-2.5 text-teal-400 shrink-0" />
              {subtitleInfo.languages && subtitleInfo.languages.length > 0 ? (
                <span className="flex items-center gap-1">
                  <span>Subs</span>
                  {subtitleInfo.languages.map((l) => (
                    <span
                      key={l.label}
                      className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-teal-900/80 text-teal-200 border border-teal-600/40 text-[9px]"
                      title={`${l.label} Subtitle track`}
                    >
                      <span>{l.flag}</span>
                      <span>{l.label}</span>
                    </span>
                  ))}
                </span>
              ) : (
                <span>Subtitles found</span>
              )}
            </span>
          )}

          {node.hasNfo && (
            <span className="px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 text-[10px] font-bold border border-purple-800/40">
              NFO
            </span>
          )}

          {isFolder && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCleanNodePath(node.id);
                logger.info(
                  `Quick Sanitize executed for directory node: ${node.name} (${node.path})`,
                  'Scanner'
                );
              }}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-emerald-950 text-slate-300 hover:text-emerald-200 border border-slate-700 hover:border-emerald-500/50 text-[10px] font-semibold flex items-center gap-1 transition shadow-xs cursor-pointer shrink-0"
              title="Quick Sanitize: Immediately run sanitizeSambaPath on this directory and update database path"
            >
              <Wand2 className="w-3 h-3 text-emerald-400" />
              <span>Quick Sanitize</span>
            </button>
          )}

          {dirtyInfo.isDirty ? (
            <span
              id={`path-dirty-badge-${node.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenSanitizationHistory();
              }}
              className="px-1.5 py-0.5 rounded bg-amber-950/90 text-amber-300 text-[9px] font-bold border border-amber-600/50 flex items-center gap-1 shadow-xs shrink-0 cursor-pointer hover:bg-amber-900/90 transition"
              title={`Dirty Path: ${dirtyInfo.reason} (Click to open Sanitization History)`}
            >
              <AlertTriangle className="w-2.5 h-2.5 text-amber-400 shrink-0" />
              <span>Dirty</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCleanNodePath(node.id);
                }}
                className="p-0.5 rounded bg-amber-900 hover:bg-amber-800 text-amber-200 transition cursor-pointer"
                title="Click to fix & sanitize path using pathSanitizer"
              >
                <RotateCw className="w-2.5 h-2.5 text-amber-300 animate-spin-hover" />
              </button>
            </span>
          ) : (
            <span
              id={`path-sanitized-badge-${node.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenSanitizationHistory();
              }}
              className="px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-300 text-[9px] font-semibold border border-emerald-800/40 flex items-center gap-1 shrink-0 cursor-pointer hover:bg-emerald-900/60 transition"
              title="Path is Sanitized & Clean (Click to open Sanitization History)"
            >
              <ShieldCheck className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
              <span>Sanitized</span>
            </span>
          )}

          {node.hasPoster && (
            <span className="px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 text-[9px] font-bold border border-emerald-800/40 flex items-center gap-0.5">
              <Zap className="w-2.5 h-2.5 text-emerald-400" />
              <span>POSTER</span>
            </span>
          )}

          {node.artworkStatus === 'pending' && (
            <span
              className="px-1.5 py-0.2 rounded bg-amber-950/80 text-amber-300 text-[9px] font-bold border border-amber-500/50 flex items-center gap-1 animate-pulse"
              title="Samba background file writing in progress: writing poster.jpg and fanart.jpg to share"
            >
              <RotateCw className="w-2.5 h-2.5 text-amber-400 animate-spin" />
              <span>WRITING ART (PENDING)</span>
            </span>
          )}

          {node.artworkStatus === 'synced' && (
            <span
              className="px-1.5 py-0.2 rounded bg-emerald-950/90 text-emerald-300 text-[9px] font-bold border border-emerald-500/40 flex items-center gap-1"
              title="Verified: poster.jpg and fanart.jpg exist on Samba share filesystem"
            >
              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
              <span>SYNCED</span>
            </span>
          )}

          {node.metadataStatus === 'metadata-missing' && (
            <span
              id={`missing-badge-${node.id}`}
              className="px-1.5 py-0.2 rounded bg-amber-950/90 text-amber-300 text-[9px] font-bold border border-amber-500/60 flex items-center gap-1 animate-pulse"
              title="Flagged as metadata-missing: targeted for Deep Refresh sequential fallback queries"
            >
              <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />
              <span>METADATA MISSING</span>
            </span>
          )}

          {node.matchedMedia && (
            <div
              className={`flex items-center gap-1 px-1.5 py-0.2 rounded border text-[8px] font-bold uppercase tracking-tight ${
                node.matchedMedia.posterUrl &&
                !node.matchedMedia.posterUrl.includes('unsplash.com') &&
                node.matchedMedia.overview &&
                node.matchedMedia.overview.length > 50
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
              }`}
              title={
                node.matchedMedia.posterUrl &&
                !node.matchedMedia.posterUrl.includes('unsplash.com') &&
                node.matchedMedia.overview &&
                node.matchedMedia.overview.length > 50
                  ? 'Full Metadata (Artwork + Synopsis)'
                  : 'Partial Metadata (Missing Artwork or Synopsis)'
              }
            >
              <div
                className={`w-1 h-1 rounded-full ${
                  node.matchedMedia.posterUrl &&
                  !node.matchedMedia.posterUrl.includes('unsplash.com') &&
                  node.matchedMedia.overview &&
                  node.matchedMedia.overview.length > 50
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />
              <span>
                {node.matchedMedia.posterUrl &&
                !node.matchedMedia.posterUrl.includes('unsplash.com') &&
                node.matchedMedia.overview &&
                node.matchedMedia.overview.length > 50
                  ? 'Full'
                  : 'Partial'}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono shrink-0">
          {isFolder ? (
            <span className="text-slate-400 bg-slate-900/90 px-1.5 py-0.5 rounded border border-slate-800">
              {countTotalFilesInFolder(node)} files{' '}
              {countTotalFoldersInFolder(node) > 0 && `/ ${countTotalFoldersInFolder(node)} folders`}
            </span>
          ) : (
            node.size && <span>{node.size}</span>
          )}
        </div>
      </div>

      {isFolder && isExpanded && node.children && (
        <div className="mt-0.5 space-y-0.5">
          {node.children.map((child) => (
            <SambaTreeNodeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              expandedFolderIds={expandedFolderIds}
              selectedNodeId={selectedNodeId}
              selectedNodeIds={selectedNodeIds}
              activeFilterExtension={activeFilterExtension}
              treeSearchQuery={treeSearchQuery}
              matchingNodeIds={matchingNodeIds}
              subtitleAvailabilityMap={subtitleAvailabilityMap}
              downloadStates={downloadStates}
              isPreviewMode={isPreviewMode}
              onSelectNode={onSelectNode}
              onToggleFolder={onToggleFolder}
              onContextMenu={onContextMenu}
              onFolderMouseEnter={onFolderMouseEnter}
              onFolderMouseMove={onFolderMouseMove}
              onFolderMouseLeave={onFolderMouseLeave}
              onToggleNodeSelection={onToggleNodeSelection}
              onCleanNodePath={onCleanNodePath}
              onTriggerFileDownload={onTriggerFileDownload}
              onOpenSanitizationHistory={onOpenSanitizationHistory}
              countTotalFilesInFolder={countTotalFilesInFolder}
              countTotalFoldersInFolder={countTotalFoldersInFolder}
            />
          ))}
        </div>
      )}
    </div>
  );
};
