import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { SlidersHorizontal, X, RotateCcw, Power, BookmarkPlus, Trash2 } from 'lucide-react';
import {
  BUILTIN_EQ_PRESETS,
  CustomEqPreset,
  DEFAULT_EQ_SETTINGS,
  EqPresetId,
  EqSettings,
  deleteCustomEqPreset,
  hasActiveCustomEq,
  loadCustomEqPresets,
  loadSavedEqSettings,
  saveCustomEqPreset,
  saveEqSettings,
} from '../../utils/playerAudioPreferences';

interface WebAudioEqualizerPanelProps {
  mediaElement: HTMLVideoElement | HTMLAudioElement | null;
  isOpen: boolean;
  onClose: () => void;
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

// WeakMap prevents duplicate createMediaElementSource() calls on the same <video>/<audio>
// element when toggling the EQ panel closed/open, and allows GC when the element unmounts.
const audioGraphCache = new WeakMap<HTMLMediaElement, MediaAudioGraph>();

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
  const [settings, setSettings] = useState<EqSettings>(() => loadSavedEqSettings());
  const [customPresets, setCustomPresets] = useState<CustomEqPreset[]>(() => loadCustomEqPresets());
  const [presetNameInput, setPresetNameInput] = useState('');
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
    saveEqSettings(settings);
  }, [settings]);

  // Automatically attach Web Audio graph whenever mediaElement mounts if a non-flat EQ preset
  // is saved from a prior session, OR when the EQ drawer is opened.
  useEffect(() => {
    if (!mediaElement) return;
    const alreadyCached = audioGraphCache.get(mediaElement);
    const shouldAttach = isOpen || Boolean(alreadyCached) || hasActiveCustomEq(settings);
    if (!shouldAttach) return;

    setAudioError(null);
    let graph: MediaAudioGraph | null = null;
    try {
      graph = getOrCreateAudioGraph(mediaElement);
      if (!graph) {
        if (isOpen) setAudioError('Web Audio API is not supported in this browser.');
        return;
      }
      graphRef.current = graph;
      if (graph.ctx.state === 'suspended') {
        graph.ctx.resume().catch(() => {
          // Will resume automatically on playback user gesture
        });
      }
      applyGraphParams(graph, settings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to attach Web Audio equalizer.';
      console.warn('[WebAudioEqualizer] Failed initializing Web Audio graph:', err);
      if (isOpen) setAudioError(msg);
      return;
    }

    const handleMediaPlay = () => {
      if (graph && graph.ctx.state === 'suspended') {
        graph.ctx.resume().catch(() => {});
      }
    };
    mediaElement.addEventListener('play', handleMediaPlay);

    return () => {
      mediaElement.removeEventListener('play', handleMediaPlay);
    };
  }, [isOpen, mediaElement, applyGraphParams, settings]);

  // Render spectrum analyzer only while drawer is open
  useEffect(() => {
    if (!isOpen || !mediaElement) return;
    const graph = graphRef.current || audioGraphCache.get(mediaElement) || null;
    const canvas = canvasRef.current;
    if (!canvas || !graph) return;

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

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isOpen, mediaElement, settings.enabled]);

  useEffect(() => {
    const graph = graphRef.current || (mediaElement ? audioGraphCache.get(mediaElement) ?? null : null);
    if (!graph) return;
    applyGraphParams(graph, settings);
  }, [settings, mediaElement, applyGraphParams]);

  const applyPreset = (preset: Exclude<EqPresetId, 'custom'>) => {
    setSettings((prev) => ({
      ...prev,
      ...BUILTIN_EQ_PRESETS[preset],
      enabled: true,
      activePreset: preset,
      activeCustomPresetId: undefined,
    }));
  };

  const applyCustomPreset = (preset: CustomEqPreset) => {
    setSettings({
      bassGain: preset.bassGain,
      midGain: preset.midGain,
      trebleGain: preset.trebleGain,
      audioBoost: preset.audioBoost,
      enabled: true,
      activePreset: 'custom',
      activeCustomPresetId: preset.id,
    });
  };

  const handleSaveCustomPreset = () => {
    const trimmed = presetNameInput.trim();
    if (!trimmed) return;
    const updated = saveCustomEqPreset(trimmed, settings);
    setCustomPresets(updated);
    const saved = updated.find((p) => p.name.toLowerCase() === trimmed.toLowerCase());
    if (saved) {
      setSettings((prev) => ({
        ...prev,
        activePreset: 'custom',
        activeCustomPresetId: saved.id,
      }));
    }
    setPresetNameInput('');
  };

  const handleDeleteCustomPreset = (id: string) => {
    const updated = deleteCustomEqPreset(id);
    setCustomPresets(updated);
    if (settings.activeCustomPresetId === id) {
      setSettings((prev) => ({ ...prev, activeCustomPresetId: undefined }));
    }
  };

  const handleReset = () => {
    setSettings({ ...DEFAULT_EQ_SETTINGS });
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
          className="absolute right-4 bottom-20 z-50 bg-slate-950/95 backdrop-blur-2xl border border-indigo-500/40 rounded-2xl shadow-2xl shadow-indigo-950/60 p-5 w-80 max-h-[75vh] overflow-y-auto text-slate-100 space-y-4"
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

          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveCustomPreset();
                  }
                }}
                placeholder="Save custom preset name..."
                maxLength={32}
                className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={handleSaveCustomPreset}
                disabled={!presetNameInput.trim()}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 disabled:opacity-40 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                title="Save current EQ levels as custom preset"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>

            {customPresets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {customPresets.map((preset) => {
                  const isActive =
                    settings.activePreset === 'custom' &&
                    settings.activeCustomPresetId === preset.id &&
                    settings.enabled;
                  return (
                    <div
                      key={preset.id}
                      className={`inline-flex items-center rounded-lg border text-[11px] overflow-hidden ${
                        isActive
                          ? 'bg-indigo-600/25 border-indigo-500/60 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyCustomPreset(preset)}
                        className="px-2 py-1 hover:bg-slate-800/70 transition-colors cursor-pointer truncate max-w-[140px]"
                        title={`Bass ${preset.bassGain}dB · Mid ${preset.midGain}dB · Treble ${preset.trebleGain}dB · Boost ${Math.round(preset.audioBoost * 100)}%`}
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomPreset(preset.id)}
                        className="p-1 text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        aria-label={`Delete preset ${preset.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <motion.div
            animate={{ opacity: settings.enabled ? 1 : 0.45 }}
            transition={{ duration: 0.2 }}
            className="space-y-3"
          >
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Bass (250 Hz)</span>
                <span className="font-mono tabular-nums text-slate-200">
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
                  setSettings((prev) => ({
                    ...prev,
                    bassGain: val,
                    enabled: true,
                    activePreset: 'custom',
                    activeCustomPresetId: undefined,
                  }));
                }}
                className="w-full accent-indigo-500 hover:accent-indigo-400 transition-colors cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Midrange (1.5 kHz)</span>
                <span className="font-mono tabular-nums text-slate-200">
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
                  setSettings((prev) => ({
                    ...prev,
                    midGain: val,
                    enabled: true,
                    activePreset: 'custom',
                    activeCustomPresetId: undefined,
                  }));
                }}
                className="w-full accent-indigo-500 hover:accent-indigo-400 transition-colors cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Treble (4 kHz)</span>
                <span className="font-mono tabular-nums text-slate-200">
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
                  setSettings((prev) => ({
                    ...prev,
                    trebleGain: val,
                    enabled: true,
                    activePreset: 'custom',
                    activeCustomPresetId: undefined,
                  }));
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
                  className="font-mono tabular-nums text-emerald-300"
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
                  setSettings((prev) => ({
                    ...prev,
                    audioBoost: val,
                    enabled: true,
                    activePreset: 'custom',
                    activeCustomPresetId: undefined,
                  }));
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
