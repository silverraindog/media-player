import { calculateMediaSizeBytes } from './mediaSize';
import type { MediaItemDb } from './mediaRepo';

export interface DistributionStatsDeps {
  getAllMediaFromDb: () => Promise<MediaItemDb[]>;
  getDbStats: () => Promise<{
    dbFilePath: string;
    fileSizeBytes: number;
    totalMediaItems: number;
    totalSeriesTracked: number;
    totalWatchedHistory: number;
  }>;
}

export function createDistributionStatsService(deps: DistributionStatsDeps) {
  const { getAllMediaFromDb, getDbStats } = deps;

  async function getMediaDistributionStatsFromDb() {
    const allMedia = await getAllMediaFromDb();

    let totalSizeBytes = 0;
    let movieCount = 0;
    let movieSizeBytes = 0;
    let seriesCount = 0;
    let seriesSizeBytes = 0;
    let albumCount = 0;
    let albumSizeBytes = 0;
    let totalRatingSum = 0;
    let ratedCount = 0;

    const genreMap = new Map<
      string,
      {
        genre: string;
        totalCount: number;
        movieCount: number;
        seriesCount: number;
        albumCount: number;
        totalBytes: number;
        ratingSum: number;
        ratingCount: number;
      }
    >();

    const decadeMap = new Map<
      string,
      {
        decade: string;
        count: number;
        movieCount: number;
        seriesCount: number;
        albumCount: number;
        totalBytes: number;
      }
    >();

    const largestItemsList: {
      id: string;
      title: string;
      mediaType: 'movie' | 'series' | 'album';
      year?: number;
      rating?: number;
      totalGB: number;
      genres: string[];
      posterUrl?: string;
      folderPath?: string;
    }[] = [];

    for (const item of allMedia) {
      const sizeBytes = calculateMediaSizeBytes(item);
      totalSizeBytes += sizeBytes;

      if (item.rating) {
        totalRatingSum += item.rating;
        ratedCount++;
      }

      if (item.media_type === 'movie') {
        movieCount++;
        movieSizeBytes += sizeBytes;
      } else if (item.media_type === 'series') {
        seriesCount++;
        seriesSizeBytes += sizeBytes;
      } else if (item.media_type === 'album') {
        albumCount++;
        albumSizeBytes += sizeBytes;
      }

      let genres: string[] = [];
      if (item.genres) {
        try {
          genres = JSON.parse(item.genres);
        } catch (err) {
          console.warn('[DistributionStats] Failed parsing genres JSON for media item:', item.id, err);
          genres = item.genres.split(',').map((g) => g.trim());
        }
      }
      if (!Array.isArray(genres) || genres.length === 0) {
        genres = [
          item.media_type === 'series' ? 'TV Show' : item.media_type === 'movie' ? 'Cinema' : 'Music',
        ];
      }

      genres.forEach((g) => {
        const cleanG = g.trim();
        if (!cleanG) return;
        const existing = genreMap.get(cleanG) || {
          genre: cleanG,
          totalCount: 0,
          movieCount: 0,
          seriesCount: 0,
          albumCount: 0,
          totalBytes: 0,
          ratingSum: 0,
          ratingCount: 0,
        };
        existing.totalCount++;
        if (item.media_type === 'movie') existing.movieCount++;
        else if (item.media_type === 'series') existing.seriesCount++;
        else if (item.media_type === 'album') existing.albumCount++;

        existing.totalBytes += sizeBytes;
        if (item.rating) {
          existing.ratingSum += item.rating;
          existing.ratingCount++;
        }
        genreMap.set(cleanG, existing);
      });

      const yr = item.year || 2024;
      let decadeLabel = '2020s';
      if (yr < 1980) decadeLabel = '1960s-1970s';
      else if (yr < 1990) decadeLabel = '1980s';
      else if (yr < 2000) decadeLabel = '1990s';
      else if (yr < 2010) decadeLabel = '2000s';
      else if (yr < 2020) decadeLabel = '2010s';
      else decadeLabel = '2020s';

      const dec = decadeMap.get(decadeLabel) || {
        decade: decadeLabel,
        count: 0,
        movieCount: 0,
        seriesCount: 0,
        albumCount: 0,
        totalBytes: 0,
      };
      dec.count++;
      if (item.media_type === 'movie') dec.movieCount++;
      else if (item.media_type === 'series') dec.seriesCount++;
      else if (item.media_type === 'album') dec.albumCount++;
      dec.totalBytes += sizeBytes;
      decadeMap.set(decadeLabel, dec);

      const sizeGB = Number((sizeBytes / (1024 * 1024 * 1024)).toFixed(2));
      largestItemsList.push({
        id: item.id,
        title: item.title,
        mediaType: item.media_type as 'movie' | 'series' | 'album',
        year: item.year,
        rating: item.rating,
        totalGB: sizeGB,
        genres,
        posterUrl: item.poster_url,
        folderPath: item.recommended_folder,
      });
    }

    largestItemsList.sort((a, b) => b.totalGB - a.totalGB);

    const totalGB = Number((totalSizeBytes / (1024 * 1024 * 1024)).toFixed(2));
    const movieSizeGB = Number((movieSizeBytes / (1024 * 1024 * 1024)).toFixed(2));
    const seriesSizeGB = Number((seriesSizeBytes / (1024 * 1024 * 1024)).toFixed(2));
    const albumSizeGB = Number((albumSizeBytes / (1024 * 1024 * 1024)).toFixed(2));

    const genreDistribution = Array.from(genreMap.values())
      .map((g) => {
        const gGB = Number((g.totalBytes / (1024 * 1024 * 1024)).toFixed(2));
        const percent = totalSizeBytes > 0 ? Number(((g.totalBytes / totalSizeBytes) * 100).toFixed(1)) : 0;
        const avgR = g.ratingCount > 0 ? Number((g.ratingSum / g.ratingCount).toFixed(1)) : 0;
        return {
          genre: g.genre,
          totalCount: g.totalCount,
          movieCount: g.movieCount,
          seriesCount: g.seriesCount,
          albumCount: g.albumCount,
          totalBytes: g.totalBytes,
          totalGB: gGB,
          avgRating: avgR,
          percentOfStorage: percent,
        };
      })
      .sort((a, b) => b.totalGB - a.totalGB);

    const totalCount = allMedia.length;

    const mediaTypeDistribution = [
      {
        name: 'Movies',
        typeKey: 'movie' as const,
        count: movieCount,
        totalGB: movieSizeGB,
        percent: totalCount > 0 ? Number(((movieCount / totalCount) * 100).toFixed(1)) : 0,
        color: '#6366f1',
      },
      {
        name: 'TV Series',
        typeKey: 'series' as const,
        count: seriesCount,
        totalGB: seriesSizeGB,
        percent: totalCount > 0 ? Number(((seriesCount / totalCount) * 100).toFixed(1)) : 0,
        color: '#a855f7',
      },
      {
        name: 'Music Albums',
        typeKey: 'album' as const,
        count: albumCount,
        totalGB: albumSizeGB,
        percent: totalCount > 0 ? Number(((albumCount / totalCount) * 100).toFixed(1)) : 0,
        color: '#06b6d4',
      },
    ];

    const orderedDecades = ['1960s-1970s', '1980s', '1990s', '2000s', '2010s', '2020s'];
    const decadeDistribution = orderedDecades.map((d) => {
      const item = decadeMap.get(d) || {
        decade: d,
        count: 0,
        movieCount: 0,
        seriesCount: 0,
        albumCount: 0,
        totalBytes: 0,
      };
      return {
        decade: item.decade,
        count: item.count,
        movieCount: item.movieCount,
        seriesCount: item.seriesCount,
        albumCount: item.albumCount,
        totalGB: Number((item.totalBytes / (1024 * 1024 * 1024)).toFixed(2)),
      };
    });

    const dbStats = await getDbStats();

    return {
      success: true,
      summary: {
        totalMediaItems: totalCount,
        totalSizeBytes,
        totalSizeGB: totalGB,
        movieCount,
        movieSizeGB,
        seriesCount,
        seriesSizeGB,
        albumCount,
        albumSizeGB,
        uniqueGenresCount: genreMap.size,
        avgRating: ratedCount > 0 ? Number((totalRatingSum / ratedCount).toFixed(1)) : 0,
        dbFileSizeBytes: dbStats.fileSizeBytes,
        totalWatchProgressTracked: dbStats.totalSeriesTracked,
      },
      genreDistribution,
      mediaTypeDistribution,
      decadeDistribution,
      largestItems: largestItemsList.slice(0, 10),
    };
  }

  return { getMediaDistributionStatsFromDb };
}
