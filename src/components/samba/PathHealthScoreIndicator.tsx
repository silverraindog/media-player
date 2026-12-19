import React, { useMemo } from 'react';
import { AlertTriangle, Shield, ShieldCheck, Zap } from 'lucide-react';
import { checkPathDirtyState } from '../../utils/sambaExplorerHelpers';

export interface PathHealthScoreIndicatorProps {
  path: string;
  size?: 'sm' | 'md' | 'lg';
  showDetails?: boolean;
  onAutoFix?: () => void;
  className?: string;
}

export const PathHealthScoreIndicator: React.FC<PathHealthScoreIndicatorProps> = ({
  path,
  size = 'md',
  onAutoFix,
  className = '',
}) => {
  const { isDirty, score, report } = useMemo(() => checkPathDirtyState(path), [path]);

  const isClean = !isDirty && score >= 90;
  const isCritical = report.hasDoubleSlash || score < 50;

  const colorScheme = isClean
    ? {
        bg: 'bg-emerald-950/80',
        border: 'border-emerald-700/60',
        text: 'text-emerald-300',
        badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        bar: 'bg-emerald-500',
        label: 'Clean',
      }
    : isCritical
    ? {
        bg: 'bg-rose-950/90',
        border: 'border-rose-700/70',
        text: 'text-rose-300',
        badge: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
        bar: 'bg-rose-500',
        label: 'Suspicious',
      }
    : {
        bg: 'bg-amber-950/80',
        border: 'border-amber-700/60',
        text: 'text-amber-300',
        badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        bar: 'bg-amber-500',
        label: 'Notice',
      };

  if (size === 'sm') {
    return (
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border transition ${colorScheme.badge} ${className}`}
        title={`Path Health Score: ${score}/100 (${isClean ? 'Clean' : 'Suspicious'})${report.issues.length ? ' - ' + report.issues.join('; ') : ''}`}
      >
        {isClean ? (
          <ShieldCheck className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
        ) : (
          <AlertTriangle className="w-2.5 h-2.5 text-amber-400 shrink-0" />
        )}
        <span>{score}%</span>
      </span>
    );
  }

  return (
    <div className={`p-3 rounded-xl border ${colorScheme.bg} ${colorScheme.border} space-y-2.5 font-mono ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${isClean ? 'bg-emerald-900/60 text-emerald-300' : 'bg-rose-900/60 text-rose-300'}`}>
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white">Path Health Score</span>
              <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${colorScheme.badge}`}>
                {colorScheme.label}
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              Evaluated via <code className="text-cyan-300">diagnoseSambaPath</code> rules
            </div>
          </div>
        </div>

        <div className="flex items-baseline gap-1">
          <span className={`text-xl font-black ${colorScheme.text}`}>{score}</span>
          <span className="text-[10px] text-slate-400">/100</span>
        </div>
      </div>

      <div className="w-full bg-slate-900/90 rounded-full h-1.5 overflow-hidden border border-slate-800">
        <div
          className={`h-full transition-all duration-300 ${colorScheme.bar}`}
          style={{ width: `${score}%` }}
        />
      </div>

      {report.issues.length > 0 && (
        <div className="space-y-1 text-[11px] bg-slate-950/80 p-2 rounded-lg border border-slate-800">
          <div className="text-slate-300 font-semibold text-[10px] uppercase flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-amber-400" />
            <span>Detected Path Issues ({report.issues.length})</span>
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-slate-300 text-[10px]">
            {report.issues.map((iss, idx) => (
              <li
                key={idx}
                className={report.hasDoubleSlash && iss.includes('double slash') ? 'text-rose-300 font-bold' : ''}
              >
                {iss}
              </li>
            ))}
          </ul>
        </div>
      )}

      {onAutoFix && !isClean && (
        <button
          type="button"
          onClick={onAutoFix}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition cursor-pointer shadow-sm"
        >
          <Zap className="w-3.5 h-3.5 text-yellow-300" />
          <span>Clean Path (Auto-Fix)</span>
        </button>
      )}
    </div>
  );
};
