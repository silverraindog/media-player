import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { SlidersHorizontal, X, RotateCcw, Power } from 'lucide-react';

interface WebAudioEqualizerPanelProps {
  mediaElement: HTMLVideoElement | HTMLAudioElement | null;
  isOpen: boolean;
  onClose: () => void;
}

type EqPreset = 'normal' | 'cinematic' | 'dialogue' | 'night' | 'music' | 'custom';

interface EqSettings {
  bassGain: number;
  midGain: number;
  trebleGain: number;
  audioBoost: number;
  enabled: boolean;
  activePreset: EqPreset;
}

interface MediaAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  bass: BiquadFilterNode;
  mid: BiquadFilterNode;
  treble: BiquadFilterNode;
  gain: GainNode;
  limiter: DynamicsCompressorNode;
  analyser: AnalyserNode;
}

const STORAGE_KEY = 'sambavault_web_audio_eq_v1';

const DEFAULT_SETTINGS: EqSettings = {
  bassGain: 0,
  midGain: 0,
  trebleGain: 0,
  audioBoost: 1.0,
  enabled: true,
  activePreset: 'normal',
};

const PRESET_VALUES: Record<Exclude<EqPreset, 'custom'>, Omit<EqSettings, 'enabled' | 'activePreset'>> = {
  normal: { bassGain: 0, midGain: 0, trebleGain: 0, audioBoost: 1.0 },
  cinematic: { bassGain: 6, midGain: 2, trebleGain: 4, audioBoost: 1.2 },
  dialogue: { bassGain: -3, midGain: 7, trebleGain: 3, audioBoost: 1.5 },
  night: { bassGain: -6, midGain: 4, trebleGain: -2, audioBoost: 1.8 },
  music: { bassGain: 4, midGain: -1, trebleGain: 5, audioBoost: 1.1 },
};

// WeakMap prevents duplicate createMediaElementSource() calls on the same <video>/<audio>
// element when toggling the EQ panel closed/open, and allows GC when the element unmounts.
const audioGraphCache = new WeakMap<HTMLMediaElement, MediaAudioGraph>();

function loadSavedSettings(): EqSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<EqSettings>;
    return {
      bassGain: typeof parsed.bassGain === 'number' ? Math.max(-15, Math.min(15, parsed.bassGain)) : 0,
      midGain: typeof parsed.midGain === 'number' ? Math.max(-15, Math.min(15, parsed.midGain)) : 0,
      trebleGain: typeof parsed.trebleGain === 'number' ? Math.max(-15, Math.min(15, parsed.trebleGain)) : 0,
      audioBoost: typeof parsed.audioBoost === 'number' ? Math.max(1.0, Math.min(3.0, parsed.audioBoost)) : 1.0,
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      activePreset:
        parsed.activePreset && ['normal', 'cinematic', 'dialogue', 'night', 'music', 'custom'].includes(parsed.activePreset)
          ? parsed.activePreset
          : 'normal',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function getOrCreateAudioGraph(mediaElement: HTMLMediaElement): MediaAudioGraph | null {
  const existing = audioGraphCache.get(mediaElement);
  if (existing && existing.ctx.state !== 'closed') {
    return existing;
  }

  const AudioContextClass =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) {
    return null;
  }

  const ctx = new AudioContextClass();
  const source = ctx.createMediaElementSource(mediaElement);

  const bass = ctx.createBiquadFilter();
  bass.type = 'lowshelf';
  bass.frequency.value = 250;

  const mid = ctx.createBiquadFilter();
  mid.type = 'peaking';
  mid.frequency.value = 1500;
  mid.Q.value = 1.0;

  const treble = ctx.createBiquadFilter();
  treble.type = 'highshelf';
  treble.frequency.value = 4000;

  const gain = ctx.createGain();
  gain.gain.value = 1.0;

  // Soft peak limiter prevents harsh digital clipping when boost > 100%
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 64;
  analyser.smoothingTimeConstant = 0.78;

  source.connect(bass);
  bass.connect(mid);
  mid.connect(treble);
  treble.connect(gain);
  gain.connect(limiter);
  limiter.connect(analyser);
  analyser.connect(ctx.destination);

  const graph: MediaAudioGraph = { ctx, source, bass, mid, treble, gain, limiter, analyser };
  audioGraphCache.set(mediaElement, graph);
  return graph;
}

