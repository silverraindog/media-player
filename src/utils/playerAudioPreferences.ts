export type EqPresetId = 'normal' | 'cinematic' | 'dialogue' | 'night' | 'music' | 'custom';

export interface EqSettings {
  bassGain: number;
  midGain: number;
  trebleGain: number;
  audioBoost: number;
  enabled: boolean;
  activePreset: EqPresetId;
  activeCustomPresetId?: string;
}

export interface CustomEqPreset {
  id: string;
  name: string;
  bassGain: number;
  midGain: number;
  trebleGain: number;
  audioBoost: number;
}

export const EQ_SETTINGS_STORAGE_KEY = 'sambavault_web_audio_eq_v1';
export const CUSTOM_EQ_PRESETS_STORAGE_KEY = 'sambavault_web_audio_eq_custom_presets_v1';

export const DEFAULT_EQ_SETTINGS: EqSettings = {
  bassGain: 0,
  midGain: 0,
  trebleGain: 0,
  audioBoost: 1.0,
  enabled: true,
  activePreset: 'normal',
};

export const BUILTIN_EQ_PRESETS: Record<
  Exclude<EqPresetId, 'custom'>,
  Omit<EqSettings, 'enabled' | 'activePreset' | 'activeCustomPresetId'>
> = {
  normal: { bassGain: 0, midGain: 0, trebleGain: 0, audioBoost: 1.0 },
  cinematic: { bassGain: 6, midGain: 2, trebleGain: 4, audioBoost: 1.2 },
  dialogue: { bassGain: -3, midGain: 7, trebleGain: 3, audioBoost: 1.5 },
  night: { bassGain: -6, midGain: 4, trebleGain: -2, audioBoost: 1.8 },
  music: { bassGain: 4, midGain: -1, trebleGain: 5, audioBoost: 1.1 },
};

const VALID_PRESET_IDS: ReadonlyArray<EqPresetId> = [
  'normal',
  'cinematic',
  'dialogue',
  'night',
  'music',
  'custom',
];

function clampDb(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(-15, Math.min(15, Math.round(val)));
}

function clampBoost(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 1.0;
  return Math.max(1.0, Math.min(3.0, Math.round(val * 10) / 10));
}

export function clampEqSettings(raw: Partial<EqSettings> | null | undefined): EqSettings {
  if (!raw) return { ...DEFAULT_EQ_SETTINGS };
  const activePreset =
    raw.activePreset && VALID_PRESET_IDS.includes(raw.activePreset) ? raw.activePreset : 'normal';
  return {
    bassGain: clampDb(raw.bassGain),
    midGain: clampDb(raw.midGain),
    trebleGain: clampDb(raw.trebleGain),
    audioBoost: clampBoost(raw.audioBoost),
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    activePreset,
    activeCustomPresetId:
      activePreset === 'custom' && typeof raw.activeCustomPresetId === 'string' && raw.activeCustomPresetId.trim()
        ? raw.activeCustomPresetId.trim()
        : undefined,
  };
}

export function hasActiveCustomEq(settings: EqSettings): boolean {
  if (!settings.enabled) return false;
  return (
    settings.bassGain !== 0 ||
    settings.midGain !== 0 ||
    settings.trebleGain !== 0 ||
    Math.abs(settings.audioBoost - 1.0) > 0.01
  );
}

export function loadSavedEqSettings(): EqSettings {
  if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_EQ_SETTINGS };
  try {
    const raw = window.localStorage.getItem(EQ_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EQ_SETTINGS };
    return clampEqSettings(JSON.parse(raw) as Partial<EqSettings>);
  } catch {
    return { ...DEFAULT_EQ_SETTINGS };
  }
}

export function saveEqSettings(settings: EqSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(EQ_SETTINGS_STORAGE_KEY, JSON.stringify(clampEqSettings(settings)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomEqPresets(): CustomEqPreset[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_EQ_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const presets: CustomEqPreset[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<CustomEqPreset>;
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      if (!name || !id) continue;
      presets.push({
        id,
        name: name.slice(0, 32),
        bassGain: clampDb(obj.bassGain),
        midGain: clampDb(obj.midGain),
        trebleGain: clampDb(obj.trebleGain),
        audioBoost: clampBoost(obj.audioBoost),
      });
    }
    return presets;
  } catch {
    return [];
  }
}

function persistCustomEqPresets(presets: CustomEqPreset[]): CustomEqPreset[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CUSTOM_EQ_PRESETS_STORAGE_KEY, JSON.stringify(presets));
    } catch {
      // Ignore storage quota errors
    }
  }
  return presets;
}

export function saveCustomEqPreset(name: string, settings: EqSettings): CustomEqPreset[] {
  const cleanName = name.trim().slice(0, 32);
  if (!cleanName) return loadCustomEqPresets();

  const existing = loadCustomEqPresets();
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const id = `custom-${slug || 'preset'}`;

  const nextPreset: CustomEqPreset = {
    id,
    name: cleanName,
    bassGain: clampDb(settings.bassGain),
    midGain: clampDb(settings.midGain),
    trebleGain: clampDb(settings.trebleGain),
    audioBoost: clampBoost(settings.audioBoost),
  };

  const idx = existing.findIndex((p) => p.id === id || p.name.toLowerCase() === cleanName.toLowerCase());
  const nextList =
    idx >= 0
      ? existing.map((p, i) => (i === idx ? nextPreset : p))
      : [...existing, nextPreset].slice(-12);

  return persistCustomEqPresets(nextList);
}

export function deleteCustomEqPreset(id: string): CustomEqPreset[] {
  const existing = loadCustomEqPresets();
  const nextList = existing.filter((p) => p.id !== id);
  return persistCustomEqPresets(nextList);
}
