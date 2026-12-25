import React, { useState, useMemo } from 'react';
import { MediaCollection, MediaMetadata } from '../types';
import { detectDuplicatesAndVersionBranches } from '../utils/duplicateDetector';
import { auditMediaLibrary } from '../utils/libraryAudit';
import { mergeDuplicateMediaEntries } from '../utils/libraryMergeCleanup';
import { LibraryMetadataAuditView } from './dedup/LibraryMetadataAuditView';
import {
  Trash2,
  GitMerge,
  FileCode2,
  CheckCircle2,
  Film,
  Sparkles,
  ShieldCheck,
  Layers,
  ClipboardCheck,
} from 'lucide-react';

interface DeduplicationManagerTabProps {
  mediaLibrary: MediaMetadata[];
  customCollections?: MediaCollection[];
  onRemoveItem: (id: string) => void;
  onUpsertMediaItems?: (items: MediaMetadata[]) => void;
  onUpdateCollection?: (col: MediaCollection) => Promise<void>;
  onOpenDetails?: (media: MediaMetadata) => void;
  onOpenInNfoStudio?: (media: MediaMetadata) => void;
  showToast?: (msg: string) => void;
}

interface QualityEvaluation {
  resolutionRank: number;
  resolutionLabel: string;
  sizeBytes: number;
  sizeLabel: string;
  metadataScore: number;
  totalScore: number;
}

function evaluateQuality(item: MediaMetadata): QualityEvaluation {
  const hints = [
    item.title,
    item.matchedFilename || '',
    ...(item.recommendedFilenames || []),
    item.recommendedFolderStructure || '',
    item.folderPath || '',
    item.path || '',
  ]
    .join(' ')
    .toLowerCase();

  let resolutionRank = 0;
  let resolutionLabel = 'Standard Resolution';
  if (/2160p|4k|uhd|hdr10|remux\s*2160/i.test(hints)) {
    resolutionRank = 4;
    resolutionLabel = '4K UHD (2160p)';
  } else if (/1080p|fhd|bluray|bdrip/i.test(hints)) {
    resolutionRank = 3;
    resolutionLabel = '1080p Full HD';
  } else if (/720p|hd/i.test(hints)) {
    resolutionRank = 2;
    resolutionLabel = '720p HD';
  } else if (/480p|dvd|sd/i.test(hints)) {
    resolutionRank = 1;
    resolutionLabel = '480p SD';
  }

  let sizeBytes = 0;
  let sizeLabel = 'Size unindexed';
  const sizeMatch = hints.match(/(\d+(?:\.\d+)?)\s*(gb|mb|kb|g|m)\b/i);
  if (sizeMatch) {
    const val = parseFloat(sizeMatch[1]);
    const unit = sizeMatch[2].toLowerCase();
    if (unit.startsWith('g')) {
      sizeBytes = val * 1024 * 1024 * 1024;
      sizeLabel = `${val.toFixed(1)} GB`;
    } else if (unit.startsWith('m')) {
      sizeBytes = val * 1024 * 1024;
      sizeLabel = `${val.toFixed(1)} MB`;
    } else if (unit.startsWith('k')) {
      sizeBytes = val * 1024;
      sizeLabel = `${val.toFixed(0)} KB`;
    }
  }

  let metadataScore = 0;
  if (item.posterUrl && !item.posterUrl.startsWith('data:image/svg+xml')) metadataScore += 40;
  if (item.fanartUrl) metadataScore += 20;
  if ((item.overview || '').trim().length >= 20) metadataScore += 25;
  if (Array.isArray(item.genres) && item.genres.length > 0) metadataScore += 15;

  const totalScore =
    resolutionRank * 1_000_000_000_000 +
    sizeBytes +
    metadataScore * 10_000_000 +
    (item.rating || 0) * 1_000_000;

  return {
    resolutionRank,
    resolutionLabel,
    sizeBytes,
    sizeLabel,
    metadataScore,
    totalScore,
  };
}

