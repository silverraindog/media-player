import React from 'react';
import { Database, Edit3, Save, Search, Sliders, Trash2 } from 'lucide-react';
import { SqliteMediaItem } from '../../types';

interface GenreCount {
  name: string;
  count: number;
}

interface VaultDatabaseTableTabProps {
  mediaItemsCount: number;
  filteredMedia: SqliteMediaItem[];
  availableGenres: GenreCount[];
  selectedGenres: string[];
  onToggleGenre: (genre: string) => void;
  onClearGenres: () => void;
  selectedMediaType: 'all' | 'movie' | 'series' | 'album';
  onSelectMediaType: (type: 'all' | 'movie' | 'series' | 'album') => void;
  searchFilter: string;
  onSearchFilterChange: (value: string) => void;
  editingItemId: string | null;
  editingSynopsis: string;
  onStartEditSynopsis: (item: SqliteMediaItem) => void;
  onChangeEditingSynopsis: (value: string) => void;
  onSaveSynopsis: (item: SqliteMediaItem) => void;
  onCancelEditSynopsis: () => void;
  onDeleteItem: (id: string) => void;
}

export const VaultDatabaseTableTab: React.FC<VaultDatabaseTableTabProps> = ({
  mediaItemsCount,
  filteredMedia,
  availableGenres,
  selectedGenres,
  onToggleGenre,
  onClearGenres,
  selectedMediaType,
  onSelectMediaType,
  searchFilter,
  onSearchFilterChange,
  editingItemId,
  editingSynopsis,
  onStartEditSynopsis,
  onChangeEditingSynopsis,
  onSaveSynopsis,
  onCancelEditSynopsis,
  onDeleteItem,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
      <aside className="lg:col-span-1 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-lg sticky top-24">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="font-bold text-white flex items-center gap-2 text-sm">
            <Sliders className="w-4 h-4 text-indigo-400" />
            <span>Vault Genres</span>
          </h3>
          {selectedGenres.length > 0 && (
            <button
              onClick={onClearGenres}
              className="text-[10px] text-rose-400 hover:text-rose-300 font-bold"
            >
              CLEAR
            </button>
          )}
        </div>

        <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-800">
          {availableGenres.length === 0 && (
            <p className="text-[10px] text-slate-500 italic text-center py-4">No genres found in vault</p>
          )}
          {availableGenres.map((g) => {
            const isSelected = selectedGenres.includes(g.name);
            return (
              <button
                key={g.name}
                onClick={() => onToggleGenre(g.name)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <span>{g.name}</span>
                <span className={`px-1.5 py-0.5 rounded-full font-mono text-[10px] ${isSelected ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-800 text-slate-500'}`}>
                  {g.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="pt-4 border-t border-slate-800 space-y-3">
          <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Media Type</h4>
          <div className="flex flex-col gap-1">
            {(['all', 'movie', 'series', 'album'] as const).map((type) => (
              <button
                key={type}
                onClick={() => onSelectMediaType(type)}
                className={`w-full text-left px-3 py-1.5 rounded-lg text-xs capitalize transition ${
                  selectedMediaType === type ? 'bg-slate-800 text-white font-bold' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {type === 'all' ? 'All Formats' : type === 'movie' ? 'Movies Only' : type === 'series' ? 'TV Series' : 'Music Albums'}
              </button>
            ))}
          </div>
        </div>
      </aside>

      <div className="lg:col-span-3 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-400" />
              <span>SQLite `media_items` Table ({mediaItemsCount} records)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Every title and synopsis is stored in SQLite columns (`title TEXT`, `synopsis TEXT`).
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => onSearchFilterChange(e.target.value)}
              placeholder="Search SQLite records..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Title (`title`)</th>
                <th className="py-2.5 px-3 w-1/2">Synopsis (`synopsis`)</th>
                <th className="py-2.5 px-3">Year</th>
                <th className="py-2.5 px-3">Rating</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-sans">
              {filteredMedia.map((item) => {
                const isEditing = editingItemId === item.id;

                return (
                  <tr key={item.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-3 align-top">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          item.media_type === 'series'
                            ? 'bg-purple-900/40 text-purple-300'
                            : item.media_type === 'movie'
                            ? 'bg-cyan-900/40 text-cyan-300'
                            : 'bg-emerald-900/40 text-emerald-300'
                        }`}
                      >
                        {item.media_type}
                      </span>
                    </td>

                    <td className="py-3 px-3 align-top font-bold text-white">
                      <div className="flex items-center gap-2">
                        <span>{item.title}</span>
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top text-slate-300 text-xs">
                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            rows={4}
                            value={editingSynopsis}
                            onChange={(e) => onChangeEditingSynopsis(e.target.value)}
                            className="w-full bg-slate-950 border border-indigo-500 rounded-lg p-2 text-xs text-slate-200 focus:outline-none"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => onSaveSynopsis(item)}
                              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1"
                            >
                              <Save className="w-3 h-3" />
                              <span>Save to SQLite</span>
                            </button>
                            <button
                              onClick={onCancelEditSynopsis}
                              className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="group relative">
                          <p className="line-clamp-3 leading-relaxed">
                            {item.synopsis || <span className="text-slate-600 italic">No synopsis available</span>}
                          </p>
                          <button
                            onClick={() => onStartEditSynopsis(item)}
                            className="mt-1 text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 opacity-80 group-hover:opacity-100"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit Synopsis in SQLite</span>
                          </button>
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top font-mono text-slate-400">
                      {item.year || '—'}
                    </td>

                    <td className="py-3 px-3 align-top font-mono text-amber-400 font-bold">
                      {item.rating ? `★ ${item.rating}` : '—'}
                    </td>

                    <td className="py-3 px-3 align-top text-right space-x-1 whitespace-nowrap">
                      <button
                        onClick={() => onDeleteItem(item.id)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 transition"
                        title="Delete from SQLite database"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
