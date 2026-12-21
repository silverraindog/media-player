import React from 'react';
import { FolderTree, HardDrive, Terminal, PieChart } from 'lucide-react';

export type SambaExplorerSubTab = 'explorer' | 'files' | 'logs' | 'storage';

interface SambaSubTabBarProps {
  activeSubTab: SambaExplorerSubTab;
  onChangeSubTab: (tab: SambaExplorerSubTab) => void;
}

export const SambaSubTabBar: React.FC<SambaSubTabBarProps> = ({
  activeSubTab,
  onChangeSubTab,
}) => (
  <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
    <button
      onClick={() => onChangeSubTab('files')}
      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
        activeSubTab === 'files'
          ? 'bg-emerald-600 text-white shadow'
          : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
      }`}
    >
      <FolderTree className="w-4 h-4 text-emerald-300" />
      <span>1. Discovered Files Inspector (What it's picking up)</span>
    </button>

    <button
      onClick={() => onChangeSubTab('explorer')}
      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
        activeSubTab === 'explorer'
          ? 'bg-indigo-600 text-white shadow'
          : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
      }`}
    >
      <HardDrive className="w-4 h-4 text-indigo-300" />
      <span>2. Directory Tree Browser</span>
    </button>

    <button
      onClick={() => onChangeSubTab('logs')}
      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
        activeSubTab === 'logs'
          ? 'bg-purple-600 text-white shadow'
          : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
      }`}
    >
      <Terminal className="w-4 h-4 text-purple-300" />
      <span>3. Application Console Logs</span>
    </button>

    <button
      onClick={() => onChangeSubTab('storage')}
      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
        activeSubTab === 'storage'
          ? 'bg-amber-600 text-white shadow'
          : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
      }`}
    >
      <PieChart className="w-4 h-4 text-amber-300" />
      <span>4. Storage Hierarchy Details</span>
    </button>
  </div>
);
