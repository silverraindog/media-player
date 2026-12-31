import type { WatchHistoryItem } from '../types';

export interface WatchActivityDayBucket {
  dateKey: string;
  label: string;
  watches: number;
  minutes: number;
  completed: number;
}

export interface WatchActivitySummary {
  days: WatchActivityDayBucket[];
  currentStreakDays: number;
  longestStreakDays: number;
  activeDaysInWindow: number;
  totalMinutesInWindow: number;
  peakWeekday: string;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildWatchActivitySummary(
  historyItems: WatchHistoryItem[],
  windowDays = 14,
  nowDate: Date = new Date()
): WatchActivitySummary {
  const safeWindow = Math.max(7, Math.min(60, Math.floor(windowDays)));
  const perDay = new Map<string, { watches: number; seconds: number; completed: number }>();
  const weekdayCounts = new Map<string, number>();
  const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  for (const item of historyItems || []) {
    if (!item?.watched_at) continue;
    const dt = new Date(item.watched_at);
    if (Number.isNaN(dt.getTime())) continue;
    const key = toLocalDateKey(dt);
    const existing = perDay.get(key) || { watches: 0, seconds: 0, completed: 0 };
    existing.watches += 1;
    existing.seconds += Math.max(0, Number(item.playback_position_seconds || 0));
    if (item.is_completed === 1 || item.is_completed === true) {
      existing.completed += 1;
    }
    perDay.set(key, existing);

    const wd = weekdayNames[dt.getDay()];
    weekdayCounts.set(wd, (weekdayCounts.get(wd) || 0) + 1);
  }

  const days: WatchActivityDayBucket[] = [];
  const start = new Date(nowDate);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (safeWindow - 1));

  for (let i = 0; i < safeWindow; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    const dateKey = toLocalDateKey(cur);
    const label = `${cur.getMonth() + 1}/${cur.getDate()}`;
    const bucket = perDay.get(dateKey);
    days.push({
      dateKey,
      label,
      watches: bucket?.watches ?? 0,
      minutes: Math.round((bucket?.seconds ?? 0) / 60),
      completed: bucket?.completed ?? 0,
    });
  }

  // Compute current & longest streaks across all recorded history dates
  const allActiveDates = Array.from(perDay.keys()).sort();
  let longestStreakDays = 0;
  let running = 0;
  let prevTime: number | null = null;

  for (const key of allActiveDates) {
    const [yy, mm, dd] = key.split('-').map(Number);
    const utcDay = Date.UTC(yy, mm - 1, dd);
    if (prevTime !== null && utcDay - prevTime === 86400000) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreakDays) longestStreakDays = running;
    prevTime = utcDay;
  }

  // Current streak checks today, or falls back to yesterday if user hasn't watched today yet
  const todayMidnight = new Date(nowDate);
  todayMidnight.setHours(0, 0, 0, 0);
  let currentStreakDays = 0;
  let cursor = new Date(todayMidnight);
  if (!perDay.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (perDay.has(toLocalDateKey(cursor))) {
    currentStreakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  let peakWeekday = '—';
  let peakCount = 0;
  for (const [wd, cnt] of weekdayCounts.entries()) {
    if (cnt > peakCount) {
      peakCount = cnt;
      peakWeekday = wd;
    }
  }

  return {
    days,
    currentStreakDays,
    longestStreakDays,
    activeDaysInWindow: days.filter((d) => d.watches > 0).length,
    totalMinutesInWindow: days.reduce((acc, d) => acc + d.minutes, 0),
    peakWeekday,
  };
}
