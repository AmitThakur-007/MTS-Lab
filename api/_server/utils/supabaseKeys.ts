/**
 * Shared validation helpers for Supabase API keys supporting both:
 *   - New opaque API keys: `sb_secret_...` (server-only) and `sb_publishable_...` (public)
 *   - Legacy JWT API keys: 3-part base64url JWTs with `role: "service_role"` or `role: "anon"`
 *
 * Placeholder rejection and strict role separation are always enforced so a
 * public/publishable key can never satisfy server-key validation and a
 * secret/service_role key can never satisfy public/VITE_ validation.
 */

const NEW_SECRET_KEY_RE = /^sb_secret_[A-Za-z0-9_-]{20,}$/;
const NEW_PUBLISHABLE_KEY_RE = /^sb_publishable_[A-Za-z0-9_-]{20,}$/;
const JWT_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

export function isPlaceholderConfigValue(val: string): boolean {
  if (!val) return true;
  const lower = val.toLowerCase();
  return (
    lower.includes('your-project') ||
    lower.includes('example.com') ||
    lower.includes('placeholder') ||
    lower.includes('changeme') ||
    lower.includes('dev-secret') ||
    (lower.startsWith('mts-lab-') && lower.includes('secret')) ||
    val.includes('...')
  );
}

/**
 * Decodes the `role` claim from a legacy JWT API key without verifying the
 * signature (used only for local format/role classification). Returns null for
 * opaque `sb_secret_`/`sb_publishable_` keys or malformed inputs.
 */
export function decodeSupabaseJwtRole(token: string): string | null {
  if (!token || token.startsWith('sb_')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  if (!parts.every((p) => p.length > 0 && JWT_SEGMENT_RE.test(p))) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf-8'));
    return typeof payload?.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

export function isLegacySupabaseJwt(val: string): boolean {
  if (!val || val.length <= 50 || val.startsWith('sb_')) return false;
  const parts = val.split('.');
  if (parts.length !== 3) return false;
  return parts.every((p) => p.length > 0 && JWT_SEGMENT_RE.test(p));
}

export function isValidSupabaseSecretKeyFormat(val: string): boolean {
  return NEW_SECRET_KEY_RE.test(val);
}

export function isValidSupabasePublishableKeyFormat(val: string): boolean {
  return NEW_PUBLISHABLE_KEY_RE.test(val);
}

export function isPrivilegedSupabaseKey(val: string): boolean {
  const trimmed = String(val || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('sb_secret_')) return true;
  return decodeSupabaseJwtRole(trimmed) === 'service_role';
}

/**
 * Accepts a non-placeholder server key:
 *   - New `sb_secret_<20+ chars>` opaque key
 *   - Legacy JWT (`length > 50`, valid 3-part base64url) with `role === "service_role"`
 */
export function isValidSupabaseServerKey(raw: string): boolean {
  const val = String(raw || '').trim();
  if (!val || isPlaceholderConfigValue(val)) return false;
  if (isValidSupabaseSecretKeyFormat(val)) return true;
  if (isLegacySupabaseJwt(val)) {
    return decodeSupabaseJwtRole(val) === 'service_role';
  }
  return false;
}

/**
 * Accepts a non-placeholder public/publishable key:
 *   - New `sb_publishable_<20+ chars>` opaque key
 *   - Legacy JWT (`length > 50`, valid 3-part base64url) with `role === "anon"`
 */
export function isValidSupabasePublicKey(raw: string): boolean {
  const val = String(raw || '').trim();
  if (!val || isPlaceholderConfigValue(val)) return false;
  if (isPrivilegedSupabaseKey(val)) return false;
  if (isValidSupabasePublishableKeyFormat(val)) return true;
  if (isLegacySupabaseJwt(val)) {
    return decodeSupabaseJwtRole(val) === 'anon';
  }
  return false;
}

/**
 * Strips `Authorization: Bearer sb_publishable_...` or `Authorization: Bearer sb_secret_...`
 * from outgoing fetch options because new-format opaque Supabase keys are not JWTs
 * and belong only in the `apikey` header. Leaves `apikey` and real user JWT Bearer
 * tokens completely untouched.
 */
export function stripNewApiKeyBearerHeader(options: RequestInit = {}): RequestInit {
  if (!options?.headers) return options;
  const headers = new Headers(options.headers);
  const auth = headers.get('authorization');
  if (auth && /^Bearer\s+sb_(?:publishable|secret)_/i.test(auth.trim())) {
    headers.delete('authorization');
    return { ...options, headers };
  }
  return options;
}

/**
 * Returns names (never values) of any `VITE_*` environment variables that
 * contain a privileged Supabase secret / service_role key.
 */
export function findPrivilegedKeysInViteEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  const offenders: string[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_') || !value) continue;
    if (isPrivilegedSupabaseKey(value)) {
      offenders.push(name);
    }
  }
  return offenders;
}
