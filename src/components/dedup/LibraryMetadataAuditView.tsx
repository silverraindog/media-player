import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileCode2,
  ImageOff,
  Link2Off,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { MediaMetadata } from '../../types';
import { LibraryAuditIssueCode, LibraryAuditReport } from '../../utils/libraryAudit';
import {
  applyBatchEnrichResults,
  BatchEnrichResultItem,
  buildBatchEnrichRequestItems,
  cleanStaleBlobUrlsFromLibrary,
} from '../../utils/libraryMergeCleanup';

interface LibraryMetadataAuditViewProps {
  mediaLibrary: MediaMetadata[];
  auditReport: LibraryAuditReport;
  onOpenDetails?: (media: MediaMetadata) => void;
  onOpenInNfoStudio?: (media: MediaMetadata) => void;
  onRemoveItem: (id: string) => void;
  onUpsertMediaItems?: (items: MediaMetadata[]) => void;
  showToast?: (msg: string) => void;
}

const ISSUE_LABELS: Record<LibraryAuditIssueCode, string> = {
  missing_poster: 'Missing Poster',
  missing_fanart: 'Missing Fanart',
  missing_overview: 'Short/Missing Synopsis',
  missing_genres: 'No Genres',
  missing_path: 'No File Path',
  stale_blob_url: 'Stale Blob URL',
};

