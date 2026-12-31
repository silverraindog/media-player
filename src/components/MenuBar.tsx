import React, { useState, useEffect, useRef } from 'react';
import {
  FolderTree,
  HardDrive,
  Search,
  Settings,
  Terminal,
  Command,
} from 'lucide-react';
import { SambaConfig, MediaType, AppTab } from '../types';
import { MenuBarDropdowns, type MenuBarOpenMenu } from './menu/MenuBarDropdowns';
import { MenuBarCategoryNav } from './menu/MenuBarCategoryNav';
import { MenuBarModals } from './menu/MenuBarModals';

interface MenuBarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  onSelectViewMediaType?: (type: 'all' | MediaType | 'collections') => void;
  selectedMediaType?: 'all' | MediaType | 'collections';
  sambaConfig: SambaConfig;
  isConnected: boolean;
  onScanSamba: () => void;
  onQuickSync?: () => void;
  isQuickSyncing?: boolean;
  onOpenClassifierModal: () => void;
  onOpenQuickMount: () => void;
  onOpenManualMatch?: () => void;
  onClearThumbnailCache: () => void;
  onTriggerLocalImport: () => void;
  onExportLibraryBackup: () => void;
  onRefreshStatus: () => void;
  onToggleExpandAll?: () => void;
  isAllExpanded?: boolean;
  onOpenApiDebugger?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenShortcuts?: () => void;
  isPlayerOpen?: boolean;
}

