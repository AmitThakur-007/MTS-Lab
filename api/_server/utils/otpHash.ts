import crypto from 'node:crypto';
import { config } from '../config/supabase';

let warnedMissingOtpSalt = false;

/**
 * Resolves the HMAC secret for OTP hashing.
 * Uses process.env.OTP_SALT when configured.
 * NOTE: OTP_SALT is intentionally NOT enforced as a startup-fatal check yet
 * until confirmed set in Vercel; falls back to a domain-separated key derived
 * from jwtSecret and logs a single warning.
 */
function getOtpHmacKey(): string {
  const configured = process.env.OTP_SALT?.trim();
  if (configured) {
    return configured;
  }
  if (!warnedMissingOtpSalt) {
    warnedMissingOtpSalt = true;
    console.warn(
      '[SECURITY WARNING] OTP_SALT is not set; using domain-separated jwtSecret fallback for OTP HMAC hashing. Configure OTP_SALT in your deployment environment.'
    );
  }
  return `${config.jwtSecret}:mts-otp-hmac-fallback`;
}

/**
 * Computes a domain-separated HMAC-SHA256 digest for an OTP code.
 */
export function hashOtpCode(code: string, purpose: string): string {
  const normalizedCode = String(code).trim();
  const normalizedPurpose = String(purpose || 'OTP').trim().toUpperCase();
  return crypto
    .createHmac('sha256', getOtpHmacKey())
    .update(`${normalizedPurpose}:${normalizedCode}`)
    .digest('hex');
}

/**
 * Computes the legacy unsalted SHA-256 digest only when OTP_SALT is not yet set,
 * so in-flight transition codes issued prior to rollout are not disrupted.
 */
export function legacyOtpHashIfTransitioning(code: string): string | null {
  if (process.env.OTP_SALT?.trim()) {
    return null;
  }
  return crypto.createHash('sha256').update(String(code).trim()).digest('hex');
}
