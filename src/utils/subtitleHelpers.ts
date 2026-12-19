import { SambaShareNode } from '../types';
import { getFileCategory, getFileExtension } from './mediaExtractor';

// Subtitle scanning configuration & helpers
export const SUBTITLE_EXTENSIONS = ['srt', 'sub', 'vtt', 'ass', 'ssa'];

export interface SubtitleLanguage {
  code: string;
  label: string;
  flag: string;
}

export interface SubtitleScanResult {
  hasSubtitles: boolean;
  count: number;
  subtitleFiles: string[];
  languages: SubtitleLanguage[];
}

const LANGUAGE_CODE_MAP: Record<string, { label: string; flag: string }> = {
  en: { label: 'EN', flag: '🇺🇸' },
  eng: { label: 'EN', flag: '🇺🇸' },
  english: { label: 'EN', flag: '🇺🇸' },
  ja: { label: 'JA', flag: '🇯🇵' },
  jpn: { label: 'JA', flag: '🇯🇵' },
  japanese: { label: 'JA', flag: '🇯🇵' },
  fr: { label: 'FR', flag: '🇫🇷' },
  fre: { label: 'FR', flag: '🇫🇷' },
  fra: { label: 'FR', flag: '🇫🇷' },
  french: { label: 'FR', flag: '🇫🇷' },
  de: { label: 'DE', flag: '🇩🇪' },
  ger: { label: 'DE', flag: '🇩🇪' },
  deu: { label: 'DE', flag: '🇩🇪' },
  german: { label: 'DE', flag: '🇩🇪' },
  es: { label: 'ES', flag: '🇪🇸' },
  spa: { label: 'ES', flag: '🇪🇸' },
  spanish: { label: 'ES', flag: '🇪🇸' },
  zh: { label: 'ZH', flag: '🇨🇳' },
  chi: { label: 'ZH', flag: '🇨🇳' },
  zho: { label: 'ZH', flag: '🇨🇳' },
  chinese: { label: 'ZH', flag: '🇨🇳' },
  it: { label: 'IT', flag: '🇮🇹' },
  ita: { label: 'IT', flag: '🇮🇹' },
  italian: { label: 'IT', flag: '🇮🇹' },
  pt: { label: 'PT', flag: '🇵🇹' },
  por: { label: 'PT', flag: '🇵🇹' },
  portuguese: { label: 'PT', flag: '🇵🇹' },
  ru: { label: 'RU', flag: '🇷🇺' },
  rus: { label: 'RU', flag: '🇷🇺' },
  russian: { label: 'RU', flag: '🇷🇺' },
  ko: { label: 'KO', flag: '🇰🇷' },
  kor: { label: 'KO', flag: '🇰🇷' },
  korean: { label: 'KO', flag: '🇰🇷' },
  ar: { label: 'AR', flag: '🇸🇦' },
  ara: { label: 'AR', flag: '🇸🇦' },
  arabic: { label: 'AR', flag: '🇸🇦' },
  nl: { label: 'NL', flag: '🇳🇱' },
  dut: { label: 'NL', flag: '🇳🇱' },
  nld: { label: 'NL', flag: '🇳🇱' },
  dutch: { label: 'NL', flag: '🇳🇱' },
  pl: { label: 'PL', flag: '🇵🇱' },
  pol: { label: 'PL', flag: '🇵🇱' },
  polish: { label: 'PL', flag: '🇵🇱' },
  sv: { label: 'SV', flag: '🇸🇪' },
  swe: { label: 'SV', flag: '🇸🇪' },
  swedish: { label: 'SV', flag: '🇸🇪' },
  hi: { label: 'HI', flag: '🇮🇳' },
  hin: { label: 'HI', flag: '🇮🇳' },
  hindi: { label: 'HI', flag: '🇮🇳' },
  tr: { label: 'TR', flag: '🇹🇷' },
  tur: { label: 'TR', flag: '🇹🇷' },
  turkish: { label: 'TR', flag: '🇹🇷' },
};

/**
 * Parses a subtitle filename to extract language codes (e.g., .en, .ja, .fr, .eng, .japanese).
 */
export const parseSubtitleLanguage = (filename: string): SubtitleLanguage | null => {
  if (!filename) return null;
  const clean = filename.toLowerCase();
  const parts = clean.split(/[\._\-\s\[\]\(\)]+/);
  for (const part of parts) {
    if (LANGUAGE_CODE_MAP[part]) {
      return {
        code: part,
        label: LANGUAGE_CODE_MAP[part].label,
        flag: LANGUAGE_CODE_MAP[part].flag,
      };
    }
  }
  return null;
};