export const MenuBar: React.FC<MenuBarProps> = React.memo(({
  activeTab,
  setActiveTab,
  onSelectViewMediaType,
  selectedMediaType = 'all',
  sambaConfig,
  isConnected,
  onScanSamba,
  onQuickSync,
  isQuickSyncing = false,
  onOpenClassifierModal,
  onOpenQuickMount,
  onOpenManualMatch,
  onClearThumbnailCache,
  onTriggerLocalImport,
  onExportLibraryBackup,
  onRefreshStatus,
  onToggleExpandAll,
  isAllExpanded = true,
  onOpenApiDebugger,
  onOpenCommandPalette,
  onOpenShortcuts,
  isPlayerOpen = false,
}) => {
  const [openMenu, setOpenMenu] = useState<MenuBarOpenMenu>(null);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const menuBarRef = useRef<HTMLDivElement>(null);

  // Close menus on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const shortcutActionsRef = useRef({
    onScanSamba,
    setActiveTab,
    onSelectViewMediaType,
    onOpenApiDebugger,
    onOpenCommandPalette,
    onOpenShortcuts,
    isPlayerOpen,
  });
  shortcutActionsRef.current = {
    onScanSamba,
    setActiveTab,
    onSelectViewMediaType,
    onOpenApiDebugger,
    onOpenCommandPalette,
    onOpenShortcuts,
    isPlayerOpen,
  };

  // Keyboard shortcut listener (stable registration via ref)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const actions = shortcutActionsRef.current;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (actions.onOpenCommandPalette) {
          e.preventDefault();
          actions.onOpenCommandPalette();
          return;
        }
      }

      // Check if inside input, select, or textarea
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl?.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetEl?.tagName || '')
      ) {
        return;
      }

      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey && !actions.isPlayerOpen) {
        if (actions.onOpenShortcuts) {
          e.preventDefault();
          actions.onOpenShortcuts();
          return;
        }
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        actions.onScanSamba();
      } else if ((e.metaKey || e.ctrlKey) && e.key === '1') {
        e.preventDefault();
        actions.setActiveTab('search');
        if (actions.onSelectViewMediaType) actions.onSelectViewMediaType('all');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '2') {
        e.preventDefault();
        actions.setActiveTab('search');
        if (actions.onSelectViewMediaType) actions.onSelectViewMediaType('series');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '3') {
        e.preventDefault();
        actions.setActiveTab('search');
        if (actions.onSelectViewMediaType) actions.onSelectViewMediaType('movie');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '4') {
        e.preventDefault();
        actions.setActiveTab('search');
        if (actions.onSelectViewMediaType) actions.onSelectViewMediaType('album');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '5') {
        e.preventDefault();
        actions.setActiveTab('explorer');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '6') {
        e.preventDefault();
        actions.setActiveTab('sqlite-vault');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '7') {
        e.preventDefault();
        actions.setActiveTab('stats');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        if (actions.onOpenApiDebugger) {
          e.preventDefault();
          actions.onOpenApiDebugger();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleMenuClick = (menu: 'file' | 'edit' | 'view' | 'help', e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    setOpenMenu(openMenu === menu ? null : menu);
  };

  const handleMenuHover = (menu: 'file' | 'edit' | 'view' | 'help') => {
    if (openMenu !== null) {
      setOpenMenu(menu);
    }
  };

  const executeAction = (action: () => void) => {
    setOpenMenu(null);
    action();
  };

  return (
    <>
      <div
        ref={menuBarRef}
        className="bg-slate-950 border-b border-slate-800 text-xs select-none relative z-50 text-slate-300 font-sans shadow-md"
      >
        {/* ROW 1: High-Level Management (Desktop menus + Search, Explorer, Mounts + Server status) */}
        <div className="border-b border-slate-800/80 bg-slate-950 px-3 sm:px-6 lg:px-8 py-1 flex flex-wrap items-center justify-between gap-2 min-h-[38px]">
          {/* Left Menus: File, Edit, View, Help */}
          <MenuBarDropdowns
            openMenu={openMenu}
            activeTab={activeTab}
            selectedMediaType={selectedMediaType}
            isQuickSyncing={isQuickSyncing}
            isAllExpanded={isAllExpanded}
            onMenuClick={handleMenuClick}
            onMenuHover={handleMenuHover}
            executeAction={executeAction}
            setActiveTab={setActiveTab}
            onSelectViewMediaType={onSelectViewMediaType}
            onScanSamba={onScanSamba}
            onQuickSync={onQuickSync}
            onOpenClassifierModal={onOpenClassifierModal}
            onOpenQuickMount={onOpenQuickMount}
            onOpenManualMatch={onOpenManualMatch}
            onClearThumbnailCache={onClearThumbnailCache}
            onTriggerLocalImport={onTriggerLocalImport}
            onExportLibraryBackup={onExportLibraryBackup}
            onRefreshStatus={onRefreshStatus}
            onToggleExpandAll={onToggleExpandAll}
            onOpenApiDebugger={onOpenApiDebugger}
            onOpenHelpModal={() => setIsHelpModalOpen(true)}
            onOpenAboutModal={() => setIsAboutModalOpen(true)}
          />

          {/* Grouped Management Navigation (Library | Storage | System) */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Library */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 hidden xl:inline mr-0.5">
                Library
              </span>
              <button
                id="mgmt-nav-search-btn"
                onClick={() => {
                  setActiveTab('search');
                  if (onSelectViewMediaType) onSelectViewMediaType('all');
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'search' && selectedMediaType === 'all'
                    ? 'bg-indigo-600 text-white shadow-xs ring-1 ring-indigo-400/50'
                    : 'bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-indigo-400" />
                <span>Search</span>
              </button>
            </div>

            <span className="h-4 w-px bg-slate-800 hidden sm:inline-block" aria-hidden="true" />

            {/* Storage */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 hidden xl:inline mr-0.5">
                Storage
              </span>
              <button
                id="mgmt-nav-explorer-btn"
                onClick={() => setActiveTab('explorer')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'explorer'
                    ? 'bg-emerald-600 text-white shadow-xs ring-1 ring-emerald-400/50'
                    : 'bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800'
                }`}
              >
                <FolderTree className="w-3.5 h-3.5 text-emerald-400" />
                <span>Explorer</span>
              </button>

              <button
                id="mgmt-nav-mounts-btn"
                onClick={() => setActiveTab('samba-mount')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'samba-mount'
                    ? 'bg-amber-600 text-white shadow-xs ring-1 ring-amber-400/50'
                    : 'bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800'
                }`}
              >
                <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                <span>Mounts</span>
              </button>
            </div>

            <span className="h-4 w-px bg-slate-800 hidden sm:inline-block" aria-hidden="true" />

            {/* System */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 hidden xl:inline mr-0.5">
                System
              </span>
              <button
                id="mgmt-nav-console-btn"
                onClick={() => setActiveTab('console')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'console'
                    ? 'bg-cyan-600 text-white shadow-xs ring-1 ring-cyan-400/50'
                    : 'bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                <span>Console</span>
              </button>

              <button
                id="mgmt-nav-settings-btn"
                onClick={() => setActiveTab('settings')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-indigo-600 text-white shadow-xs ring-1 ring-indigo-400/50'
                    : 'bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800'
                }`}
              >
                <Settings className="w-3.5 h-3.5 text-indigo-400" />
                <span>Settings</span>
              </button>
            </div>
          </div>

          {/* Right Status Summary & Quick Command Trigger */}
          <div className="flex items-center space-x-2 text-[11px] text-slate-400 font-mono">
            {onOpenCommandPalette && (
              <button
                type="button"
                id="mgmt-nav-cmd-palette-btn"
                onClick={onOpenCommandPalette}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white transition-colors cursor-pointer"
                title="Open Quick Command Palette (Cmd+K / Ctrl+K)"
              >
                <Command className="w-3 h-3 text-indigo-400" />
                <span className="hidden md:inline font-sans font-medium">Search Vault</span>
                <kbd className="px-1 py-0.2 bg-slate-950 border border-slate-700 rounded text-[10px] text-slate-400">
                  ⌘K
                </kbd>
              </button>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800">
              <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span className="truncate max-w-[130px] md:max-w-none text-slate-300 font-mono">
                {sambaConfig.enabled === false
                  ? (sambaConfig.hostPath || sambaConfig.mountPath || '/Volumes/media')
                  : (sambaConfig.hostPath || sambaConfig.mountPath)
                  ? (sambaConfig.hostPath || sambaConfig.mountPath)
                  : sambaConfig.server
                  ? `//${sambaConfig.server}/${sambaConfig.share || 'media'}`
                  : 'No Share Configured'}
              </span>
            </span>
          </div>
        </div>

        {/* ROW 2: Responsive Grid for Content Categories */}
        <MenuBarCategoryNav
          activeTab={activeTab}
          selectedMediaType={selectedMediaType}
          setActiveTab={setActiveTab}
          onSelectViewMediaType={onSelectViewMediaType}
        />
      </div>

      <MenuBarModals
        isHelpModalOpen={isHelpModalOpen}
        onCloseHelpModal={() => setIsHelpModalOpen(false)}
        isAboutModalOpen={isAboutModalOpen}
        onCloseAboutModal={() => setIsAboutModalOpen(false)}
      />
    </>
  );
});
