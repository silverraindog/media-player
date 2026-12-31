import React, { useEffect, useRef } from 'react';

interface AudioNodeGraph {
  ctx: AudioContext;
  analyser: AnalyserNode;
  source: MediaElementAudioSourceNode;
}

const elementGraphCache = new WeakMap<HTMLMediaElement, AudioNodeGraph>();

function getOrCreateAnalyser(el: HTMLMediaElement): AudioNodeGraph | null {
  const existing = elementGraphCache.get(el);
  if (existing) {
    if (existing.ctx.state === 'suspended') {
      existing.ctx.resume().catch(() => {});
    }
    return existing;
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.78;
    const source = ctx.createMediaElementSource(el);
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const graph: AudioNodeGraph = { ctx, analyser, source };
    elementGraphCache.set(el, graph);
    return graph;
  } catch {
    return null;
  }
}

interface LiveAudioVisualizerProps {
  mediaElement: HTMLMediaElement | null;
  isPlaying: boolean;
  barCount?: number;
  width?: number;
  height?: number;
  className?: string;
}

export const LiveAudioVisualizer: React.FC<LiveAudioVisualizerProps> = ({
  mediaElement,
  isPlaying,
  barCount = 16,
  width = 160,
  height = 36,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const graph = mediaElement && isPlaying ? getOrCreateAnalyser(mediaElement) : null;
    const freqData = graph ? new Uint8Array(graph.analyser.frequencyBinCount) : null;
    let rafId = 0;
    let phase = 0;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const gap = 3;
      const barW = Math.max(2, (canvas.width - gap * (barCount - 1)) / barCount);

      let hasLiveSignal = false;
      if (graph && freqData && isPlaying) {
        graph.analyser.getByteFrequencyData(freqData);
        for (let i = 0; i < freqData.length; i++) {
          if (freqData[i] > 2) {
            hasLiveSignal = true;
            break;
          }
        }
      }

      phase += isPlaying ? 0.08 : 0.015;
      for (let i = 0; i < barCount; i++) {
        let ratio: number;
        if (hasLiveSignal && freqData) {
          const binIdx = Math.min(freqData.length - 1, Math.floor((i / barCount) * freqData.length * 0.85));
          ratio = Math.max(0.1, freqData[binIdx] / 255);
        } else if (isPlaying) {
          ratio = 0.22 + 0.55 * Math.abs(Math.sin(phase + i * 0.45) * Math.cos(phase * 0.5 + i * 0.2));
        } else {
          ratio = 0.12;
        }
        const barH = Math.max(3, Math.round(ratio * (canvas.height - 2)));
        const x = i * (barW + gap);
        const y = canvas.height - barH;
        const grad = ctx.createLinearGradient(0, canvas.height, 0, 0);
        grad.addColorStop(0, '#6366f1');
        grad.addColorStop(0.65, '#38bdf8');
        grad.addColorStop(1, '#34d399');
        ctx.fillStyle = isPlaying ? grad : 'rgba(100, 116, 139, 0.45)';
        ctx.fillRect(x, y, barW, barH);
      }

      if (isPlaying) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [mediaElement, isPlaying, barCount]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label="Audio frequency visualizer"
      className={className}
    />
  );
};
