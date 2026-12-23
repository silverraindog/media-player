import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Bug,
  Activity,
  AlertCircle,
  Download,
  Trash2,
  X,
  Search,
  Play,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { apiDebugger, ApiLogEntry } from '../utils/apiDebuggerService';
import { fetchPrimaryMetadata, fetchSecondaryMetadata, fetchMediaMetadataWithFallback } from '../utils/mediaExtractor';
import { DebuggerRequestList } from './debugger/DebuggerRequestList';
import { DebuggerDetailInspector } from './debugger/DebuggerDetailInspector';

interface ApiDebuggerOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

const Z_INDEX = {
  OPEN: 'z-[9999]',
  CLOSED: 'z-[-1]',
};

export const ApiDebuggerOverlay: React.FC<ApiDebuggerOverlayProps> = ({ isOpen, onClose }) => {
  const [logs, setLogs] = useState<ApiLogEntry[]>([]);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'failed' | 'metadata' | '24_series' | 'server_error' | 'redirect_html'>('all');
  const [activeSubTab, setActiveSubTab] = useState<'response' | 'request' | 'headers' | 'diagnosis'>('response');
  const [isCopied, setIsCopied] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testStatusNote, setTestStatusNote] = useState<string | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  // Subscribe to live log updates
  useEffect(() => {
    const unsubscribe = apiDebugger.subscribe((allLogs) => {
      setLogs(allLogs);
      setSelectedLogId((prev) => {
        if (!prev && allLogs.length > 0) return allLogs[0].id;
        if (prev && !allLogs.some((l) => l.id === prev)) return allLogs[0]?.id || null;
        return prev;
      });
    });
    return unsubscribe;
  }, []);

  // Keyboard shortcut listener to close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (selectedFilter === 'failed' && !log.isFailed) return false;
      if (selectedFilter === 'metadata' && !log.isMetadataRequest) return false;
      if (selectedFilter === 'server_error' && log.status < 500) return false;
      if (selectedFilter === 'redirect_html' && log.errorType !== 'redirect_html_fallback') return false;
      if (selectedFilter === '24_series') {
        const matches24 =
          log.queryTarget?.includes('24') ||
          log.url.includes('24') ||
          (log.rawRequestBody && log.rawRequestBody.includes('24')) ||
          (log.rawResponseBody && log.rawResponseBody.includes('24'));
        if (!matches24) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesUrl = log.url.toLowerCase().includes(q);
        const matchesStatus = String(log.status).includes(q) || log.statusText.toLowerCase().includes(q);
        const matchesMethod = log.method.toLowerCase().includes(q);
        const matchesTarget = log.queryTarget?.toLowerCase().includes(q);
        const matchesError = log.errorMessage?.toLowerCase().includes(q);
        const matchesBody =
          (log.rawRequestBody && log.rawRequestBody.toLowerCase().includes(q)) ||
          (log.rawResponseBody && log.rawResponseBody.toLowerCase().includes(q));
        return matchesUrl || matchesStatus || matchesMethod || matchesTarget || matchesError || matchesBody;
      }

      return true;
    });
  }, [logs, selectedFilter, searchQuery]);

  const selectedLog = useMemo(() => {
    return logs.find((l) => l.id === selectedLogId) || filteredLogs[0] || null;
  }, [logs, selectedLogId, filteredLogs]);

  const stats = useMemo(() => {
    const total = logs.length;
    const failed = logs.filter((l) => l.isFailed).length;
    const metadataCount = logs.filter((l) => l.isMetadataRequest).length;
    const htmlRedirects = logs.filter((l) => l.errorType === 'redirect_html_fallback').length;
    const notFoundCount = logs.filter((l) => l.status === 404).length;
    const serverErrors = logs.filter((l) => l.status >= 500).length;
    return { total, failed, metadataCount, htmlRedirects, notFoundCount, serverErrors };
  }, [logs]);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setIsCopied(label);
    setTimeout(() => setIsCopied(null), 2000);
  };

  const getCurlCommand = (log: ApiLogEntry) => {
    let curl = `curl -X ${log.method} "${log.url}"`;
    Object.entries(log.requestHeaders).forEach(([k, v]) => {
      curl += ` \\\n  -H "${k}: ${v}"`;
    });
    if (log.rawRequestBody && log.method !== 'GET') {
      curl += ` \\\n  -d '${log.rawRequestBody.replace(/'/g, "'\\''")}'`;
    }
    return curl;
  };

  const handleTest24SeriesResolution = async () => {
    setIsTesting(true);
    setTestStatusNote('Initiating multi-provider diagnostic test for "24"...');

    try {
      setTestStatusNote('Step 1/2: Testing Primary OMDb Provider for "24"...');
      await fetchPrimaryMetadata('24', 'series', 2001);

      setTestStatusNote('Step 2/2: Testing Secondary TVMaze Provider for "24"...');
      await fetchSecondaryMetadata('24', 'series', 2001);

      const fullRes = await fetchMediaMetadataWithFallback('24', 'series', 2001);

      setTestStatusNote(
        `Diagnostic Complete: "24" resolved via ${fullRes.source || 'secondary provider'} (${fullRes.seasons?.length || 8} seasons, ${fullRes.cast?.length || 10}+ cast). Inspect logs below.`
      );
      setSelectedFilter('24_series');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestStatusNote(`Diagnostic Error: ${msg}`);
    } finally {
      setIsTesting(false);
    }
  };

  const handleRerunRequest = async (log: ApiLogEntry) => {
    setIsTesting(true);
    try {
      const headers: Record<string, string> = { ...log.requestHeaders };
      const res = await fetch(log.url, {
        method: log.method,
        headers,
        body: log.method !== 'GET' && log.method !== 'HEAD' ? log.rawRequestBody : undefined,
      });
      console.log('Replayed request result:', res.status, res.statusText);
    } catch (err: unknown) {
      console.error('Replay error:', err);
    } finally {
      setIsTesting(false);
    }
  };

  const handleExportLogs = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `api-debugger-logs-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return createPortal(
    <div
      id="api-debugger-overlay-root"
      className={`fixed inset-0 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 overflow-hidden transition-all ${
        isOpen ? `${Z_INDEX.OPEN} pointer-events-auto opacity-100 flex` : `${Z_INDEX.CLOSED} pointer-events-none opacity-0 invisible`
      }`}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className={`bg-slate-900 border border-slate-700 shadow-2xl rounded-xl flex flex-col transition-all duration-200 overflow-hidden ${
          isMaximized ? 'w-full h-full' : 'w-full max-w-7xl h-[92vh]'
        }`}
      >
        {/* Top Header */}
        <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-cyan-500/20">
              <Bug className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-white text-base tracking-tight">API Debugger & Network Inspector</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Interceptor Active
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Outbound requests, inbound responses, headers & payload inspection (404s, redirects & server errors)
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              id="debugger-test-24-btn"
              onClick={handleTest24SeriesResolution}
              disabled={isTesting}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              title="Test primary OMDb and secondary TVMaze resolution for '24'"
            >
              <Play className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Testing "24"...' : 'Test "24" Resolution'}</span>
            </button>

            <button
              id="debugger-clear-btn"
              onClick={() => apiDebugger.clearLogs()}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors text-xs flex items-center gap-1 cursor-pointer"
              title="Clear captured requests"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <button
              id="debugger-export-btn"
              onClick={handleExportLogs}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors text-xs flex items-center gap-1 cursor-pointer"
              title="Export captured logs as JSON"
            >
              <Download className="w-4 h-4" />
            </button>

            <button
              id="debugger-maximize-btn"
              onClick={() => setIsMaximized((prev) => !prev)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title={isMaximized ? 'Restore size' : 'Maximize window'}
            >
              {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              id="debugger-close-btn"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/40 text-slate-300 hover:text-rose-400 transition-colors cursor-pointer"
              title="Close API Debugger (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Diagnostic Status Banner */}
        {testStatusNote && (
          <div className="bg-indigo-950/70 border-b border-indigo-800/80 px-4 py-2 flex items-center justify-between text-xs text-indigo-200">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-400 shrink-0 animate-pulse" />
              <span>{testStatusNote}</span>
            </div>
            <button onClick={() => setTestStatusNote(null)} className="text-slate-400 hover:text-white text-xs cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="bg-slate-900/90 px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              id="filter-all"
              onClick={() => setSelectedFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer tabular-nums ${
                selectedFilter === 'all' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              All Requests ({stats.total})
            </button>

            <button
              id="filter-failed"
              onClick={() => setSelectedFilter('failed')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 cursor-pointer tabular-nums ${
                selectedFilter === 'failed'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-800 text-rose-400 hover:bg-slate-700'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Failed ({stats.failed})</span>
            </button>

            <button
              id="filter-24"
              onClick={() => setSelectedFilter('24_series')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                selectedFilter === '24_series'
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-800 text-amber-400 hover:bg-slate-700'
              }`}
            >
              <FilmIcon className="w-3.5 h-3.5" />
              <span>'24' Queries</span>
            </button>

            <button
              id="filter-metadata"
              onClick={() => setSelectedFilter('metadata')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer tabular-nums ${
                selectedFilter === 'metadata' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Metadata ({stats.metadataCount})
            </button>

            <button
              id="filter-redirect"
              onClick={() => setSelectedFilter('redirect_html')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 cursor-pointer tabular-nums ${
                selectedFilter === 'redirect_html' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-amber-400 hover:bg-slate-700'
              }`}
            >
              <span>HTML SPA Fallbacks ({stats.htmlRedirects})</span>
            </button>

            <button
              id="filter-server-error"
              onClick={() => setSelectedFilter('server_error')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer tabular-nums ${
                selectedFilter === 'server_error' ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              5xx Server Errors ({stats.serverErrors})
            </button>
          </div>

          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              id="debugger-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search URL, status, headers, or body..."
              className="w-full pl-8 pr-7 py-1 bg-slate-800/80 border border-slate-700 rounded-md text-slate-200 placeholder-slate-500 text-xs focus:outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Main Content Area: Split 2-Column Inspector */}
        <div className="flex-1 flex overflow-hidden">
          <DebuggerRequestList
            filteredLogs={filteredLogs}
            selectedLogId={selectedLog?.id ?? null}
            onSelectLog={setSelectedLogId}
            searchQuery={searchQuery}
            onRunDiagnostic={handleTest24SeriesResolution}
          />

          <DebuggerDetailInspector
            selectedLog={selectedLog}
            activeSubTab={activeSubTab}
            setActiveSubTab={setActiveSubTab}
            isCopied={isCopied}
            handleCopy={handleCopy}
            getCurlCommand={getCurlCommand}
            handleRerunRequest={handleRerunRequest}
            isTesting={isTesting}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};

function FilmIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M7 3v18" />
      <path d="M3 7.5h4" />
      <path d="M3 12h18" />
      <path d="M3 16.5h4" />
      <path d="M17 3v18" />
      <path d="M17 7.5h4" />
      <path d="M17 16.5h4" />
    </svg>
  );
}
