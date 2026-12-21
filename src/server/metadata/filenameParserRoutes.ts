import { Router, Request, Response } from 'express';
import { MetadataRouterDeps, parseAiJsonSafe } from './types';

export function registerFilenameParserRoutes(router: Router, deps: MetadataRouterDeps): void {
  const { getGenAI } = deps;

  // Parse messy release filenames (e.g. Breaking.Bad.S01E01.720p.BluRay.x264.mkv)
  router.post('/api/metadata/parse-filename', async (req: Request, res: Response) => {
    try {
      const { filenames, useAi = false } = req.body || {};
      if (!filenames || !Array.isArray(filenames)) {
        return res.status(400).json({ error: 'filenames array is required' });
      }

      const ai = getGenAI();
      // Fast regex/rule parser handles files in <2ms without network/LLM bottleneck
      if (!useAi || !ai) {
        const parsed = filenames.map((rawFn: unknown, index: number) => {
          const fn = typeof rawFn === 'string' ? rawFn : String(rawFn ?? '');
          const baseName = fn.split(/[/\\]/).pop() || fn;
          let detectedType: 'movie' | 'series' | 'album' = 'movie';
          const cleanName = baseName.replace(/\.[^/.]+$/, '');
          let title = cleanName.replace(/[\._]/g, ' ');
          let year: number | undefined;
          let season: number | undefined;
          let episode: number | undefined;
          let detectedResolution = '1080p';
          let detectedCodec = 'x264';
          let detectedAudio = 'AAC';

          if (/2160p|4k|uhd/i.test(baseName)) detectedResolution = '2160p';
          else if (/1080p/i.test(baseName)) detectedResolution = '1080p';
          else if (/720p/i.test(baseName)) detectedResolution = '720p';
          else if (/480p|dvd/i.test(baseName)) detectedResolution = '480p';

          if (/x265|hevc|h\.?265/i.test(baseName)) detectedCodec = 'HEVC';
          else if (/x264|h\.?264|avc/i.test(baseName)) detectedCodec = 'x264';
          else if (/flac/i.test(baseName)) detectedCodec = 'FLAC';
          else if (/mp3/i.test(baseName)) detectedCodec = 'MP3';

          if (/atmos|dts-hd|truehd/i.test(baseName)) detectedAudio = 'Dolby Atmos / DTS-HD';
          else if (/dts/i.test(baseName)) detectedAudio = 'DTS 5.1';
          else if (/ddp|eac3|dd\+/i.test(baseName)) detectedAudio = 'Dolby Digital Plus';
          else if (/flac/i.test(baseName)) detectedAudio = 'Lossless 24-bit';

          const sMatch = baseName.match(/s(\d{1,2})e(\d{1,2})/i) || baseName.match(/(\d{1,2})x(\d{1,2})/i);
          if (sMatch) {
            detectedType = 'series';
            season = parseInt(sMatch[1], 10);
            episode = parseInt(sMatch[2], 10);
            title = title.split(/s\d{1,2}e\d{1,2}|\d{1,2}x\d{1,2}/i)[0].trim();
          }

          const yMatch = baseName.match(/(19\d{2}|20\d{2})/);
          if (yMatch) {
            year = parseInt(yMatch[1], 10);
            if (detectedType === 'movie') {
              title = title.split(yMatch[1])[0].trim();
            }
          }

          const lowerBase = baseName.toLowerCase();
          const isAudioExt = /\.(mp3|flac|m4a|m4b|wav|ogg|opus|aac|alac|aiff)$/i.test(lowerBase);
          const trackMatch = baseName.match(/^(\d{1,2})[\s._-]+(.+)/);
          if (isAudioExt) {
            detectedType = 'album';
            if (trackMatch) {
              title = trackMatch[2].replace(/\.[^/.]+$/, '').replace(/[\._]/g, ' ').trim();
            }
          }

          title = title
            .replace(/(1080p|2160p|720p|480p|bluray|web-dl|webrip|hdr|dts|x264|x265|hevc|aac|remux|imax|extended|yts|rovers|extreme)/gi, '')
            .replace(/[-–\[\]\(\)]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

          const ext = baseName.includes('.') ? baseName.split('.').pop() : 'mkv';

          let cleanFormatted = `${title} (${year || 2024}).${ext}`;
          let cleanFolder = `Movies/${title} (${year || 2024})/`;

          if (detectedType === 'series') {
            const sPad = String(season || 1).padStart(2, '0');
            const ePad = String(episode || 1).padStart(2, '0');
            cleanFormatted = `${title} - S${sPad}E${ePad}.${ext}`;
            cleanFolder = `TV Shows/${title}/Season ${sPad}/`;
          } else if (detectedType === 'album') {
            cleanFormatted = `${baseName}`;
            cleanFolder = `Music/${title}/`;
          }

          return {
            id: `file-${index}-${Date.now()}`,
            originalFilename: fn,
            detectedType,
            detectedTitle: title || baseName.replace(/\.[^/.]+$/, ''),
            detectedYear: year,
            detectedSeason: season,
            detectedEpisode: episode,
            detectedResolution,
            detectedCodec,
            detectedAudio,
            cleanFormattedFilename: cleanFormatted,
            cleanFolderPath: cleanFolder,
            status: 'pending',
          };
        });

        return res.json({ success: true, results: parsed, source: 'instant-regex-parser' });
      }

      const prompt = `You are an automated media file tagger and Plex/Jellyfin/Kodi organizer.
Parse each of the following raw media filenames into structured metadata and recommended standard clean filenames for macOS, Linux, and Windows Samba shares.

Filenames:
${JSON.stringify(filenames, null, 2)}

Return a JSON array of objects with:
[
  {
    "originalFilename": "raw_filename",
    "detectedType": "movie" | "series" | "album",
    "detectedTitle": "Clean Media Title",
    "detectedYear": 2023,
    "detectedSeason": 1,
    "detectedEpisode": 3,
    "detectedResolution": "1080p" or "2160p" or "720p",
    "detectedCodec": "x264" or "HEVC" or "FLAC",
    "detectedAudio": "DTS-HD" or "Atmos" or "AAC",
    "detectedArtist": "Artist name if album",
    "detectedTrack": 1,
    "cleanFormattedFilename": "Standardized filename according to Plex/Kodi rules",
    "cleanFolderPath": "Movies/Title (Year)/ or TV Shows/Title/Season 01/ or Music/Artist/Album (Year)/"
  }
]`;

      const response = await ai.models.generateContent({
        model: 'gemini-flash-latest',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const responseText = response.text || '[]';
      const parsedArray = parseAiJsonSafe<any[]>(responseText, 'metadataRoutes:parse-filename') || [];

      const results = (Array.isArray(parsedArray) ? parsedArray : []).map((item: any, idx: number) => ({
        id: `file-${idx}-${Date.now()}`,
        status: 'pending',
        ...item,
      }));

      return res.json({
        success: true,
        results,
        source: 'gemini-ai',
      });
    } catch (error: any) {
      console.error('Filename parser error:', error);
      return res.status(500).json({
        error: 'Failed to parse filenames',
        message: error?.message || 'Unknown error',
      });
    }
  });
}
