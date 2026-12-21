import React, { useState, useEffect } from 'react';
import { 
  Sparkles, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  Zap, 
  Image as ImageIcon, 
  FileText,
  Loader2,
  PlayCircle
} from 'lucide-react';
import { MediaMetadata } from '../types';

interface BatchMetadataEnricherProps {
  mediaLibrary: MediaMetadata[];
  onUpdateMedia: (updatedItems: MediaMetadata[]) => void;
  showToast: (msg: string) => void;
}

export const BatchMetadataEnricher: React.FC<BatchMetadataEnricherProps> = ({
  mediaLibrary,
  onUpdateMedia,
  showToast
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<string>('');
  const [results, setResults] = useState<{ enriched: number; failed: number }>({ enriched: 0, failed: 0 });
  const [enrichError, setEnrichError] = useState<string | null>(null);
  const [repairMode, setRepairMode] = useState<'standard' | 'high-res'>('standard');

  const missingMetadataItems = mediaLibrary.filter(item => {
    const hasMissingPoster = !item.posterUrl || item.posterUrl.includes('unsplash.com') || item.posterUrl.includes('images.unsplash.com');
    const hasMissingSynopsis = !item.overview || item.overview.length < 50;
    return hasMissingPoster || hasMissingSynopsis;
  });

  const lowResItems = mediaLibrary.filter(item => {
    return !item.posterUrl || item.posterUrl.includes('unsplash.com') || item.posterUrl.includes('images.unsplash.com');
  });

  const activeItemsToProcess = repairMode === 'high-res' ? lowResItems : missingMetadataItems;

  const runBatchEnrich = async () => {
    if (activeItemsToProcess.length === 0) {
      showToast(repairMode === 'high-res' ? "No low-resolution posters detected!" : "Library is already fully enriched!");
      return;
    }

    setIsProcessing(true);
    setProgress(0);
    setEnrichError(null);
    setResults({ enriched: 0, failed: 0 });
    setStatus(`Preparing to ${repairMode === 'high-res' ? 'recover high-res posters' : 'enrich'} ${activeItemsToProcess.length} items...`);

    const itemsToProcess = activeItemsToProcess.map(item => ({
      id: item.id,
      title: item.title,
      type: item.type,
      year: item.year,
      hasPoster: !( !item.posterUrl || item.posterUrl.includes('unsplash.com') || item.posterUrl.includes('images.unsplash.com') ),
      hasSynopsis: !!(item.overview && item.overview.length > 50),
      forcePosterRepair: repairMode === 'high-res'
    }));

    try {
      const res = await fetch('/api/metadata/batch-enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: itemsToProcess })
      });

      const data = await res.json().catch((parseErr) => {
        console.warn('[BatchMetadataEnricher] Invalid JSON from /api/metadata/batch-enrich:', parseErr);
        return { success: false, error: 'Invalid response from batch enrichment server.' };
      });
      if (!res.ok || !data.success) {
        throw new Error(data?.error || data?.message || 'Batch enrichment server error');
      }

      const serverResults = Array.isArray(data.results) ? data.results : [];
      const updatedMediaLibrary = [...mediaLibrary];
      let enrichedCount = 0;
      let failedCount = 0;

      for (let i = 0; i < serverResults.length; i++) {
        const result = serverResults[i];
        const mediaIndex = updatedMediaLibrary.findIndex(m => m.id === result.id);
        if (mediaIndex === -1) continue;

        let currentMedia = { ...updatedMediaLibrary[mediaIndex] };
        let itemHadError = false;
        setStatus(`Enriching "${currentMedia.title}"...`);

        if (result.overview) currentMedia.overview = result.overview;
        if (result.posterUrl) {
          currentMedia.posterUrl = result.posterUrl;
          currentMedia.fanartUrl = result.posterUrl;
        }
        if (result.rating) currentMedia.rating = result.rating;
        if (result.genres) currentMedia.genres = result.genres;
        if (result.cast) currentMedia.cast = result.cast;

        if (result.triggerAiSynopsis) {
          try {
            const aiRes = await fetch('/api/metadata/generate-synopsis', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ title: currentMedia.title, type: currentMedia.type, year: currentMedia.year })
            });
            const aiData = await aiRes.json();
            if (aiRes.ok && aiData.success && aiData.data?.overview) {
              currentMedia.overview = aiData.data.overview;
            } else {
              itemHadError = true;
            }
          } catch (err) {
            itemHadError = true;
            console.warn('AI Synopsis batch fail:', err);
          }
        }

        const isStillPlaceholder = !currentMedia.posterUrl || currentMedia.posterUrl.includes('unsplash.com') || currentMedia.posterUrl.includes('images.unsplash.com');
        if (result.triggerAiFanart || isStillPlaceholder) {
          try {
            const artRes = await fetch('/api/media/fetch-art', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                title: currentMedia.title,
                type: currentMedia.type,
                year: currentMedia.year
              })
            });
            const artData = await artRes.json();
            if (artRes.ok && artData.success && artData.posterUrl) {
              currentMedia.posterUrl = artData.posterUrl;
              currentMedia.fanartUrl = artData.fanartUrl || artData.posterUrl;
            } else {
              const fanartRes = await fetch('/api/media/generate-fanart', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  title: currentMedia.title,
                  type: currentMedia.type,
                  synopsis: currentMedia.overview,
                  mediaPath: currentMedia.recommendedFolderStructure
                })
              });
              const fanartData = await fanartRes.json();
              const art = fanartData.posterUrl || fanartData.fanartUrl || fanartData.url;
              if (fanartRes.ok && fanartData.success && art) {
                currentMedia.fanartUrl = fanartData.fanartUrl || art;
                currentMedia.posterUrl = fanartData.posterUrl || art;
              } else {
                itemHadError = true;
              }
            }
          } catch (err) {
            itemHadError = true;
            console.warn('AI Fanart batch fail:', err);
          }
        }

        updatedMediaLibrary[mediaIndex] = currentMedia;
        if (itemHadError) failedCount++;
        enrichedCount++;
        setResults({ enriched: enrichedCount, failed: failedCount });
        setProgress(Math.round(((i + 1) / Math.max(1, serverResults.length)) * 100));
      }

      onUpdateMedia(updatedMediaLibrary);
      if (failedCount > 0) {
        setEnrichError(`Completed with ${failedCount} artwork or synopsis warning(s). You can retry to fill remaining items.`);
      }
      showToast(`Batch repair complete! ${enrichedCount} items updated.`);
      setStatus('All selected items processed.');
    } catch (err: any) {
      console.error('Batch repair error:', err);
      const msg = err?.message || 'Batch repair encountered an error.';
      setEnrichError(msg);
      showToast('Batch repair encountered an error.');
      setStatus('Processing halted due to error.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Smart Library Repair Tool</h3>
            <div className="flex items-center gap-2 mt-0.5">
              <button
                onClick={() => setRepairMode('standard')}
                className={`text-[10px] px-2 py-0.5 rounded ${repairMode === 'standard' ? 'bg-indigo-600 text-white font-bold' : 'text-slate-500 hover:text-slate-400'}`}
              >
                Standard Enrich
              </button>
              <button
                onClick={() => setRepairMode('high-res')}
                className={`text-[10px] px-2 py-0.5 rounded flex items-center gap-1 ${repairMode === 'high-res' ? 'bg-amber-600 text-white font-bold shadow-lg shadow-amber-900/40' : 'text-slate-500 hover:text-slate-400'}`}
              >
                <ImageIcon className="w-2.5 h-2.5" />
                Poster Recovery
              </button>
            </div>
          </div>
        </div>
        <button
          onClick={runBatchEnrich}
          disabled={isProcessing || activeItemsToProcess.length === 0}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-lg ${
            isProcessing
              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
              : activeItemsToProcess.length === 0
              ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-600/30 cursor-default'
              : repairMode === 'high-res'
              ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-600/20 active:scale-95'
              : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/20 active:scale-95'
          }`}
        >
          {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlayCircle className="w-3.5 h-3.5" />}
          <span>
            {isProcessing
              ? 'Processing Library...'
              : activeItemsToProcess.length === 0
                ? 'Library Healthy'
                : repairMode === 'high-res'
                  ? `Recover ${activeItemsToProcess.length} Posters`
                  : `Repair ${activeItemsToProcess.length} Items`
            }
          </span>
        </button>
      </div>

      {enrichError && (
        <div
          id="batch-enricher-retry-banner"
          role="alert"
          className="bg-rose-950/80 border border-rose-500/40 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="truncate">{enrichError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void runBatchEnrich();
            }}
            disabled={isProcessing || activeItemsToProcess.length === 0}
            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {missingMetadataItems.length > 0 && !isProcessing && (
        <div className="flex items-center gap-4 text-[10px] bg-slate-950/50 border border-slate-800 p-3 rounded-xl">
          <div className="flex items-center gap-1.5 text-amber-400">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Detected <strong>{missingMetadataItems.length}</strong> items needing metadata attention.</span>
          </div>
          <div className="flex items-center gap-3 text-slate-500 border-l border-slate-800 pl-4">
            <span className="flex items-center gap-1"><FileText className="w-3 h-3" /> Synopsis Fix</span>
            <span className="flex items-center gap-1"><ImageIcon className="w-3 h-3" /> Fanart Gen</span>
          </div>
        </div>
      )}

      {isProcessing && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-300 flex items-center gap-2">
              <Loader2 className="w-3 h-3 animate-spin text-indigo-400" />
              {status}
            </span>
            <span className="font-mono text-emerald-400">{progress}%</span>
          </div>
          <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800 relative">
            <div
              className="bg-gradient-to-r from-indigo-500 to-emerald-500 h-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center gap-4 text-[10px] text-slate-500 font-mono">
            <span>Enriched: <span className="text-emerald-400">{results.enriched}</span></span>
            <span>Errors: <span className="text-rose-400">{results.failed}</span></span>
          </div>
        </div>
      )}

      {!isProcessing && results.enriched > 0 && (
        <div className="flex items-center gap-2 text-[11px] text-emerald-400 bg-emerald-500/5 border border-emerald-500/20 p-2.5 rounded-xl">
          <CheckCircle2 className="w-4 h-4" />
          <span>Last run successfully enriched <strong>{results.enriched}</strong> items with high-fidelity metadata.</span>
        </div>
      )}
    </div>
  );
};
