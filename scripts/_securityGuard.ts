import crypto from 'node:crypto';

/**
 * Unconditionally blocks developer, QA, migration, and seed scripts from running
 * against production environments or production endpoints/databases.
 */
export function assertNotProductionScript(scriptName: string): void {
  const nodeEnv = String(process.env.NODE_ENV || '').trim().toLowerCase();
  const vercelEnv = String(process.env.VERCEL_ENV || '').trim().toLowerCase();
  const isVercel =
    process.env.VERCEL === '1' || String(process.env.VERCEL || '').trim().toLowerCase() === 'true';
  const dbUrl = String(process.env.DATABASE_URL || '').trim().toLowerCase();
  const directUrl = String(process.env.DIRECT_URL || '').trim().toLowerCase();
  const appUrl = String(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '')
    .trim()
    .toLowerCase();
  const targetBaseUrl = String(process.env.BASE_URL || process.env.API_URL || '')
    .trim()
    .toLowerCase();

  const isProdHost = (raw: string): boolean => {
    if (!raw) return false;
    return (
      raw.includes('mobiletechnologystation.com.np') &&
      !raw.includes('localhost') &&
      !raw.includes('127.0.0.1')
    );
  };

  const isProdDb = (raw: string): boolean => {
    if (!raw) return false;
    return (
      /(?:^|[:/@._-])prod(?:uction)?(?:$|[:/?&._-])/.test(raw) ||
      raw.includes('.pooler.supabase.com')
    );
  };

  if (
    nodeEnv === 'production' ||
    vercelEnv === 'production' ||
    isVercel ||
    isProdHost(appUrl) ||
    isProdHost(targetBaseUrl) ||
    isProdDb(dbUrl) ||
    isProdDb(directUrl)
  ) {
    throw new Error(
      `[SECURITY BLOCK] Refusing to execute "${scriptName}" against a production environment.`
    );
  }
}

export function requireEnvVar(envName: string, scriptName: string): string {
  const value = (process.env[envName] || '').trim();
  if (!value) {
    throw new Error(
      `[CONFIG ERROR] "${scriptName}" requires environment variable ${envName} to be set.`
    );
  }
  return value;
}

export function requireJwtSecret(scriptName: string): string {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (!secret || secret.length < 32) {
    throw new Error(
      `[CONFIG ERROR] "${scriptName}" requires JWT_SECRET (minimum 32 chars) in environment.`
    );
  }
  return secret;
}

export function randomTestPassword(): string {
  return crypto.randomBytes(24).toString('base64url');
}
