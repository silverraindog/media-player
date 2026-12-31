import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  LibraryDistributionStatsResponse,
  MediaType,
  MediaMetadata,
  SambaShareNode,
} from '../types';
import { BatchMetadataEnricher } from './BatchMetadataEnricher';
import { SambaStorageSummaryDashboard } from './SambaStorageSummaryDashboard';
import { D3MediaSpacePieChart, MediaSpaceTypeItem } from './D3MediaSpacePieChart';
import { StatsHeaderAndKpis, type GenreSortOption } from './stats/StatsHeaderAndKpis';
import { StatsSecondaryChartsAndTable, TopGenreChartDatum } from './stats/StatsSecondaryChartsAndTable';
import { StatsCodecHdrPanel } from './stats/StatsCodecHdrPanel';
import { StatsPrintableReportModal } from './stats/StatsPrintableReportModal';
import { buildLibraryStatsCsv, buildLibraryStatsReportJson } from '../utils/libraryStatsExport';

interface LibraryStatsTabProps {
  onNavigateToVault: () => void;
  onOpenDetails?: (media: MediaMetadata) => void;
  mediaLibrary: MediaMetadata[];
  onUpdateMedia: (updatedItems: MediaMetadata[]) => void;
  showToast: (msg: string) => void;
  sambaTree?: SambaShareNode[];
}

