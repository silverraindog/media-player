import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  FolderSync,
  RefreshCw,
  RotateCw,
  Sliders,
} from 'lucide-react';
import { SyncScheduleConfig } from '../../types';
import {
  cronToTimeAndDays,
  parseCronToHumanText,
  syncScheduler,
  timeAndDaysToCron,
} from '../../utils/syncScheduler';

interface SyncScheduleSectionProps {
  scheduleConfig: SyncScheduleConfig;
  onScheduleConfigChange: (config: SyncScheduleConfig) => void;
}

const INTERVAL_OPTIONS = [
  { key: '15m', label: 'Every 15 Minutes', cron: '*/15 * * * *', desc: 'Runs automatically every 15 minutes' },
  { key: '30m', label: 'Every 30 Minutes', cron: '*/30 * * * *', desc: 'Runs automatically every 30 minutes' },
  { key: '1h', label: 'Every 1 Hour', cron: '0 * * * *', desc: 'Runs at minute 0 of every hour' },
  { key: '3h', label: 'Every 3 Hours', cron: '0 */3 * * *', desc: 'Runs every 3 hours' },
  { key: '6h', label: 'Every 6 Hours', cron: '0 */6 * * *', desc: 'Runs every 6 hours' },
  { key: '12h', label: 'Every 12 Hours', cron: '0 */12 * * *', desc: 'Runs twice a day' },
];