export const DeduplicationManagerTab: React.FC<DeduplicationManagerTabProps> = React.memo(({
  mediaLibrary,
  customCollections = [],
  onRemoveItem,
  onUpsertMediaItems,
  onUpdateCollection,
  onOpenDetails,
  onOpenInNfoStudio,
  showToast,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'duplicates' | 'audit'>('duplicates');
  const [selectedForDeletion, setSelectedForDeletion] = useState<Set<string>>(new Set());
  const [isDeleting, setIsDeleting] = useState(false);
  const [isAutoMerging, setIsAutoMerging] = useState(false);
  const [mergingGroupKey, setMergingGroupKey] = useState<string | null>(null);
  const [autoMergeToast, setAutoMergeToast] = useState<string | null>(null);
  const [deletedLog, setDeletedLog] = useState<string[]>([]);

  const auditReport = useMemo(() => auditMediaLibrary(mediaLibrary), [mediaLibrary]);

  // Combine multi-version branches and exact title+year audit duplicate groups without duplicates
  const groupedItems = useMemo(() => {
    const { enrichedItems } = detectDuplicatesAndVersionBranches(mediaLibrary);
    const multiVersionItems = enrichedItems.filter(
      (item) => item.isMultiVersion && item.versions && item.versions.length > 1
    );
    const map = new Map<string, MediaMetadata[]>();
    const coveredIds = new Set<string>();

    multiVersionItems.forEach((item) => {
      const groupId = item.versions![0].id;
      if (!map.has(groupId)) {
        map.set(groupId, []);
      }
      map.get(groupId)!.push(item);
      coveredIds.add(item.id);
    });

    for (const auditDup of auditReport.duplicateGroups) {
      const uncovered = auditDup.items.filter((it) => !coveredIds.has(it.id));
      if (uncovered.length > 1) {
        map.set(`audit-${auditDup.key}`, uncovered);
        uncovered.forEach((it) => coveredIds.add(it.id));
      }
    }

    return Array.from(map.entries()).map(([key, group]) => ({ key, group }));
  }, [mediaLibrary, auditReport.duplicateGroups]);

  const groupAnalysis = useMemo(() => {
    return groupedItems.map(({ key, group }) => {
      const scored = group.map((item) => ({
        item,
        quality: evaluateQuality(item),
      }));
      scored.sort((a, b) => b.quality.totalScore - a.quality.totalScore);
      const best = scored[0];
      const redundant = scored.slice(1);
      return {
        key,
        group,
        best,
        redundant,
        allScored: scored,
      };
    });
  }, [groupedItems]);

  const toggleSelection = (id: string) => {
    const next = new Set(selectedForDeletion);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedForDeletion(next);
  };

  const handleBulkDelete = async () => {
    if (selectedForDeletion.size === 0) return;
    setIsDeleting(true);
    const logs: string[] = [];

    for (const id of selectedForDeletion) {
      try {
        const res = await fetch(`/api/db/media/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          logs.push(`Removed redundant media ID: ${id}`);
          onRemoveItem(id);
        } else {
          logs.push(`Failed to remove media ID: ${id}`);
        }
      } catch {
        logs.push(`Error removing media ID: ${id}`);
      }
    }

    setDeletedLog((prev) => [...logs, ...prev]);
    setSelectedForDeletion(new Set());
    setIsDeleting(false);
  };

  const consolidateSingleGroup = async (
    analysis: (typeof groupAnalysis)[number]
  ): Promise<{ logs: string[]; removedCount: number }> => {
    const { group, best } = analysis;
    const { merged, redundantIds } = mergeDuplicateMediaEntries(group, best.item.id);
    const logs: string[] = [];
    let removedCount = 0;

    if (onUpsertMediaItems) {
      onUpsertMediaItems([merged]);
    }

    if (onUpdateCollection && customCollections.length > 0 && redundantIds.length > 0) {
      const redundantSet = new Set(redundantIds);
      for (const col of customCollections) {
        if (col.itemIds.some((id) => redundantSet.has(id))) {
          const nextItemIds = Array.from(
            new Set([
              ...col.itemIds.filter((id) => !redundantSet.has(id)),
              merged.id,
            ])
          );
          await onUpdateCollection({
            ...col,
            itemIds: nextItemIds,
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

    for (const redId of redundantIds) {
      try {
        const res = await fetch(`/api/db/media/${encodeURIComponent(redId)}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          logs.push(
            `Merged "${merged.title}" (${best.quality.resolutionLabel}, ${merged.genres?.length || 0} genre(s)); removed duplicate ${redId}.`
          );
          onRemoveItem(redId);
          removedCount++;
        } else {
          logs.push(`Could not delete duplicate ID ${redId}`);
        }
      } catch {
        logs.push(`Failed to auto-merge duplicate ID ${redId}`);
      }
    }

    return { logs, removedCount };
  };

  const handleMergeSingleGroup = async (analysis: (typeof groupAnalysis)[number]) => {
    setMergingGroupKey(analysis.key);
    try {
      const { logs, removedCount } = await consolidateSingleGroup(analysis);
      setDeletedLog((prev) => [...logs, ...prev]);
      const msg = `Merged "${analysis.best.item.title}" keeping best metadata & paths (${removedCount} duplicate${removedCount === 1 ? '' : 's'} removed).`;
      setAutoMergeToast(msg);
      showToast?.(msg);
      setTimeout(() => setAutoMergeToast(null), 5000);
    } finally {
      setMergingGroupKey(null);
    }
  };

  const handleAutoMerge = async () => {
    if (groupAnalysis.length === 0) return;
    setIsAutoMerging(true);
    const allLogs: string[] = [];
    let mergedCount = 0;

    for (const analysis of groupAnalysis) {
      const res = await consolidateSingleGroup(analysis);
      allLogs.push(...res.logs);
      mergedCount += res.removedCount;
    }

    setDeletedLog((prev) => [...allLogs, ...prev]);
    setIsAutoMerging(false);
    const msg = `Smart Merge complete: kept richest metadata & paths while consolidating ${mergedCount} redundant duplicate(s).`;
    setAutoMergeToast(msg);
    showToast?.(msg);
    setTimeout(() => setAutoMergeToast(null), 5000);
  };

  const totalRedundantCount = groupAnalysis.reduce((sum, g) => sum + g.redundant.length, 0);

  return (
    <div className="space-y-6 pb-12">
      {autoMergeToast && (
        <div className="p-4 rounded-xl bg-emerald-950/90 border border-emerald-500 text-emerald-200 text-xs font-semibold shadow-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{autoMergeToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setAutoMergeToast(null)}
            className="text-emerald-400 hover:text-white px-2 py-0.5 rounded bg-emerald-900/60 text-[11px] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
              {activeSubTab === 'duplicates' ? (
                <GitMerge className="w-6 h-6" />
              ) : (
                <ClipboardCheck className="w-6 h-6 text-indigo-400" />
              )}
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                Deduplication & Metadata Audit
              </h1>
              <p className="text-sm text-slate-400 tabular-nums">
                {groupedItems.length} duplicate group(s) ({totalRedundantCount} redundant) · {auditReport.flaggedItems.length} metadata issue(s) across {auditReport.totalItems} indexed items.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs">
              <button
                type="button"
                id="dedup-subtab-duplicates"
                onClick={() => setActiveSubTab('duplicates')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSubTab === 'duplicates' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>Duplicates ({groupedItems.length})</span>
              </button>
              <button
                type="button"
                id="dedup-subtab-audit"
                onClick={() => setActiveSubTab('audit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSubTab === 'audit' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Metadata Audit ({auditReport.flaggedItems.length})</span>
              </button>
            </div>
          </div>
        </div>

        {activeSubTab === 'duplicates' && groupedItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-800">
            <button
              id="dedup-btn-automerge"
              disabled={isAutoMerging || isDeleting || mergingGroupKey !== null || totalRedundantCount === 0}
              onClick={handleAutoMerge}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer"
              title="Merge duplicates keeping highest quality file, richest synopsis/artwork, genres, and alternate paths"
            >
              <Sparkles className={`w-4 h-4 ${isAutoMerging ? 'animate-spin' : ''}`} />
              <span>{isAutoMerging ? 'Smart Merging...' : `Smart Merge All (${totalRedundantCount})`}</span>
            </button>

            <button
              id="dedup-btn-bulk-delete"
              disabled={selectedForDeletion.size === 0 || isDeleting || isAutoMerging}
              onClick={handleBulkDelete}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className={`w-4 h-4 ${isDeleting ? 'animate-pulse' : ''}`} />
              <span>{isDeleting ? 'Deleting...' : `Delete Selected (${selectedForDeletion.size})`}</span>
            </button>
          </div>
        )}
      </div>

      {activeSubTab === 'audit' ? (
        <LibraryMetadataAuditView
          mediaLibrary={mediaLibrary}
          auditReport={auditReport}
          onOpenDetails={onOpenDetails}
          onOpenInNfoStudio={onOpenInNfoStudio}
          onRemoveItem={onRemoveItem}
          onUpsertMediaItems={onUpsertMediaItems}
          showToast={showToast}
        />
      ) : groupedItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 bg-slate-900 border border-slate-800 rounded-2xl">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mb-4" />
          <h2 className="text-xl font-bold text-white mb-2">No Duplicates Detected</h2>
          <p className="text-slate-400 text-sm max-w-md text-center">
            No multi-version branches or duplicate title entries were found. Switch to Metadata Audit above to inspect incomplete posters, synopses, stale blob URLs, or unlinked paths.
          </p>
        </div>
      ) : (
        <>
          {deletedLog.length > 0 && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 text-xs font-mono max-h-36 overflow-y-auto space-y-1">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                <span>Activity History</span>
              </div>
              {deletedLog.map((log, i) => (
                <div key={i} className="text-emerald-400/90 truncate">
                  {log}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-6">
            {groupAnalysis.map((analysis, groupIdx) => {
              const { key, group, best, allScored } = analysis;
              const isMergingThis = mergingGroupKey === key;

              return (
                <div key={key} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
                  <div className="bg-slate-950/70 px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Film className="w-4 h-4 text-indigo-400" />
                      <span className="text-sm font-bold text-slate-200">
                        Group {groupIdx + 1}: {best.item.title}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {group.length} versions
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-400 hidden sm:inline">Best Pick:</span>
                      <span className="px-2.5 py-0.5 rounded bg-emerald-950 border border-emerald-500/50 text-emerald-300 font-bold text-[11px]">
                        {best.quality.resolutionLabel} · {best.quality.sizeLabel}
                      </span>
                      <button
                        type="button"
                        disabled={isAutoMerging || isMergingThis || isDeleting}
                        onClick={() => void handleMergeSingleGroup(analysis)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        <span>{isMergingThis ? 'Merging...' : 'Merge & Keep Best'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-5 overflow-x-auto">
                    <div className="flex gap-4 min-w-max">
                      {allScored.map(({ item, quality }) => {
                        const isBest = item.id === best.item.id;
                        const isSelected = selectedForDeletion.has(item.id);
                        return (
                          <div
                            key={item.id}
                            className={`w-72 shrink-0 border rounded-xl overflow-hidden transition-all flex flex-col justify-between ${
                              isBest
                                ? 'border-emerald-500/80 ring-1 ring-emerald-500/50 bg-emerald-950/15'
                                : isSelected
                                ? 'border-rose-500 ring-1 ring-rose-500 bg-rose-950/25'
                                : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                            }`}
                          >
                            <div>
                              <div className="relative h-40 bg-slate-900 border-b border-slate-800 overflow-hidden">
                                <img src={item.posterUrl} alt={item.title} className="w-full h-full object-cover opacity-60" />

                                <div className="absolute top-2 left-2 right-2 flex items-center justify-between">
                                  {isBest ? (
                                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold shadow flex items-center gap-1">
                                      <Sparkles className="w-3 h-3 fill-white" />
                                      Primary Target
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-amber-500/90 text-slate-950 text-[10px] font-bold shadow flex items-center gap-1">
                                      Redundant Duplicate
                                    </span>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => toggleSelection(item.id)}
                                    className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-rose-500 text-white'
                                        : 'bg-slate-900/80 border border-slate-700 text-transparent hover:border-slate-500'
                                    }`}
                                    title={isSelected ? 'Deselect for deletion' : 'Select for deletion'}
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                  </button>
                                </div>

                                <div className="absolute bottom-2 left-2 right-2 flex flex-col gap-1">
                                  <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-white text-[10px] font-bold truncate">
                                    {item.title}
                                  </span>
                                </div>
                              </div>

                              <div className="p-3.5 space-y-2 text-xs">
                                <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1">
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-400 text-[10px] uppercase font-bold">Resolution</span>
                                    <span className={`font-bold ${isBest ? 'text-emerald-400' : 'text-slate-300'}`}>
                                      {quality.resolutionLabel}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-400 text-[10px] uppercase font-bold">Metadata Score</span>
                                    <span className="font-mono tabular-nums text-cyan-300 font-semibold">
                                      {quality.metadataScore}%
                                    </span>
                                  </div>
                                </div>

                                <div className="flex justify-between items-center text-slate-300 pt-1 tabular-nums">
                                  <span className="text-slate-500">Year / Rating</span>
                                  <span className="font-semibold text-slate-300">
                                    {item.year || 'Unknown'} · <span className="text-amber-400">★ {item.rating?.toFixed(1) || 'N/A'}</span>
                                  </span>
                                </div>

                                <div className="flex flex-col gap-1 text-slate-300 pt-1 border-t border-slate-800/60">
                                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                                    <FileCode2 className="w-3 h-3 text-indigo-400" />
                                    File / Path
                                  </span>
                                  <span className="font-mono text-[9px] text-indigo-300 break-all bg-indigo-950/30 p-1.5 rounded border border-indigo-900/50">
                                    {item.path || item.matchedFilename || item.recommendedFolderStructure || 'Unknown Path'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="p-3 pt-0">
                              {isBest ? (
                                <div className="w-full py-1.5 px-2 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-center text-[11px] font-bold flex items-center justify-center gap-1.5">
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Preserved in Smart Merge</span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => toggleSelection(item.id)}
                                  className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                                    isSelected
                                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700'
                                  }`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{isSelected ? 'Marked for Deletion' : 'Select for Removal'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
});
