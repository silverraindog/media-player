import React, { useEffect, useRef, useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import * as d3 from 'd3';

export { ScanDiscoveryRatioChart } from './ScanDiscoveryRatioChart';
export type { ScanDiscoveryRatioChartProps } from './ScanDiscoveryRatioChart';

export interface ScannerProgressLogItem {
  id: string;
  timestamp: string;
  createdAt: number;
  itemNumber: number;
  rawPath: string;
  sanitizedPath: string;
  isDir: boolean;
  status: 'scanned' | 'permission_denied' | 'access_barrier' | 'error';
  systemErrorCode?: string;
  details?: string;
}

export interface D3SambaTreeNodeData {
  name: string;
  isDir?: boolean;
  error?: string;
  children?: D3SambaTreeNodeData[];
}

export interface D3SambaTreeVisualizerProps {
  data: D3SambaTreeNodeData;
  scannedCount: number;
  isActive: boolean;
}

export const D3SambaTreeVisualizer: React.FC<D3SambaTreeVisualizerProps> = ({
  data,
  scannedCount,
  isActive,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !containerRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const containerWidth = containerRef.current.clientWidth || 600;
    const containerHeight = 350;

    const root = d3.hierarchy<D3SambaTreeNodeData>(data);

    if (!root.children || root.children.length === 0) {
      const g = svg
        .append('g')
        .attr('transform', `translate(${containerWidth / 2}, ${containerHeight / 2})`);
      g.append('circle')
        .attr('r', 12)
        .attr('fill', '#1e293b')
        .attr('stroke', '#475569')
        .attr('stroke-width', 2);
      g.append('text')
        .attr('dy', '25')
        .attr('text-anchor', 'middle')
        .attr('fill', '#64748b')
        .attr('class', 'text-[11px] font-mono')
        .text('No active scan. Run deep sync to see tree.');
      return;
    }

    const treeLayout = d3.tree<D3SambaTreeNodeData>().nodeSize([28, 140]);
    const layoutRoot = treeLayout(root);

    let minX = Infinity;
    let maxX = -Infinity;
    layoutRoot.each((d) => {
      if (d.x < minX) minX = d.x;
      if (d.x > maxX) maxX = d.x;
    });

    const mainGroup = svg.append('g');

    const zoomBehavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.15, 3])
      .on('zoom', (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        mainGroup.attr('transform', event.transform.toString());
      });

    svg.call(zoomBehavior);

    const initialScale = 0.85;
    const initialX = 50;
    const initialY = containerHeight / 2 - ((minX + maxX) / 2) * initialScale;
    const initialTransform = d3.zoomIdentity.translate(initialX, initialY).scale(initialScale);

    svg.call(zoomBehavior.transform, initialTransform);

    const linkGenerator = d3
      .linkHorizontal<
        d3.HierarchyPointLink<D3SambaTreeNodeData>,
        d3.HierarchyPointNode<D3SambaTreeNodeData>
      >()
      .x((d) => d.y)
      .y((d) => d.x);

    mainGroup
      .append('g')
      .attr('fill', 'none')
      .attr('stroke', '#1e293b')
      .attr('stroke-width', 1.5)
      .selectAll<SVGPathElement, d3.HierarchyPointLink<D3SambaTreeNodeData>>('path')
      .data(layoutRoot.links())
      .enter()
      .append('path')
      .attr('d', (d) => linkGenerator(d) || '');

    const nodeG = mainGroup
      .append('g')
      .selectAll<SVGGElement, d3.HierarchyPointNode<D3SambaTreeNodeData>>('g')
      .data(layoutRoot.descendants())
      .enter()
      .append('g')
      .attr('transform', (d) => `translate(${d.y},${d.x})`);

    nodeG
      .append('circle')
      .attr('r', (d) => (d.depth === 0 ? 7 : 4))
      .attr('fill', (d) => {
        if (d.data.error) return '#ef4444';
        if (d.data.isDir) return '#10b981';
        return '#38bdf8';
      })
      .attr('stroke', (d) => {
        if (d.data.error) return '#fca5a5';
        if (d.data.isDir) return '#a7f3d0';
        return '#bae6fd';
      })
      .attr('stroke-width', 1.2)
      .style('cursor', 'pointer')
      .append('title')
      .text((d) => `${d.data.name}${d.data.error ? ` (${d.data.error})` : ''}`);

    nodeG
      .append('text')
      .attr('dy', '0.31em')
      .attr('x', (d) => (d.children ? -8 : 8))
      .attr('text-anchor', (d) => (d.children ? 'end' : 'start'))
      .attr('fill', (d) => {
        if (d.data.error) return '#fca5a5';
        if (d.data.isDir) return '#cbd5e1';
        return '#94a3b8';
      })
      .attr('class', 'text-[10px] font-mono pointer-events-none select-none')
      .text((d) => {
        const maxLen = 14;
        const name = d.data.name;
        if (name.length > maxLen) {
          return name.substring(0, maxLen) + '...';
        }
        return name;
      });
  }, [data]);

  return (
    <div
      ref={containerRef}
      className="bg-slate-950 rounded-xl border border-slate-800/80 relative overflow-hidden h-[350px] flex flex-col justify-between"
    >
      <div className="absolute top-3 left-3 z-10 bg-slate-900/90 border border-slate-800 rounded-lg px-3 py-1.5 flex items-center gap-3 backdrop-blur-md">
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
          <span
            className={`${isActive ? 'bg-emerald-500 animate-ping' : 'bg-slate-500'} w-2 h-2 rounded-full`}
          ></span>
          <span>
            Live Discovered: <strong className="text-white tabular-nums">{scannedCount}</strong>
          </span>
        </div>
        {isActive && (
          <span className="text-[10px] bg-cyan-950 border border-cyan-800 text-cyan-400 font-bold px-2 py-0.5 rounded font-mono uppercase animate-pulse">
            Scanning...
          </span>
        )}
      </div>

      <div className="absolute top-3 right-3 z-10 text-[9px] text-slate-500 font-mono flex items-center gap-1 bg-slate-900/60 p-1 rounded">
        <span>Drag to Pan | Scroll to Zoom</span>
      </div>

      <svg ref={svgRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
    </div>
  );
};

