import React, { useMemo } from 'react';
import { MonitorPlay, Cpu } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { MediaMetadata } from '../../types';
import { extractCodecAndHdrDistribution } from '../../utils/libraryStatsExport';

interface StatsCodecHdrPanelProps {
  mediaLibrary: MediaMetadata[];
}

export const StatsCodecHdrPanel: React.FC<StatsCodecHdrPanelProps> = ({ mediaLibrary }) => {
  const { resolutions, codecs } = useMemo(
    () => extractCodecAndHdrDistribution(mediaLibrary),
    [mediaLibrary]
  );

  if (resolutions.length === 0 && codecs.length === 0) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <MonitorPlay className="w-4 h-4 text-amber-400" />
              Resolution &amp; HDR Distribution
            </h3>
            <p className="text-[11px] text-slate-400">
              Detected 4K, 1080p, 720p, and HDR / Dolby Vision tags across library titles.
            </p>
          </div>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={resolutions} margin={{ top: 8, right: 12, left: -16, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} vertical={false} />
              <XAxis
                dataKey="name"
                stroke="#94a3b8"
                fontSize={10}
                tickLine={false}
                interval={0}
                angle={-15}
                textAnchor="end"
              />
              <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '0.75rem',
                  fontSize: '11px',
                }}
              />
              <Bar dataKey="count" name="Titles" radius={[6, 6, 0, 0]}>
                {resolutions.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-teal-400" />
              Codec &amp; Audio Format Breakdown
            </h3>
            <p className="text-[11px] text-slate-400">
              Distribution of HEVC, H.264, AV1, and lossless audio formats in your vault.
            </p>
          </div>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={codecs} margin={{ top: 8, right: 12, left: -16, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} vertical={false} />
              <XAxis
                dataKey="name"
                stroke="#94a3b8"
                fontSize={10}
                tickLine={false}
                interval={0}
                angle={-15}
                textAnchor="end"
              />
              <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '0.75rem',
                  fontSize: '11px',
                }}
              />
              <Bar dataKey="count" name="Items" radius={[6, 6, 0, 0]}>
                {codecs.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
