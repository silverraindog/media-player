import { Router, Request, Response } from 'express';
import dns from 'dns';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { pipeline, Readable, Transform } from 'stream';
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
import { getErrorMessage } from '../errorUtils';

interface TvMazeSearchEntry {
  show?: {
    image?: {
      original?: string;
      medium?: string;
    };
  };
}

interface ItunesSearchResponse {
  results?: Array<{
    artworkUrl100?: string;
  }>;
}

export interface MediaArtRouterDeps {
  fetchMediaArt: (title: string, type?: string, year?: number) => Promise<any>;
  fetchFromOMDb: (title: string, type?: string, year?: number | string) => Promise<any>;
  getGenAI: () => any;
  resolveSambaFullPath: (relPath: string) => string;
  getImageBufferFromUrl: (url: string) => Promise<Buffer | null>;
}

export const MAX_IMAGE_PROXY_BYTES = 20 * 1024 * 1024; // 20 MB cap
const MAX_IMAGE_REDIRECTS = 3;
const DATA_IMAGE_RE = /^data:(image\/[A-Za-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;

export class ExternalUrlValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExternalUrlValidationError';
  }
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // multicast / reserved / broadcast
  return false;
}

function expandIpv6(ip: string): number[] | null {
  let addr = ip.toLowerCase();
  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.slice(lastColon + 1).includes('.')) {
    const ipv4Tail = addr.slice(lastColon + 1);
    const octets = ipv4Tail.split('.').map((p) => Number(p));
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (const tok of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
      out.push(parseInt(tok, 16));
    }
    return out;
  };

  const left = parseSide(halves[0]);
  if (!left) return null;
  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const right = parseSide(halves[1]);
  if (!right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function groupsToIpv4(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const clean = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0];
  const version = net.isIP(clean);
  if (version === 4) return isBlockedIpv4(clean);
  if (version !== 6) return true;

  const g = expandIpv6(clean);
  if (!g) return true;

  const isZeroPrefix = (count: number) => g.slice(0, count).every((v) => v === 0);
  if (isZeroPrefix(8)) return true; // ::
  if (isZeroPrefix(7) && g[7] === 1) return true; // ::1
  // ::a.b.c.d (IPv4-compatible) and ::ffff:a.b.c.d (IPv4-mapped)
  if (isZeroPrefix(5) && (g[5] === 0 || g[5] === 0xffff)) {
    return isBlockedIpv4(groupsToIpv4(g[6], g[7]));
  }
  // ::ffff:0:a.b.c.d (IPv4-translated)
  if (isZeroPrefix(4) && g[4] === 0xffff && g[5] === 0) {
    return isBlockedIpv4(groupsToIpv4(g[6], g[7]));
  }
  // 64:ff9b::/96 (NAT64)
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return isBlockedIpv4(groupsToIpv4(g[6], g[7]));
  }
  // 2002::/16 (6to4)
  if (g[0] === 0x2002) {
    return isBlockedIpv4(groupsToIpv4(g[1], g[2]));
  }
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 (unique local)
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 (site-local)
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // discard-only
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower === 'localhost.localdomain' ||
    lower === 'metadata.google.internal' ||
    lower === 'metadata.goog' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  return false;
}

export async function validateExternalImageUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ExternalUrlValidationError('Invalid image URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ExternalUrlValidationError('Only http and https image URLs are allowed');
  }

  if (parsed.username || parsed.password) {
    throw new ExternalUrlValidationError('Credentials inside image URLs are not allowed');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!host || isBlockedHostname(host)) {
    throw new ExternalUrlValidationError('Image URL host is not allowed');
  }

  if (net.isIP(host) !== 0) {
    if (isBlockedIpAddress(host)) {
      throw new ExternalUrlValidationError('Private, loopback, or link-local image URLs are not allowed');
    }
    return parsed.toString();
  }

  let addresses: dns.LookupAddress[];
  try {
    addresses = await dns.promises.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new ExternalUrlValidationError('Unable to resolve remote image host');
  }

  if (!addresses || addresses.length === 0) {
    throw new ExternalUrlValidationError('Unable to resolve remote image host');
  }

  for (const entry of addresses) {
    if (isBlockedIpAddress(entry.address)) {
      throw new ExternalUrlValidationError('Image URL resolves to a blocked private or local network address');
    }
  }

  return parsed.toString();
}

