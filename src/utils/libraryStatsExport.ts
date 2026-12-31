import type { LibraryDistributionStatsResponse, MediaMetadata } from '../types';

export interface ResolutionHdrBucket {
  name: string;
  count: number;
  color: string;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildLibraryStatsCsv(stats: LibraryDistributionStatsResponse): string {
  const lines: string[] = [];
  lines.push('Section,Name,Count,Movie Count,Series Count,Album Count,Storage GB,Avg Rating,Percent');

  lines.push(
    [
      'Summary',
      'Total Vault',
      stats.summary.totalMediaItems,
      stats.summary.movieCount,
      stats.summary.seriesCount,
      stats.summary.albumCount,
      stats.summary.totalSizeGB,
      stats.summary.avgRating,
      100,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const g of stats.genreDistribution || []) {
    lines.push(
      [
        'Genre',
        g.genre,
        g.totalCount,
        g.movieCount,
        g.seriesCount,
        g.albumCount,
        g.totalGB,
        g.avgRating,
        g.percentOfStorage,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const d of stats.decadeDistribution || []) {
    lines.push(
      ['Decade', d.decade, d.count, d.movieCount, d.seriesCount, d.albumCount, d.totalGB, '', '']
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const item of stats.largestItems || []) {
    lines.push(
      [
        'LargestItem',
        item.title,
        1,
        item.mediaType === 'movie' ? 1 : 0,
        item.mediaType === 'series' ? 1 : 0,
        item.mediaType === 'album' ? 1 : 0,
        item.totalGB,
        item.rating ?? '',
        '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\n');
}

export function buildLibraryStatsReportJson(
  stats: LibraryDistributionStatsResponse,
  library: MediaMetadata[]
) {
  const codecHdr = extractCodecAndHdrDistribution(library);
  return {
    exportedAt: new Date().toISOString(),
    summary: stats.summary,
    health: stats.health,
    genreDistribution: stats.genreDistribution || [],
    decadeDistribution: stats.decadeDistribution || [],
    largestItems: stats.largestItems || [],
    codecDistribution: codecHdr.codecs,
    resolutionHdrDistribution: codecHdr.resolutions,
  };
}

export function extractCodecAndHdrDistribution(
  library: MediaMetadata[]
): { resolutions: ResolutionHdrBucket[]; codecs: ResolutionHdrBucket[] } {
  const resCounts: Record<string, number> = {
    '4K / UHD': 0,
    '1080p HD': 0,
    '720p HD': 0,
    'SD / Other': 0,
    'HDR / Dolby Vision': 0,
  };
  const codecCounts: Record<string, number> = {
    'HEVC / H.265': 0,
    'H.264 / AVC': 0,
    'AV1': 0,
    'FLAC / Lossless': 0,
    'Other / Unknown': 0,
  };

  for (const item of library) {
    if (!item) continue;
    const raw = [
      item.resolution,
      item.matchedFilename,
      item.path,
      ...(Array.isArray(item.recommendedFilenames) ? item.recommendedFilenames : []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (/\b(dovi|dolby[\s._-]?vision|\bdv\b|hdr10\+?|hdr)\b/i.test(raw)) {
      resCounts['HDR / Dolby Vision'] += 1;
    }

    if (/\b(2160p|4k|uhd)\b/i.test(raw)) {
      resCounts['4K / UHD'] += 1;
    } else if (/\b1080[pi]\b/i.test(raw)) {
      resCounts['1080p HD'] += 1;
    } else if (/\b720p\b/i.test(raw)) {
      resCounts['720p HD'] += 1;
    } else if (item.type !== 'album') {
      resCounts['SD / Other'] += 1;
    }

    if (item.type === 'album' || /\b(flac|alac|wav|dsd)\b/i.test(raw)) {
      codecCounts['FLAC / Lossless'] += 1;
    } else if (/\b(hevc|h\.?265|x265)\b/i.test(raw)) {
      codecCounts['HEVC / H.265'] += 1;
    } else if (/\b(av1)\b/i.test(raw)) {
      codecCounts['AV1'] += 1;
    } else if (/\b(h\.?264|x264|avc)\b/i.test(raw)) {
      codecCounts['H.264 / AVC'] += 1;
    } else {
      codecCounts['Other / Unknown'] += 1;
    }
  }

  const resColors: Record<string, string> = {
    '4K / UHD': '#8b5cf6',
    'HDR / Dolby Vision': '#f59e0b',
    '1080p HD': '#3b82f6',
    '720p HD': '#06b6d4',
    'SD / Other': '#64748b',
  };
  const codecColors: Record<string, string> = {
    'HEVC / H.265': '#a855f7',
    'H.264 / AVC': '#6366f1',
    'AV1': '#10b981',
    'FLAC / Lossless': '#14b8a6',
    'Other / Unknown': '#64748b',
  };

  return {
    resolutions: Object.entries(resCounts)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => ({ name, count, color: resColors[name] || '#64748b' })),
    codecs: Object.entries(codecCounts)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => ({ name, count, color: codecColors[name] || '#64748b' })),
  };
}
