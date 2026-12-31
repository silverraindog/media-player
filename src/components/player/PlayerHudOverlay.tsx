import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Volume2, VolumeX, FastForward, Rewind, Gauge } from 'lucide-react';

export type PlayerHudKind = 'volume' | 'mute' | 'seek-forward' | 'seek-back' | 'speed';

export interface PlayerHudState {
  id: number;
  kind: PlayerHudKind;
  label: string;
}

interface PlayerHudOverlayProps {
  hud: PlayerHudState | null;
}

export const PlayerHudOverlay: React.FC<PlayerHudOverlayProps> = ({ hud }) => (
  <AnimatePresence>
    {hud && (
      <motion.div
        key={hud.id}
        initial={{ opacity: 0, scale: 0.9, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: -4 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-950/90 border border-slate-700/80 text-white text-sm font-semibold shadow-2xl backdrop-blur-md"
      >
        {hud.kind === 'mute' ? (
          <VolumeX className="w-4 h-4 text-rose-400" />
        ) : hud.kind === 'volume' ? (
          <Volume2 className="w-4 h-4 text-emerald-400" />
        ) : hud.kind === 'seek-forward' ? (
          <FastForward className="w-4 h-4 text-cyan-400" />
        ) : hud.kind === 'seek-back' ? (
          <Rewind className="w-4 h-4 text-cyan-400" />
        ) : (
          <Gauge className="w-4 h-4 text-amber-400" />
        )}
        <span className="font-mono tabular-nums">{hud.label}</span>
      </motion.div>
    )}
  </AnimatePresence>
);
