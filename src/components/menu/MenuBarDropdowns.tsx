import React from 'react';
import {
  BarChart3,
  Bookmark,
  Bug,
  Database,
  Download,
  FileCode2,
  Film,
  FolderOpen,
  FolderSync,
  FolderTree,
  HardDrive,
  HelpCircle,
  History,
  Layers,
  Music,
  RotateCw,
  Sparkles,
  Terminal,
  Trash2,
  Tv,
  Upload,
  Zap,
} from 'lucide-react';
import type { AppTab, MediaType } from '../../types';
import { APP_VERSION } from '../../version';

export type MenuBarOpenMenu = 'file' | 'edit' | 'view' | 'help' | null;

interface MenuBarDropdownsProps {
  openMenu: MenuBarOpenMenu;
  activeTab: AppTab;
  selectedMediaType: 'all' | MediaType | 'collections';
  isQuickSyncing: boolean;
  isAllExpanded: boolean;
  onMenuClick: (menu: Exclude<MenuBarOpenMenu, null>, e?: React.MouseEvent) => void;
  onMenuHover: (menu: Exclude<MenuBarOpenMenu, null>) => void;
  executeAction: (action: () => void) => void;
  setActiveTab: (tab: AppTab) => void;
  onSelectViewMediaType?: (type: 'all' | MediaType | 'collections') => void;
  onScanSamba: () => void;
  onQuickSync?: () => void;
  onOpenClassifierModal: () => void;
  onOpenQuickMount: () => void;
  onOpenManualMatch?: () => void;
  onClearThumbnailCache: () => void;
  onTriggerLocalImport: () => void;
  onExportLibraryBackup: () => void;
  onRefreshStatus: () => void;
  onToggleExpandAll?: () => void;
  onOpenApiDebugger?: () => void;
  onOpenHelpModal: () => void;
  onOpenAboutModal: () => void;
}

