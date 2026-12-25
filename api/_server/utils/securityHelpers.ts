import net from 'node:net';
import {
  isSafeHttpOrUploadUrl as sharedIsSafeHttpOrUploadUrl,
  sanitizeSafeMediaUrl as sharedSanitizeSafeMediaUrl,
  sanitizeSafeCtaUrl as sharedSanitizeSafeCtaUrl,
} from '../../../src/lib/urlValidation';
import { supabaseAdmin } from '../config/supabase';
import { canUseDevSessionFallback } from '../services/sessionSecurity';
import { isServerlessRuntime } from './localSnapshot';

export const SAFE_UPLOAD_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Sanitizes user input interpolated inside PostgREST `.or(...)` expressions
 * so additional filter predicates/operators cannot be injected.
 */
export function sanitizePostgrestTerm(raw: unknown, maxLength = 120): string {
  return String(raw ?? '')
    .replace(/[\0\r\n,;()'"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Sanitizes identifiers/terms used inside PostgREST `.ilike.` clauses,
 * stripping both PostgREST operators and LIKE wildcards (*, %).
 */
export function sanitizePostgrestLikeTerm(raw: unknown, maxLength = 160): string {
  return sanitizePostgrestTerm(raw, maxLength)
    .replace(/[*%]/g, '')
    .trim();
}

export function isSafeHttpOrUploadUrl(raw: unknown): boolean {
  return sharedIsSafeHttpOrUploadUrl(raw);
}

export function sanitizeSafeMediaUrl(raw: unknown): string | null {
  return sharedSanitizeSafeMediaUrl(raw);
}

export function sanitizeSafeCtaUrl(raw: unknown): string | null {
  return sharedSanitizeSafeCtaUrl(raw);
}


interface RateLimitBucketEntry {
  timestamps: number[];
  lastMeta?: string;
  lastMetaAtMs?: number;
}

export interface InMemoryRateLimitOptions {
  checkOnly?: boolean;
  nowMs?: number;
  dupHash?: string;
  dupWindowMs?: number;
}

export interface SharedRateLimitOptions {
  bucket: string;
  key: string;
  maxRequests: number;
  windowMs: number;
  /**
   * - 'fail_closed': Auth, login, OTP, and code/password recovery endpoints.
   *   Never falls back to unlimited on outage -> signals storeUnavailable so callers return 503.
   * - 'degraded_memory': Public endpoints (/contact, /vitals, /track, /shop/enquiries).
   *   Falls back to bounded per-instance in-memory rate limits so public traffic is not globally blocked.
   */
  policy: 'fail_closed' | 'degraded_memory';
  checkOnly?: boolean;
  dupHash?: string;
  dupWindowMs?: number;
  nowMs?: number;
  supabaseClient?: { rpc?: (...args: any[]) => any } | null;
}

export interface SharedRateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
  isDuplicate: boolean;
  storeUnavailable: boolean;
  source: 'postgres' | 'memory_fallback' | 'dev_fallback' | 'store_unavailable';
}

const rateLimitStore = new Map<string, RateLimitBucketEntry>();
const defaultSupabaseAdminRpc = supabaseAdmin?.rpc;
let lastPublicDegradedWarnAt = 0;
let devRateLimitFallbackWarned = false;

function normalizeIpCandidate(raw: unknown): string {
  const cleaned = String(raw || '').trim().replace(/%[^%]+$/, '');
  return cleaned.toLowerCase().startsWith('::ffff:') ? cleaned.slice(7) : cleaned;
}

/**
 * Extracts the authoritative client IP without trusting spoofable forwarding headers.
 * Only trusts validated x-vercel-forwarded-for / x-real-ip headers when running on Vercel
 * (VERCEL=1); outside Vercel, relies strictly on req.ip / socket.remoteAddress / fallbackIp.
 */
export function extractTrustedClientIp(
  req?: {
    headers?: Record<string, string | string[] | undefined>;
    ip?: string;
    socket?: { remoteAddress?: string };
  } | null,
  fallbackIp?: string
): string {
  const trustProxy = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';

  if (process.env.VERCEL === '1') {
    const vercelForwarded = req?.headers?.['x-vercel-forwarded-for'];
    const rawVercel = Array.isArray(vercelForwarded) ? vercelForwarded[0] : vercelForwarded;
    if (typeof rawVercel === 'string' && rawVercel.trim()) {
      const edgeIp = normalizeIpCandidate(rawVercel.split(',')[0] || '');
      if (net.isIP(edgeIp) !== 0) return edgeIp.slice(0, 64);
    }
    const realIpHeader = req?.headers?.['x-real-ip'];
    const rawRealIp = Array.isArray(realIpHeader) ? realIpHeader[0] : realIpHeader;
    if (typeof rawRealIp === 'string' && rawRealIp.trim()) {
      const edgeRealIp = normalizeIpCandidate(rawRealIp);
      if (net.isIP(edgeRealIp) !== 0) return edgeRealIp.slice(0, 64);
    }
  }

  // Outside Vercel (unless TRUST_PROXY=1 is explicitly enabled), Express `trust proxy = 1`
  // populates `req.ip` from client-controlled `X-Forwarded-For`. Reject any `req.ip`
  // derived from `X-Forwarded-For` and fall back to the underlying socket remoteAddress.
  let safeReqIp = req?.ip;
  if (safeReqIp && process.env.VERCEL !== '1' && !trustProxy) {
    const rawXff = req?.headers?.['x-forwarded-for'];
    const xffList = (Array.isArray(rawXff) ? rawXff.join(',') : String(rawXff || ''))
      .split(',')
      .map((s) => normalizeIpCandidate(s))
      .filter(Boolean);
    const normReqIp = normalizeIpCandidate(safeReqIp);
    if (xffList.includes(normReqIp) && req?.socket?.remoteAddress) {
      safeReqIp = undefined;
    }
  }

  for (const candidate of [safeReqIp, req?.socket?.remoteAddress, fallbackIp]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const normalized = normalizeIpCandidate(candidate);
      if (net.isIP(normalized) !== 0) return normalized.slice(0, 64);
    }
  }

  return 'unknown';
}

export function checkRateLimit(
  bucket: string,
  key: string,
  maxRequests: number,
  windowMs: number,
  options?: InMemoryRateLimitOptions
): { allowed: boolean; retryAfterSeconds: number; remaining: number; isDuplicate?: boolean } {
  const now = typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const safeMax = Math.max(1, Number(maxRequests) || 1);
  const safeWindowMs = Math.max(1000, Number(windowMs) || 60_000);
  const compositeKey = `${bucket}:${key || 'anonymous'}`;
  const cutoff = now - safeWindowMs;
  const existing = rateLimitStore.get(compositeKey);
  const recent = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  const dupHash = options?.dupHash ? String(options.dupHash).trim().slice(0, 128) : '';
  const dupWindowMs = Math.max(0, Number(options?.dupWindowMs) || 0);
  if (
    dupHash &&
    dupWindowMs > 0 &&
    existing?.lastMeta === dupHash &&
    typeof existing.lastMetaAtMs === 'number' &&
    now - existing.lastMetaAtMs < dupWindowMs
  ) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.lastMetaAtMs + dupWindowMs - now) / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      remaining: Math.max(0, safeMax - recent.length),
      isDuplicate: true,
    };
  }

  if (recent.length >= safeMax) {
    const oldest = recent[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + safeWindowMs - now) / 1000));
    if (existing) {
      rateLimitStore.set(compositeKey, { ...existing, timestamps: recent });
    }
    return { allowed: false, retryAfterSeconds, remaining: 0, isDuplicate: false };
  }

  if (options?.checkOnly) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, safeMax - recent.length),
      isDuplicate: false,
    };
  }

  recent.push(now);
  rateLimitStore.set(compositeKey, {
    timestamps: recent,
    lastMeta: dupHash || existing?.lastMeta,
    lastMetaAtMs: dupHash ? now : existing?.lastMetaAtMs,
  });

  if (rateLimitStore.size > 5000) {
    for (const [k, entry] of rateLimitStore.entries()) {
      const metaExpired = !entry.lastMetaAtMs || now - entry.lastMetaAtMs > 120_000;
      if (entry.timestamps.every((ts) => ts <= cutoff) && metaExpired) {
        rateLimitStore.delete(k);
      }
    }
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, safeMax - recent.length),
    isDuplicate: false,
  };
}

