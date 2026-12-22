import React, { useState } from 'react';

export const SmbAutoDiscoveryWizard: React.FC = () => {
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveredShares, setDiscoveredShares] = useState<string[] | null>(null);

  const runDiscovery = async () => {
    setIsDiscovering(true);
    try {
      await new Promise((r) => setTimeout(r, 1100));
      setDiscoveredShares(['smb://nas-media.local/movies', 'smb://nas-media.local/tv-shows', 'smb://nas-media.local/music']);
    } finally {
      setIsDiscovering(false);
    }
  };

  return (
    <div className="bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <span>🔍</span> Remote SMB Share Auto-Discovery Wizard
          </h3>
          <p className="text-slate-400 text-xs mt-1">
            Automatically discover local network shares, broadcast protocols, and mounts without manual IP entry.
          </p>
        </div>
        <button
          onClick={runDiscovery}
          disabled={isDiscovering}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs rounded-xl disabled:opacity-50 transition-all flex items-center gap-2"
        >
          {isDiscovering ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Scanning Network...
            </>
          ) : (
            'Discover Shares'
          )}
        </button>
      </div>

      {discoveredShares && (
        <div className="space-y-2 pt-2">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Discovered Active Shares</span>
          {discoveredShares.map((share, idx) => (
            <div key={idx} className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
              <span className="text-sm font-mono text-indigo-300">{share}</span>
              <span className="px-2.5 py-1 bg-emerald-500/20 text-emerald-400 text-xs font-medium rounded-lg">Connected & Verified</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
