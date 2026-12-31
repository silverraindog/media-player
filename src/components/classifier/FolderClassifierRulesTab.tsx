import React from 'react';
import { CheckCircle2, HelpCircle, RotateCcw, Sliders, Sparkles } from 'lucide-react';
import type { RegexCategoryRule } from '../../types';
import { DEFAULT_REGEX_RULES } from '../../utils/folderClassifier';

interface FolderClassifierRulesTabProps {
  confidenceThreshold: number;
  setConfidenceThreshold: (value: number) => void;
  autoImportConfident: boolean;
  setAutoImportConfident: (value: boolean) => void;
  alwaysPromptReview: boolean;
  setAlwaysPromptReview: (value: boolean) => void;
  testFolderName: string;
  setTestFolderName: (value: string) => void;
  testMatch: { matched: boolean; rule: RegexCategoryRule | null; confidence: number };
  customRules: RegexCategoryRule[];
  setCustomRules: (rules: RegexCategoryRule[]) => void;
}

export const FolderClassifierRulesTab: React.FC<FolderClassifierRulesTabProps> = ({
  confidenceThreshold,
  setConfidenceThreshold,
  autoImportConfident,
  setAutoImportConfident,
  alwaysPromptReview,
  setAlwaysPromptReview,
  testFolderName,
  setTestFolderName,
  testMatch,
  customRules,
  setCustomRules,
}) => (
  <div className="space-y-6">
    <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-4">
      <h4 className="text-sm font-bold text-white flex items-center gap-2">
        <Sliders className="w-4 h-4 text-indigo-400" />
        <span>Automation & Threshold Settings</span>
      </h4>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block text-slate-300 font-semibold mb-1">
            Auto-Import Confidence Threshold: {Math.round(confidenceThreshold * 100)}%
          </label>
          <input
            type="range"
            min="0.5"
            max="0.99"
            step="0.05"
            value={confidenceThreshold}
            onChange={(e) => setConfidenceThreshold(parseFloat(e.target.value))}
            className="w-full accent-indigo-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-500 mt-1 font-mono">
            <span>50% (Permissive)</span>
            <span>85% (Recommended)</span>
            <span>99% (Strict)</span>
          </div>
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoImportConfident}
              onChange={(e) => setAutoImportConfident(e.target.checked)}
              className="w-4 h-4 rounded border-slate-700 bg-slate-800 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Auto-import folders with confidence ≥ {Math.round(confidenceThreshold * 100)}%</span>
          </label>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={alwaysPromptReview}
              onChange={(e) => setAlwaysPromptReview(e.target.checked)}
              className="w-4 h-4 rounded border-slate-700 bg-slate-800 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Always show this review modal after every Samba sync</span>
          </label>
        </div>
      </div>
    </div>

    <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-3">
      <h4 className="text-sm font-bold text-white flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-emerald-400" />
        <span>Live Regex Rule Tester</span>
      </h4>
      <div className="flex items-center gap-3">
        <input
          type="text"
          value={testFolderName}
          onChange={(e) => setTestFolderName(e.target.value)}
          placeholder="Enter a sample folder name, e.g. 'Series' or '4K Movies'..."
          className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
        />
        <div
          className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
            testMatch.matched
              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          {testMatch.matched ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>
                Matches: <strong>{testMatch.rule?.name}</strong> ({Math.round(testMatch.confidence * 100)}% confidence)
              </span>
            </>
          ) : (
            <>
              <HelpCircle className="w-4 h-4 text-slate-400" />
              <span>No exact regex match (will prompt review)</span>
            </>
          )}
        </div>
      </div>
    </div>

    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-white">Active Regex Classification Rules</h4>
        <button
          onClick={() => setCustomRules(DEFAULT_REGEX_RULES)}
          className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset to Defaults</span>
        </button>
      </div>

      <div className="space-y-2">
        {customRules.map((rule) => (
          <div
            key={rule.id}
            className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">{rule.name}</span>
                <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 font-mono text-[10px]">
                  {rule.targetType.toUpperCase()}
                </span>
                <span className="text-emerald-400 font-mono text-[10px]">
                  {Math.round(rule.confidenceScore * 100)}% base confidence
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-400 truncate max-w-xl">
                /{rule.pattern}/i
              </div>
            </div>

            <div className="text-[11px] text-slate-500">Priority #{rule.priority}</div>
          </div>
        ))}
      </div>
    </div>
  </div>
);