export const MenuBarDropdowns: React.FC<MenuBarDropdownsProps> = ({
  openMenu,
  activeTab,
  selectedMediaType,
  isQuickSyncing,
  isAllExpanded,
  onMenuClick,
  onMenuHover,
  executeAction,
  setActiveTab,
  onSelectViewMediaType,
  onScanSamba,
  onQuickSync,
  onOpenClassifierModal,
  onOpenQuickMount,
  onOpenManualMatch,
  onClearThumbnailCache,
  onTriggerLocalImport,
  onExportLibraryBackup,
  onRefreshStatus,
  onToggleExpandAll,
  onOpenApiDebugger,
  onOpenHelpModal,
  onOpenAboutModal,
}) => (
  <div className="flex items-center space-x-1">
    {/* FILE MENU */}
    <div className="relative">
      <button
        id="menu-bar-file-btn"
        onClick={(e) => onMenuClick('file', e)}
        onMouseEnter={() => onMenuHover('file')}
        className={`px-2.5 py-1 rounded transition-colors text-xs ${
          openMenu === 'file'
            ? 'bg-indigo-600 text-white font-medium'
            : 'text-slate-300 hover:text-white hover:bg-slate-800'
        }`}
      >
        File
      </button>

      {openMenu === 'file' && (
        <div className="absolute left-0 top-full mt-0.5 w-64 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl py-1 text-slate-200 z-50 animate-in fade-in slide-in-from-top-1 duration-100">
          {onQuickSync && (
            <button
              id="menu-file-quicksync-btn"
              onClick={() => executeAction(() => onQuickSync())}
              disabled={isQuickSyncing}
              className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
            >
              <span className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                <span className="font-medium text-amber-200">
                  {isQuickSyncing ? 'QuickSyncing...' : 'QuickSync (Shallow Scan)'}
                </span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">⇧⌘R</span>
            </button>
          )}

          <button
            onClick={() => executeAction(() => onScanSamba())}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <RotateCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>Scan Samba Volume (Deep Discover)</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘R</span>
          </button>

          <button
            onClick={() => executeAction(() => onTriggerLocalImport())}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              <span>Import Local Media Files...</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘O</span>
          </button>

          {onOpenManualMatch && (
            <button
              onClick={() => executeAction(() => onOpenManualMatch())}
              className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Manual Match &amp; AI Synopsis...</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">⌘M</span>
            </button>
          )}

          <button
            onClick={() => executeAction(() => onOpenClassifierModal())}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>Classify Folders &amp; Regex Engine</span>
            </span>
          </button>

          <div className="my-1 border-t border-slate-800" />

          <button
            onClick={() => executeAction(() => onOpenQuickMount())}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
              <span>Configure Samba Connection...</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘K</span>
          </button>

          <button
            onClick={() => executeAction(() => setActiveTab('samba-mount'))}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-amber-400" />
              <span>Cross-Platform Mount Commands</span>
            </span>
          </button>

          <div className="my-1 border-t border-slate-800" />

          <button
            onClick={() => executeAction(() => onExportLibraryBackup())}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Export Media Vault (.json)</span>
            </span>
          </button>
        </div>
      )}
    </div>

    {/* EDIT MENU */}
    <div className="relative">
      <button
        id="menu-bar-edit-btn"
        onClick={(e) => onMenuClick('edit', e)}
        onMouseEnter={() => onMenuHover('edit')}
        className={`px-2.5 py-1 rounded transition-colors text-xs ${
          openMenu === 'edit'
            ? 'bg-indigo-600 text-white font-medium'
            : 'text-slate-300 hover:text-white hover:bg-slate-800'
        }`}
      >
        Edit
      </button>

      {openMenu === 'edit' && (
        <div className="absolute left-0 top-full mt-0.5 w-64 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl py-1 text-slate-200 z-50 animate-in fade-in slide-in-from-top-1 duration-100">
          <button
            onClick={() => executeAction(() => onOpenClassifierModal())}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>Edit Folder Classification Rules...</span>
            </span>
          </button>

          <button
            onClick={() => executeAction(() => setActiveTab('cleaner'))}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <FolderSync className="w-3.5 h-3.5 text-cyan-400" />
              <span>Batch Rename &amp; Clean Filenames</span>
            </span>
          </button>

          <button
            onClick={() => executeAction(() => setActiveTab('nfo-studio'))}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <FileCode2 className="w-3.5 h-3.5 text-purple-400" />
              <span>Edit NFO / XML Metadata Templates</span>
            </span>
          </button>

          <div className="my-1 border-t border-slate-800" />

          <button
            onClick={() => executeAction(() => onClearThumbnailCache())}
            className="w-full px-3 py-1.5 text-left hover:bg-rose-600 hover:text-white flex items-center justify-between text-xs transition-colors text-rose-300"
          >
            <span className="flex items-center gap-2">
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Thumbnail &amp; Memory Cache</span>
            </span>
          </button>
        </div>
      )}
    </div>

    {/* VIEW MENU */}
    <div className="relative">
      <button
        id="menu-bar-view-btn"
        onClick={(e) => onMenuClick('view', e)}
        onMouseEnter={() => onMenuHover('view')}
        className={`px-2.5 py-1 rounded transition-colors text-xs font-semibold ${
          openMenu === 'view'
            ? 'bg-indigo-600 text-white'
            : 'text-indigo-300 hover:text-white hover:bg-slate-800'
        }`}
      >
        View
      </button>

      {openMenu === 'view' && (
        <div className="absolute left-0 top-full mt-0.5 w-72 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl py-1 text-slate-200 z-50 animate-in fade-in slide-in-from-top-1 duration-100">
          <div className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            Library Views &amp; Catalogs
          </div>

          <button
            onClick={() =>
              executeAction(() => {
                setActiveTab('search');
                if (onSelectViewMediaType) onSelectViewMediaType('all');
              })
            }
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'search' && selectedMediaType === 'all'
                ? 'bg-indigo-950/80 text-indigo-200 font-semibold'
                : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              <span>All Media (Unified Search)</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘1</span>
          </button>

          <button
            id="view-menu-series-btn"
            onClick={() =>
              executeAction(() => {
                setActiveTab('search');
                if (onSelectViewMediaType) onSelectViewMediaType('series');
              })
            }
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'search' && selectedMediaType === 'series'
                ? 'bg-indigo-950/80 text-indigo-200 font-semibold'
                : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Tv className="w-3.5 h-3.5 text-purple-400" />
              <span className="font-medium text-purple-200">TV Series &amp; Shows</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘2</span>
          </button>

          <button
            id="view-menu-movies-btn"
            onClick={() =>
              executeAction(() => {
                setActiveTab('search');
                if (onSelectViewMediaType) onSelectViewMediaType('movie');
              })
            }
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'search' && selectedMediaType === 'movie'
                ? 'bg-indigo-950/80 text-indigo-200 font-semibold'
                : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Film className="w-3.5 h-3.5 text-indigo-400" />
              <span>Feature Films &amp; Cinema</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘3</span>
          </button>

          <button
            id="view-menu-music-btn"
            onClick={() =>
              executeAction(() => {
                setActiveTab('search');
                if (onSelectViewMediaType) onSelectViewMediaType('album');
              })
            }
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'search' && selectedMediaType === 'album'
                ? 'bg-indigo-950/80 text-indigo-200 font-semibold'
                : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Music className="w-3.5 h-3.5 text-cyan-400" />
              <span>Music Albums &amp; Audiobooks</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘4</span>
          </button>

          <button
            id="view-menu-collections-btn"
            onClick={() => executeAction(() => setActiveTab('collections'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'collections' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-indigo-400" />
              <span>Collections &amp; Universes</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘U</span>
          </button>

          <button
            id="view-menu-watchlist-btn"
            onClick={() => executeAction(() => setActiveTab('watchlist'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-amber-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'watchlist' ? 'bg-amber-950/80 text-amber-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Bookmark className="w-3.5 h-3.5 text-amber-400" />
              <span>My Watchlist (Saved Titles)</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘W</span>
          </button>

          <button
            id="view-menu-history-btn"
            onClick={() => executeAction(() => setActiveTab('history'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'history' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-indigo-400" />
              <span>Watch History &amp; Log</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘H</span>
          </button>

          <div className="my-1 border-t border-slate-800" />

          <div className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            Samba &amp; Local Storage Tools
          </div>

          <button
            id="view-menu-explorer-btn"
            onClick={() => executeAction(() => setActiveTab('explorer'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'explorer' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <FolderTree className="w-3.5 h-3.5 text-emerald-400" />
              <span>Samba Share Browser &amp; Pusher</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘5</span>
          </button>

          <button
            id="view-menu-sqlite-btn"
            onClick={() => executeAction(() => setActiveTab('sqlite-vault'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'sqlite-vault' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-emerald-400" />
              <span>SQLite Vault &amp; Watch Progress</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘6</span>
          </button>

          <button
            id="view-menu-stats-btn"
            onClick={() => executeAction(() => setActiveTab('stats'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'stats' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Library Stats &amp; Media Distribution</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">⌘7</span>
          </button>

          <button
            onClick={() => executeAction(() => setActiveTab('cleaner'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'cleaner' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <FolderSync className="w-3.5 h-3.5 text-cyan-400" />
              <span>Batch File Cleaner &amp; Tagging</span>
            </span>
          </button>

          <button
            onClick={() => executeAction(() => setActiveTab('nfo-studio'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'nfo-studio' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <FileCode2 className="w-3.5 h-3.5 text-purple-400" />
              <span>NFO / XML Metadata Studio</span>
            </span>
          </button>

          <button
            onClick={() => executeAction(() => setActiveTab('samba-mount'))}
            className={`w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors ${
              activeTab === 'samba-mount' ? 'bg-indigo-950/80 text-indigo-200 font-semibold' : ''
            }`}
          >
            <span className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-amber-400" />
              <span>Cross-Platform OS Mount Hub</span>
            </span>
          </button>

          <div className="my-1 border-t border-slate-800" />

          {onToggleExpandAll && (
            <button
              onClick={() => executeAction(() => onToggleExpandAll())}
              className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
            >
              <span className="flex items-center gap-2">
                <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                <span>{isAllExpanded ? 'Collapse All Tree Folders' : 'Expand All Tree Folders'}</span>
              </span>
            </button>
          )}

          <button
            onClick={() => executeAction(() => onRefreshStatus())}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <RotateCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>Refresh Mount &amp; File Status</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">F5</span>
          </button>
        </div>
      )}
    </div>

    {/* HELP MENU */}
    <div className="relative">
      <button
        id="menu-bar-help-btn"
        onClick={(e) => onMenuClick('help', e)}
        onMouseEnter={() => onMenuHover('help')}
        className={`px-2.5 py-1 rounded transition-colors text-xs ${
          openMenu === 'help'
            ? 'bg-indigo-600 text-white font-medium'
            : 'text-slate-300 hover:text-white hover:bg-slate-800'
        }`}
      >
        Help
      </button>

      {openMenu === 'help' && (
        <div className="absolute left-0 top-full mt-0.5 w-64 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl py-1 text-slate-200 z-50 animate-in fade-in slide-in-from-top-1 duration-100">
          <button
            onClick={() => executeAction(onOpenHelpModal)}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="w-3.5 h-3.5 text-indigo-400" />
              <span>Kodi / Plex Folder Structure Guide</span>
            </span>
          </button>

          {onOpenApiDebugger && (
            <button
              id="help-menu-api-debugger-btn"
              onClick={() => executeAction(() => onOpenApiDebugger())}
              className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
            >
              <span className="flex items-center gap-2">
                <Bug className="w-3.5 h-3.5 text-amber-400" />
                <span>API Debugger &amp; Request Logs</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">⌘D</span>
            </button>
          )}

          <button
            onClick={() => executeAction(onOpenAboutModal)}
            className="w-full px-3 py-1.5 text-left hover:bg-indigo-600 hover:text-white flex items-center justify-between text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
              <span>About SambaVault (v{APP_VERSION})</span>
            </span>
          </button>
        </div>
      )}
    </div>
  </div>
);
