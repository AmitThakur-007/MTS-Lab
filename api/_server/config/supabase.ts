import crypto from 'node:crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { fetchWithResilience } from '../services/resilientClient';
import { recordDbQueryTelemetry } from '../services/telemetryService';
import {
  findPrivilegedKeysInViteEnv,
  isPlaceholderConfigValue as isPlaceholderValue,
  isValidSupabasePublicKey,
  isValidSupabaseServerKey,
  stripNewApiKeyBearerHeader,
} from '../utils/supabaseKeys';

dotenv.config();

const isProductionRuntime =
  process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

const ephemeralGlobal = globalThis as typeof globalThis & {
  __mtsEphemeralJwtSecret?: string;
  __mtsEphemeralRefreshSecret?: string;
};

const productionConfigErrors: string[] = [];

function resolveRequiredSecret(envName: 'JWT_SECRET' | 'REFRESH_SECRET'): string {
  const raw = (process.env[envName] || '').trim();
  const isMissing = !raw;
  const isShort = raw.length > 0 && raw.length < 32;
  const isPlaceholder = raw.length > 0 && isPlaceholderValue(raw);
  const isWeakOrMissing = isMissing || isShort || isPlaceholder;

  if (isProductionRuntime) {
    if (isWeakOrMissing) {
      const reason = isMissing
        ? 'missing'
        : isPlaceholder
          ? 'placeholder/legacy fallback value rejected'
          : 'shorter than 32 characters';
      productionConfigErrors.push(`${envName} (${reason})`);
      return '';
    }
    return raw;
  }

  if (!isWeakOrMissing) {
    return raw;
  }

  // Non-production dev/test: generate an ephemeral CSPRNG secret held only in memory
  if (envName === 'JWT_SECRET') {
    if (!ephemeralGlobal.__mtsEphemeralJwtSecret) {
      ephemeralGlobal.__mtsEphemeralJwtSecret = crypto.randomBytes(32).toString('hex');
      console.warn('[SECURITY CONFIG] JWT_SECRET not configured; using ephemeral in-memory dev/test secret.');
    }
    return ephemeralGlobal.__mtsEphemeralJwtSecret;
  }

  if (!ephemeralGlobal.__mtsEphemeralRefreshSecret) {
    ephemeralGlobal.__mtsEphemeralRefreshSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[SECURITY CONFIG] REFRESH_SECRET not configured; using ephemeral in-memory dev/test secret.');
  }
  return ephemeralGlobal.__mtsEphemeralRefreshSecret;
}

const resolvedJwtSecret = resolveRequiredSecret('JWT_SECRET');
const resolvedRefreshSecret = resolveRequiredSecret('REFRESH_SECRET');

if (
  isProductionRuntime &&
  resolvedJwtSecret &&
  resolvedRefreshSecret &&
  resolvedJwtSecret === resolvedRefreshSecret
) {
  productionConfigErrors.push('REFRESH_SECRET (must be distinct from JWT_SECRET)');
}

const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const isUrlValid = Boolean(rawUrl && !isPlaceholderValue(rawUrl) && rawUrl.startsWith('http'));
if (!isUrlValid) {
  const errMsg = !rawUrl
    ? 'SUPABASE_URL (missing; also checked VITE_SUPABASE_URL)'
    : 'SUPABASE_URL (invalid or placeholder URL)';
  productionConfigErrors.push(errMsg);
}
const SUPABASE_URL = isUrlValid ? rawUrl : '';

const rawServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = isValidSupabaseServerKey(rawServiceRoleKey)
  ? rawServiceRoleKey
  : undefined;

if (isProductionRuntime && !SUPABASE_SERVICE_ROLE_KEY) {
  productionConfigErrors.push(
    !rawServiceRoleKey
      ? 'SUPABASE_SERVICE_ROLE_KEY (missing)'
      : 'SUPABASE_SERVICE_ROLE_KEY (placeholder or invalid key format; expected sb_secret_ or legacy service_role JWT)'
  );
}

const rawAnonKey = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();
const isAnonKeyValid = isValidSupabasePublicKey(rawAnonKey);
if (!isAnonKeyValid) {
  const errMsg = !rawAnonKey
    ? 'SUPABASE_ANON_KEY (missing; also checked VITE_SUPABASE_ANON_KEY)'
    : 'SUPABASE_ANON_KEY (placeholder or invalid key format; expected sb_publishable_ or legacy anon JWT)';
  productionConfigErrors.push(errMsg);
}
const SUPABASE_ANON_KEY = isAnonKeyValid ? rawAnonKey : '';

const privilegedViteEnvNames = findPrivilegedKeysInViteEnv(process.env);
if (privilegedViteEnvNames.length > 0) {
  const message = `Privileged Supabase secret key detected in client-exposed env var(s): ${privilegedViteEnvNames.join(', ')}`;
  if (isProductionRuntime) {
    productionConfigErrors.push(message);
  } else {
    throw new Error(`[FATAL SECURITY CONFIG] ${message}`);
  }
}

const isSupabaseConfigured = isUrlValid && isAnonKeyValid;