function isMissingRateLimitRpcError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as Record<string, unknown>;
  const code = String(rec.code || '').toUpperCase();
  const msg = String(rec.message || rec.details || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    code === '42501' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist')) ||
    msg.includes('permission denied for function')
  );
}

function formatSafeRateLimitError(err: unknown): { code: string; message: string } {
  if (!err || typeof err !== 'object') {
    return { code: 'UNKNOWN', message: String(err || 'Unknown rate limit store error').slice(0, 200) };
  }
  const rec = err as Record<string, unknown>;
  return {
    code: String(rec.code || 'UNKNOWN').slice(0, 40),
    message: String(rec.message || 'Shared rate limit store error').slice(0, 240),
  };
}

export async function checkSharedRateLimit(options: SharedRateLimitOptions): Promise<SharedRateLimitResult> {
  const bucket = String(options.bucket || 'default').trim().slice(0, 120) || 'default';
  const key = String(options.key || 'anonymous').trim().slice(0, 256) || 'anonymous';
  const maxRequests = Math.max(1, Number(options.maxRequests) || 1);
  const windowMs = Math.max(1000, Number(options.windowMs) || 60_000);
  const checkOnly = Boolean(options.checkOnly);
  const dupHash = options.dupHash ? String(options.dupHash).trim().slice(0, 128) : undefined;
  const dupWindowMs = Math.max(0, Number(options.dupWindowMs) || 0);
  const client = options.supabaseClient === undefined ? supabaseAdmin : options.supabaseClient;

  const useDirectDevFallback =
    options.supabaseClient === undefined &&
    !isServerlessRuntime() &&
    canUseDevSessionFallback() &&
    client === supabaseAdmin &&
    client?.rpc === defaultSupabaseAdminRpc;

  if (useDirectDevFallback) {
    if (!devRateLimitFallbackWarned) {
      devRateLimitFallbackWarned = true;
      console.warn(
        '[DEV RATE LIMIT FALLBACK] SUPABASE_SERVICE_ROLE_KEY is not configured in non-production dev; enforcing bounded in-memory rate limits.'
      );
    }
    const mem = checkRateLimit(bucket, key, maxRequests, windowMs, {
      checkOnly,
      nowMs: options.nowMs,
      dupHash,
      dupWindowMs,
    });
    return {
      allowed: mem.allowed,
      retryAfterSeconds: mem.retryAfterSeconds,
      remaining: mem.remaining,
      isDuplicate: Boolean(mem.isDuplicate),
      storeUnavailable: false,
      source: options.policy === 'fail_closed' ? 'dev_fallback' : 'memory_fallback',
    };
  }

  let rpcFailure: unknown = null;

  if (client && typeof client.rpc === 'function') {
    try {
      const { data, error } = await client.rpc('consume_shared_rate_limit', {
        p_bucket: bucket,
        p_key: key,
        p_max_requests: maxRequests,
        p_window_ms: windowMs,
        p_check_only: checkOnly,
        p_dup_hash: dupHash || null,
        p_dup_window_ms: dupWindowMs,
      });

      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (row && typeof row.allowed === 'boolean') {
          return {
            allowed: row.allowed,
            retryAfterSeconds: Math.max(0, Number(row.retry_after_seconds) || 0),
            remaining: Math.max(0, Number(row.remaining) || 0),
            isDuplicate: Boolean(row.is_duplicate),
            storeUnavailable: false,
            source: 'postgres',
          };
        }
        rpcFailure = { code: 'INVALID_RESPONSE', message: 'Empty or invalid response from consume_shared_rate_limit' };
      } else {
        rpcFailure = error || { code: 'EMPTY_RESPONSE', message: 'No data returned from consume_shared_rate_limit' };
      }
    } catch (ex) {
      rpcFailure = ex;
    }
  } else {
    rpcFailure = { code: 'NO_RPC_CLIENT', message: 'Supabase RPC client unavailable' };
  }

  // Strict / auth / OTP / recovery policy:
  // Only allow local in-memory fallback in non-production dev WITHOUT a service role key
  // when the migration RPC is not yet installed (PGRST202 / 42883 / 42501).
  // In production, Vercel/serverless, or on any DB/network outage, FAIL CLOSED (never unlimited).
  if (options.policy === 'fail_closed') {
    if (!isServerlessRuntime() && canUseDevSessionFallback() && isMissingRateLimitRpcError(rpcFailure)) {
      if (!devRateLimitFallbackWarned) {
        devRateLimitFallbackWarned = true;
        console.warn('[DEV RATE LIMIT FALLBACK]', {
          bucket,
          code: formatSafeRateLimitError(rpcFailure).code,
        });
      }
      const mem = checkRateLimit(bucket, key, maxRequests, windowMs, {
        checkOnly,
        nowMs: options.nowMs,
        dupHash,
        dupWindowMs,
      });
      return {
        allowed: mem.allowed,
        retryAfterSeconds: mem.retryAfterSeconds,
        remaining: mem.remaining,
        isDuplicate: Boolean(mem.isDuplicate),
        storeUnavailable: false,
        source: 'dev_fallback',
      };
    }

    console.error('[SHARED RATE LIMIT ERROR]', { bucket, ...formatSafeRateLimitError(rpcFailure) });
    return {
      allowed: false,
      retryAfterSeconds: 30,
      remaining: 0,
      isDuplicate: false,
      storeUnavailable: true,
      source: 'store_unavailable',
    };
  }

  // Public degraded policy: keep public endpoints operational with bounded per-instance caps
  // when the shared PostgreSQL rate-limit store is unreachable.
  const now = Date.now();
  if (now - lastPublicDegradedWarnAt >= 60_000) {
    lastPublicDegradedWarnAt = now;
    const isExpectedDevMissingRpc =
      !isServerlessRuntime() && canUseDevSessionFallback() && isMissingRateLimitRpcError(rpcFailure);
    if (isExpectedDevMissingRpc) {
      console.warn('[DEV RATE LIMIT FALLBACK]', {
        bucket,
        code: formatSafeRateLimitError(rpcFailure).code,
      });
    } else {
      console.warn('[PUBLIC RATE LIMIT DEGRADED FALLBACK]', {
        bucket,
        ...formatSafeRateLimitError(rpcFailure),
      });
    }
  }
  const mem = checkRateLimit(bucket, key, maxRequests, windowMs, {
    checkOnly,
    nowMs: options.nowMs,
    dupHash,
    dupWindowMs,
  });
  return {
    allowed: mem.allowed,
    retryAfterSeconds: mem.retryAfterSeconds,
    remaining: mem.remaining,
    isDuplicate: Boolean(mem.isDuplicate),
    storeUnavailable: false,
    source: 'memory_fallback',
  };
}