export const WebAudioEqualizerPanel: React.FC<WebAudioEqualizerPanelProps> = ({
  mediaElement,
  isOpen,
  onClose,
}) => {
  const [settings, setSettings] = useState<EqSettings>(() => loadSavedSettings());
  const [audioError, setAudioError] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const graphRef = useRef<MediaAudioGraph | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const applyGraphParams = useCallback((graph: MediaAudioGraph, next: EqSettings) => {
    const now = graph.ctx.currentTime;
    const bassVal = next.enabled ? next.bassGain : 0;
    const midVal = next.enabled ? next.midGain : 0;
    const trebleVal = next.enabled ? next.trebleGain : 0;
    const gainVal = next.enabled ? next.audioBoost : 1.0;

    graph.bass.gain.setTargetAtTime(bassVal, now, 0.02);
    graph.mid.gain.setTargetAtTime(midVal, now, 0.02);
    graph.treble.gain.setTargetAtTime(trebleVal, now, 0.02);
    graph.gain.gain.setTargetAtTime(gainVal, now, 0.02);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    if (!isOpen || !mediaElement) return;
    setAudioError(null);

    let graph: MediaAudioGraph | null = null;
    try {
      graph = getOrCreateAudioGraph(mediaElement);
      if (!graph) {
        setAudioError('Web Audio API is not supported in this browser.');
        return;
      }
      graphRef.current = graph;
      if (graph.ctx.state === 'suspended') {
        graph.ctx.resume().catch(() => {
          // Will resume automatically on next user gesture
        });
      }
      applyGraphParams(graph, settings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to attach Web Audio equalizer.';
      console.warn('[WebAudioEqualizer] Failed initializing Web Audio graph:', err);
      setAudioError(msg);
      return;
    }

    const canvas = canvasRef.current;
    if (canvas && graph) {
      const canvasCtx = canvas.getContext('2d');
      const analyser = graph.analyser;
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const draw = () => {
        animationFrameRef.current = requestAnimationFrame(draw);
        if (!canvasCtx) return;

        analyser.getByteFrequencyData(dataArray);
        canvasCtx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

        const gap = 2;
        const barWidth = Math.max(2, (canvas.width - gap * (bufferLength - 1)) / bufferLength);
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          const normalized = dataArray[i] / 255;
          const barHeight = Math.max(2, normalized * (canvas.height - 4));
          const gradient = canvasCtx.createLinearGradient(0, canvas.height, 0, 0);
          if (settings.enabled) {
            gradient.addColorStop(0, '#6366f1');
            gradient.addColorStop(1, '#10b981');
          } else {
            gradient.addColorStop(0, '#475569');
            gradient.addColorStop(1, '#64748b');
          }

          canvasCtx.fillStyle = gradient;
          canvasCtx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
          x += barWidth + gap;
        }
      };
      draw();
    }

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isOpen, mediaElement, applyGraphParams, settings.enabled]);

  useEffect(() => {
    const graph = graphRef.current || (mediaElement ? audioGraphCache.get(mediaElement) ?? null : null);
    if (!graph) return;
    applyGraphParams(graph, settings);
  }, [settings, mediaElement, applyGraphParams]);

  const applyPreset = (preset: Exclude<EqPreset, 'custom'>) => {
    setSettings((prev) => ({
      ...prev,
      ...PRESET_VALUES[preset],
      enabled: true,
      activePreset: preset,
    }));
  };

  const handleReset = () => {
    setSettings({ ...DEFAULT_SETTINGS });
  };

  const toggleEnabled = () => {
    if (graphRef.current?.ctx.state === 'suspended') {
      graphRef.current.ctx.resume().catch(() => {});
    }
    setSettings((prev) => ({ ...prev, enabled: !prev.enabled }));
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="web-audio-eq-panel"
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 18, scale: prefersReducedMotion ? 1 : 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 14, scale: prefersReducedMotion ? 1 : 0.95 }}
          transition={
            prefersReducedMotion
              ? { duration: 0.12 }
              : { type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }
          }
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute right-4 bottom-20 z-50 bg-slate-950/95 backdrop-blur-2xl border border-indigo-500/40 rounded-2xl shadow-2xl shadow-indigo-950/60 p-5 w-80 text-slate-100 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <motion.span
                animate={
                  settings.enabled && !prefersReducedMotion
                    ? { rotate: [0, -8, 8, 0] }
                    : { rotate: 0 }
                }
                transition={{ duration: 0.4 }}
                className="inline-flex"
              >
                <SlidersHorizontal className="w-4 h-4 text-indigo-400" />
              </motion.span>
              <h4 className="font-bold text-sm">Equalizer & Boost</h4>
            </div>
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.1 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                onClick={toggleEnabled}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  settings.enabled
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white hover:border-slate-500'
                }`}
                title={settings.enabled ? 'Bypass EQ' : 'Enable EQ'}
              >
                <Power className="w-3.5 h-3.5" />
              </motion.button>
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.1, rotate: -35 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                onClick={handleReset}
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-600 transition-colors cursor-pointer"
                title="Reset to Flat"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </motion.button>
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.1, rotate: 90 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                onClick={onClose}
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-600 transition-colors cursor-pointer"
                title="Close Equalizer"
              >
                <X className="w-3.5 h-3.5" />
              </motion.button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {audioError && (
              <motion.div
                key="eq-error"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="text-[11px] text-amber-300 bg-amber-950/50 border border-amber-500/30 rounded-lg px-2.5 py-2">
                  {audioError}
                </div>
              </motion.div>
            )}

            {!mediaElement && !audioError && (
              <motion.div
                key="eq-waiting"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="text-[11px] text-slate-400 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2">
                  Waiting for media playback element...
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid grid-cols-3 gap-1.5">
            {(['normal', 'cinematic', 'dialogue', 'night', 'music'] as const).map((p) => {
              const isActive = settings.activePreset === p && settings.enabled;
              return (
                <motion.button
                  key={p}
                  type="button"
                  whileHover={prefersReducedMotion ? undefined : { y: -1, scale: 1.03 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                  onClick={() => applyPreset(p)}
                  className={`relative px-2.5 py-1.5 rounded-lg text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/40'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="eq-active-preset"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-indigo-600 shadow-md shadow-indigo-500/30"
                    />
                  )}
                  <span className="relative z-10">{p}</span>
                </motion.button>
              );
            })}
          </div>

          <motion.div
            animate={{ opacity: settings.enabled ? 1 : 0.45 }}
            transition={{ duration: 0.2 }}
            className="space-y-3"
          >
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Bass (250 Hz)</span>
                <span className="font-mono text-slate-200">
                  {settings.bassGain > 0 ? `+${settings.bassGain}` : settings.bassGain} dB
                </span>
              </div>
              <input
                type="range"
                min="-15"
                max="15"
                step="1"
                value={settings.bassGain}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings((prev) => ({ ...prev, bassGain: val, enabled: true, activePreset: 'custom' }));
                }}
                className="w-full accent-indigo-500 hover:accent-indigo-400 transition-colors cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Midrange (1.5 kHz)</span>
                <span className="font-mono text-slate-200">
                  {settings.midGain > 0 ? `+${settings.midGain}` : settings.midGain} dB
                </span>
              </div>
              <input
                type="range"
                min="-15"
                max="15"
                step="1"
                value={settings.midGain}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings((prev) => ({ ...prev, midGain: val, enabled: true, activePreset: 'custom' }));
                }}
                className="w-full accent-indigo-500 hover:accent-indigo-400 transition-colors cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Treble (4 kHz)</span>
                <span className="font-mono text-slate-200">
                  {settings.trebleGain > 0 ? `+${settings.trebleGain}` : settings.trebleGain} dB
                </span>
              </div>
              <input
                type="range"
                min="-15"
                max="15"
                step="1"
                value={settings.trebleGain}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings((prev) => ({ ...prev, trebleGain: val, enabled: true, activePreset: 'custom' }));
                }}
                className="w-full accent-indigo-500 hover:accent-indigo-400 transition-colors cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Audio Gain Boost</span>
                <motion.span
                  key={Math.round(settings.audioBoost * 100)}
                  initial={prefersReducedMotion ? false : { scale: 1.15 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.16 }}
                  className="font-mono text-emerald-300"
                >
                  {Math.round(settings.audioBoost * 100)}%
                </motion.span>
              </div>
              <input
                type="range"
                min="1.0"
                max="3.0"
                step="0.1"
                value={settings.audioBoost}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings((prev) => ({ ...prev, audioBoost: val, enabled: true, activePreset: 'custom' }));
                }}
                className="w-full accent-emerald-500 hover:accent-emerald-400 transition-colors cursor-pointer"
              />
              <p className="text-[10px] text-slate-500 mt-0.5">Peak limiter active to prevent clipping above 100%</p>
            </div>
          </motion.div>

          <div className="pt-2 border-t border-slate-800">
            <canvas
              ref={canvasRef}
              width={280}
              height={48}
              className="w-full h-12 rounded-lg bg-slate-900 border border-slate-800"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
