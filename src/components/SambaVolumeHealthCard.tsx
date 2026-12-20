import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Activity, ShieldCheck, Wifi, AlertTriangle, RefreshCw, Zap, Server, ChevronDown, ChevronUp } from 'lucide-react';
import { SambaConfig, SambaShareNode } from '../types';
import { probeLocalNetwork } from '../utils/tauriBridge';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';

interface SambaVolumeHealthCardProps {
  sambaConfig: SambaConfig;
  sambaTree: SambaShareNode[];
  isScanningOrSyncing: boolean;
  className?: string;
}

interface LatencySample {
  time: string;
  latencyMs: number;
}

export const SambaVolumeHealthCard: React.FC<SambaVolumeHealthCardProps> = ({
  sambaConfig,
  sambaTree,
  isScanningOrSyncing,
  className = '',
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [latency, setLatency] = useState<number | null>(null);
  const [status, setStatus] = useState<'checking' | 'active' | 'warning' | 'disconnected'>('checking');
  const [history, setHistory] = useState<LatencySample[]>([]);

  const fileCount = useMemo(() => {
    let count = 0;
    const walk = (nodes: SambaShareNode[]) => {
      for (const n of nodes) {
        if (n.type === 'file') count++;
        if (n.children) walk(n.children);
      }
    };
    walk(sambaTree);
    return count;
  }, [sambaTree]);

  const appendLatencySample = useCallback((measuredMs: number) => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setHistory((prev) => {
      const sliced = prev.length >= 15 ? prev.slice(1) : prev;
      return [...sliced, { time: now, latencyMs: measuredMs }];
    });
  }, []);

  // Network probe for real latency
  const runNetworkProbe = useCallback(async () => {
    if (sambaConfig.enabled === false) {
      setLatency(null);
      setStatus('active');
      return;
    }

    if (!sambaConfig.server) {
      setLatency(null);
      setStatus('disconnected');
      return;
    }

    try {
      const res = await probeLocalNetwork(sambaConfig.server, sambaConfig.port || 445);
      if (res.reachable && typeof res.latencyMs === 'number' && res.latencyMs >= 0) {
        setLatency(res.latencyMs);
        setStatus(res.latencyMs > 150 ? 'warning' : 'active');
        appendLatencySample(res.latencyMs);
      } else {
        setLatency(null);
        setStatus('warning');
      }
    } catch (err) {
      console.warn('[SambaVolumeHealthCard] Network probe failed:', err);
      setLatency(null);
      setStatus('warning');
    }
  }, [sambaConfig.enabled, sambaConfig.server, sambaConfig.port, appendLatencySample]);

  useEffect(() => {
    runNetworkProbe();

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      runNetworkProbe();
    }, isScanningOrSyncing ? 4000 : 12000);

    return () => clearInterval(interval);
  }, [runNetworkProbe, isScanningOrSyncing]);

  const avgLatency = useMemo(() => {
    if (history.length === 0) return null;
    return Math.round(history.reduce((acc, d) => acc + d.latencyMs, 0) / history.length);
  }, [history]);

  const badgeColor = {
    checking: 'bg-slate-800 text-slate-400',
    active: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/20',
    warning: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/20',
    disconnected: 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/20',
  }[status];

  const transportProtocol =
    sambaConfig.enabled === false
      ? 'Direct Host FS'
      : sambaConfig.server
      ? `SMB TCP :${sambaConfig.port || 445}`
      : '—';

  const transportDetail =
    sambaConfig.enabled === false
      ? 'Local OS directory reads'
      : sambaConfig.server
      ? 'Socket reachability probe'
      : 'Not configured';

  return (
    <div className={`rounded-2xl border border-slate-800/80 bg-slate-900/90 backdrop-blur-md shadow-lg overflow-hidden transition-all duration-300 ${className}`}>
      {/* Header Panel */}
      <div className="p-4 flex items-center justify-between gap-4 border-b border-slate-800/60">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            <Activity className="w-4.5 h-4.5" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
              <span>Samba Share Volume Health</span>
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${badgeColor}`}>
                {status === 'checking' && 'POLLING'}
                {status === 'active' && 'MOUNT HEALTHY'}
                {status === 'warning' && 'UNREACHABLE / HIGH LATENCY'}
                {status === 'disconnected' && 'UNMOUNTED / OFFLINE'}
              </span>
            </h4>
            <p className="text-[11px] text-slate-400">
              {sambaConfig.enabled === false
                ? `Direct Host Access: ${sambaConfig.hostPath || 'Local Filesystem'}`
                : `SMB Monitor //${sambaConfig.server || 'unconfigured'}/${sambaConfig.share || 'share'}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={runNetworkProbe}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
            title="Force refresh network probe"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
          >
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expanded Metrics & Measured Latency Timeline */}
      {isExpanded && (
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {/* Measured Latency */}
            <div className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-1">
              <div className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-1">
                <Wifi className="w-3 h-3 text-cyan-400 shrink-0" />
                <span>SMB Latency</span>
              </div>
              <div className="text-lg font-extrabold text-white font-mono">
                {sambaConfig.enabled === false
                  ? 'Local FS'
                  : status === 'disconnected' || latency === null
                  ? '—'
                  : `${latency} ms`}
              </div>
              <div className="text-[9px] text-slate-400 truncate">
                {avgLatency !== null
                  ? `Avg: ${avgLatency} ms · ${avgLatency < 30 ? 'Low Latency' : 'Elevated Delay'}`
                  : sambaConfig.enabled === false
                  ? 'No network hop'
                  : 'Waiting for probe'}
              </div>
            </div>

            {/* Indexed Files */}
            <div className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-1">
              <div className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-1">
                <Zap className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>Indexed Files</span>
              </div>
              <div className="text-lg font-extrabold text-emerald-400 font-mono">
                {fileCount > 0 ? fileCount.toLocaleString() : '—'}
              </div>
              <div className="text-[9px] text-slate-400 truncate">
                {isScanningOrSyncing ? 'Active catalog traversal' : 'Entries in share tree'}
              </div>
            </div>

            {/* Measured I/O Throughput (honest dash when not instrumented) */}
            <div className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-1">
              <div className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-1">
                <Server className="w-3 h-3 text-purple-400 shrink-0" />
                <span>Disk Throughput</span>
              </div>
              <div className="text-lg font-extrabold text-slate-300 font-mono">
                —
              </div>
              <div className="text-[9px] text-slate-400 truncate">
                Not metered via probe
              </div>
            </div>

            {/* Connection Transport */}
            <div className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-1">
              <div className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-indigo-400 shrink-0" />
                <span>Transport</span>
              </div>
              <div className="text-sm font-extrabold text-indigo-300 truncate font-mono">
                {transportProtocol}
              </div>
              <div className="text-[9px] text-slate-400 truncate">
                {transportDetail}
              </div>
            </div>
          </div>

          {/* Measured Latency Timeline */}
          {history.length > 1 && (
            <div className="p-3.5 bg-slate-950 border border-slate-800/80 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="font-bold flex items-center gap-1">
                  <Activity className="w-3 h-3 text-cyan-400" />
                  Measured SMB Probe Latency Timeline (ms)
                </span>
                <span className="font-mono text-slate-500">
                  {history.length} probe samples
                </span>
              </div>

              <div className="w-full h-24">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={history} margin={{ top: 5, right: 5, left: -25, bottom: 5 }}>
                    <defs>
                      <linearGradient id="colorLatency" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="time" hide />
                    <YAxis fontSize={9} stroke="#475569" tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                      labelStyle={{ color: '#94a3b8', fontSize: '10px' }}
                      itemStyle={{ color: '#f8fafc', fontSize: '11px' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="latencyMs"
                      stroke="#06b6d4"
                      strokeWidth={1.5}
                      fillOpacity={1}
                      fill="url(#colorLatency)"
                      name="Probe Latency (ms)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Quick Warning / Help Overlay */}
          {status === 'warning' && (
            <div className="p-3.5 bg-amber-950/20 border border-amber-500/20 rounded-xl flex items-start gap-2.5 text-xs text-amber-300">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Slow or unreachable Samba socket response detected.</span>
                If reading directories is lagging or timing out, verify the host IP, port 445 firewall rules, or traversal depth limits in Mount Hub.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
