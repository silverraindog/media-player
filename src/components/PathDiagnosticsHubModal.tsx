import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Code, Compass, FileJson, Loader2, Search, Terminal, X } from 'lucide-react';
import { SambaConfig, SambaShareNode } from '../types';
import { ErrorBoundary } from './ErrorBoundary';

const PathTesterModal = lazy(() =>
  import('./PathTesterModal').then((m) => ({ default: m.PathTesterModal }))
);
const VerbosePathResolutionModal = lazy(() =>
  import('./VerbosePathResolutionModal').then((m) => ({ default: m.VerbosePathResolutionModal }))
);
const DebugPathResolutionModal = lazy(() =>
  import('./DebugPathResolutionModal').then((m) => ({ default: m.DebugPathResolutionModal }))
);
const PathIntegrityDiagnosticModal = lazy(() =>
  import('./PathIntegrityDiagnosticModal').then((m) => ({
    default: m.PathIntegrityDiagnosticModal,
  }))
);
const JsonPathInspectorModal = lazy(() =>
  import('./JsonPathInspectorModal').then((m) => ({ default: m.JsonPathInspectorModal }))
);

export type PathDiagnosticsTab = 'tester' | 'verbose' | 'debug' | 'integrity' | 'json';

export interface PathDiagnosticsHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: PathDiagnosticsTab;
  initialPath?: string;
  defaultShare?: string;
  autoRunDebug?: boolean;
  sambaTree?: SambaShareNode[];
  sambaConfig?: SambaConfig;
  setSambaTree?: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  lastDiscoveredPaths?: string[];
  mediaLibrary?: any[];
  onSendToTraces?: (path: string) => void;
}

interface TabDefinition {
  id: PathDiagnosticsTab;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresVaultContext?: boolean;
}

const TABS: TabDefinition[] = [
  {
    id: 'tester',
    label: 'Path Tester',
    description: 'Validate and sanitize UNC, SMB, and local paths against naming rules.',
    icon: Code,
  },
  {
    id: 'verbose',
    label: 'Verbose Trace',
    description: 'Inspect raw bytes, hidden whitespace, and step-by-step backend resolution.',
    icon: Search,
  },
  {
    id: 'debug',
    label: 'Artifact Debug',
    description: 'Check filesystem metadata and scan parent folders for encoding mismatches.',
    icon: Terminal,
  },
  {
    id: 'integrity',
    label: 'Vault Integrity',
    description: 'Audit and repair dirty paths across the loaded Samba directory tree.',
    icon: Compass,
    requiresVaultContext: true,
  },
  {
    id: 'json',
    label: 'JSON Logs',
    description: 'Review and export captured path resolution and scan debug entries.',
    icon: FileJson,
  },
];

export const PathDiagnosticsHubModal: React.FC<PathDiagnosticsHubModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'tester',
  initialPath = '',
  defaultShare = 'media',
  autoRunDebug = true,
  sambaTree,
  sambaConfig,
  setSambaTree,
  lastDiscoveredPaths,
  mediaLibrary,
  onSendToTraces,
}) => {
  const hasVaultContext = Boolean(sambaTree && sambaConfig && setSambaTree);
  const visibleTabs = TABS.filter((tab) => !tab.requiresVaultContext || hasVaultContext);
  const resolveTab = (requested: PathDiagnosticsTab): PathDiagnosticsTab => {
    if (requested === 'integrity' && !hasVaultContext) return 'tester';
    return requested;
  };

  const [activeTab, setActiveTab] = useState<PathDiagnosticsTab>(() => resolveTab(initialTab));

  useEffect(() => {
    if (isOpen) {
      setActiveTab(resolveTab(initialTab));
    }
  }, [isOpen, initialTab, hasVaultContext]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeMeta = visibleTabs.find((t) => t.id === activeTab) || visibleTabs[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="path-diagnostics-hub-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[90vh] bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-0 border-b border-slate-800 bg-slate-950/80 shrink-0">
          <div className="flex items-start justify-between gap-3 pb-3">
            <div className="min-w-0">
              <h2
                id="path-diagnostics-hub-title"
                className="text-base font-bold text-white tracking-tight"
              >
                Path Diagnostics
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 truncate">{activeMeta.description}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close path diagnostics"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            className="flex items-center gap-1 overflow-x-auto -mb-px"
            role="tablist"
            aria-label="Path diagnostic tools"
          >
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-indigo-400 text-white bg-slate-900/80'
                      : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/40'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-indigo-400' : 'text-slate-500'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <ErrorBoundary tabName="Path Diagnostics">
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                  <span>Loading diagnostic tool...</span>
                </div>
              }
            >
              {activeTab === 'tester' && (
                <PathTesterModal
                  isOpen
                  embedded
                  onClose={onClose}
                  initialPath={initialPath}
                  onSendToTraces={onSendToTraces}
                />
              )}
              {activeTab === 'verbose' && (
                <VerbosePathResolutionModal
                  isOpen
                  embedded
                  onClose={onClose}
                  initialPath={initialPath}
                  defaultShare={defaultShare}
                />
              )}
              {activeTab === 'debug' && (
                <DebugPathResolutionModal
                  isOpen
                  embedded
                  onClose={onClose}
                  targetPath={initialPath}
                  autoRun={autoRunDebug}
                />
              )}
              {activeTab === 'integrity' && sambaTree && sambaConfig && setSambaTree && (
                <PathIntegrityDiagnosticModal
                  isOpen
                  embedded
                  onClose={onClose}
                  sambaTree={sambaTree}
                  sambaConfig={sambaConfig}
                  setSambaTree={setSambaTree}
                  lastDiscoveredPaths={lastDiscoveredPaths}
                  mediaLibrary={mediaLibrary}
                />
              )}
              {activeTab === 'json' && (
                <JsonPathInspectorModal isOpen embedded onClose={onClose} />
              )}
            </Suspense>
          </ErrorBoundary>
        </div>
      </div>
    </div>
  );
};
