let fallbackSeq = 0;

/**
 * Generates a collision-resistant identifier using Web Crypto UUID when available,
 * falling back to a monotonic timestamped counter in older runtimes.
 */
export function generateId(prefix?: string): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
  let core: string;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    core = cryptoObj.randomUUID();
  } else {
    fallbackSeq = (fallbackSeq + 1) % 1_000_000;
    core = `${Date.now().toString(36)}-${fallbackSeq.toString(36)}`;
  }
  return prefix ? `${prefix}-${core}` : core;
}