export function resetRateLimitBuckets(prefix?: string): void {
  devRateLimitFallbackWarned = false;
  lastPublicDegradedWarnAt = 0;
  if (!prefix) {
    rateLimitStore.clear();
    return;
  }
  for (const key of rateLimitStore.keys()) {
    if (key.startsWith(`${prefix}:`) || key.startsWith(prefix)) {
      rateLimitStore.delete(key);
    }
  }
}

/**
 * Escapes HTML metacharacters for safe inclusion in HTML emails/templates.
 */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Neutralizes Excel / CSV formula injection on string cells.
 * Numeric values remain numbers; strings starting with =, +, -, @, tab, or CR are prefixed with `'`.
 */
export function sanitizeSpreadsheetCell(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmedStart = value.replace(/^[\s\uFEFF\xA0]+/, '');
  if (
    trimmedStart.length > 0 &&
    (trimmedStart.startsWith('=') ||
      trimmedStart.startsWith('+') ||
      trimmedStart.startsWith('-') ||
      trimmedStart.startsWith('@') ||
      value.startsWith('\t') ||
      value.startsWith('\r'))
  ) {
    return `'${value}`;
  }
  return value;
}

/**
 * Detects file MIME type from magic bytes. SVG and executable payloads are rejected.
 */
export function detectSafeFileSignature(buffer: Buffer): { mime: string; ext: string } | null {
  if (!buffer || buffer.length < 4) return null;

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mime: 'application/pdf', ext: '.pdf' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  // GIF: GIF87a or GIF89a
  if (buffer.length >= 6) {
    const sig = buffer.subarray(0, 6).toString('ascii');
    if (sig === 'GIF87a' || sig === 'GIF89a') {
      return { mime: 'image/gif', ext: '.gif' };
    }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}

export function validateSafeUploadedBuffer(
  buffer: Buffer,
  claimedMime?: string,
  allowedMimes: ReadonlySet<string> = new Set(Object.keys(SAFE_UPLOAD_MIME_EXTENSIONS))
): { valid: true; mime: string; ext: string } | { valid: false; error: string } {
  const detected = detectSafeFileSignature(buffer);
  if (!detected || !allowedMimes.has(detected.mime)) {
    return {
      valid: false,
      error: 'Unsupported or invalid file content. Only verified JPEG, PNG, WebP, GIF, or PDF files are allowed.',
    };
  }

  if (claimedMime) {
    const normalizedClaimed = claimedMime.toLowerCase().trim();
    const equivalentJpeg =
      (normalizedClaimed === 'image/jpg' || normalizedClaimed === 'image/pjpeg') &&
      detected.mime === 'image/jpeg';
    if (!equivalentJpeg && normalizedClaimed !== detected.mime) {
      return {
        valid: false,
        error: 'Uploaded file signature does not match declared MIME type.',
      };
    }
  }

  return { valid: true, mime: detected.mime, ext: detected.ext };
}

function extractHostFromOriginOrUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null') return null;
  try {
    return new URL(trimmed).host.toLowerCase();
  } catch {
    return null;
  }
}