export const parseAllSubtitleLanguages = (subtitleFiles: string[]): SubtitleLanguage[] => {
  const seen = new Set<string>();
  const list: SubtitleLanguage[] = [];
  for (const file of subtitleFiles) {
    const lang = parseSubtitleLanguage(file);
    if (lang && !seen.has(lang.label)) {
      seen.add(lang.label);
      list.push(lang);
    }
  }
  return list;
};

/**
 * Automatically scans a folder for .srt, .sub, or .vtt subtitle files,
 * including within dedicated 'Subs' or 'Subtitles' subdirectories.
 */
export const scanFolderForSubtitles = (folderNode: SambaShareNode): string[] => {
  const subtitleFiles: string[] = [];
  if (!folderNode.children) return subtitleFiles;

  for (const child of folderNode.children) {
    if (child.type === 'file') {
      const ext = getFileExtension(child.name).toLowerCase();
      if (SUBTITLE_EXTENSIONS.includes(ext)) {
        subtitleFiles.push(child.name);
      }
    } else if (child.type === 'folder' && /^(subs|subtitles|sub)$/i.test(child.name) && child.children) {
      for (const subChild of child.children) {
        if (subChild.type === 'file') {
          const ext = getFileExtension(subChild.name).toLowerCase();
          if (SUBTITLE_EXTENSIONS.includes(ext)) {
            subtitleFiles.push(`${child.name}/${subChild.name}`);
          }
        }
      }
    }
  }
  return subtitleFiles;
};

/**
 * Builds a lookup map associating each file node in the Samba tree
 * with any available .srt, .sub, or .vtt subtitle files in its folder or siblings.
 */
export const buildSubtitleAvailabilityMap = (
  nodes: SambaShareNode[]
): Map<string, SubtitleScanResult> => {
  const map = new Map<string, SubtitleScanResult>();

  const traverse = (currentNodes: SambaShareNode[]) => {
    const folderSubtitles: string[] = [];

    for (const node of currentNodes) {
      if (node.type === 'file') {
        const ext = getFileExtension(node.name).toLowerCase();
        if (SUBTITLE_EXTENSIONS.includes(ext)) {
          folderSubtitles.push(node.name);
        }
      } else if (node.type === 'folder' && /^(subs|subtitles|sub)$/i.test(node.name) && node.children) {
        for (const subChild of node.children) {
          if (subChild.type === 'file') {
            const ext = getFileExtension(subChild.name).toLowerCase();
            if (SUBTITLE_EXTENSIONS.includes(ext)) {
              folderSubtitles.push(`${node.name}/${subChild.name}`);
            }
          }
        }
      }
    }

    for (const node of currentNodes) {
      if (node.type === 'file') {
        const ext = getFileExtension(node.name).toLowerCase();
        const category = getFileCategory(node.name);

        if (SUBTITLE_EXTENSIONS.includes(ext)) {
          const languages = parseAllSubtitleLanguages([node.name]);
          const res: SubtitleScanResult = {
            hasSubtitles: true,
            count: 1,
            subtitleFiles: [node.name],
            languages,
          };
          map.set(node.id, res);
          map.set(node.path, res);
          continue;
        }

        if (
          category === 'video' ||
          category === 'disc_images' ||
          ['mkv', 'mp4', 'avi', 'mov', 'wmv', 'iso', 'm4v', 'ts'].includes(ext)
        ) {
          const baseName = node.name.replace(/\.[^/.]+$/, '').toLowerCase();
          const matchedSubs = folderSubtitles.filter((subName) => {
            const subBase = subName.replace(/\.[^/.]+$/, '').toLowerCase();
            return subBase.includes(baseName) || baseName.includes(subBase) || folderSubtitles.length === 1;
          });

          const activeSubs = matchedSubs.length > 0 ? matchedSubs : folderSubtitles;

          if (activeSubs.length > 0) {
            const languages = parseAllSubtitleLanguages(activeSubs);
            const res: SubtitleScanResult = {
              hasSubtitles: true,
              count: activeSubs.length,
              subtitleFiles: activeSubs,
              languages,
            };
            map.set(node.id, res);
            map.set(node.path, res);
          }
        }
      } else if (node.type === 'folder' && node.children) {
        traverse(node.children);
      }
    }
  };

  traverse(nodes);
  return map;
};