export const ScanErrorsChart: React.FC<{ scannerLogs: ScannerProgressLogItem[] }> = ({
  scannerLogs,
}) => {
  const data = useMemo(() => {
    const errorLogs = scannerLogs.filter(
      (l) =>
        l.status === 'permission_denied' || l.status === 'access_barrier' || l.systemErrorCode
    );

    const grouped: Record<number, Record<string, number>> = {};
    errorLogs.forEach((log) => {
      const minute = Math.floor(log.createdAt / 60000) * 60000;
      if (!grouped[minute]) grouped[minute] = {};
      const errorCode = log.systemErrorCode || 'Unknown';
      grouped[minute][errorCode] = (grouped[minute][errorCode] || 0) + 1;
    });

    return Object.entries(grouped)
      .map(([time, errors]) => ({
        time: parseInt(time, 10),
        ...errors,
      }))
      .sort((a, b) => a.time - b.time);
  }, [scannerLogs]);

  const errorTypes = useMemo(() => {
    const types = new Set<string>();
    data.forEach((d) =>
      Object.keys(d)
        .filter((k) => k !== 'time')
        .forEach((k) => types.add(k))
    );
    return Array.from(types);
  }, [data]);

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h4 className="text-sm font-bold text-white">Scan Error Distribution</h4>
          <p className="text-xs text-slate-400">
            Time-series distribution of errors encountered during scans
          </p>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
          <XAxis
            dataKey="time"
            tickFormatter={(t) => new Date(t).toLocaleTimeString()}
            stroke="#94a3b8"
          />
          <YAxis stroke="#94a3b8" />
          <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155' }} />
          <Legend />
          {errorTypes.map((type, i) => (
            <Line
              key={type}
              type="monotone"
              dataKey={type}
              stroke={`hsl(${(i * 40) % 360}, 70%, 60%)`}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};