function getAllowedRequestHosts(req: { headers?: Record<string, any>; get?: (name: string) => string | undefined }): Set<string> {
  const allowed = new Set<string>();
  const forwardedHost = req.headers?.['x-forwarded-host'];
  const hostHeader = typeof req.get === 'function' ? req.get('host') : req.headers?.host;

  for (const candidate of [forwardedHost, hostHeader]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      for (const part of candidate.split(',')) {
        const clean = part.trim().toLowerCase();
        if (clean) allowed.add(clean);
      }
    }
  }

  for (const envUrl of [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    const h = extractHostFromOriginOrUrl(envUrl);
    if (h) allowed.add(h);
  }

  if (process.env.VERCEL_URL) {
    allowed.add(String(process.env.VERCEL_URL).trim().toLowerCase());
  }

  return allowed;
}

/**
 * Validates Origin/Referer and Sec-Fetch-Site headers against expected server hosts
 * to prevent Cross-Site Request Forgery (CSRF) on cookie-authenticated endpoints.
 */
export function verifyCsrfProtection(req: any): { allowed: true } | { allowed: false; reason: string } {
  const method = String(req?.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { allowed: true };
  }

  const secFetchSite = String(req?.headers?.['sec-fetch-site'] || '').toLowerCase().trim();
  if (secFetchSite === 'cross-site') {
    return { allowed: false, reason: 'Cross-site requests are prohibited by CSRF policy.' };
  }

  const allowedHosts = getAllowedRequestHosts(req);
  const originHeader = req?.headers?.origin as string | undefined;
  const refererHeader = req?.headers?.referer as string | undefined;

  let hasVerifiedSameOrigin = false;

  if (originHeader !== undefined) {
    const originHost = extractHostFromOriginOrUrl(originHeader);
    if (!originHost || !allowedHosts.has(originHost)) {
      return { allowed: false, reason: 'Origin header does not match allowed application host.' };
    }
    hasVerifiedSameOrigin = true;
  } else if (refererHeader !== undefined) {
    const refererHost = extractHostFromOriginOrUrl(refererHeader);
    if (!refererHost || !allowedHosts.has(refererHost)) {
      return { allowed: false, reason: 'Referer header does not match allowed application host.' };
    }
    hasVerifiedSameOrigin = true;
  }

  // If authentication relies on cookies (no explicit Bearer token or explicit refresh token),
  // require either verified same-origin headers or a non-simple X-Requested-With header.
  const authHeader = String(req?.headers?.authorization || '');
  const hasBearer = authHeader.startsWith('Bearer ') && authHeader.length > 7;
  const hasExplicitRefresh = Boolean(req?.headers?.['x-refresh-token'] || req?.body?.refreshToken);
  const usesAuthCookie = Boolean(req?.cookies?.token || req?.cookies?.refreshToken);
  const hasCustomHeader = Boolean(req?.headers?.['x-requested-with'] || req?.headers?.['x-csrf-token']);

  if (usesAuthCookie && !hasBearer && !hasExplicitRefresh && !hasVerifiedSameOrigin && !hasCustomHeader) {
    return { allowed: false, reason: 'Missing same-origin or anti-CSRF header for cookie-authenticated request.' };
  }

  return { allowed: true };
}

export function csrfProtectionMiddleware(req: any, res: any, next: any) {
  const result = verifyCsrfProtection(req);
  if (result.allowed === false) {
    return res.status(403).json({
      error: 'CsrfForbidden',
      message: result.reason,
    });
  }
  return next();
}

