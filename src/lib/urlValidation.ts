const DANGEROUS_BROWSER_FILE_EXT_RE = /\.(svg|svgz|html?|xhtml|xml|m?js)(?:$|[?#])/i;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

export interface SafeUrlOptions {
  allowImagesPrefix?: boolean;
  rejectDangerousExtensions?: boolean;
  maxLength?: number;
}

function hasPathTraversalOrBackslash(value: string): boolean {
  if (value.includes('\\')) return true;
  const pathOnly = value.split(/[?#]/)[0];
  const segments = pathOnly.split('/');
  return segments.some((seg) => seg === '..' || seg === '.');
}

export function isSafeHttpOrUploadUrl(
  raw: unknown,
  options: SafeUrlOptions = {}
): boolean {
  if (typeof raw !== 'string') return false;
  const maxLength = options.maxLength ?? 2048;
  const allowImagesPrefix = options.allowImagesPrefix ?? true;
  const rejectDangerousExtensions = options.rejectDangerousExtensions ?? true;

  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLength) return false;
  if (CONTROL_CHAR_RE.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;

  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/') ||
    (allowImagesPrefix && trimmed.startsWith('/images/'))
  ) {
    if (hasPathTraversalOrBackslash(trimmed)) return false;
    if (rejectDangerousExtensions && DANGEROUS_BROWSER_FILE_EXT_RE.test(trimmed)) {
      return false;
    }
    return true;
  }

  // Reject bare relative paths not rooted at allowed media prefixes or unknown schemes
  if (trimmed.includes('\\')) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (
      rejectDangerousExtensions &&
      DANGEROUS_BROWSER_FILE_EXT_RE.test(parsed.pathname)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizeSafeMediaUrl(
  raw: unknown,
  options?: SafeUrlOptions
): string | null {
  if (!isSafeHttpOrUploadUrl(raw, options)) return null;
  return String(raw).trim();
}

export function sanitizeSafeFilePreviewUrl(raw: unknown): string | null {
  return sanitizeSafeMediaUrl(raw, {
    allowImagesPrefix: true,
    rejectDangerousExtensions: true,
    maxLength: 2048,
  });
}

export function sanitizeSafeCtaUrl(raw: unknown, maxLength = 1000): string | null {
  if (raw === null || raw === undefined || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  if (CONTROL_CHAR_RE.test(trimmed)) return null;
  if (trimmed.includes('\\')) return null;

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return null;
    if (hasPathTraversalOrBackslash(trimmed)) return null;
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
