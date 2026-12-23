import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileCode,
  Activity,
  Copy,
  RotateCw,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { ApiLogEntry } from '../../utils/apiDebuggerService';

export interface DebuggerDetailInspectorProps {
  selectedLog: ApiLogEntry | null;
  activeSubTab: 'response' | 'request' | 'headers' | 'diagnosis';
  setActiveSubTab: (tab: 'response' | 'request' | 'headers' | 'diagnosis') => void;
  isCopied: string | null;
  handleCopy: (text: string, label: string) => void;
  getCurlCommand: (log: ApiLogEntry) => string;
  handleRerunRequest: (log: ApiLogEntry) => void;
  isTesting: boolean;
}

export const DebuggerDetailInspector: React.FC<DebuggerDetailInspectorProps> = ({
  selectedLog,
  activeSubTab,
  setActiveSubTab,
  isCopied,
  handleCopy,
  getCurlCommand,
  handleRerunRequest,
  isTesting,
}) => {
  if (!selectedLog) {
    return (
      <div className="hidden sm:flex flex-1 flex-col bg-slate-950 items-center justify-center text-slate-500 text-xs">
        <Activity className="w-8 h-8 mb-2 opacity-20 text-slate-400" />
        <p>Select a request from the list to view headers, payloads, and traces.</p>
      </div>
    );
  }

  return (
    <div className="hidden sm:flex flex-1 flex-col bg-slate-950 overflow-hidden">
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Selected Request Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center space-x-2 mb-1">
                <span className="px-2 py-0.5 rounded font-mono font-bold text-xs bg-slate-800 text-indigo-300 border border-slate-700">
                  {selectedLog.method}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-mono font-bold text-xs flex items-center gap-1 ${
                    selectedLog.status >= 200 && selectedLog.status < 300 && selectedLog.responseType !== 'html'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  {selectedLog.status === 0 ? 'Network Failure' : `${selectedLog.status} ${selectedLog.statusText}`}
                </span>

                {selectedLog.redirected && (
                  <span className="px-2 py-0.5 rounded text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Redirected
                  </span>
                )}

                <span className="text-xs text-slate-400 font-mono">
                  Duration: {selectedLog.durationMs}ms • {new Date(selectedLog.timestamp).toLocaleTimeString()}
                </span>
              </div>

              <div className="text-sm font-mono text-slate-200 break-all select-all">
                {selectedLog.url}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex items-center space-x-2 shrink-0">
              <button
                onClick={() => handleCopy(getCurlCommand(selectedLog), 'curl')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded text-xs font-mono flex items-center gap-1 transition-colors cursor-pointer"
                title="Copy as cURL"
              >
                {isCopied === 'curl' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{isCopied === 'curl' ? 'Copied' : 'cURL'}</span>
              </button>

              <button
                onClick={() => handleRerunRequest(selectedLog)}
                disabled={isTesting}
                className="px-2.5 py-1 bg-indigo-600/90 hover:bg-indigo-600 text-white rounded text-xs flex items-center gap-1 transition-colors cursor-pointer"
                title="Replay this request"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                <span>Replay</span>
              </button>
            </div>
          </div>

          {/* Failure Diagnostic Insight Banner */}
          {selectedLog.isFailed && (
            <div className="mt-3 p-3 rounded-lg bg-rose-950/40 border border-rose-800/80 text-xs text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-rose-300 uppercase tracking-wide">
                  {selectedLog.errorType === 'redirect_html_fallback'
                    ? 'Root Cause: Desktop / Tauri HTML SPA Fallback'
                    : selectedLog.status === 404
                    ? 'Root Cause: 404 Not Found'
                    : selectedLog.status >= 500
                    ? 'Root Cause: 500 Server Error'
                    : selectedLog.errorMessage || 'Failure Detected'}
                </div>
                <p className="mt-1 text-slate-300 leading-relaxed">
                  {selectedLog.diagnosticNote || selectedLog.errorMessage}
                </p>
                {selectedLog.errorType === 'redirect_html_fallback' && (
                  <div className="mt-2 p-2 rounded bg-slate-900/90 border border-slate-800 text-[11px] text-amber-200">
                    <strong>Fallback Mitigation:</strong> The media extraction service automatically redirects this query to the secondary metadata provider (TVMaze / TMDB), bypassing the HTML response and resolving the full media record.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sub-Tabs: Response, Request, Headers, Diagnosis */}
          <div className="flex space-x-1 mt-3 border-b border-slate-800 text-xs">
            <button
              onClick={() => setActiveSubTab('response')}
              className={`px-3 py-1.5 font-medium border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'response'
                  ? 'border-indigo-500 text-indigo-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Inbound Response Body</span>
            </button>

            <button
              onClick={() => setActiveSubTab('request')}
              className={`px-3 py-1.5 font-medium border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'request'
                  ? 'border-indigo-500 text-indigo-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Outbound Request Payload</span>
            </button>

            <button
              onClick={() => setActiveSubTab('headers')}
              className={`px-3 py-1.5 font-medium border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'headers'
                  ? 'border-indigo-500 text-indigo-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>Headers (Inbound & Outbound)</span>
            </button>

            <button
              onClick={() => setActiveSubTab('diagnosis')}
              className={`px-3 py-1.5 font-medium border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'diagnosis'
                  ? 'border-indigo-500 text-indigo-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Pipeline Trace</span>
            </button>
          </div>
        </div>

        {/* Sub-Tab Content */}
        <div className="flex-1 p-4 overflow-y-auto text-xs font-mono">
          {/* TAB 1: Inbound Response */}
          {activeSubTab === 'response' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>
                  Response Type: <strong className="text-slate-200 uppercase">{selectedLog.responseType}</strong>
                  {selectedLog.responseHeaders['content-type'] && ` (${selectedLog.responseHeaders['content-type']})`}
                </span>
                <button
                  onClick={() => handleCopy(selectedLog.rawResponseBody || '', 'body')}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  {isCopied === 'body' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{isCopied === 'body' ? 'Copied' : 'Copy Body'}</span>
                </button>
              </div>

              {/* Display JSON or Raw Text or HTML */}
              {selectedLog.responseType === 'html' ? (
                <div className="p-3 bg-slate-900 border border-amber-700/60 rounded-lg text-amber-300 text-xs whitespace-pre-wrap overflow-x-auto max-h-[500px]">
                  <div className="text-[11px] font-bold text-amber-400 mb-2 border-b border-amber-800/60 pb-1">
                    ⚠️ HTML DOCUMENT RECEIVED (SPA ROUTER FALLBACK DETECTED):
                  </div>
                  {selectedLog.rawResponseBody}
                </div>
              ) : selectedLog.responseBody ? (
                <pre className="p-3 bg-slate-900 border border-slate-800 rounded-lg text-slate-200 text-xs whitespace-pre-wrap overflow-x-auto max-h-[500px]">
                  {JSON.stringify(selectedLog.responseBody, null, 2)}
                </pre>
              ) : (
                <pre className="p-3 bg-slate-900 border border-slate-800 rounded-lg text-slate-400 text-xs whitespace-pre-wrap overflow-x-auto max-h-[500px]">
                  {selectedLog.rawResponseBody || '[Empty Body]'}
                </pre>
              )}
            </div>
          )}

          {/* TAB 2: Outbound Request */}
          {activeSubTab === 'request' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>Outbound Payload ({selectedLog.method})</span>
                {selectedLog.rawRequestBody && (
                  <button
                    onClick={() => handleCopy(selectedLog.rawRequestBody || '', 'reqbody')}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    {isCopied === 'reqbody' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{isCopied === 'reqbody' ? 'Copied' : 'Copy Payload'}</span>
                  </button>
                )}
              </div>

              {selectedLog.requestBody ? (
                <pre className="p-3 bg-slate-900 border border-slate-800 rounded-lg text-indigo-200 text-xs whitespace-pre-wrap overflow-x-auto max-h-[500px]">
                  {JSON.stringify(selectedLog.requestBody, null, 2)}
                </pre>
              ) : selectedLog.rawRequestBody ? (
                <pre className="p-3 bg-slate-900 border border-slate-800 rounded-lg text-slate-300 text-xs whitespace-pre-wrap overflow-x-auto max-h-[500px]">
                  {selectedLog.rawRequestBody}
                </pre>
              ) : (
                <div className="p-4 bg-slate-900 border border-slate-800 rounded-lg text-slate-500 italic">
                  No request payload sent for this {selectedLog.method} request. Query parameters may be present in URL.
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Headers (Outbound & Inbound) */}
          {activeSubTab === 'headers' && (
            <div className="space-y-4">
              {/* Inbound Response Headers */}
              <div>
                <div className="text-xs font-bold text-slate-300 mb-1.5 flex items-center gap-1 text-emerald-400">
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>Inbound Response Headers ({Object.keys(selectedLog.responseHeaders).length})</span>
                </div>
                {Object.keys(selectedLog.responseHeaders).length > 0 ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs font-mono">
                      <tbody>
                        {Object.entries(selectedLog.responseHeaders).map(([key, val], idx) => (
                          <tr key={key} className={idx % 2 === 0 ? 'bg-slate-900/60' : 'bg-slate-950/60'}>
                            <td className="px-3 py-1.5 text-slate-400 font-bold border-r border-slate-800/80 w-1/3 select-all">
                              {key}
                            </td>
                            <td className="px-3 py-1.5 text-slate-200 break-all select-all">
                              {val}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-900/60 rounded-lg text-slate-500 italic">No response headers captured.</div>
                )}
              </div>

              {/* Outbound Request Headers */}
              <div>
                <div className="text-xs font-bold text-slate-300 mb-1.5 flex items-center gap-1 text-indigo-400">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Outbound Request Headers ({Object.keys(selectedLog.requestHeaders).length})</span>
                </div>
                {Object.keys(selectedLog.requestHeaders).length > 0 ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs font-mono">
                      <tbody>
                        {Object.entries(selectedLog.requestHeaders).map(([key, val], idx) => (
                          <tr key={key} className={idx % 2 === 0 ? 'bg-slate-900/60' : 'bg-slate-950/60'}>
                            <td className="px-3 py-1.5 text-slate-400 font-bold border-r border-slate-800/80 w-1/3 select-all">
                              {key}
                            </td>
                            <td className="px-3 py-1.5 text-slate-200 break-all select-all">
                              {val}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-900/60 rounded-lg text-slate-500 italic">No request headers recorded.</div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: Pipeline Trace & Diagnostic Step Breakdown */}
          {activeSubTab === 'diagnosis' && (
            <div className="space-y-3 font-sans">
              <div className="text-xs font-bold text-slate-300 mb-2">
                Metadata Extraction Lifecycle Trace
              </div>

              <div className="space-y-2 text-xs">
                {/* Step 1 */}
                <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg flex items-start gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                    1
                  </div>
                  <div>
                    <div className="font-bold text-slate-200">Outbound Dispatch</div>
                    <div className="text-slate-400 text-[11px] mt-0.5 font-mono">
                      {selectedLog.method} {selectedLog.url}
                    </div>
                    <div className="text-slate-500 text-[11px] mt-1">
                      Target Domain: {selectedLog.targetDomain} • Category: {selectedLog.category}
                    </div>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg flex items-start gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                    2
                  </div>
                  <div>
                    <div className="font-bold text-slate-200">Transport & Status Assessment</div>
                    <div className="text-slate-400 text-[11px] mt-0.5">
                      Status:{' '}
                      <span className="font-mono font-bold text-slate-200">
                        {selectedLog.status} {selectedLog.statusText}
                      </span>{' '}
                      (duration: {selectedLog.durationMs}ms)
                    </div>
                    <div className="text-slate-500 text-[11px] mt-1">
                      Redirected: {selectedLog.redirected ? 'Yes' : 'No'} • Response Type: {selectedLog.responseType}
                    </div>
                  </div>
                </div>

                {/* Step 3 */}
                <div
                  className={`p-3 rounded-lg flex items-start gap-2.5 ${
                    selectedLog.isFailed
                      ? 'bg-rose-950/30 border border-rose-800/60'
                      : 'bg-emerald-950/30 border border-emerald-800/60'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5 ${
                      selectedLog.isFailed
                        ? 'bg-rose-500/20 text-rose-400'
                        : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    3
                  </div>
                  <div>
                    <div className="font-bold text-slate-200">
                      {selectedLog.isFailed ? 'Failure Diagnosis' : 'Successful Resolution'}
                    </div>
                    <div className="text-slate-300 text-[11px] mt-1">
                      {selectedLog.diagnosticNote || 'Request completed with valid payload.'}
                    </div>
                  </div>
                </div>

                {/* Step 4: Fallback Provider Status */}
                <div className="p-3 bg-indigo-950/30 border border-indigo-800/60 rounded-lg flex items-start gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                    4
                  </div>
                  <div>
                    <div className="font-bold text-slate-200">Fallback Provider Architecture</div>
                    <div className="text-slate-400 text-[11px] mt-1">
                      If the primary provider (OMDb) returns 404, an HTML redirect, or is rejected, the media extraction service seamlessly queries the secondary provider (TVMaze / TMDB), guaranteeing complete metadata for series like <strong>'24'</strong>.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