export const SyncScheduleSection: React.FC<SyncScheduleSectionProps> = ({
  scheduleConfig,
  onScheduleConfigChange,
}) => {
  const [customCronInput, setCustomCronInput] = useState(scheduleConfig.cronExpression);
  const [scheduleUiTab, setScheduleUiTab] = useState<'daily_time' | 'interval' | 'advanced_cron'>(() => {
    if (scheduleConfig.intervalPreset === 'custom') {
      return scheduleConfig.cronExpression.includes('*/') ? 'interval' : 'daily_time';
    }
    if (['15m', '1h', '6h'].includes(scheduleConfig.intervalPreset)) {
      return 'interval';
    }
    return 'daily_time';
  });

  const initialTimeAndDays = cronToTimeAndDays(scheduleConfig.cronExpression);
  const [selectedTime, setSelectedTime] = useState<string>(initialTimeAndDays.time);
  const [selectedDays, setSelectedDays] = useState<number[]>(initialTimeAndDays.days);

  useEffect(() => {
    const parsed = cronToTimeAndDays(scheduleConfig.cronExpression);
    setSelectedTime(parsed.time);
    setSelectedDays(parsed.days);
    setCustomCronInput(scheduleConfig.cronExpression);
  }, [scheduleConfig.cronExpression]);

  const handleToggleSchedule = (enabled: boolean) => {
    onScheduleConfigChange(syncScheduler.saveConfig({ enabled }));
  };

  const handleToggleAutoRefresh = (enabled: boolean) => {
    onScheduleConfigChange(
      syncScheduler.saveConfig({
        enabled,
        intervalPreset: '30m',
        cronExpression: '*/30 * * * *',
      })
    );
  };

  const handleTimeChange = (newTime: string) => {
    setSelectedTime(newTime);
    const generatedCron = timeAndDaysToCron(newTime, selectedDays);
    onScheduleConfigChange(
      syncScheduler.saveConfig({
        intervalPreset: 'custom',
        cronExpression: generatedCron,
      })
    );
  };

  const handleToggleDay = (dayIndex: number) => {
    let nextDays: number[];
    if (selectedDays.includes(dayIndex)) {
      if (selectedDays.length === 1) return;
      nextDays = selectedDays.filter((d) => d !== dayIndex);
    } else {
      nextDays = [...selectedDays, dayIndex].sort((a, b) => a - b);
    }
    setSelectedDays(nextDays);
    const generatedCron = timeAndDaysToCron(selectedTime, nextDays);
    onScheduleConfigChange(
      syncScheduler.saveConfig({
        intervalPreset: 'custom',
        cronExpression: generatedCron,
      })
    );
  };

  const handleQuickDayPreset = (preset: 'everyday' | 'weekdays' | 'weekends') => {
    let nextDays = [0, 1, 2, 3, 4, 5, 6];
    if (preset === 'weekdays') nextDays = [1, 2, 3, 4, 5];
    if (preset === 'weekends') nextDays = [0, 6];

    setSelectedDays(nextDays);
    const generatedCron = timeAndDaysToCron(selectedTime, nextDays);
    onScheduleConfigChange(
      syncScheduler.saveConfig({
        intervalPreset: 'custom',
        cronExpression: generatedCron,
      })
    );
  };

  const handleApplyCustomCron = () => {
    onScheduleConfigChange(
      syncScheduler.saveConfig({
        intervalPreset: 'custom',
        cronExpression: customCronInput,
      })
    );
  };

  const humanScheduleDescription = parseCronToHumanText(scheduleConfig.cronExpression);

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Automated Sync Schedule (Background Cron)</h3>
            <p className="text-xs text-slate-400">
              Define an interval or cron syntax to automatically trigger <code className="text-amber-300">handleSyncSamba</code> in the background.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={scheduleConfig.enabled}
              onChange={(e) => handleToggleSchedule(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            <span className="ml-3 text-xs font-bold text-slate-200">
              {scheduleConfig.enabled ? 'Schedule Active' : 'Schedule Disabled'}
            </span>
          </label>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={scheduleConfig.enabled && scheduleConfig.intervalPreset === '30m'}
              onChange={(e) => handleToggleAutoRefresh(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            <span className="ml-3 text-xs font-bold text-emerald-300">
              QuickSync (Auto-Refresh 30m)
            </span>
          </label>
        </div>
      </div>

      {/* Status Dashboard Box */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-2">
          <div className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-cyan-400" />
            <span>Next Scheduled Run</span>
          </div>
          <div className="text-sm font-bold text-white font-mono">
            {scheduleConfig.enabled && scheduleConfig.nextRunAt
              ? new Date(scheduleConfig.nextRunAt).toLocaleString()
              : 'Schedule Inactive'}
          </div>
          <p className="text-[11px] text-cyan-300/80 font-medium">
            {scheduleConfig.enabled ? humanScheduleDescription : 'Enable schedule switch to activate'}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-2">
          <div className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
            <RotateCw className="w-4 h-4 text-indigo-400" />
            <span>Last Execution Status</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">
              {scheduleConfig.lastRunAt ? new Date(scheduleConfig.lastRunAt).toLocaleTimeString() : 'Never Executed'}
            </span>
            {scheduleConfig.lastRunStatus === 'success' && (
              <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 text-[10px] font-bold border border-emerald-600/40">
                SUCCESS
              </span>
            )}
            {scheduleConfig.lastRunStatus === 'error' && (
              <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 text-[10px] font-bold border border-rose-600/40">
                FAILED
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 truncate">
            {scheduleConfig.lastRunSummary || 'No recent scheduled runs recorded.'}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-2">
          <div className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-amber-400" />
            <span>Active Cron Syntax</span>
          </div>
          <div className="text-sm font-mono font-bold text-amber-300 bg-amber-950/40 px-2.5 py-1 rounded border border-amber-800/40 inline-block w-fit">
            {scheduleConfig.cronExpression}
          </div>
          <p className="text-[11px] text-slate-400">Standard 5-field unix cron evaluation</p>
        </div>
      </div>

      {/* Visual Schedule Builder Controls */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <label className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-indigo-400" />
            Configure Schedule Mode:
          </label>
          <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 gap-1">
            <button
              type="button"
              onClick={() => setScheduleUiTab('daily_time')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                scheduleUiTab === 'daily_time'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" /> Daily Timepicker
            </button>
            <button
              type="button"
              onClick={() => setScheduleUiTab('interval')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                scheduleUiTab === 'interval'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Repeating Interval
            </button>
            <button
              type="button"
              onClick={() => setScheduleUiTab('advanced_cron')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                scheduleUiTab === 'advanced_cron'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FolderSync className="w-3.5 h-3.5" /> Advanced Cron
            </button>
          </div>
        </div>

        {scheduleUiTab === 'daily_time' && (
          <div className="space-y-5 animate-in fade-in duration-200">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/40 border border-indigo-900/50 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center space-x-2">
                  <Clock className="w-5 h-5 text-indigo-400" />
                  <span className="text-sm font-bold text-white">Daily Run Timepicker</span>
                </div>
                <span className="text-xs px-3 py-1 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-700/50 font-mono font-bold">
                  {(() => {
                    const [hStr, mStr] = selectedTime.split(':');
                    const h = parseInt(hStr || '3', 10);
                    const m = parseInt(mStr || '0', 10);
                    const ampm = h >= 12 ? 'PM' : 'AM';
                    const formattedHour = h % 12 === 0 ? 12 : h % 12;
                    const formattedMin = String(m).padStart(2, '0');
                    return `${formattedHour}:${formattedMin} ${ampm} (${selectedTime})`;
                  })()}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Set Execution Time:
                  </label>
                  <input
                    type="time"
                    value={selectedTime}
                    onChange={(e) => handleTimeChange(e.target.value)}
                    className="w-full bg-slate-900 border border-indigo-500/50 rounded-xl px-4 py-3 text-base font-bold text-amber-300 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 transition shadow-inner cursor-pointer"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Quick Time Presets:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { time: '03:00', label: '🌙 03:00 AM (Overnight)' },
                      { time: '08:00', label: '🌅 08:00 AM (Morning)' },
                      { time: '12:00', label: '☀️ 12:00 PM (Noon)' },
                      { time: '18:00', label: '🌆 06:00 PM (Evening)' },
                    ].map((preset) => (
                      <button
                        key={preset.time}
                        type="button"
                        onClick={() => handleTimeChange(preset.time)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer text-left ${
                          selectedTime === preset.time
                            ? 'bg-indigo-600 text-white border-indigo-400 font-bold'
                            : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 shadow-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Calendar className="w-4 h-4 text-cyan-400" />
                  <span className="text-xs font-bold text-white">Repeat Days of the Week</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickDayPreset('everyday')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-[11px] font-semibold border border-slate-800 transition cursor-pointer"
                  >
                    Every Day
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDayPreset('weekdays')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-[11px] font-semibold border border-slate-800 transition cursor-pointer"
                  >
                    Mon-Fri
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDayPreset('weekends')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-[11px] font-semibold border border-slate-800 transition cursor-pointer"
                  >
                    Sat-Sun
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 pt-1">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((dayName, idx) => {
                  const isSelected = selectedDays.includes(idx);
                  return (
                    <button
                      key={dayName}
                      type="button"
                      onClick={() => handleToggleDay(idx)}
                      className={`py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer flex flex-col items-center justify-center gap-1 ${
                        isSelected
                          ? 'bg-indigo-600 text-white border-indigo-400 shadow-md shadow-indigo-600/30'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <span>{dayName}</span>
                      {isSelected && <Check className="w-3 h-3 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {scheduleUiTab === 'interval' && (
          <div className="space-y-3 animate-in fade-in duration-200">
            <label className="text-xs font-bold text-slate-300 block">Select Repeat Interval:</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {INTERVAL_OPTIONS.map((item) => {
                const isSelected = scheduleConfig.cronExpression === item.cron;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onScheduleConfigChange(
                        syncScheduler.saveConfig({
                          intervalPreset: item.key as SyncScheduleConfig['intervalPreset'],
                          cronExpression: item.cron,
                        })
                      );
                    }}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between space-y-1.5 ${
                      isSelected
                        ? 'bg-indigo-950/80 border-indigo-500 shadow-md ring-1 ring-indigo-500/50'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-bold text-white">{item.label}</span>
                      <span className="text-[10px] font-mono text-amber-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                        {item.cron}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{item.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {scheduleUiTab === 'advanced_cron' && (
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-200">Custom 5-Field Unix Cron Expression:</label>
              <span className="text-[11px] text-indigo-400 font-medium">Format: min hour dom month dow</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="text"
                value={customCronInput}
                onChange={(e) => setCustomCronInput(e.target.value)}
                placeholder="e.g. 0 3 * * *"
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-xs font-mono text-amber-300 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={handleApplyCustomCron}
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow transition cursor-pointer"
              >
                Apply Custom Cron
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Human Translation: <span className="text-cyan-300 font-semibold">{parseCronToHumanText(customCronInput)}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
