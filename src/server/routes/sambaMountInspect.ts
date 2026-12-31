import fs from 'fs';
import { containsUnsafeTraversal, isAllowedSambaPath } from '../sambaPaths';

export interface FolderClassificationRule {
  id?: string;
  name: string;
  targetType: string;
  pattern: string;
  confidence?: number;
}

export interface FolderClassification {
  id: string;
  folderName: string;
  relativePath: string;
  itemCount: number;
  detectedType: string;
  targetType: string;
  confidence: number;
  isConfident: boolean;
  matchedRuleName: string;
  matchedRegexPattern: string;
  sampleFiles: string[];
  selectedForImport: boolean;
}

export const DEFAULT_FOLDER_CLASSIFICATION_RULES: FolderClassificationRule[] = [
  {
    id: 'rule-series',
    name: 'TV Series & Shows',
    targetType: 'series',
    pattern: '^(series|tv[\\s_-]?shows?|anime|dramas?|shows?|television|animation)',
    confidence: 0.96,
  },
  {
    id: 'rule-movies',
    name: 'Movies & Cinema',
    targetType: 'movie',
    pattern: '^(movies?|films?|cinema|features?|4k[\\s_-]?movies?|vod)',
    confidence: 0.96,
  },
  {
    id: 'rule-documentaries',
    name: 'Documentaries',
    targetType: 'series',
    pattern: '^(documentaries|documentary|docu[\\s_-]?series|docu)',
    confidence: 0.92,
  },
  {
    id: 'rule-music',
    name: 'Music & Audio Albums',
    targetType: 'album',
    pattern: '^(music|soundtracks?|audio|flac|lossless|albums?|discography)',
    confidence: 0.95,
  },
  {
    id: 'rule-audiobooks',
    name: 'Audiobooks',
    targetType: 'album',
    pattern: '^(audio[\\s_-]?books?|audiobooks?|spoken[\\s_-]?word)',
    confidence: 0.90,
  },
  {
    id: 'rule-franchises',
    name: 'Franchises',
    targetType: 'movie',
    pattern: '^(franchises?|collections?|box[\\s_-]?sets?|sagas?)',
    confidence: 0.88,
  },
  {
    id: 'rule-unsorted',
    name: 'Unsorted / Staging',
    targetType: 'movie',
    pattern: '^(sort|unsorted|in[\\s_-]?flight|downloads?|incoming|temp|staging)',
    confidence: 0.55,
  },
];

export function formatByteSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = Math.max(0, bytes);
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  return `${value.toFixed(unitIdx === 0 ? 0 : 2)} ${units[unitIdx]}`;
}

export function inspectLocalMount(candidatePath: string): {
  shareFreeSpace: string;
  freeSpaceAvailable: boolean;
  permissions: string;
  mountPathChecked: string;
  freeBytes?: number;
  totalBytes?: number;
} {
  try {
    if (
      candidatePath &&
      (containsUnsafeTraversal(candidatePath) || !isAllowedSambaPath(candidatePath, { rejectDotfiles: true }))
    ) {
      return {
        shareFreeSpace: 'Unavailable (outside allowed media roots)',
        freeSpaceAvailable: false,
        permissions: 'unknown (outside allowed media roots)',
        mountPathChecked: candidatePath,
      };
    }
    if (candidatePath && fs.existsSync(candidatePath)) {
      let permissions = 'read-only';
      try {
        fs.accessSync(candidatePath, fs.constants.W_OK);
        permissions = 'read-write';
      } catch {
        permissions = 'read-only';
      }

      if (typeof fs.statfsSync === 'function') {
        const stat = fs.statfsSync(candidatePath);
        const blockSize = Number(stat.bsize) || 4096;
        const totalBytes = Number(stat.blocks) * blockSize;
        const freeBytes = Number(stat.bavail ?? stat.bfree) * blockSize;
        if (Number.isFinite(totalBytes) && totalBytes > 0 && Number.isFinite(freeBytes)) {
          const pctFree = Math.round((freeBytes / totalBytes) * 100);
          return {
            shareFreeSpace: `${formatByteSize(freeBytes)} / ${formatByteSize(totalBytes)} (${pctFree}% free)`,
            freeSpaceAvailable: true,
            permissions,
            mountPathChecked: candidatePath,
            freeBytes,
            totalBytes,
          };
        }
      }

      return {
        shareFreeSpace: 'Unavailable (disk stats unsupported)',
        freeSpaceAvailable: false,
        permissions,
        mountPathChecked: candidatePath,
      };
    }
  } catch {
    // Fall through to honest unmounted result
  }

  return {
    shareFreeSpace: 'Unavailable (not mounted locally)',
    freeSpaceAvailable: false,
    permissions: 'unknown (not mounted locally)',
    mountPathChecked: candidatePath,
  };
}
