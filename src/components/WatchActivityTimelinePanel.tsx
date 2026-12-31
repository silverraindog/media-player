import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { Calendar, Flame, Trophy, Clock } from 'lucide-react';
import type { WatchHistoryItem } from '../types';
import { buildWatchActivitySummary, type WatchActivityDayBucket } from '../utils/watchActivityStats';

interface WatchActivityTimelinePanelProps {
  historyItems: WatchHistoryItem[];
}

interface ActivityTooltipPayload {
  payload?: WatchActivityDayBucket;
}

export const WatchActivityTimelinePanel: React.FC<WatchActivityTimelinePanelProps> = ({
  historyItems,
}) => {
  const [windowDays, setWindowDays] = useState<14 | 30>(14);

  const summary = useMemo(
    () => buildWatchActivitySummary(historyItems, windowDays),
    [historyItems, windowDays]
  );

  if (!historyItems || historyItems.length === 0) return null;

  return (
    <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-5 space-y-4 shadow-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-indigo-400" />
            <span>Watch Activity &amp; Viewing Streaks</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Daily playback sessions and active viewing streak over the past {windowDays} days
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-950 border border-slate-800 text-xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setWindowDays(14)}
            className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
              windowDays === 14 ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            14 Days
          </button>
          <button
            type="button"
            onClick={() => setWindowDays(30)}
            className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
              windowDays === 30 ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            30 Days
          </button>
        </div>
      </div>

      {/* Streak & Window Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Current Streak</span>
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-white mt-1">
            {summary.currentStreakDays} {summary.currentStreakDays === 1 ? 'day' : 'days'}
          </div>
        </div>
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Trophy className="w-3.5 h-3.5 text-emerald-400" />
            <span>Longest Streak</span>
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-300 mt-1">
            {summary.longestStreakDays} {summary.longestStreakDays === 1 ? 'day' : 'days'}
          </div>
        </div>
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Calendar className="w-3.5 h-3.5 text-cyan-400" />
            <span>Active Days ({windowDays}d)</span>
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-cyan-300 mt-1">
            {summary.activeDaysInWindow} / {windowDays}
          </div>
        </div>
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Clock className="w-3.5 h-3.5 text-indigo-400" />
            <span>Peak Weekday</span>
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-indigo-300 mt-1">
            {summary.peakWeekday} · {summary.totalMinutesInWindow}m
          </div>
        </div>
      </div>

      {/* Daily Activity Bar Chart */}
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={summary.days} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
            <XAxis
              dataKey="label"
              stroke="#64748b"
              fontSize={10}
              tickLine={false}
              interval={windowDays === 30 ? 3 : 1}
            />
            <YAxis stroke="#64748b" fontSize={10} tickLine={false} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: 'rgba(99, 102, 241, 0.12)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const bucket = (payload[0] as ActivityTooltipPayload)?.payload;
                if (!bucket) return null;
                return (
                  <div className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs shadow-xl space-y-0.5">
                    <div className="font-mono font-semibold text-white">{bucket.dateKey}</div>
                    <div className="text-indigo-300 font-mono tabular-nums">
                      {bucket.watches} {bucket.watches === 1 ? 'session' : 'sessions'} · {bucket.minutes} min
                    </div>
                    {bucket.completed > 0 && (
                      <div className="text-emerald-300 font-mono tabular-nums">
                        {bucket.completed} completed
                      </div>
                    )}
                  </div>
                );
              }}
            />
            <Bar dataKey="watches" fill="#6366f1" radius={[4, 4, 0, 0]} maxBarSize={24} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
