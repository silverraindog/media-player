export interface MetadataRouterDeps {
  resolveMediaKnowledge: (cleanTitle: string, preferredType?: string, inputYear?: number) => any;
  fetchMediaArt: (title: string, type?: string, year?: number) => Promise<any>;
  fetchFromOMDb: (title: string, type?: string, year?: number, season?: number, episode?: number) => Promise<any>;
  fetchSecondaryMetadataFromTVMazeOrTMDB: (title: string, type?: string, year?: number) => Promise<any>;
  callGeminiWithTimeout: (prompt: string, timeoutMs?: number) => Promise<string | null>;
  getGenAI: () => any;
}

export function toOptionalInt(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const parsed = parseInt(String(val), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseAiJsonSafe<T = any>(rawText: string, contextLabel: string): T | null {
  try {
    return JSON.parse(rawText) as T;
  } catch {
    const cleaned = rawText.replace(/```json\n?|\n?```/g, '').trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch (parseErr) {
      console.warn(
        `[${contextLabel}] Failed parsing JSON response payload:`,
        parseErr instanceof Error ? parseErr.message : parseErr
      );
      return null;
    }
  }
}
