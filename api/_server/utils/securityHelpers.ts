import {
  isSafeHttpOrUploadUrl as sharedIsSafeHttpOrUploadUrl,
  sanitizeSafeMediaUrl as sharedSanitizeSafeMediaUrl,
  sanitizeSafeCtaUrl as sharedSanitizeSafeCtaUrl,
} from '../../../src/lib/urlValidation';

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
}

const rateLimitStore = new Map<string, RateLimitBucketEntry>();

export function checkRateLimit(
  bucket: string,
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  const now = Date.now();
  const compositeKey = `${bucket}:${key || 'anonymous'}`;
  const cutoff = now - windowMs;
  const existing = rateLimitStore.get(compositeKey);
  const recent = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (recent.length >= maxRequests) {
    const oldest = recent[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitStore.set(compositeKey, { timestamps: recent });
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  recent.push(now);
  rateLimitStore.set(compositeKey, { timestamps: recent });

  if (rateLimitStore.size > 5000) {
    for (const [k, entry] of rateLimitStore.entries()) {
      if (entry.timestamps.every((ts) => ts <= cutoff)) {
        rateLimitStore.delete(k);
      }
    }
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxRequests - recent.length),
  };
}

export function resetRateLimitBuckets(prefix?: string): void {
  if (!prefix) {
    rateLimitStore.clear();
    return;
  }
  for (const key of rateLimitStore.keys()) {
    if (key.startsWith(`${prefix}:`)) {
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

