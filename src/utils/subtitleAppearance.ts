export type SubtitleFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type SubtitleColor = 'white' | 'amber' | 'cyan';
export type SubtitleBackdropOpacity = 0 | 0.45 | 0.85;

export interface SubtitleAppearanceConfig {
  fontSize: SubtitleFontSize;
  color: SubtitleColor;
  backdropOpacity: SubtitleBackdropOpacity;
}

export const DEFAULT_SUBTITLE_APPEARANCE: SubtitleAppearanceConfig = {
  fontSize: 'md',
  color: 'white',
  backdropOpacity: 0.45,
};

const STORAGE_KEY = 'sambavault_subtitle_appearance_v1';

const FONT_SIZE_MAP: Record<SubtitleFontSize, string> = {
  sm: '0.95rem',
  md: '1.15rem',
  lg: '1.4rem',
  xl: '1.7rem',
};

const COLOR_MAP: Record<SubtitleColor, string> = {
  white: '#f8fafc',
  amber: '#fde047',
  cyan: '#67e8f9',
};

export function normalizeSubtitleAppearance(raw: unknown): SubtitleAppearanceConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_SUBTITLE_APPEARANCE;
  const rec = raw as Record<string, unknown>;
  const fontSize: SubtitleFontSize =
    rec.fontSize === 'sm' || rec.fontSize === 'md' || rec.fontSize === 'lg' || rec.fontSize === 'xl'
      ? rec.fontSize
      : DEFAULT_SUBTITLE_APPEARANCE.fontSize;
  const color: SubtitleColor =
    rec.color === 'white' || rec.color === 'amber' || rec.color === 'cyan'
      ? rec.color
      : DEFAULT_SUBTITLE_APPEARANCE.color;
  const backdropOpacity: SubtitleBackdropOpacity =
    rec.backdropOpacity === 0 || rec.backdropOpacity === 0.45 || rec.backdropOpacity === 0.85
      ? rec.backdropOpacity
      : DEFAULT_SUBTITLE_APPEARANCE.backdropOpacity;
  return { fontSize, color, backdropOpacity };
}

export function loadSubtitleAppearance(): SubtitleAppearanceConfig {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_SUBTITLE_APPEARANCE;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SUBTITLE_APPEARANCE;
    return normalizeSubtitleAppearance(JSON.parse(raw));
  } catch {
    return DEFAULT_SUBTITLE_APPEARANCE;
  }
}

export function saveSubtitleAppearance(cfg: SubtitleAppearanceConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeSubtitleAppearance(cfg)));
  } catch {
    // ignore storage quota errors
  }
}

export function buildSubtitleCueCss(scopeClass: string, cfg: SubtitleAppearanceConfig): string {
  const safeScope = scopeClass.replace(/[^a-zA-Z0-9_-]/g, '');
  const norm = normalizeSubtitleAppearance(cfg);
  const fontSize = FONT_SIZE_MAP[norm.fontSize];
  const color = COLOR_MAP[norm.color];
  const bg =
    norm.backdropOpacity === 0
      ? 'transparent'
      : `rgba(2, 6, 23, ${norm.backdropOpacity})`;
  return [
    `.${safeScope} video::cue {`,
    `  font-size: ${fontSize};`,
    `  color: ${color};`,
    `  background-color: ${bg};`,
    `  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.92);`,
    `  font-weight: 600;`,
    `}`,
  ].join('\n');
}
