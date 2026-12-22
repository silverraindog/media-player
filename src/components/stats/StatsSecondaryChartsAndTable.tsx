import React from 'react';
import { Calendar, Database, HardDrive, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GenreDistributionItem, LibraryDistributionStatsResponse, MediaType } from '../../types';

export interface TopGenreChartDatum {
  genre: string;
  storage: number;
  count: number;
  percent: number;
  avgRating: number;
  movieCount: number;
  seriesCount: number;
  albumCount: number;
}

export interface HeaviestMediaDatum {
  id: string;
  title: string;
  fullTitle: string;
  totalGB: number;
  mediaType: MediaType;
  year?: number;
  rating?: number;
}

interface StatsSecondaryChartsAndTableProps {
  isLoading: boolean;
  statsData: LibraryDistributionStatsResponse | null;
  topGenresChartData: TopGenreChartDatum[];
  heaviestItems: HeaviestMediaDatum[];
  processedGenres: GenreDistributionItem[];
  storageUnit: 'GB' | 'MB';
  renderGenreTooltip: (props: { active?: boolean; payload?: Array<{ payload: TopGenreChartDatum }>; label?: string }) => React.ReactNode;
}

export const StatsSecondaryChartsAndTable: React.FC<StatsSecondaryChartsAndTableProps> = ({
  isLoading,
  statsData,
  topGenresChartData,
  heaviestItems,
  processedGenres,
  storageUnit,
  renderGenreTooltip,
}) => (
  <>
    {/* Secondary Row: Composed Chart (GB vs Count Correlation) & Decade Distribution Area Chart */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              Storage Density: GB vs Title Count Correlation
            </h3>
            <p className="text-xs text-slate-400">
              Comparing storage impact (Bars) vs quantity of titles (Line) across genres.
            </p>
          </div>
        </div>

        <div className="h-64 w-full">
          {isLoading ? (
            <div className="h-full flex items-center justify-center text-slate-500 text-xs">Loading…</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={topGenresChartData.slice(0, 8)} margin={{ top: 10, right: 10, left: -10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.4} />
                <XAxis dataKey="genre" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis yAxisId="left" stroke="#6366f1" fontSize={11} tickLine={false} unit=" GB" />
                <YAxis yAxisId="right" orientation="right" stroke="#10b981" fontSize={11} tickLine={false} />
                <Tooltip content={renderGenreTooltip as any} />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Bar yAxisId="left" dataKey="storage" name="Storage (GB)" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="count"
                  name="Title Count"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Release Decade Distribution Area Chart */}
      <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-cyan-400" />
              Vault Timeline: Storage by Release Decade
            </h3>
            <p className="text-xs text-slate-400">Media release distribution chronologically across decades.</p>
          </div>
        </div>

        <div className="h-64 w-full">
          {isLoading || !statsData ? (
            <div className="h-full flex items-center justify-center text-slate-500 text-xs">Loading…</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={statsData.decadeDistribution || []} margin={{ top: 10, right: 10, left: -10, bottom: 20 }}>
                <defs>
                  <linearGradient id="decadeGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.4} />
                <XAxis dataKey="decade" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} unit=" GB" />
                <Tooltip
                  formatter={(val: unknown) => [`${val} GB`, 'Storage']}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="totalGB"
                  name="Storage (GB)"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#decadeGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>

    {/* Storage Usage Horizontal Bar Chart */}
    <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-6 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-800">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-rose-400" />
            Largest Storage Consumers in SQLite Vault (Top Titles)
          </h3>
          <p className="text-xs text-slate-400">
            Shows largest single media entries (4K HDR UHD series box-sets and high-bitrate films).
          </p>
        </div>
        <span className="text-xs text-slate-500 font-mono">Sorted by Total GB Descending</span>
      </div>

      <div className="h-64 w-full">
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-xs">Loading…</div>
        ) : heaviestItems.length === 0 ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-xs">No media items found.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={heaviestItems} layout="vertical" margin={{ top: 5, right: 30, left: 100, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} horizontal={false} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} unit=" GB" />
              <YAxis dataKey="title" type="category" stroke="#cbd5e1" fontSize={11} tickLine={false} width={110} />
              <Tooltip
                formatter={(val: unknown, _name: unknown, item: { payload?: HeaviestMediaDatum }) => [
                  `${val} GB (${item?.payload?.mediaType?.toUpperCase() || 'MEDIA'} • ${item?.payload?.year || 'N/A'})`,
                  'Storage Size',
                ]}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="totalGB" fill="#f43f5e" radius={[0, 6, 6, 0]} barSize={18}>
                {heaviestItems.map((entry, index) => {
                  const color =
                    entry.mediaType === 'series' ? '#a855f7' : entry.mediaType === 'album' ? '#06b6d4' : '#6366f1';
                  return <Cell key={`item-cell-${index}`} fill={color} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>

    {/* Comprehensive Genre Breakdown Data Table */}
    <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-6 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-indigo-400" />
            Detailed Media Distribution by Genre
          </h3>
          <p className="text-xs text-slate-400">
            Exhaustive breakdown of counts, formats, storage volume, and rating benchmarks stored in SQLite.
          </p>
        </div>

        <span className="text-xs font-mono text-slate-400 bg-slate-950 px-3 py-1 rounded-lg border border-slate-800">
          {processedGenres.length} Genres Indexed
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-300">
          <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
            <tr>
              <th className="py-3 px-4">Genre</th>
              <th className="py-3 px-4">Total Titles</th>
              <th className="py-3 px-4">Movies</th>
              <th className="py-3 px-4">TV Series</th>
              <th className="py-3 px-4">Music Albums</th>
              <th className="py-3 px-4 text-right">Vault Storage</th>
              <th className="py-3 px-4 text-center">Share of Vault</th>
              <th className="py-3 px-4 text-right">Avg Rating</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-sans">
            {processedGenres.map((item) => (
              <tr key={item.genre} className="hover:bg-slate-800/40 transition-colors">
                <td className="py-3 px-4 font-semibold text-slate-100 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                  <span>{item.genre}</span>
                </td>
                <td className="py-3 px-4 font-medium text-slate-200">{item.totalCount}</td>
                <td className="py-3 px-4 text-slate-400">{item.movieCount > 0 ? `${item.movieCount} films` : '—'}</td>
                <td className="py-3 px-4 text-slate-400">{item.seriesCount > 0 ? `${item.seriesCount} shows` : '—'}</td>
                <td className="py-3 px-4 text-slate-400">{item.albumCount > 0 ? `${item.albumCount} albums` : '—'}</td>
                <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                  {storageUnit === 'GB' ? `${item.totalGB} GB` : `${(item.totalGB * 1024).toFixed(0)} MB`}
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2 justify-center">
                    <div className="w-20 bg-slate-800 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-indigo-500 h-full rounded-full"
                        style={{ width: `${Math.min(100, item.percentOfStorage * 2.5)}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 w-10 text-right">
                      {item.percentOfStorage}%
                    </span>
                  </div>
                </td>
                <td className="py-3 px-4 text-right">
                  {item.avgRating > 0 ? (
                    <span className="text-amber-400 font-semibold font-mono">★ {item.avgRating}</span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </>
);
