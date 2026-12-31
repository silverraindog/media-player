import React from 'react';
import { Printer, X } from 'lucide-react';
import type { LibraryDistributionStatsResponse, MediaMetadata } from '../../types';
import { extractCodecAndHdrDistribution } from '../../utils/libraryStatsExport';

interface StatsPrintableReportModalProps {
  isOpen: boolean;
  statsData: LibraryDistributionStatsResponse | null;
  mediaLibrary: MediaMetadata[];
  onClose: () => void;
}

export const StatsPrintableReportModal: React.FC<StatsPrintableReportModalProps> = ({
  isOpen,
  statsData,
  mediaLibrary,
  onClose,
}) => {
  if (!isOpen || !statsData) return null;
  const { resolutions, codecs } = extractCodecAndHdrDistribution(mediaLibrary);
  const generatedDate = new Date().toLocaleString();

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0 print:static">
      <div className="bg-white text-slate-900 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 print:shadow-none print:border-0 print:max-h-none print:rounded-none">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 print:hidden">
          <h2 className="text-base font-bold text-slate-900">Printable Library Summary Report</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              aria-label="Close printable report"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6 text-slate-800">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">SambaVault Library Report</h1>
              <p className="text-xs text-slate-500 mt-0.5">Generated {generatedDate}</p>
            </div>
            <div className="text-right font-mono text-xs text-slate-600">
              <div>{statsData.summary.totalMediaItems} total titles</div>
              <div>{statsData.summary.totalSizeGB} GB total storage</div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Movies</div>
              <div className="text-xl font-bold font-mono text-slate-900">{statsData.summary.movieCount}</div>
              <div className="text-[11px] text-slate-500">{statsData.summary.movieSizeGB} GB</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">TV Series</div>
              <div className="text-xl font-bold font-mono text-slate-900">{statsData.summary.seriesCount}</div>
              <div className="text-[11px] text-slate-500">{statsData.summary.seriesSizeGB} GB</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Music Albums</div>
              <div className="text-xl font-bold font-mono text-slate-900">{statsData.summary.albumCount}</div>
              <div className="text-[11px] text-slate-500">{statsData.summary.uniqueGenresCount} genres</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Avg Rating</div>
              <div className="text-xl font-bold font-mono text-slate-900">{statsData.summary.avgRating}/10</div>
              <div className="text-[11px] text-slate-500">
                {statsData.health?.fullyEnrichedPercent ?? 0}% complete
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg p-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Resolution &amp; HDR Breakdown
              </h3>
              <table className="w-full text-xs">
                <tbody>
                  {resolutions.map((r) => (
                    <tr key={r.name} className="border-t border-slate-100 first:border-t-0">
                      <td className="py-1 text-slate-700">{r.name}</td>
                      <td className="py-1 text-right font-mono font-semibold">{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Codec &amp; Audio Breakdown
              </h3>
              <table className="w-full text-xs">
                <tbody>
                  {codecs.map((c) => (
                    <tr key={c.name} className="border-t border-slate-100 first:border-t-0">
                      <td className="py-1 text-slate-700">{c.name}</td>
                      <td className="py-1 text-right font-mono font-semibold">{c.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Top Genres by Storage
            </h3>
            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="text-left py-1.5 px-2.5">Genre</th>
                  <th className="text-right py-1.5 px-2.5">Titles</th>
                  <th className="text-right py-1.5 px-2.5">Storage</th>
                  <th className="text-right py-1.5 px-2.5">Share</th>
                  <th className="text-right py-1.5 px-2.5">Avg Rating</th>
                </tr>
              </thead>
              <tbody>
                {(statsData.genreDistribution || []).slice(0, 12).map((g) => (
                  <tr key={g.genre} className="border-t border-slate-200">
                    <td className="py-1.5 px-2.5 font-medium">{g.genre}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono">{g.totalCount}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono">{g.totalGB} GB</td>
                    <td className="py-1.5 px-2.5 text-right font-mono">{g.percentOfStorage}%</td>
                    <td className="py-1.5 px-2.5 text-right font-mono">{g.avgRating || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