export const LibraryMetadataAuditView: React.FC<LibraryMetadataAuditViewProps> = ({
  mediaLibrary,
  auditReport,
  onOpenDetails,
  onOpenInNfoStudio,
  onRemoveItem,
  onUpsertMediaItems,
  showToast,
}) => {
  const [issueFilter, setIssueFilter] = useState<'all' | LibraryAuditIssueCode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isEnriching, setIsEnriching] = useState(false);
  const [enrichingItemId, setEnrichingItemId] = useState<string | null>(null);
  const [isCleaningBlobs, setIsCleaningBlobs] = useState(false);
  const [actionSummary, setActionSummary] = useState<string | null>(null);

  const enrichableRequests = useMemo(
    () => buildBatchEnrichRequestItems(mediaLibrary),
    [mediaLibrary]
  );

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditReport.flaggedItems.filter((entry) => {
      if (issueFilter !== 'all' && !entry.issues.includes(issueFilter)) return false;
      if (!q) return true;
      return (
        entry.media.title.toLowerCase().includes(q) ||
        (entry.media.folderPath || entry.media.path || '').toLowerCase().includes(q)
      );
    });
  }, [auditReport.flaggedItems, issueFilter, searchQuery]);

  const runEnrichForTargets = async (targets: MediaMetadata[], singleId?: string) => {
    const requestItems = buildBatchEnrichRequestItems(targets);
    if (requestItems.length === 0) {
      const msg = 'All selected items already have posters, synopses, and genres.';
      setActionSummary(msg);
      showToast?.(msg);
      return;
    }

    if (singleId) {
      setEnrichingItemId(singleId);
    } else {
      setIsEnriching(true);
    }
    setActionSummary(null);

    try {
      const allResults: BatchEnrichResultItem[] = [];
      const chunkSize = 15;
      for (let i = 0; i < requestItems.length; i += chunkSize) {
        const chunk = requestItems.slice(i, i + chunkSize);
        const res = await fetch('/api/metadata/batch-enrich', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: chunk }),
        });
        const data = (await res.json().catch(() => null)) as {
          success?: boolean;
          results?: BatchEnrichResultItem[];
          error?: string;
        } | null;
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || `Metadata enrichment failed (HTTP ${res.status})`);
        }
        if (Array.isArray(data.results)) {
          allResults.push(...data.results);
        }
      }

      const { updatedItems, enrichedCount } = applyBatchEnrichResults(mediaLibrary, allResults);
      if (updatedItems.length > 0 && onUpsertMediaItems) {
        onUpsertMediaItems(updatedItems);
      }

      const msg =
        enrichedCount > 0
          ? `Enriched metadata for ${enrichedCount} library item${enrichedCount === 1 ? '' : 's'}.`
          : 'No additional external artwork or plot matches were found for the remaining items.';
      setActionSummary(msg);
      showToast?.(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch enrichment failed';
      setActionSummary(msg);
      showToast?.(msg);
    } finally {
      setIsEnriching(false);
      setEnrichingItemId(null);
    }
  };

  const handleCleanupStaleBlobs = async () => {
    setIsCleaningBlobs(true);
    setActionSummary(null);
    try {
      const { updatedItems, totalStripped } = cleanStaleBlobUrlsFromLibrary(mediaLibrary);
      if (updatedItems.length > 0 && onUpsertMediaItems) {
        onUpsertMediaItems(updatedItems);
      }
      const msg =
        totalStripped > 0
          ? `Cleaned ${totalStripped} stale blob URL(s) across ${updatedItems.length} item(s).`
          : 'No stale blob URLs remain in the library.';
      setActionSummary(msg);
      showToast?.(msg);
    } finally {
      setIsCleaningBlobs(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Audit Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Library Completeness</div>
          <div className="text-2xl font-bold text-white mt-1">
            {auditReport.completenessPercent}%
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {auditReport.healthyCount} of {auditReport.totalItems} fully healthy
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <ImageOff className="w-3.5 h-3.5 text-amber-400" />
            <span>Missing Artwork</span>
          </div>
          <div className="text-2xl font-bold text-amber-300 mt-1">
            {auditReport.missingPosterCount}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {auditReport.missingFanartCount} missing fanart
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-indigo-400" />
            <span>Metadata Gaps</span>
          </div>
          <div className="text-2xl font-bold text-indigo-300 mt-1">
            {auditReport.missingOverviewCount}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {auditReport.missingGenresCount} without genres
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Link2Off className="w-3.5 h-3.5 text-rose-400" />
            <span>Broken / Unlinked Paths</span>
          </div>
          <div className="text-2xl font-bold text-rose-300 mt-1">
            {auditReport.staleBlobCount + auditReport.missingPathCount}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {auditReport.staleBlobCount} stale blob · {auditReport.missingPathCount} no path
          </div>
        </div>
      </div>

      {/* Remediation Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-300">
          {actionSummary ? (
            <span className="text-emerald-300 font-medium">{actionSummary}</span>
          ) : (
            <span>
              Repair incomplete metadata or strip expired <code className="font-mono text-rose-300">blob:</code> links directly into SQLite.
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            id="audit-btn-batch-enrich"
            disabled={isEnriching || enrichableRequests.length === 0 || !onUpsertMediaItems}
            onClick={() => void runEnrichForTargets(mediaLibrary)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer tabular-nums transition-colors"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isEnriching ? 'animate-spin' : ''}`} />
            <span>
              {isEnriching
                ? 'Enriching Metadata...'
                : `Batch Enrich Missing (${enrichableRequests.length})`}
            </span>
          </button>

          <button
            type="button"
            id="audit-btn-clean-blobs"
            disabled={isCleaningBlobs || auditReport.staleBlobCount === 0 || !onUpsertMediaItems}
            onClick={() => void handleCleanupStaleBlobs()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600/90 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer tabular-nums transition-colors"
          >
            <Wand2 className={`w-3.5 h-3.5 ${isCleaningBlobs ? 'animate-pulse' : ''}`} />
            <span>Clean Stale Blobs ({auditReport.staleBlobCount})</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'all', label: `All Issues (${auditReport.flaggedItems.length})` },
              { id: 'missing_poster', label: `Poster (${auditReport.missingPosterCount})` },
              { id: 'missing_overview', label: `Synopsis (${auditReport.missingOverviewCount})` },
              { id: 'missing_genres', label: `Genres (${auditReport.missingGenresCount})` },
              { id: 'missing_path', label: `No Path (${auditReport.missingPathCount})` },
              { id: 'stale_blob_url', label: `Stale Blob (${auditReport.staleBlobCount})` },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setIssueFilter(chip.id)}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                issueFilter === chip.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter flagged titles or paths..."
            className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Results */}
      {visibleEntries.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
          <h3 className="text-base font-semibold text-white">No Flagged Items Match This Filter</h3>
          <p className="text-xs text-slate-400">
            All matching library entries have complete posters, synopses, genres, and valid media paths.
          </p>
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800/80 overflow-hidden">
          {visibleEntries.map(({ media, issues, completenessScore }) => {
            const canEnrichRow =
              issues.includes('missing_poster') ||
              issues.includes('missing_overview') ||
              issues.includes('missing_genres');
            const isRowEnriching = enrichingItemId === media.id;

            return (
              <div
                key={media.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/30 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-semibold text-white truncate">{media.title}</span>
                    {media.year ? (
                      <span className="text-xs font-mono tabular-nums text-slate-400">{media.year}</span>
                    ) : null}
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {completenessScore}% complete
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {issues.map((code) => (
                      <span
                        key={code}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                          code === 'stale_blob_url' || code === 'missing_path'
                            ? 'bg-rose-950/60 text-rose-300 border-rose-500/30'
                            : 'bg-amber-950/50 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {ISSUE_LABELS[code]}
                      </span>
                    ))}
                  </div>
                  {(media.folderPath || media.path || media.matchedFilename) && (
                    <p className="text-[11px] font-mono text-slate-500 truncate">
                      {media.path || media.folderPath || media.matchedFilename}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {canEnrichRow && onUpsertMediaItems && (
                    <button
                      type="button"
                      disabled={isEnriching || isRowEnriching}
                      onClick={() => void runEnrichForTargets([media], media.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      title="Fetch missing artwork & synopsis"
                    >
                      <Sparkles className={`w-3.5 h-3.5 ${isRowEnriching ? 'animate-spin' : ''}`} />
                      <span>{isRowEnriching ? 'Enriching...' : 'Enrich'}</span>
                    </button>
                  )}
                  {onOpenDetails && (
                    <button
                      type="button"
                      onClick={() => onOpenDetails(media)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Details</span>
                    </button>
                  )}
                  {onOpenInNfoStudio && (
                    <button
                      type="button"
                      onClick={() => onOpenInNfoStudio(media)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>NFO Studio</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveItem(media.id)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/70 text-slate-400 hover:text-rose-200 cursor-pointer"
                    title="Remove item from library"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
