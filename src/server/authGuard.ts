import crypto from 'crypto';

export interface SqlWriteAuthorizationResult {
  authorized: boolean;
  reason?: string;
}

export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedHash = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

export function extractAdminTokenFromHeaders(
  headers: Record<string, string | string[] | undefined>
): string {
  const xAdmin = headers['x-admin-token'];
  if (typeof xAdmin === 'string' && xAdmin.trim()) {
    return xAdmin.trim();
  }
  const auth = headers['authorization'];
  if (typeof auth === 'string') {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return '';
}

export function authorizeSqlWriteRequest(
  headers: Record<string, string | string[] | undefined>,
  env: NodeJS.ProcessEnv = process.env
): SqlWriteAuthorizationResult {
  if (env.ENABLE_SQL_WRITES !== 'true') {
    return {
      authorized: false,
      reason:
        'SQL write mode is disabled on the server. Set ENABLE_SQL_WRITES=true and configure ADMIN_API_TOKEN to allow write queries.',
    };
  }

  const configuredToken = (env.ADMIN_API_TOKEN || '').trim();
  if (!configuredToken) {
    return {
      authorized: false,
      reason: 'ADMIN_API_TOKEN is not configured on the server; SQL writes remain locked.',
    };
  }

  const providedToken = extractAdminTokenFromHeaders(headers);
  if (!providedToken || !timingSafeTokenEqual(providedToken, configuredToken)) {
    return {
      authorized: false,
      reason: 'A valid x-admin-token or Authorization Bearer token is required for SQL write queries.',
    };
  }

  return { authorized: true };
}
