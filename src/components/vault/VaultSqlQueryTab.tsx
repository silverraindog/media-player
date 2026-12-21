import React from 'react';
import { Terminal } from 'lucide-react';

interface VaultSqlQueryTabProps {
  customSql: string;
  onChangeCustomSql: (value: string) => void;
  onRunCustomSql: () => void;
  isExecutingSql: boolean;
  queryError: string | null;
  queryResult: { columns: string[]; values: unknown[][] } | null;
}

export const VaultSqlQueryTab: React.FC<VaultSqlQueryTabProps> = ({
  customSql,
  onChangeCustomSql,
  onRunCustomSql,
  isExecutingSql,
  queryError,
  queryResult,
}) => {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Terminal className="w-4 h-4 text-indigo-400" />
          <span>Interactive SQLite Query Console</span>
        </h3>
        <span className="text-xs text-slate-500 font-mono">
          Database: media_vault.sqlite
        </span>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <span className="text-slate-400 font-medium self-center">Quick Queries:</span>
        <button
          onClick={() => onChangeCustomSql('SELECT id, title, synopsis, rating FROM media_items;')}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 font-mono text-[11px]"
        >
          SELECT Title & Synopsis
        </button>
        <button
          onClick={() =>
            onChangeCustomSql(
              'SELECT series_title, season_number, episode_number, episode_title, progress_percentage FROM series_watch_progress;'
            )
          }
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 font-mono text-[11px]"
        >
          SELECT Series Left-Off Spots
        </button>
        <button
          onClick={() => onChangeCustomSql('SELECT * FROM watch_history_log;')}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-purple-300 font-mono text-[11px]"
        >
          SELECT Watch History
        </button>
      </div>

      <div className="space-y-2">
        <textarea
          rows={4}
          value={customSql}
          onChange={(e) => onChangeCustomSql(e.target.value)}
          className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-xs text-cyan-300 focus:outline-none focus:border-indigo-500"
          placeholder="Enter read-only SQL query (SELECT, WITH, EXPLAIN, or read-only PRAGMA), e.g. SELECT * FROM media_items;"
        />

        <button
          id="btn-execute-sql"
          onClick={onRunCustomSql}
          disabled={isExecutingSql || !customSql.trim()}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 transition shadow"
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>Execute SQL Query</span>
        </button>
      </div>

      {queryError && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/40 text-rose-300 text-xs font-mono">
          Error: {queryError}
        </div>
      )}

      {queryResult && (
        <div className="space-y-2 pt-2">
          <div className="text-xs font-semibold text-slate-300">
            Result ({queryResult.values.length} rows returned):
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-x-auto max-h-64">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60 text-slate-400">
                  {queryResult.columns.map((col, idx) => (
                    <th key={idx} className="py-2 px-3">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {queryResult.values.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-900/40 text-slate-200">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2 px-3 truncate max-w-xs">
                        {cell !== null && cell !== undefined ? String(cell) : 'NULL'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
