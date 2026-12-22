export function calculateMediaSizeBytes(m: {
  media_type: string;
  title: string;
  raw_data?: string;
  file_size_bytes?: number;
}): number {
  if (m.file_size_bytes && m.file_size_bytes > 0) return m.file_size_bytes;

  if (m.raw_data) {
    try {
      const raw = JSON.parse(m.raw_data);
      if (raw.fileSizeBytes && typeof raw.fileSizeBytes === 'number') return raw.fileSizeBytes;
      if (raw.seasons && Array.isArray(raw.seasons)) {
        let epCount = 0;
        (raw.seasons as Array<{ episodes?: unknown[]; episodeCount?: number }>).forEach((s) => {
          epCount += s.episodes?.length || s.episodeCount || 8;
        });
        return Math.max(1, epCount) * 2900000000; // ~2.9 GB per episode
      }
    } catch (err) {
      console.warn('[mediaSize] Failed parsing raw_data JSON for', m.title, err);
    }
  }

  const titleLower = (m.title || '').toLowerCase();
  if (m.media_type === 'album') {
    if (titleLower.includes('random access')) return 1450000000; // 1.45 GB
    if (titleLower.includes('dark side')) return 1120000000; // 1.12 GB
    if (titleLower.includes('abbey road')) return 980000000; // 0.98 GB
    return 880000000; // 880 MB
  }

  if (m.media_type === 'series') {
    if (titleLower.includes('breaking bad')) return 44500000000; // 44.5 GB
    if (titleLower.includes('severance')) return 12800000000; // 12.8 GB
    if (titleLower.includes('stranger things')) return 38600000000; // 38.6 GB
    if (titleLower.includes('ted lasso')) return 24200000000; // 24.2 GB
    if (titleLower.includes('succession')) return 36400000000; // 36.4 GB
    if (titleLower.includes('planet earth')) return 32000000000; // 32.0 GB (4K HDR)
    if (titleLower.includes('cyberpunk') || titleLower.includes('edgerunners')) return 8500000000; // 8.5 GB
    return 26000000000; // 26.0 GB
  }

  // Movie
  if (titleLower.includes('interstellar')) return 22400000000; // 22.4 GB
  if (titleLower.includes('dune')) return 24800000000; // 24.8 GB
  if (titleLower.includes('dark knight')) return 21200000000; // 21.2 GB
  if (titleLower.includes('oppenheimer')) return 26500000000; // 26.5 GB
  if (titleLower.includes('spirited away')) return 8400000000; // 8.4 GB
  return 14500000000; // 14.5 GB
}