export const LibraryStatsTab: React.FC<LibraryStatsTabProps> = React.memo(({
  onNavigateToVault,
  onOpenDetails,
  mediaLibrary,
  onUpdateMedia,
  showToast,
  sambaTree,
}) => {
  const [statsData, setStatsData] = useState<LibraryDistributionStatsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [genreSort, setGenreSort] = useState<GenreSortOption>('storage-desc');
  const [selectedMediaType, setSelectedMediaType] = useState<'all' | MediaType>('all');
  const [storageUnit, setStorageUnit] = useState<'GB' | 'MB'>('GB');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [showPrintableReport, setShowPrintableReport] = useState<boolean>(false);

  const fetchStats = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/db/stats/distribution');
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      const data: LibraryDistributionStatsResponse = await res.json();
      setStatsData(data);
      setError(null);
    } catch (err: unknown) {
      console.error('Failed to load library distribution stats:', err);
      setError(err instanceof Error ? err.message : 'Failed to load SQLite vault distribution statistics');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  // Filter and sort genres for display
  const processedGenres = useMemo(() => {
    if (!statsData || !statsData.genreDistribution) return [];

    let list = (statsData.genreDistribution || []).map((item) => {
      // If filtering by media type, adjust values
      if (selectedMediaType === 'movie') {
        const estBytes = item.movieCount > 0 ? (item.totalBytes * item.movieCount) / item.totalCount : 0;
        return {
          ...item,
          totalCount: item.movieCount,
          totalGB: Number((estBytes / (1024 * 1024 * 1024)).toFixed(2)),
          totalBytes: estBytes,
        };
      }
      if (selectedMediaType === 'series') {
        const estBytes = item.seriesCount > 0 ? (item.totalBytes * item.seriesCount) / item.totalCount : 0;
        return {
          ...item,
          totalCount: item.seriesCount,
          totalGB: Number((estBytes / (1024 * 1024 * 1024)).toFixed(2)),
          totalBytes: estBytes,
        };
      }
      if (selectedMediaType === 'album') {
        const estBytes = item.albumCount > 0 ? (item.totalBytes * item.albumCount) / item.totalCount : 0;
        return {
          ...item,
          totalCount: item.albumCount,
          totalGB: Number((estBytes / (1024 * 1024 * 1024)).toFixed(2)),
          totalBytes: estBytes,
        };
      }
      return item;
    });

    if (selectedMediaType !== 'all') {
      list = list.filter((g) => g.totalCount > 0);
    }

    switch (genreSort) {
      case 'storage-desc':
        return [...list].sort((a, b) => b.totalGB - a.totalGB);
      case 'count-desc':
        return [...list].sort((a, b) => b.totalCount - a.totalCount);
      case 'rating-desc':
        return [...list].sort((a, b) => b.avgRating - a.avgRating);
      case 'name-asc':
        return [...list].sort((a, b) => a.genre.localeCompare(b.genre));
      default:
        return list;
    }
  }, [statsData, genreSort, selectedMediaType]);

  // Top 8 genres for main chart to keep visual clean & readable
  const topGenresChartData = useMemo(() => {
    return processedGenres.slice(0, 10).map((g) => ({
      genre: g.genre,
      storage: storageUnit === 'GB' ? g.totalGB : Number((g.totalGB * 1024).toFixed(0)),
      count: g.totalCount,
      percent: g.percentOfStorage,
      avgRating: g.avgRating,
      movieCount: g.movieCount,
      seriesCount: g.seriesCount,
      albumCount: g.albumCount,
    }));
  }, [processedGenres, storageUnit]);

  // Media library space breakdown data for D3 Pie Chart
  const d3MediaSpaceData = useMemo<MediaSpaceTypeItem[]>(() => {
    if (statsData?.mediaTypeDistribution && statsData.mediaTypeDistribution.length > 0) {
      return statsData.mediaTypeDistribution.map((item) => ({
        name: item.name,
        typeKey: item.typeKey,
        count: item.count,
        totalGB: item.totalGB,
        color: item.color,
      }));
    }
    // Dynamic fallback calculated from mediaLibrary when statsData is pending
    if (mediaLibrary && mediaLibrary.length > 0) {
      let movieCount = 0;
      let seriesCount = 0;
      let albumCount = 0;
      for (const m of mediaLibrary) {
        if (m.type === 'movie') movieCount++;
        else if (m.type === 'series') seriesCount++;
        else if (m.type === 'album') albumCount++;
      }
      return [
        { name: 'Movies', typeKey: 'movie', count: movieCount, totalGB: Number((movieCount * 14.5).toFixed(1)), color: '#6366f1' },
        { name: 'TV Series', typeKey: 'series', count: seriesCount, totalGB: Number((seriesCount * 26.0).toFixed(1)), color: '#a855f7' },
        { name: 'Music Albums', typeKey: 'album', count: albumCount, totalGB: Number((albumCount * 0.45).toFixed(1)), color: '#06b6d4' },
      ].filter((x) => x.count > 0);
    }
    return [];
  }, [statsData, mediaLibrary]);

  // Metadata health breakdown for pie chart
  const healthPieData = useMemo(() => {
    if (!statsData?.health) return [];
    return [
      { 
        name: 'Fully Enriched', 
        value: statsData.health.fullyEnriched, 
        color: '#10b981', 
        percent: statsData.health.fullyEnrichedPercent,
        description: 'Synopsis + Poster + Fanart'
      },
      { 
        name: 'Partially Enriched', 
        value: statsData.health.partiallyEnriched, 
        color: '#f59e0b', 
        percent: statsData.health.partiallyEnrichedPercent,
        description: 'Synopsis + Poster'
      },
      { 
        name: 'Needs Attention', 
        value: statsData.health.poorMetadata, 
        color: '#ef4444', 
        percent: statsData.health.poorMetadataPercent,
        description: 'Missing Artwork or Synopsis'
      },
    ];
  }, [statsData]);

  // Top heaviest media items
  const heaviestItems = useMemo(() => {
    if (!statsData || !statsData.largestItems) return [];
    let items = statsData.largestItems || [];
    if (selectedMediaType !== 'all') {
      items = items.filter((i) => i.mediaType === selectedMediaType);
    }
    return items.slice(0, 7).map((item) => ({
      id: item.id,
      title: (item.mediaType === 'series' ? 'Series / ' : item.mediaType === 'movie' ? 'Movies / ' : 'Albums / ') + (item.title.length > 20 ? item.title.substring(0, 19) + '…' : item.title),
      fullTitle: item.title,
      totalGB: item.totalGB,
      mediaType: item.mediaType,
      year: item.year,
      rating: item.rating,
    }));
  }, [statsData, selectedMediaType]);

  const exportSummaryJson = () => {
    if (!statsData) return;
    const report = buildLibraryStatsReportJson(statsData, mediaLibrary);
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `samba-vault-library-stats-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported library stats report as JSON');
  };

  const exportSummaryCsv = () => {
    if (!statsData) return;
    const csv = buildLibraryStatsCsv(statsData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `samba-vault-library-stats-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported library stats as CSV');
  };

  // Custom tooltips for Recharts
  const CustomGenreTooltip = ({
    active,
    payload,
    label,
  }: {
    active?: boolean;
    payload?: Array<{ payload: TopGenreChartDatum }>;
    label?: string | number;
  }) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-slate-900/95 border border-slate-700 p-3 rounded-xl shadow-2xl text-xs backdrop-blur-md z-50 min-w-[200px]">
          <div className="font-semibold text-slate-100 text-sm border-b border-slate-800 pb-1.5 mb-2 flex items-center justify-between">
            <span>{label}</span>
            <span className="text-indigo-400 font-mono text-[11px]">{data.percent}% of vault</span>
          </div>
          <div className="space-y-1 text-slate-300">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Total Storage:</span>
              <span className="font-bold text-emerald-400 font-mono">
                {data.storage} {storageUnit}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Total Titles:</span>
              <span className="font-semibold text-slate-200">{data.count} items</span>
            </div>
            <div className="flex justify-between items-center pt-1 border-t border-slate-800/80 text-[11px]">
              <span className="text-slate-400">Composition:</span>
              <span className="text-slate-300">
                {data.movieCount} Movies • {data.seriesCount} Series • {data.albumCount} Music
              </span>
            </div>
            {Number(data.avgRating) > 0 && (
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-slate-400">Avg Rating:</span>
                <span className="text-amber-400 font-semibold flex items-center gap-1">
                  ★ {data.avgRating}/10
                </span>
              </div>
            )}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div id="library-stats-container" className="space-y-6 pb-12">
      {/* Samba Tree Hierarchy Storage Summary Dashboard */}
      {sambaTree && sambaTree.length > 0 && (
        <SambaStorageSummaryDashboard
          sambaTree={sambaTree}
          onOpenDetails={onOpenDetails}
          defaultExpanded={true}
        />
      )}

      <StatsHeaderAndKpis
        statsData={statsData}
        error={error}
        storageUnit={storageUnit}
        isRefreshing={isRefreshing}
        selectedMediaType={selectedMediaType}
        genreSort={genreSort}
        onChangeStorageUnit={setStorageUnit}
        onRefreshStats={fetchStats}
        onExportJson={exportSummaryJson}
        onExportCsv={exportSummaryCsv}
        onOpenPrintableSummary={() => setShowPrintableReport(true)}
        onNavigateToVault={onNavigateToVault}
        onChangeMediaType={setSelectedMediaType}
        onChangeGenreSort={setGenreSort}
        onDismissError={() => setError(null)}
      />
      {/* Batch Repair & Metadata Health Section */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        <div className="lg:col-span-3">
          <BatchMetadataEnricher 
            mediaLibrary={mediaLibrary} 
            onUpdateMedia={onUpdateMedia} 
            showToast={showToast} 
          />
        </div>

        {/* METADATA HEALTH AUDIT MINI CHART */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h3 className="font-bold text-white text-sm">Metadata Health Audit</h3>
          </div>

          <div className="h-40 w-full relative flex items-center justify-center">
            {isLoading ? (
              <div className="text-slate-500 text-[10px]">Analyzing library health...</div>
            ) : healthPieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip 
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-slate-950 border border-slate-800 p-2 rounded shadow text-[10px]">
                            <div className="font-bold text-white">{data.name}</div>
                            <div className="text-slate-400">{data.value} items ({data.percent}%)</div>
                            <div className="text-slate-500 italic mt-0.5">{data.description}</div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Pie
                    data={healthPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={30}
                    outerRadius={45}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {healthPieData.map((entry, index) => (
                      <Cell key={`health-pie-cell-${index}`} fill={entry.color} stroke="#0f172a" strokeWidth={1} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-slate-500 text-[10px]">No health data</div>
            )}
            
            {statsData?.health && (
              <div className="absolute flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10px] text-slate-500 uppercase">Health</span>
                <span className={`text-sm font-bold font-mono ${statsData.health.fullyEnrichedPercent > 70 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {statsData.health.fullyEnrichedPercent}%
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {healthPieData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-slate-300">{item.name}</span>
                </div>
                <span className="font-mono text-slate-400">{item.percent}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Primary Visualizations: Recharts Bar Chart (GB per Genre) & Donut Chart (Movies vs Series vs Music) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Chart: Total GB per Genre */}
        <div className="lg:col-span-2 bg-slate-900/90 border border-slate-800/90 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-indigo-400" />
                  Media Distribution: Total Storage ({storageUnit}) per Genre
                </h3>
                <p className="text-xs text-slate-400">
                  Calculated storage consumption of media indexed in your SQLite vault, aggregated by genre tag.
                </p>
              </div>

              <div className="text-xs text-slate-400 font-mono">
                Top {topGenresChartData.length} Genres Shown
              </div>
            </div>

            {/* Recharts Bar Chart */}
            <div className="h-80 w-full pt-2">
              {isLoading ? (
                <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mr-2 text-indigo-500" />
                  Computing Recharts distribution matrix…
                </div>
              ) : topGenresChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                  No media genre data available. Add or scan titles into SQLite vault.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topGenresChartData}
                    margin={{ top: 10, right: 15, left: -10, bottom: 25 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.4} vertical={false} />
                    <XAxis
                      dataKey="genre"
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      interval={0}
                      angle={-25}
                      textAnchor="end"
                      height={45}
                    />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      unit={` ${storageUnit}`}
                    />
                    <Tooltip content={<CustomGenreTooltip />} />
                    <Bar
                      dataKey="storage"
                      name={`Storage (${storageUnit})`}
                      fill="#6366f1"
                      radius={[6, 6, 0, 0]}
                    >
                      {topGenresChartData.map((_entry, index) => {
                        // Alternate subtle gradient colors
                        const colors = ['#6366f1', '#8b5cf6', '#a855f7', '#ec4899', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b'];
                        return <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />
              <span>Multi-genre items are counted under each associated category</span>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              Source: SQLite `media_items` table
            </span>
          </div>
        </div>

        {/* Secondary Chart: Interactive D3 Media Space Usage Breakdown Pie Chart */}
        <D3MediaSpacePieChart
          data={d3MediaSpaceData}
          totalSizeGB={statsData?.summary.totalSizeGB}
          totalItemsCount={statsData?.summary.totalMediaItems}
          selectedType={selectedMediaType}
          onSelectType={(typeKey) => {
            setSelectedMediaType(typeKey as 'all' | MediaType);
            showToast(
              typeKey === 'all'
                ? 'Showing all media formats'
                : `Filtered library stats to ${typeKey === 'movie' ? 'Movies' : typeKey === 'series' ? 'TV Series' : 'Music Albums'}`
            );
          }}
        />
      </div>

      <StatsCodecHdrPanel mediaLibrary={mediaLibrary} />

      <StatsSecondaryChartsAndTable
        isLoading={isLoading}
        statsData={statsData}
        topGenresChartData={topGenresChartData}
        heaviestItems={heaviestItems}
        processedGenres={processedGenres}
        storageUnit={storageUnit}
        renderGenreTooltip={(props) => <CustomGenreTooltip {...props} />}
      />

      <StatsPrintableReportModal
        isOpen={showPrintableReport}
        statsData={statsData}
        mediaLibrary={mediaLibrary}
        onClose={() => setShowPrintableReport(false)}
      />
    </div>
  );
});
