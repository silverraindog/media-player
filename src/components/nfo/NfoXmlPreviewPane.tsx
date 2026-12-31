import React from 'react';

export function renderNfoSyntaxHighlightedLine(line: string): React.ReactNode {
  if (line.trim().startsWith('<?xml') || line.trim().startsWith('<!DOCTYPE')) {
    return <span className="text-cyan-400 font-semibold">{line}</span>;
  }
  if (line.trim().startsWith('<!--')) {
    return <span className="text-slate-500 italic">{line}</span>;
  }

  const tagMatch = line.match(/^(\s*)(<[a-zA-Z0-9_-]+>)(.*?)(<\/[a-zA-Z0-9_-]+>|\/>)(\s*)$/);
  if (tagMatch) {
    const [, leading, openTag, innerText, closeTag, trailing] = tagMatch;
    return (
      <>
        <span>{leading}</span>
        <span className="text-purple-400 font-bold">{openTag}</span>
        <span className="text-emerald-300">{innerText}</span>
        <span className="text-purple-400 font-bold">{closeTag}</span>
        <span>{trailing}</span>
      </>
    );
  }

  const openTagOnly = line.match(/^(\s*)(<[a-zA-Z0-9_-]+[^>]*>)(\s*)$/);
  if (openTagOnly) {
    const [, leading, tag, trailing] = openTagOnly;
    return (
      <>
        <span>{leading}</span>
        <span className="text-indigo-400 font-bold">{tag}</span>
        <span>{trailing}</span>
      </>
    );
  }

  const closeTagOnly = line.match(/^(\s*)(<\/[a-zA-Z0-9_-]+>)(\s*)$/);
  if (closeTagOnly) {
    const [, leading, tag, trailing] = closeTagOnly;
    return (
      <>
        <span>{leading}</span>
        <span className="text-indigo-400 font-bold">{tag}</span>
        <span>{trailing}</span>
      </>
    );
  }

  return <span className="text-slate-200">{line}</span>;
}

export interface NfoPreviewLine {
  lineNum: number;
  text: string;
  isErrorLine: boolean;
}

export const NfoXmlPreviewPane: React.FC<{
  id: string;
  lines: NfoPreviewLine[];
  compact?: boolean;
}> = ({ id, lines, compact = false }) => (
  <div
    id={id}
    className={`w-full border border-slate-800 rounded-xl font-mono leading-relaxed overflow-y-auto select-text space-y-0.5 ${
      compact
        ? 'bg-slate-950/90 p-3.5 text-[11px] max-h-[380px]'
        : 'bg-slate-950 p-4 text-xs max-h-[440px]'
    }`}
  >
    {lines.map(({ lineNum, text, isErrorLine }) => (
      <div
        key={lineNum}
        className={`flex items-start ${compact ? 'gap-2.5 px-1' : 'gap-3 px-1.5'} py-0.5 rounded ${
          isErrorLine
            ? compact
              ? 'bg-rose-950/60 border border-rose-800/80 text-rose-200'
              : 'bg-rose-950/70 border border-rose-700 text-rose-200'
            : 'hover:bg-slate-900/60'
        }`}
      >
        <span
          className={`${compact ? 'w-6 text-[10px]' : 'w-8 text-[11px]'} text-right select-none shrink-0 ${
            isErrorLine ? 'text-rose-400 font-bold' : 'text-slate-600'
          }`}
        >
          {lineNum}
        </span>
        <div className="flex-1 overflow-x-auto whitespace-pre">
          {renderNfoSyntaxHighlightedLine(text)}
        </div>
      </div>
    ))}
  </div>
);
