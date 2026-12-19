import { useEffect, useState } from 'react';
import { MediaMetadata } from '../types';
import { UnifiedCollection } from './collections';

export type UniverseCollection = UnifiedCollection;

/**
 * Custom hook for debouncing fast-changing values (e.g., search input)
 * to throttle local database operations, background index queries, and improve UI performance.
 */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

/**
 * Fast bounded Levenshtein distance with early-exit threshold.
 * Returns the edit distance between a and b, or (maxDist + 1) if it exceeds maxDist.
 */
export function fastBoundedLevenshtein(a: string, b: string, maxDist = 2): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prevRow = new Array<number>(lb + 1);
  let currRow = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prevRow[j] = j;

  for (let i = 1; i <= la; i++) {
    currRow[0] = i;
    let minInRow = currRow[0];
    const charA = a.charCodeAt(i - 1);

    for (let j = 1; j <= lb; j++) {
      const cost = charA === b.charCodeAt(j - 1) ? 0 : 1;
      currRow[j] = Math.min(
        prevRow[j] + 1,
        currRow[j - 1] + 1,
        prevRow[j - 1] + cost
      );
      if (currRow[j] < minInRow) minInRow = currRow[j];
    }
    if (minInRow > maxDist) return maxDist + 1;
    const temp = prevRow;
    prevRow = currRow;
    currRow = temp;
  }

  return prevRow[lb];
}

/**
 * Checks if needle is a character subsequence of haystack (case-insensitive already done).
 */
export function isSubsequenceMatch(needle: string, haystack: string): boolean {
  if (needle.length > haystack.length) return false;
  let nIdx = 0;
  const nLen = needle.length;
  const hLen = haystack.length;
  for (let hIdx = 0; hIdx < hLen && nIdx < nLen; hIdx++) {
    if (needle.charCodeAt(nIdx) === haystack.charCodeAt(hIdx)) {
      nIdx++;
    }
  }
  return nIdx === nLen;
}

/**
 * Generates acronym initials for titles to support instant 2-4 letter searches (e.g. "bb", "got", "lotr").
 */
export function computeTitleAcronyms(titleLower: string): string[] {
  const words = titleLower.split(/[^a-z0-9]+/).filter((w) => w.length > 0);
  if (words.length <= 1) return [];
  const full = words.map((w) => w[0]).join('');
  const stopwords = new Set(['the', 'a', 'an', 'of', 'and']);
  const nonStop = words.filter((w) => !stopwords.has(w)).map((w) => w[0]).join('');
  if (nonStop && nonStop !== full) {
    return [full, nonStop];
  }
  return [full];
}

/**
 * Pre-indexed record for zero-allocation search and filtering
 */
export interface MediaSearchIndexRecord {
  id: string;
  media: MediaMetadata;
  titleLower: string;
  titleTokens: string[];
  titleAcronyms: string[];
  originalTitleLower: string;
  yearStr: string;
  yearNum: number | null;
  genresLower: string[];
  genresJoined: string;
  artistsLower: string[];
  directorsLower: string[];
  folderLower: string;
  filenameLower: string;
  overviewLower: string;
  isImported: boolean;
}

/**
 * Computes a weighted fuzzy relevance score (0 = no match, up to 1000 = exact match).
 */
export function computeMediaSearchScore(
  q: string,
  queryWords: string[],
  idx: MediaSearchIndexRecord
): number {
  const qLen = q.length;

  if (idx.titleLower === q) {
    return 1000;
  }

  if (idx.titleLower.startsWith(q)) {
    return 800 + Math.round((qLen / idx.titleLower.length) * 100);
  }

  for (let i = 0; i < idx.titleTokens.length; i++) {
    const token = idx.titleTokens[i];
    if (token === q) {
      return 750;
    }
    if (token.startsWith(q)) {
      return 700 + Math.round((qLen / token.length) * 50);
    }
  }

  if (idx.titleLower.includes(q)) {
    return 600 + Math.round((qLen / idx.titleLower.length) * 50);
  }

  if (idx.titleAcronyms.includes(q)) {
    return 680;
  }
  if (qLen >= 2 && idx.titleAcronyms.some((acr) => acr.startsWith(q))) {
    return 620;
  }

  if (idx.originalTitleLower) {
    if (idx.originalTitleLower === q) return 720;
    if (idx.originalTitleLower.startsWith(q)) return 580;
    if (idx.originalTitleLower.includes(q)) return 520;
  }

  for (let i = 0; i < idx.artistsLower.length; i++) {
    const artist = idx.artistsLower[i];
    if (artist === q) return 650;
    if (artist.startsWith(q)) return 550;
    if (artist.includes(q)) return 480;
  }
  for (let i = 0; i < idx.directorsLower.length; i++) {
    const director = idx.directorsLower[i];
    if (director === q) return 650;
    if (director.startsWith(q)) return 550;
    if (director.includes(q)) return 480;
  }

  if (queryWords.length > 1) {
    let allTokensInTitle = true;
    for (let i = 0; i < queryWords.length; i++) {
      if (!idx.titleLower.includes(queryWords[i])) {
        allTokensInTitle = false;
        break;
      }
    }
    if (allTokensInTitle) {
      return 740;
    }

    let allTokensInMetadata = true;
    for (let i = 0; i < queryWords.length; i++) {
      const qw = queryWords[i];
      const found =
        idx.titleLower.includes(qw) ||
        idx.yearStr.includes(qw) ||
        idx.genresLower.some((g) => g.includes(qw)) ||
        idx.artistsLower.some((a) => a.includes(qw)) ||
        idx.directorsLower.some((d) => d.includes(qw)) ||
        idx.folderLower.includes(qw) ||
        (qw.length >= 3 && idx.overviewLower.includes(qw));
      if (!found) {
        allTokensInMetadata = false;
        break;
      }
    }
    if (allTokensInMetadata) {
      return 500;
    }
  }

  for (let i = 0; i < idx.genresLower.length; i++) {
    const genre = idx.genresLower[i];
    if (genre === q) return 560;
    if (genre.startsWith(q)) return 460;
    if (genre.includes(q)) return 400;
  }

  if (idx.yearStr === q) {
    return 520;
  }

  if (idx.filenameLower && idx.filenameLower.includes(q)) {
    return 380;
  }
  if (idx.folderLower && idx.folderLower.includes(q)) {
    return 360;
  }

  if (qLen >= 3 && idx.overviewLower && idx.overviewLower.includes(q)) {
    return 260;
  }

  if (qLen >= 3) {
    const maxAllowedDist = qLen >= 8 ? 2 : 1;
    const titleDist = fastBoundedLevenshtein(q, idx.titleLower, maxAllowedDist);
    if (titleDist <= maxAllowedDist) {
      const sim = 1 - titleDist / Math.max(qLen, idx.titleLower.length);
      return Math.round(450 * sim);
    }

    for (let i = 0; i < idx.titleTokens.length; i++) {
      const token = idx.titleTokens[i];
      if (Math.abs(token.length - qLen) <= maxAllowedDist) {
        const tokenDist = fastBoundedLevenshtein(q, token, maxAllowedDist);
        if (tokenDist <= maxAllowedDist) {
          const sim = 1 - tokenDist / Math.max(qLen, token.length);
          return Math.round(420 * sim);
        }
      }
    }

    if (qLen >= 4 && isSubsequenceMatch(q, idx.titleLower)) {
      return 340 + Math.round((qLen / idx.titleLower.length) * 60);
    }
  }

  return 0;
}
