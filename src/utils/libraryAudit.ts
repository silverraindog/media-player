import { MediaMetadata } from '../types';

export type LibraryAuditIssueCode =
  | 'missing_poster'
  | 'missing_fanart'
  | 'missing_overview'
  | 'missing_genres'
  | 'missing_path'
  | 'stale_blob_url';

export interface LibraryAuditIssueEntry {
  media: MediaMetadata;
  issues: LibraryAuditIssueCode[];
  completenessScore: number; // 0 to 100
}

export interface LibraryAuditDuplicateGroup {
  key: string;
  title: string;
  year?: number;
  type: MediaMetadata['type'];
  items: MediaMetadata[];
}

export interface LibraryAuditReport {
  totalItems: number;
  healthyCount: number;
  completenessPercent: number;
  missingPosterCount: number;
  missingFanartCount: number;
  missingOverviewCount: number;
  missingGenresCount: number;
  missingPathCount: number;
  staleBlobCount: number;
  duplicateGroupCount: number;
  duplicateGroups: LibraryAuditDuplicateGroup[];
  flaggedItems: LibraryAuditIssueEntry[];
}

function isMissingPoster(url?: string): boolean {
  if (!url || !url.trim()) return true;
  // Treat generated inline SVG data URIs as fallback placeholders rather than real artwork
  return url.trim().startsWith('data:image/svg+xml');
}

function hasStaleBlobUrl(item: MediaMetadata): boolean {
  const candidates = [item.playbackUrl, item.localBlobUrl, item.posterUrl, item.fanartUrl];
  if (candidates.some((u) => typeof u === 'string' && u.trim().startsWith('blob:'))) {
    return true;
  }
  if (Array.isArray(item.tracks)) {
    if (item.tracks.some((t) => typeof t.playbackUrl === 'string' && t.playbackUrl.trim().startsWith('blob:'))) {
      return true;
    }
  }
  if (Array.isArray(item.seasons)) {
    for (const s of item.seasons) {
      if (Array.isArray(s.episodes)) {
        if (s.episodes.some((ep) => typeof ep.playbackUrl === 'string' && ep.playbackUrl.trim().startsWith('blob:'))) {
          return true;
        }
      }
    }
  }
  return false;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function auditMediaLibrary(items: MediaMetadata[]): LibraryAuditReport {
  const list = Array.isArray(items) ? items : [];
  let missingPosterCount = 0;
  let missingFanartCount = 0;
  let missingOverviewCount = 0;
  let missingGenresCount = 0;
  let missingPathCount = 0;
  let staleBlobCount = 0;
  let healthyCount = 0;
  let totalScoreSum = 0;

  const flaggedItems: LibraryAuditIssueEntry[] = [];
  const dupBuckets = new Map<string, MediaMetadata[]>();

  for (const item of list) {
    const issues: LibraryAuditIssueCode[] = [];
    let checksPassed = 0;
    const totalChecks = 5;

    if (isMissingPoster(item.posterUrl)) {
      issues.push('missing_poster');
      missingPosterCount++;
    } else {
      checksPassed++;
    }

    if (!item.fanartUrl || !item.fanartUrl.trim()) {
      issues.push('missing_fanart');
      missingFanartCount++;
    } else {
      checksPassed++;
    }

    const overview = (item.overview || item.synopsis || '').trim();
    if (overview.length < 15 || overview === 'Saved to Watchlist') {
      issues.push('missing_overview');
      missingOverviewCount++;
    } else {
      checksPassed++;
    }

    if (!Array.isArray(item.genres) || item.genres.length === 0) {
      issues.push('missing_genres');
      missingGenresCount++;
    } else {
      checksPassed++;
    }

    const hasPath = Boolean(
      item.path?.trim() ||
        item.folderPath?.trim() ||
        item.playbackUrl?.trim() ||
        item.localBlobUrl?.trim() ||
        item.matchedFilename?.trim()
    );
    if (!hasPath) {
      issues.push('missing_path');
      missingPathCount++;
    } else {
      checksPassed++;
    }

    if (hasStaleBlobUrl(item)) {
      issues.push('stale_blob_url');
      staleBlobCount++;
    }

    const itemScore = Math.round((checksPassed / totalChecks) * 100);
    totalScoreSum += itemScore;

    if (issues.length === 0) {
      healthyCount++;
    } else {
      flaggedItems.push({
        media: item,
        issues,
        completenessScore: itemScore,
      });
    }

    const normTitle = normalizeTitleKey(item.title || '');
    if (normTitle) {
      const key = `${item.type}::${normTitle}::${item.year || 'none'}`;
      const bucket = dupBuckets.get(key) || [];
      bucket.push(item);
      dupBuckets.set(key, bucket);
    }
  }

  const duplicateGroups: LibraryAuditDuplicateGroup[] = [];
  for (const [key, bucket] of dupBuckets.entries()) {
    if (bucket.length > 1) {
      duplicateGroups.push({
        key,
        title: bucket[0].title,
        year: bucket[0].year,
        type: bucket[0].type,
        items: bucket,
      });
    }
  }

  flaggedItems.sort((a, b) => a.completenessScore - b.completenessScore || b.issues.length - a.issues.length);

  return {
    totalItems: list.length,
    healthyCount,
    completenessPercent: list.length > 0 ? Math.round(totalScoreSum / list.length) : 100,
    missingPosterCount,
    missingFanartCount,
    missingOverviewCount,
    missingGenresCount,
    missingPathCount,
    staleBlobCount,
    duplicateGroupCount: duplicateGroups.length,
    duplicateGroups,
    flaggedItems,
  };
}