export async function fetchValidatedExternalImage(
  rawUrl: string,
  headers: Record<string, string>,
  signal: AbortSignal
): Promise<globalThis.Response> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_IMAGE_REDIRECTS; hop++) {
    const safeUrl = await validateExternalImageUrl(currentUrl);
    const response = await fetch(safeUrl, {
      signal,
      headers,
      redirect: 'manual',
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return response;
      response.body?.cancel().catch((cancelErr) => {
        console.warn('[mediaArtRoutes] Failed cancelling redirect response body:', cancelErr);
      });
      if (hop === MAX_IMAGE_REDIRECTS) {
        throw new ExternalUrlValidationError('Too many redirects while fetching image');
      }
      try {
        currentUrl = new URL(location, safeUrl).toString();
      } catch {
        throw new ExternalUrlValidationError('Invalid redirect location from remote image host');
      }
      continue;
    }

    return response;
  }

  throw new ExternalUrlValidationError('Too many redirects while fetching image');
}

function sanitizeDownloadFilename(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : '';
  const base = path.basename(str.replace(/\\/g, '/'));
  const cleaned = base.replace(/[\r\n\0"<>|?*]/g, '').trim();
  return cleaned || 'poster.jpg';
}

export function decodeDataImageUrl(imageUrl: string): { contentType: string; buffer: Buffer } | { error: string; status: number } {
  const matches = imageUrl.match(DATA_IMAGE_RE);
  if (!matches || matches.length !== 3) {
    return { error: 'Invalid base64 data:image URL', status: 400 };
  }
  const buffer = Buffer.from(matches[2], 'base64');
  if (buffer.byteLength > MAX_IMAGE_PROXY_BYTES) {
    return { error: 'Image exceeds maximum allowed size (20 MB)', status: 413 };
  }
  return { contentType: matches[1].toLowerCase(), buffer };
}

export function createMediaArtRouter(deps: MediaArtRouterDeps) {
  const router = Router();
  const { fetchMediaArt, fetchFromOMDb, getGenAI, resolveSambaFullPath, getImageBufferFromUrl } = deps;

  // Proxy endpoint to stream remote images with headers that bypass CORS and anti-hotlinking
  router.get('/api/media/image-proxy', async (req: Request, res: Response) => {
    const imageUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!imageUrl) {
      return res.status(400).json({ error: 'url parameter is required' });
    }

    if (imageUrl.startsWith('data:image/')) {
      const decoded = decodeDataImageUrl(imageUrl);
      if ('error' in decoded) {
        return res.status(decoded.status).json({ error: decoded.error });
      }
      res.setHeader('Content-Type', decoded.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'none'; script-src 'none'");
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(decoded.buffer);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    timeout.unref();
    const onClientClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    req.once('close', onClientClose);

    try {
      const response = await fetchValidatedExternalImage(
        imageUrl,
        {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          'Referer': '',
        },
        controller.signal
      );

      if (!response.ok) {
        response.body?.cancel().catch((cancelErr) => {
          console.warn('[mediaArtRoutes] Failed cancelling error image response body:', cancelErr);
        });
        return res.status(response.status).json({ error: `Failed to fetch image: ${response.statusText}` });
      }

      const declaredLength = Number(response.headers.get('content-length') || 0);
      if (declaredLength > MAX_IMAGE_PROXY_BYTES) {
        controller.abort();
        return res.status(413).json({ error: 'Remote image exceeds maximum allowed proxy size (20 MB)' });
      }

      const contentType = response.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'none'; script-src 'none'");
      if (declaredLength > 0) {
        res.setHeader('Content-Length', String(declaredLength));
      }
      res.setHeader('Cache-Control', 'public, max-age=86400');

      if (!response.body) {
        return res.end();
      }

      let streamedBytes = 0;
      const limiter = new Transform({
        transform(chunk, _encoding, callback) {
          streamedBytes += chunk.length;
          if (streamedBytes > MAX_IMAGE_PROXY_BYTES) {
            controller.abort();
            callback(new Error('IMAGE_TOO_LARGE'));
            return;
          }
          callback(null, chunk);
        },
      });

      const nodeStream = Readable.fromWeb(response.body as unknown as NodeWebReadableStream<Uint8Array>);
      await new Promise<void>((resolve, reject) => {
        pipeline(nodeStream, limiter, res, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      return;
    } catch (err: unknown) {
      const errName = err instanceof Error ? err.name : '';
      const errMsg = getErrorMessage(err);
      if (errName === 'AbortError' && req.destroyed) {
        return;
      }
      if (!res.headersSent) {
        if (err instanceof ExternalUrlValidationError) {
          return res.status(400).json({ error: err.message });
        }
        if (errMsg === 'IMAGE_TOO_LARGE') {
          return res.status(413).json({ error: 'Remote image exceeds maximum allowed proxy size (20 MB)' });
        }
        if (errName === 'AbortError') {
          return res.status(504).json({ error: 'Timed out fetching remote image' });
        }
        console.error('Image proxy error:', err);
        return res.status(500).json({ error: 'Failed to proxy image' });
      }
      if (!res.writableEnded) {
        res.destroy();
      }
      return;
    } finally {
      clearTimeout(timeout);
      req.off('close', onClientClose);
    }
  });

  // Direct Download endpoint for artwork (forces browser attachment download)
  router.get('/api/media/download-art', async (req: Request, res: Response) => {
    const imageUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const safeFilename = sanitizeDownloadFilename(req.query.filename);

    if (!imageUrl) {
      return res.status(400).json({ error: 'url parameter is required' });
    }

    if (imageUrl.startsWith('data:image/')) {
      const decoded = decodeDataImageUrl(imageUrl);
      if ('error' in decoded) {
        return res.status(decoded.status).json({ error: decoded.error });
      }
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', decoded.contentType);
      return res.send(decoded.buffer);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    timeout.unref();

    try {
      const response = await fetchValidatedExternalImage(
        imageUrl,
        {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'image/*,*/*;q=0.8',
          'Referer': '',
        },
        controller.signal
      );

      if (!response.ok) {
        response.body?.cancel().catch((cancelErr) => {
          console.warn('[mediaArtRoutes] Failed cancelling failed download response body:', cancelErr);
        });
        return res.status(response.status).json({ error: 'Failed to download image from source' });
      }

      const declaredLength = Number(response.headers.get('content-length') || 0);
      if (declaredLength > MAX_IMAGE_PROXY_BYTES) {
        controller.abort();
        return res.status(413).json({ error: 'Artwork file exceeds maximum allowed size (20 MB)' });
      }

      const contentType = response.headers.get('content-type') || 'image/jpeg';
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > MAX_IMAGE_PROXY_BYTES) {
        return res.status(413).json({ error: 'Artwork file exceeds maximum allowed size (20 MB)' });
      }

      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);
      return res.send(Buffer.from(buffer));
    } catch (err: unknown) {
      if (err instanceof ExternalUrlValidationError) {
        return res.status(400).json({ error: err.message });
      }
      if (err instanceof Error && err.name === 'AbortError') {
        return res.status(504).json({ error: 'Timed out downloading artwork file' });
      }
      console.error('Download art error:', err);
      return res.status(500).json({ error: 'Failed to download artwork file' });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Dedicated endpoint to fetch art for a movie/series/music
  router.post('/api/media/fetch-art', async (req: Request, res: Response) => {
    try {
      const { title, type = 'movie', year } = req.body || {};
      if (!title) {
        return res.status(400).json({ error: 'title is required' });
      }
      const cleanTitle = String(title).trim();
      const art = await fetchMediaArt(cleanTitle, type, year ? parseInt(year, 10) : undefined);

      const postersSet = new Set<string>();
      if (art.posterUrl) postersSet.add(art.posterUrl);
      if (art.fanartUrl) postersSet.add(art.fanartUrl);

      try {
        if (type === 'series' || type === 'tv' || type === 'anime') {
          const tvmazeSearch = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(cleanTitle)}`);
          if (tvmazeSearch.ok) {
            const list: unknown = await tvmazeSearch.json();
            if (Array.isArray(list)) {
              (list as TvMazeSearchEntry[]).slice(0, 5).forEach((item) => {
                if (item?.show?.image?.original) postersSet.add(item.show.image.original);
                if (item?.show?.image?.medium) postersSet.add(item.show.image.medium);
              });
            }
          }
        } else if (type === 'album') {
          const itunesRes = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&entity=album&limit=5`);
          if (itunesRes.ok) {
            const itunesData = (await itunesRes.json()) as ItunesSearchResponse;
            if (Array.isArray(itunesData?.results)) {
              itunesData.results.forEach((item) => {
                if (item?.artworkUrl100) {
                  postersSet.add(item.artworkUrl100.replace('/100x100bb.jpg', '/1000x1000bb.jpg'));
                }
              });
            }
          }
        } else {
          const itunesMovie = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&entity=movie&limit=5`);
          if (itunesMovie.ok) {
            const itunesData = (await itunesMovie.json()) as ItunesSearchResponse;
            if (Array.isArray(itunesData?.results)) {
              itunesData.results.forEach((item) => {
                if (item?.artworkUrl100) {
                  postersSet.add(item.artworkUrl100.replace('/100x100bb.jpg', '/1000x1000bb.jpg'));
                }
              });
            }
          }
        }
      } catch (e) {
        console.warn('Alternative poster search warning:', e);
      }

      return res.json({
        success: true,
        posterUrl: art.posterUrl,
        fanartUrl: art.fanartUrl,
        posters: Array.from(postersSet),
        source: art.source,
        title: art.title,
        year: art.year,
        overview: art.overview,
        genres: art.genres,
        rating: art.rating,
        cast: art.cast,
      });
    } catch (err: unknown) {
      console.error('Fetch art error:', err);
      return res.status(500).json({ error: 'Failed to fetch art' });
    }
  });

  // Fetch detailed cast and director information from OMDb API
  router.post('/api/media/omdb-cast', async (req: Request, res: Response) => {
    try {
      const { title, type = 'movie', year } = req.body || {};
      if (!title) {
        return res.status(400).json({ error: 'Title is required' });
      }
      const omdbData = await fetchFromOMDb(title, type, year);
      if (!omdbData || omdbData.Response === 'False') {
        return res.json({ success: false, message: 'No OMDb data found' });
      }

      const directors = omdbData.Director && omdbData.Director !== 'N/A' ? omdbData.Director.split(', ').map((d: string) => ({ name: d, role: 'Director' })) : [];
      const writers = omdbData.Writer && omdbData.Writer !== 'N/A' ? omdbData.Writer.split(', ').map((w: string) => ({ name: w, role: 'Writer' })) : [];
      const actors = omdbData.Actors && omdbData.Actors !== 'N/A' ? omdbData.Actors.split(', ').map((a: string) => ({ name: a, role: 'Actor' })) : [];

      return res.json({
        success: true,
        title: omdbData.Title,
        year: omdbData.Year,
        rated: omdbData.Rated,
        released: omdbData.Released,
        runtime: omdbData.Runtime,
        genre: omdbData.Genre,
        director: omdbData.Director,
        writer: omdbData.Writer,
        actors: omdbData.Actors,
        awards: omdbData.Awards,
        imdbRating: omdbData.imdbRating,
        imdbVotes: omdbData.imdbVotes,
        castMembers: [...directors, ...writers, ...actors],
      });
    } catch (err: unknown) {
      console.error('OMDb cast fetch error:', err);
      res.status(500).json({ success: false, error: getErrorMessage(err) });
    }
  });

  // Endpoint to generate AI fanart using Gemini with automatic fallback to live media art
  router.post('/api/media/generate-fanart', async (req: Request, res: Response) => {
    try {
      const { title, overview, synopsis, mediaPath, type = 'movie' } = req.body || {};
      if (!title) {
        return res.status(400).json({ error: 'Title is required' });
      }

      const plotText = overview || synopsis || 'A cinematic masterpiece';
      const ai = getGenAI();
      let base64Data: string | null = null;

      if (ai) {
        try {
          const prompt = `Create a high-quality, cinematic, wide-angle 16:9 fanart background banner for the ${type} "${title}".
The style should be atmospheric, artistic, and capture the essence of the plot: ${plotText}.
Do NOT include any text, logos, or titles in the image. High-contrast, vibrant lighting, professional movie production art style.`;

          const response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-image',
            contents: { parts: [{ text: prompt }] },
            config: {
              imageConfig: {
                aspectRatio: '16:9',
                imageSize: '1K',
              },
            },
          });

          if (response?.candidates?.[0]?.content?.parts) {
            for (const part of response.candidates[0].content.parts) {
              if (part.inlineData?.data) {
                base64Data = part.inlineData.data;
                break;
              }
            }
          }
        } catch (aiErr) {
          console.warn('Gemini fanart image model attempt failed, falling back to media repository art:', aiErr);
        }
      }

      if (base64Data) {
        const savedUrl = `data:image/jpeg;base64,${base64Data}`;
        let verifiedOnDisk = false;

        const targetRelPath = mediaPath || `${type === 'series' ? 'TV Shows' : type === 'album' ? 'Music' : 'Movies'}/${title}`;
        if (targetRelPath && !String(targetRelPath).includes('\0') && !/(?:^|[/\\])\.\.(?:$|[/\\])/.test(String(targetRelPath))) {
          try {
            const resolvedDir = resolveSambaFullPath(targetRelPath);
            if (!fs.existsSync(resolvedDir)) {
              fs.mkdirSync(resolvedDir, { recursive: true });
            }
            const fanartFullPath = path.join(resolvedDir, 'fanart.jpg');
            const posterFullPath = path.join(resolvedDir, type === 'album' ? 'folder.jpg' : 'poster.jpg');
            const imgBuffer = Buffer.from(base64Data, 'base64');
            fs.writeFileSync(fanartFullPath, imgBuffer);
            fs.writeFileSync(posterFullPath, imgBuffer);
            verifiedOnDisk = fs.existsSync(fanartFullPath) && fs.existsSync(posterFullPath);
          } catch (err) {
            console.error('Failed to save AI artwork to Samba disk:', err);
          }
        }

        return res.json({
          success: true,
          url: savedUrl,
          fanartUrl: savedUrl,
          posterUrl: savedUrl,
          source: 'gemini-image-gen',
          verified: verifiedOnDisk,
        });
      }

      const liveArt = await fetchMediaArt(title, type);
      const chosenUrl = liveArt.fanartUrl || liveArt.posterUrl;
      if (chosenUrl) {
        let verifiedOnDisk = false;
        const targetRelPath = mediaPath || `${type === 'series' ? 'TV Shows' : type === 'album' ? 'Music' : 'Movies'}/${title}`;
        if (targetRelPath && !String(targetRelPath).includes('\0') && !/(?:^|[/\\])\.\.(?:$|[/\\])/.test(String(targetRelPath))) {
          try {
            const resolvedDir = resolveSambaFullPath(targetRelPath);
            if (!fs.existsSync(resolvedDir)) {
              fs.mkdirSync(resolvedDir, { recursive: true });
            }
            const posterBuf = await getImageBufferFromUrl(liveArt.posterUrl || chosenUrl);
            const fanartBuf = await getImageBufferFromUrl(liveArt.fanartUrl || chosenUrl);
            if (posterBuf) {
              fs.writeFileSync(path.join(resolvedDir, type === 'album' ? 'folder.jpg' : 'poster.jpg'), posterBuf);
            }
            if (fanartBuf) {
              fs.writeFileSync(path.join(resolvedDir, 'fanart.jpg'), fanartBuf);
            }
            verifiedOnDisk = fs.existsSync(path.join(resolvedDir, 'fanart.jpg')) || fs.existsSync(path.join(resolvedDir, type === 'album' ? 'folder.jpg' : 'poster.jpg'));
          } catch (err) {
            console.warn('Could not write live art to Samba share:', err);
          }
        }

        return res.json({
          success: true,
          url: chosenUrl,
          fanartUrl: liveArt.fanartUrl || chosenUrl,
          posterUrl: liveArt.posterUrl || chosenUrl,
          source: liveArt.source,
          verified: verifiedOnDisk,
        });
      }

      const fallbackBackdrop = '';
      return res.json({
        success: true,
        url: fallbackBackdrop,
        fanartUrl: fallbackBackdrop,
        posterUrl: fallbackBackdrop,
        source: 'curated-cinematic-fallback',
        verified: false,
      });
    } catch (error: unknown) {
      console.error('Fanart generation error:', error);
      return res.status(500).json({ error: getErrorMessage(error) || 'Failed to generate fanart' });
    }
  });

  return router;
}
