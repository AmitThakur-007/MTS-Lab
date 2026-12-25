import fs from 'fs';
import path from 'path';
import { isValidSupabaseServerKey } from './supabaseKeys';

/**
 * Reliably detects serverless / Vercel execution environments without trusting
 * client-supplied headers or relying solely on NODE_ENV.
 */
export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL === '1' ||
      process.env.VERCEL === 'true' ||
      Boolean(process.env.VERCEL_ENV) ||
      Boolean(process.env.VERCEL_URL) ||
      Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
      Boolean(process.env.LAMBDA_TASK_ROOT) ||
      process.cwd().startsWith('/var/task')
  );
}

/**
 * Local JSON snapshots under `process.cwd()/data` are strictly for non-production
 * local development. Vercel (Preview & Production) and production runtimes use
 * Supabase/PostgreSQL as the durable source of truth and never write snapshots.
 */
export function isLocalSnapshotEnabled(): boolean {
  if (isServerlessRuntime()) return false;
  if (process.env.NODE_ENV === 'production') return false;
  return true;
}

/**
 * Distinguishes schema/table/column absence errors (which legitimately trigger
 * optional capability flags) from real database/network failures (which must
 * propagate rather than silently returning fake empty responses).
 */
export function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as Record<string, unknown>;
  const code = String(record.code || '').toUpperCase();
  const msg = String(record.message || record.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist')) ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
}

/**
 * In non-production local development without SUPABASE_SERVICE_ROLE_KEY, Supabase
 * queries run under the public anon key and may receive PostgreSQL 42501
 * ("permission denied for table ...") for RLS-protected admin/CMS tables.
 * In production, Vercel/serverless runtimes, or whenever SUPABASE_SERVICE_ROLE_KEY
 * is configured, this ALWAYS returns false so permission errors fail closed.
 */
export function isDevPermissionFallbackError(err: unknown): boolean {
  if (!isLocalSnapshotEnabled()) return false;
  const rawServiceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const hasValidServiceKey = isValidSupabaseServerKey(rawServiceKey);
  if (hasValidServiceKey) return false;
  if (!err || typeof err !== 'object') return false;

  const record = err as Record<string, unknown>;
  const code = String(record.code || '').toUpperCase();
  const msg = String(record.message || record.details || '').toLowerCase();
  return (
    code === '42501' ||
    code === 'CONFIG_MISSING' ||
    msg.includes('permission denied for table') ||
    msg.includes('permission denied for relation') ||
    msg.includes('row-level security policy')
  );
}

export function isSchemaOrDevPermissionUnavailableError(err: unknown): boolean {
  return isMissingSchemaError(err) || isDevPermissionFallbackError(err);
}

export function readLocalSnapshotJson<T>(
  filePath: string,
  fallback: () => T,
  logContext = 'LOCAL_SNAPSHOT_READ'
): T {
  if (!isLocalSnapshotEnabled()) {
    return fallback();
  }
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    }
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    console.warn(`[${logContext}] Failed to read local snapshot`, {
      file: path.basename(filePath),
      code: e?.code || 'PARSE_ERROR',
      message: e?.message || 'Unknown read error',
    });
  }
  return fallback();
}

export function writeLocalSnapshotJson(
  filePath: string,
  payload: unknown,
  logContext = 'LOCAL_SNAPSHOT_WRITE'
): boolean {
  if (!isLocalSnapshotEnabled()) {
    return false;
  }

  const dir = path.dirname(filePath);
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore cleanup failure
    }
    console.warn(`[${logContext}] Failed to persist local snapshot`, {
      file: path.basename(filePath),
      code: e?.code || 'WRITE_ERROR',
      message: e?.message || 'Unknown write error',
    });
    return false;
  }
}
