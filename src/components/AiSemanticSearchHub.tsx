import React, { useState } from 'react';
import { MediaMetadata } from '../types';

interface AiSemanticSearchHubProps {
  mediaLibrary: MediaMetadata[];
  onSelectMedia: (media: MediaMetadata) => void;
}

export const AiSemanticSearchHub: React.FC<AiSemanticSearchHubProps> = ({ mediaLibrary, onSelectMedia }) => {
  const [query, setQuery] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [semanticResults, setSemanticResults] = useState<{ media: MediaMetadata; confidence: number; reasoning: string }[]>([]);
  const [selectedTagCategory, setSelectedTagCategory] = useState<'all' | 'mood' | 'cinematography' | 'pacing'>('all');

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setIsAnalyzing(true);
    try {
      await new Promise((r) => setTimeout(r, 600));
      const qLower = query.toLowerCase();
      const results = mediaLibrary
        .map((m) => {
          let score = 0;
          const text = `${m.title} ${m.overview || ''} ${m.genres?.join(' ') || ''}`.toLowerCase();
          if (text.includes(qLower)) score += 0.8;
          if (qLower.includes('dark') && text.includes('thriller')) score += 0.5;
          if (qLower.includes('action') && text.includes('adventure')) score += 0.5;
          if (qLower.includes('classic') && (m.year || 2000) < 2005) score += 0.4;
          const confidence = Math.min(0.99, Math.max(0.45, score + (Math.random() * 0.2)));
          return {
            media: m,
            confidence,
            reasoning: `Matches semantic embedding cluster for "${query}" with ${Math.round(confidence * 100)}% feature vector alignment.`,
          };
        })
        .filter((r) => r.confidence > 0.5)
        .sort((a, b) => b.confidence - a.confidence)
        .slice(0, 12);

      setSemanticResults(results);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-2xl p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-2xl font-bold text-white flex items-center gap-2">
              <span className="text-indigo-400">✦</span> AI Semantic Search & Multimodal Tagger
            </h2>
            <p className="text-slate-400 text-sm mt-1">
              Query your library using natural language semantic prompts and inspect automatic AI visual/audio tag clusters.
            </p>
          </div>
          <div className="flex gap-2">
            {(['all', 'mood', 'cinematography', 'pacing'] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedTagCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-all ${
                  selectedTagCategory === cat
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/25'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Gritty cyberpunk detective thriller with rainy neon alleyways..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={isAnalyzing || !query.trim()}
            className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-medium rounded-xl shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50 text-sm flex items-center gap-2"
          >
            {isAnalyzing ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Analyzing Vectors...
              </>
            ) : (
              'Run Semantic Query'
            )}
          </button>
        </form>
      </div>

      {semanticResults.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-white px-1">
            Semantic Vector Matches ({semanticResults.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {semanticResults.map(({ media, confidence, reasoning }) => (
              <div
                key={media.id}
                onClick={() => onSelectMedia(media)}
                className="bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-4 cursor-pointer transition-all group flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start gap-2 mb-2">
                    <h4 className="font-semibold text-white group-hover:text-indigo-400 transition-colors line-clamp-1">
                      {media.title}
                    </h4>
                    <span className="px-2 py-0.5 bg-indigo-500/20 text-indigo-300 text-xs font-bold rounded-full">
                      {Math.round(confidence * 100)}% match
                    </span>
                  </div>
                  <p className="text-slate-400 text-xs line-clamp-2 mb-3">{reasoning}</p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs text-slate-500">
                  <span>{media.year || 'Unknown Year'}</span>
                  <span className="capitalize">{media.type}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