if (isProductionRuntime && productionConfigErrors.length > 0) {
  const diagnosticPayload = {
    runtime: process.env.VERCEL === '1' ? 'vercel' : 'node-production',
    nodeEnv: process.env.NODE_ENV || 'unset',
    vercelEnv: process.env.VERCEL_ENV || 'unset',
    failedChecks: productionConfigErrors,
  };
  console.error('[FATAL SECURITY CONFIG] Production startup aborted:', JSON.stringify(diagnosticPayload));
  throw new Error(
    `[FATAL SECURITY CONFIG] Invalid or missing production configuration: ${productionConfigErrors.join('; ')}`
  );
}

if (!isProductionRuntime && productionConfigErrors.length > 0) {
  console.warn(
    `[CONFIG WARNING] Missing or invalid Supabase configuration (${productionConfigErrors.join('; ')}). ` +
      'Server started in unconfigured dev mode with no hardcoded keys; database API calls will return 503 until SUPABASE_URL and SUPABASE_ANON_KEY are set.'
  );
}

const SUPABASE_QUERY_TIMEOUT_MS = 12_000;

/**
 * Legacy helper retained as a no-op; hardcoded credential fallback logins are disabled.
 * Server operations must authenticate using SUPABASE_SERVICE_ROLE_KEY.
 */
export async function getSystemAuthToken(): Promise<string | null> {
  return null;
}

async function timedSupabaseFetch(url: any, options: any = {}): Promise<Response> {
  const startedAt = performance.now();
  const safeOptions = stripNewApiKeyBearerHeader(options);
  try {
    return await fetchWithResilience(url, {
      ...safeOptions,
      timeoutMs: SUPABASE_QUERY_TIMEOUT_MS,
      retries: 2,
      retryDelayMs: 120,
      label: 'supabase-postgrest',
    });
  } finally {
    recordDbQueryTelemetry(performance.now() - startedAt);
  }
}

async function unconfiguredSupabaseFetch(): Promise<Response> {
  return new Response(
    JSON.stringify({
      code: 'CONFIG_MISSING',
      message: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY environment variables.',
      details: null,
      hint: null,
    }),
    {
      status: 503,
      headers: { 'content-type': 'application/json' },
    }
  );
}

const effectiveSupabaseUrl = isSupabaseConfigured
  ? SUPABASE_URL
  : 'http://supabase-env-required.invalid';
const effectiveAnonKey = isSupabaseConfigured
  ? SUPABASE_ANON_KEY
  : 'missing-env-key';
const effectiveAdminKey = isSupabaseConfigured
  ? SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY
  : 'missing-env-key';
const effectiveFetch = isSupabaseConfigured
  ? (url: any, options: any = {}) => timedSupabaseFetch(url, options)
  : () => unconfiguredSupabaseFetch();

// Authoritative Server-Side Supabase Client (requires SUPABASE_SERVICE_ROLE_KEY in production)
export const supabaseAdmin: SupabaseClient = createClient(
  effectiveSupabaseUrl,
  effectiveAdminKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: effectiveFetch,
    },
  }
);

// Standard Client for Auth Verification
export const supabasePublic: SupabaseClient = createClient(
  effectiveSupabaseUrl,
  effectiveAnonKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: effectiveFetch,
    },
  }
);

// Helper to extract Cloudinary credentials from CLOUDINARY_URL or individual variables
function getCloudinaryCredentials() {
  let cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  let apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  let apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  const cldUrl = (process.env.CLOUDINARY_URL || '').trim();

  if ((!cloudName || !apiKey || !apiSecret) && cldUrl) {
    try {
      // Format: cloudinary://api_key:api_secret@cloud_name
      const cleaned = cldUrl.replace(/^cloudinary:\/\//, '');
      const [credentials, cName] = cleaned.split('@');
      if (cName && !cloudName) {
        cloudName = cName.split('/')[0].trim();
      }
      if (credentials) {
        const [k, s] = credentials.split(':');
        if (k && !apiKey) apiKey = k.trim();
        if (s && !apiSecret) apiSecret = s.trim();
      }
    } catch (e) {
      console.warn('[CLOUDINARY CONFIG PARSE ERROR]', e);
    }
  }

  return { cloudName, apiKey, apiSecret, cldUrl };
}

export const config = {
  supabaseUrl: SUPABASE_URL,
  supabaseAnonKey: SUPABASE_ANON_KEY,
  jwtSecret: resolvedJwtSecret,
  refreshSecret: resolvedRefreshSecret,
  isProductionRuntime,
  isSupabaseConfigured,
  hasServiceRoleKey: Boolean(SUPABASE_SERVICE_ROLE_KEY),
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  get cloudinaryCloudName() { return getCloudinaryCredentials().cloudName; },
  get cloudinaryApiKey() { return getCloudinaryCredentials().apiKey; },
  get cloudinaryApiSecret() { return getCloudinaryCredentials().apiSecret; },
  get cloudinaryUrl() { return getCloudinaryCredentials().cldUrl; },
  getCloudinaryCredentials,
};

