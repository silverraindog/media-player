import { MediaMetadata, SambaShareNode } from '../types';

export const SUBTITLE_EXTENSIONS = ['.srt', '.vtt', '.ass', '.ssa', '.sub', '.idx'] as const;

export interface SubtitleFileEntry {
  name: string;
  path: string;
  dirPath: string;
  languageLabel: string;
}

export interface MediaSubtitleScanResult {
  id: string;
  title: string;
  type: string;
  status: 'found' | 'missing';
  matchedFiles: SubtitleFileEntry[];
  languageSummary: string;
}

const LANG_CODE_MAP: Record<string, string> = {
  en: 'English',
  eng: 'English',
  es: 'Spanish',
  spa: 'Spanish',
  fr: 'French',
  fre: 'French',
  fra: 'French',
  de: 'German',
  ger: 'German',
  deu: 'German',
  ja: 'Japanese',
  jpn: 'Japanese',
  ko: 'Korean',
  kor: 'Korean',
  zh: 'Chinese',
  chi: 'Chinese',
  zho: 'Chinese',
  pt: 'Portuguese',
  por: 'Portuguese',
  it: 'Italian',
  ita: 'Italian',
  ru: 'Russian',
  rus: 'Russian',
  ar: 'Arabic',
  ara: 'Arabic',
  nl: 'Dutch',
  nld: 'Dutch',
  pl: 'Polish',
  pol: 'Polish',
};

export function isSubtitleFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return SUBTITLE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function detectSubtitleLanguageFromName(filename: string): string {
  const lower = filename.toLowerCase();
  const extMatch = lower.match(/\.(srt|vtt|ass|ssa|sub|idx)$/);
  const ext = extMatch ? `.${extMatch[1]}` : '';
  const withoutExt = ext ? lower.slice(0, -ext.length) : lower;
  const parts = withoutExt.split(/[._\-\s()[\]]+/).filter(Boolean);
  for (let i = parts.length - 1; i >= Math.max(0, parts.length - 2); i--) {
    const token = parts[i];
    if (LANG_CODE_MAP[token]) {
      return `${LANG_CODE_MAP[token]} (${ext || 'subtitle'})`;
    }
  }
  return ext ? `Local (${ext})` : 'Local subtitle';
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function getParentDir(p: string): string {
  const norm = normalizePath(p);
  const idx = norm.lastIndexOf('/');
  return idx > 0 ? norm.slice(0, idx) : '';
}

function normalizeTitleTokens(value: string): string {
  return value
    .toLowerCase()
    .replace(/\(\d{4}\)|\[\d{4}\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function collectSubtitleEntriesFromTree(nodes: SambaShareNode[]): SubtitleFileEntry[] {
  const results: SubtitleFileEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (name: string, filePath: string, dirOverride?: string) => {
    const normPath = normalizePath(filePath || name);
    if (!normPath || seen.has(normPath)) return;
    seen.add(normPath);
    results.push({
      name,
      path: filePath || name,
      dirPath: dirOverride ? normalizePath(dirOverride) : getParentDir(filePath || name),
      languageLabel: detectSubtitleLanguageFromName(name),
    });
  };

  const stack: SambaShareNode[] = [...nodes];
  while (stack.length > 0) {
    const node = stack.pop()!;
    const nodePath = node.sourcePath || node.path || node.name;
    if (node.type === 'file' && isSubtitleFilename(node.name)) {
      pushEntry(node.name, nodePath);
    }
    if (Array.isArray(node.subtitleFiles)) {
      for (const sub of node.subtitleFiles) {
        const subName = sub.split(/[\\/]/).pop() || sub;
        if (isSubtitleFilename(subName)) {
          const fullSubPath = sub.includes('/') || sub.includes('\\')
            ? sub
            : `${getParentDir(nodePath) || normalizePath(nodePath)}/${subName}`;
          pushEntry(subName, fullSubPath, node.type === 'folder' ? nodePath : getParentDir(nodePath));
        }
      }
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      for (let i = node.children.length - 1; i >= 0; i--) {
        stack.push(node.children[i]);
      }
    }
  }

  return results;
}

export function matchMediaSubtitlesOnDisk(
  mediaItems: MediaMetadata[],
  sambaTree: SambaShareNode[]
): MediaSubtitleScanResult[] {
  const subtitleEntries = collectSubtitleEntriesFromTree(sambaTree);

  return mediaItems.map((item) => {
    const itemFolder = normalizePath(item.folderPath || '');
    const itemPath = normalizePath(item.path || item.playbackUrl || '');
    const itemDir = itemFolder || (itemPath ? getParentDir(itemPath) : '');
    const normTitle = normalizeTitleTokens(item.title || '');

    const matchedFiles = subtitleEntries.filter((sub) => {
      if (itemDir && (sub.dirPath === itemDir || sub.dirPath.startsWith(`${itemDir}/`))) {
        return true;
      }
      if (normTitle.length >= 3) {
        const normSub = normalizeTitleTokens(sub.name);
        if (normSub.includes(normTitle)) {
          return true;
        }
      }
      return false;
    });

    const uniqueLangs = Array.from(new Set(matchedFiles.map((m) => m.languageLabel)));
    return {
      id: item.id,
      title: item.title,
      type: item.type,
      status: matchedFiles.length > 0 ? 'found' : 'missing',
      matchedFiles,
      languageSummary:
        matchedFiles.length > 0 ? uniqueLangs.slice(0, 2).join(', ') : 'No local subtitle file',
    };
  });
}
