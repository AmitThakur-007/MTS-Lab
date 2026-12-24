import net from 'node:net';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Self-contained Vercel Serverless Function for /api/track.
 * Note: Zero relative imports (`../` or `./`) are used here so Node ESM / Vercel
 * `@vercel/node` executes cleanly under `"type": "module"` without ERR_MODULE_NOT_FOUND.
 */

interface ApiRequest {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: any;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  ip?: string;
}

interface ApiResponse {
  status: (statusCode: number) => ApiResponse;
  setHeader: (name: string, value: string) => ApiResponse;
  json: (data: any) => void;
  end: (data?: any) => void;
}

const TRACKING_ERROR_MESSAGES = {
  MISSING_REQUIRED_FIELDS: 'Please enter your repair number and registered phone number.',
  INVALID_INPUT: 'Please check the information and try again.',
  REPAIR_NOT_FOUND:
    "We couldn't find a repair matching those details. Please check your repair number and phone number.",
  SERVICE_UNAVAILABLE:
    "We're temporarily unable to retrieve your repair information. Please try again shortly.",
  RATE_LIMITED: 'Too many tracking attempts. Please wait a minute and try again.',
  INTERNAL_ERROR: 'Something went wrong while checking your repair status. Please try again.',
  METHOD_NOT_ALLOWED: 'Method not allowed.',
} as const;

const isProductionRuntime =
  process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

const DEV_PUBLIC_SUPABASE_URL = 'https://pirynpugkiurjobrqiqg.supabase.co';
const DEV_PUBLIC_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBpcnlucHVna2l1cmpvYnJxaXFnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc5OTIzOTgsImV4cCI6MjEwMzU2ODM5OH0.ZlzqDH1EnjTr3qu-1htucpzPrpX0y4ZWlib2eQOpW3w';

const NEW_SECRET_KEY_RE = /^sb_secret_[A-Za-z0-9_-]{20,}$/;
const NEW_PUBLISHABLE_KEY_RE = /^sb_publishable_[A-Za-z0-9_-]{20,}$/;
const JWT_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

function isPlaceholderValue(val: string): boolean {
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

function decodeSupabaseJwtRole(token: string): string | null {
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

function isLegacySupabaseJwt(val: string): boolean {
  if (!val || val.length <= 50 || val.startsWith('sb_')) return false;
  const parts = val.split('.');
  if (parts.length !== 3) return false;
  return parts.every((p) => p.length > 0 && JWT_SEGMENT_RE.test(p));
}

function isValidSupabaseServerKey(raw: string): boolean {
  const val = String(raw || '').trim();
  if (!val || isPlaceholderValue(val)) return false;
  if (NEW_SECRET_KEY_RE.test(val)) return true;
  return isLegacySupabaseJwt(val) && decodeSupabaseJwtRole(val) === 'service_role';
}

function isValidSupabasePublicKey(raw: string): boolean {
  const val = String(raw || '').trim();
  if (!val || isPlaceholderValue(val)) return false;
  if (val.startsWith('sb_secret_')) return false;
  if (NEW_PUBLISHABLE_KEY_RE.test(val)) return true;
  return isLegacySupabaseJwt(val) && decodeSupabaseJwtRole(val) === 'anon';
}

const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_URL =
  rawUrl && !isPlaceholderValue(rawUrl) && rawUrl.startsWith('http')
    ? rawUrl
    : isProductionRuntime
      ? ''
      : DEV_PUBLIC_SUPABASE_URL;

const rawServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = isValidSupabaseServerKey(rawServiceRoleKey)
  ? rawServiceRoleKey
  : undefined;

const rawAnonKey = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();
const SUPABASE_ANON_KEY = isValidSupabasePublicKey(rawAnonKey)
  ? rawAnonKey
  : isProductionRuntime
    ? ''
    : DEV_PUBLIC_SUPABASE_ANON_KEY;

const isTrackConfigValid = Boolean(
  SUPABASE_URL && (SUPABASE_SERVICE_ROLE_KEY || (!isProductionRuntime && SUPABASE_ANON_KEY))
);

const TRACK_FETCH_TIMEOUT_MS = 8_000;

async function resilientTrackFetch(url: any, options: any = {}): Promise<Response> {
  const method = String(options?.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' || method === 'HEAD' ? 2 : 1;
  let safeOptions = options;
  if (options?.headers) {
    const headers = new Headers(options.headers);
    const auth = headers.get('authorization');
    if (auth && /^Bearer\s+sb_(?:publishable|secret)_/i.test(auth.trim())) {
      headers.delete('authorization');
      safeOptions = { ...options, headers };
    }
  }
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Supabase track query timed out')), TRACK_FETCH_TIMEOUT_MS);
    if (!supabase) {
      throw new Error(TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE);
    }

  try {
      const response = await fetch(url, { ...safeOptions, signal: controller.signal });
      if (attempt < maxAttempts - 1 && [408, 429, 502, 503, 504].includes(response.status)) {
        try {
          await response.arrayBuffer();
        } catch (_) {}
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 150));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

const supabase: SupabaseClient | null = isTrackConfigValid
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        fetch: async (url: any, options: any = {}) => resilientTrackFetch(url, options),
      },
    })
  : null;

// --- Self-Contained Brand Normalizer ---
const STANDARD_BRANDS: Record<string, string> = {
  iphone: 'iPhone',
  samsung: 'Samsung',
  huawei: 'Huawei',
  nokia: 'Nokia',
  tecno: 'TECNO',
  xiaomi: 'Xiaomi',
  redmi: 'Redmi',
  poco: 'POCO',
  oneplus: 'OnePlus',
  oppo: 'OPPO',
  vivo: 'Vivo',
  realme: 'Realme',
  google: 'Google',
  motorola: 'Motorola',
  nothing: 'Nothing',
  infinix: 'Infinix',
  honor: 'Honor',
  'sony xperia': 'Sony Xperia',
  asus: 'ASUS',
  lenovo: 'Lenovo',
};

const BRAND_ALIAS_MAP: Record<string, string> = {
  apple: 'iPhone',
  iphone: 'iPhone',
  'apple iphone': 'iPhone',
  'apple (iphone / ipad)': 'iPhone',
  'apple (iphone/ipad)': 'iPhone',
  appleiphone: 'iPhone',
  ios: 'iPhone',
  ipad: 'iPhone',
  macbook: 'iPhone',
  samsung: 'Samsung',
  'samsung galaxy': 'Samsung',
  samsunggalaxy: 'Samsung',
  galaxy: 'Samsung',
  huawei: 'Huawei',
  huwaei: 'Huawei',
  nokia: 'Nokia',
  hmd: 'Nokia',
  'hmd nokia': 'Nokia',
  hmdnokia: 'Nokia',
  tecno: 'TECNO',
  'tecno mobile': 'TECNO',
  tecnomobile: 'TECNO',
  xiaomi: 'Xiaomi',
  mi: 'Xiaomi',
  'xiaomi / redmi': 'Xiaomi',
  'xiaomi / redmi / poco': 'Xiaomi',
  redmi: 'Redmi',
  'xiaomi redmi': 'Redmi',
  xiaomiredmi: 'Redmi',
  poco: 'POCO',
  'xiaomi poco': 'POCO',
  xiaomipoco: 'POCO',
  oneplus: 'OnePlus',
  'one plus': 'OnePlus',
  '1+': 'OnePlus',
  oppo: 'OPPO',
  vivo: 'Vivo',
  iqoo: 'Vivo',
  realme: 'Realme',
  'real me': 'Realme',
  google: 'Google',
  'google pixel': 'Google',
  googlepixel: 'Google',
  pixel: 'Google',
  motorola: 'Motorola',
  moto: 'Motorola',
  nothing: 'Nothing',
  'nothing phone': 'Nothing',
  nothingphone: 'Nothing',
  cmf: 'Nothing',
  infinix: 'Infinix',
  honor: 'Honor',
  sony: 'Sony Xperia',
  'sony xperia': 'Sony Xperia',
  sonyxperia: 'Sony Xperia',
  xperia: 'Sony Xperia',
  asus: 'ASUS',
  rog: 'ASUS',
  'asus rog': 'ASUS',
  asusrog: 'ASUS',
  lenovo: 'Lenovo',
};

function normalizeDeviceBrand(rawBrand?: string | null): string {
  const cleaned = String(rawBrand ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';

  const lower = cleaned.toLowerCase();
  if (STANDARD_BRANDS[lower]) return STANDARD_BRANDS[lower];
  if (BRAND_ALIAS_MAP[lower]) return BRAND_ALIAS_MAP[lower];

  const collapsed = lower.replace(/\s+/g, '');
  if (BRAND_ALIAS_MAP[collapsed]) return BRAND_ALIAS_MAP[collapsed];

  return cleaned;
}

// --- Shared Atomic PostgreSQL Rate Limiter (with bounded per-instance degraded fallback) ---
interface RateBucket {
  timestamps: number[];
}
const IP_WINDOW_MS = 60 * 1000;
const IP_MAX_REQUESTS = 25;
const PAIR_WINDOW_MS = 5 * 60 * 1000;
const PAIR_MAX_FAILURES = 10;
const MAX_RATE_ENTRIES = 2000;

const ipBuckets = new Map<string, RateBucket>();
const pairFailureBuckets = new Map<string, RateBucket>();
let lastDegradedWarnAt = 0;

function pruneBucketMap(map: Map<string, RateBucket>, windowMs: number, now: number) {
  if (map.size <= MAX_RATE_ENTRIES) return;
  for (const [k, v] of map.entries()) {
    const recent = v.timestamps.filter((t) => now - t < windowMs);
    if (recent.length === 0) map.delete(k);
    else v.timestamps = recent;
    if (map.size <= MAX_RATE_ENTRIES * 0.75) break;
  }
}

function normalizeIpCandidate(raw: unknown): string {
  const cleaned = String(raw || '').trim().replace(/%[^%]+$/, '');
  return cleaned.toLowerCase().startsWith('::ffff:') ? cleaned.slice(7) : cleaned;
}

function extractClientIp(headers?: Record<string, string | string[] | undefined>, fallbackIp?: string): string {
  if (process.env.VERCEL === '1') {
    const vff = headers?.['x-vercel-forwarded-for'];
    const rawVff = Array.isArray(vff) ? vff[0] : vff;
    if (typeof rawVff === 'string' && rawVff.trim()) {
      const edgeIp = normalizeIpCandidate(rawVff.split(',')[0] || '');
      if (net.isIP(edgeIp) !== 0) return edgeIp.slice(0, 64);
    }
    const xri = headers?.['x-real-ip'];
    const rawRealIp = Array.isArray(xri) ? xri[0] : xri;
    if (typeof rawRealIp === 'string' && rawRealIp.trim()) {
      const edgeRealIp = normalizeIpCandidate(rawRealIp);
      if (net.isIP(edgeRealIp) !== 0) return edgeRealIp.slice(0, 64);
    }
  }

  if (fallbackIp && typeof fallbackIp === 'string' && fallbackIp.trim()) {
    const normalized = normalizeIpCandidate(fallbackIp);
    if (net.isIP(normalized) !== 0) return normalized.slice(0, 64);
  }

  return 'unknown';
}

function warnDegradedFallback(bucket: string, err: unknown) {
  const now = Date.now();
  if (now - lastDegradedWarnAt < 60_000) return;
  lastDegradedWarnAt = now;
  const code = err && typeof err === 'object' ? String((err as any).code || 'UNKNOWN').slice(0, 40) : 'UNKNOWN';
  const message =
    err && typeof err === 'object' ? String((err as any).message || 'RPC unavailable').slice(0, 200) : String(err || 'RPC unavailable').slice(0, 200);
  console.warn('[TRACK PUBLIC RATE LIMIT DEGRADED FALLBACK]', { bucket, code, message });
}

function checkLocalRateLimitFallback(
  map: Map<string, RateBucket>,
  key: string,
  maxRequests: number,
  windowMs: number,
  checkOnly: boolean,
  now = Date.now()
): { allowed: boolean; retryAfterSec?: number } {
  pruneBucketMap(map, windowMs, now);
  const bucket = map.get(key) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    map.set(key, bucket);
    return { allowed: false, retryAfterSec };
  }
  if (!checkOnly) {
    bucket.timestamps.push(now);
    map.set(key, bucket);
  }
  return { allowed: true };
}

async function consumeTrackRateLimitRpc(
  supabase: SupabaseClient,
  bucket: string,
  key: string,
  maxRequests: number,
  windowMs: number,
  checkOnly: boolean,
  fallbackMap: Map<string, RateBucket>,
  nowMs: number
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  try {
    const { data, error } = await (supabase as any).rpc('consume_shared_rate_limit', {
      p_bucket: bucket,
      p_key: key,
      p_max_requests: maxRequests,
      p_window_ms: windowMs,
      p_check_only: checkOnly,
      p_dup_hash: null,
      p_dup_window_ms: 0,
    });
    if (!error && data) {
      const row = Array.isArray(data) ? data[0] : data;
      if (row && typeof row.allowed === 'boolean') {
        return {
          allowed: row.allowed,
          retryAfterSec: row.allowed ? undefined : Math.max(1, Number(row.retry_after_seconds) || 1),
        };
      }
    }
    warnDegradedFallback(bucket, error || 'Invalid consume_shared_rate_limit response');
  } catch (ex) {
    warnDegradedFallback(bucket, ex);
  }
  return checkLocalRateLimitFallback(fallbackMap, key, maxRequests, windowMs, checkOnly, nowMs);
}

async function checkRateLimit(
  supabase: SupabaseClient,
  ip: string,
  repairKey: string,
  now = Date.now()
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  const pairKey = `${ip}:${repairKey.toUpperCase()}`;
  const pairCheck = await consumeTrackRateLimitRpc(
    supabase,
    'track-pair-failure',
    pairKey,
    PAIR_MAX_FAILURES,
    PAIR_WINDOW_MS,
    true,
    pairFailureBuckets,
    now
  );
  if (!pairCheck.allowed) {
    return pairCheck;
  }

  return consumeTrackRateLimitRpc(
    supabase,
    'track-ip',
    ip,
    IP_MAX_REQUESTS,
    IP_WINDOW_MS,
    false,
    ipBuckets,
    now
  );
}

async function recordFailedAttempt(
  supabase: SupabaseClient,
  ip: string,
  repairKey: string,
  now = Date.now()
): Promise<void> {
  const pairKey = `${ip}:${repairKey.toUpperCase()}`;
  await consumeTrackRateLimitRpc(
    supabase,
    'track-pair-failure',
    pairKey,
    PAIR_MAX_FAILURES,
    PAIR_WINDOW_MS,
    false,
    pairFailureBuckets,
    now
  );
}

// --- Timezone & Delivery Expiration Utilities ---
const NEPAL_TIMEZONE = 'Asia/Kathmandu';

function toNepalDateString(val?: string | Date | number | null): string {
  if (!val) return '';
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: NEPAL_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

function formatNepalTimestamp(val?: string | Date | number | null): string {
  if (!val) return '';
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return '';
    return (
      new Intl.DateTimeFormat('en-GB', {
        timeZone: NEPAL_TIMEZONE,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(d) + ' NPT'
    );
  } catch {
    return '';
  }
}

function getAuthoritativeDeliveryDate(repair: any, logsForRepair?: any[]): string | null {
  if (!repair) return null;
  if (repair.deliveredAt) return repair.deliveredAt;
  if (repair.courierOutDeliveredDate) return repair.courierOutDeliveredDate;

  if (logsForRepair && logsForRepair.length > 0) {
    const deliveredLog = [...logsForRepair].reverse().find((l) => {
      const s = String(l.status || '').toUpperCase().trim();
      return s === 'DELIVERED' || s === 'COMPLETED';
    });
    if (deliveredLog && deliveredLog.createdAt) {
      return deliveredLog.createdAt;
    }
  }

  const st = String(repair.status || '').toUpperCase().trim();
  if (st === 'DELIVERED' || st === 'COMPLETED') {
    return repair.updatedAt || repair.createdAt || null;
  }

  return null;
}

function isRepairPubliclyTrackable(repair: any, logsForRepair?: any[], referenceDate: Date = new Date()): boolean {
  if (!repair) return false;
  const st = String(repair.status || '').toUpperCase().trim();
  const isDelivered = st === 'DELIVERED' || st === 'COMPLETED';
  if (!isDelivered) return true;

  const deliveryIso = getAuthoritativeDeliveryDate(repair, logsForRepair);
  if (!deliveryIso) return true;

  const deliveryNepalDate = toNepalDateString(deliveryIso);
  const currentNepalDate = toNepalDateString(referenceDate);
  if (!deliveryNepalDate || !currentNepalDate) return true;

  return currentNepalDate <= deliveryNepalDate;
}

function filterPubliclyTrackableRepairs(
  repairs: any[],
  allLogs: any[] = [],
  referenceDate: Date = new Date()
): any[] {
  if (!repairs || !Array.isArray(repairs)) return [];

  const logsByRepairId: Record<string, any[]> = {};
  for (const log of allLogs) {
    if (log && log.repairId) {
      if (!logsByRepairId[log.repairId]) logsByRepairId[log.repairId] = [];
      logsByRepairId[log.repairId].push(log);
    }
  }

  return repairs
    .filter((rep) => isRepairPubliclyTrackable(rep, logsByRepairId[rep.id] || [], referenceDate))
    .map((rep) => {
      const delDate = getAuthoritativeDeliveryDate(rep, logsByRepairId[rep.id] || []);
      return delDate ? { ...rep, deliveredAt: delDate } : rep;
    });
}

// --- Input Normalization & Safe Matching ---
function normalizeRepairNumberInput(raw?: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim().replace(/^#+/, '').replace(/\s+/g, '').trim();
}

function isValidRepairNumberFormat(cleanRepairNumber: string): boolean {
  if (!cleanRepairNumber || cleanRepairNumber.length < 2 || cleanRepairNumber.length > 40) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._\-\/]{1,39}$/.test(cleanRepairNumber);
}

function isValidPhoneInputFormat(rawPhone: string): { valid: boolean; digits: string } {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed || !/^[+\d\s().-]+$/.test(trimmed)) return { valid: false, digits: '' };
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return { valid: false, digits };
  return { valid: true, digits };
}

function normalizePhoneDigits(phone?: string | null): string {
  if (!phone) return '';
  return String(phone).replace(/\D/g, '');
}

function canonicalizeNepalPhone(phone?: string | null): string {
  let digits = normalizePhoneDigits(phone);
  if (!digits) return '';
  if (digits.startsWith('00977') && digits.length >= 12) digits = digits.slice(5);
  else if (digits.startsWith('977') && digits.length >= 10) digits = digits.slice(3);
  while (digits.startsWith('0') && digits.length > 7) digits = digits.slice(1);
  return digits;
}

function isPhoneMatching(providedPhoneRaw: string, recordPhone?: string | null): boolean {
  const providedDigits = normalizePhoneDigits(providedPhoneRaw);
  const recordDigits = normalizePhoneDigits(recordPhone);
  if (!providedDigits || !recordDigits) return false;
  if (providedDigits === recordDigits) return true;

  const pCanonical = canonicalizeNepalPhone(providedDigits);
  const dbCanonical = canonicalizeNepalPhone(recordDigits);
  if (!pCanonical || !dbCanonical) return false;
  if (pCanonical === dbCanonical) return true;

  if (pCanonical.length >= 10 && dbCanonical.length >= 10) {
    return pCanonical.slice(-10) === dbCanonical.slice(-10);
  }
  return false;
}

function escapePostgrestLikeLiteral(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function doesRepairNumberMatchCandidate(cleanInput: string, candidateRepairNumber?: string | null): boolean {
  const dbNum = String(candidateRepairNumber || '').trim().replace(/^#+/, '').toUpperCase();
  const userNum = cleanInput.toUpperCase();
  if (!dbNum || !userNum) return false;
  if (dbNum === userNum) return true;
  if (userNum.length >= 3 && dbNum.endsWith(`-${userNum}`)) return true;
  return false;
}

// --- Chronological Public Timeline Builder & Privacy Sanitizer ---
function extractPublicNote(msg?: string | null): string | null {
  if (!msg) return null;
  const match = msg.match(/Note:\s*([^.\n]+)/i) || msg.match(/Note:\s*(.+)$/i);
  if (match && match[1]) {
    let note = match[1].trim();
    note = note.replace(/\bby\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*/gi, '').trim();
    if (note && !note.toLowerCase().startsWith('by ') && note.length <= 200) return note;
  }
  return null;
}

function mapRawStatusToStageKey(rawStatus?: string | null): string {
  const st = String(rawStatus || '').toUpperCase().trim();
  if (!st || st.includes('RECEIVED') || st.includes('CREATED') || st === 'PENDING') return 'RECEIVED';
  if (st.includes('DIAGNOS')) return 'DIAGNOSING';
  if (
    st.includes('PROCESS') ||
    st.includes('PROGRESS') ||
    st.includes('RESTORATION') ||
    st.includes('WAITING_FOR_PARTS') ||
    st === 'REPAIRING' ||
    st.includes('REPROBLEM') ||
    st.includes('RE_PROBLEM')
  ) {
    return 'RESTORATION';
  }
  if (st.includes('TEST') || st === 'QA' || st.includes('QA_TESTING')) return 'QA_TESTING';
  if (
    st === 'REPAIRED' ||
    st.includes('READY') ||
    st.includes('PICKUP') ||
    st.includes('COURIER') ||
    st.includes('DISPATCH') ||
    st.includes('FIXED')
  ) {
    return 'REPAIRED';
  }
  if (st === 'DELIVERED' || st === 'COMPLETED') return 'DELIVERED';
  if (st.includes('CANCEL')) return 'CANCELLED';
  if (st.includes('CANNOT')) return 'CANNOT_REPAIR';
  return st;
}

function buildChronologicalPublicLogs(rep: any, allExplicitLogs: any[] = []): any[] {
  const repLogs = (allExplicitLogs || [])
    .filter((l: any) => l && l.repairId === rep.id)
    .slice()
    .sort((a: any, b: any) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return ta - tb;
    });

  const currentSt = String(rep.status || 'RECEIVED').toUpperCase().trim();
  const notesByStage: Record<string, string> = {};
  const timestampByStage: Record<string, string> = {};

  for (const l of repLogs) {
    const stageKey = mapRawStatusToStageKey(l.status);
    if (l.createdAt && !timestampByStage[stageKey]) timestampByStage[stageKey] = l.createdAt;
    const note = extractPublicNote(l.message);
    if (note) notesByStage[stageKey] = note;
  }

  const isDelivered = currentSt === 'DELIVERED' || currentSt === 'COMPLETED';
  const isRepaired = [
    'REPAIRED',
    'READY_FOR_PICKUP',
    'READY_FOR_DELIVERY',
    'READY',
    'COURIER_DISPATCHED',
    'DISPATCHED_VIA_COURIER',
    'REPROBLEM_FIXED',
    'WARRANTY_FIXED',
  ].includes(currentSt);
  const isTesting = ['TESTING', 'QA_TESTING', 'QA'].includes(currentSt);
  const isRestoration = [
    'IN_PROCESS',
    'IN_PROGRESS',
    'WAITING_FOR_PARTS',
    'RESTORATION',
    'REPAIRING',
    'RE_PROBLEM',
    'REPROBLEM',
  ].includes(currentSt);
  const isDiagnosing = currentSt === 'DIAGNOSING';
  const isCancelled = currentSt.includes('CANCEL');
  const isCannotRepair = currentSt.includes('CANNOT');

  const fallbackCreated = rep.createdAt || rep.updatedAt || null;
  const fallbackUpdated = rep.updatedAt || rep.createdAt || null;
  const fallbackDelivered = rep.deliveredAt || rep.courierOutDeliveredDate || fallbackUpdated;

  const trace: any[] = [];
  const safeTicketRef = String(rep.repairNumber || 'TICKET').replace(/[^A-Za-z0-9_-]/g, '');

  const receivedTs = timestampByStage['RECEIVED'] || fallbackCreated;
  trace.push({
    id: `stage-${safeTicketRef}-received`,
    action: 'STATUS_UPDATED',
    status: 'RECEIVED',
    title: 'Received',
    notes: 'Device received, securely cataloged in MTS Lab laboratory queue, and assigned initial tracking.',
    message: 'Device received, securely cataloged in MTS Lab laboratory queue, and assigned initial tracking.',
    statusText: 'Completed',
    createdAt: receivedTs,
    nepalTime: formatNepalTimestamp(receivedTs),
  });

  if (isDelivered || isRepaired || isTesting || isRestoration || isDiagnosing || Boolean(timestampByStage['DIAGNOSING'])) {
    const isPast = isDelivered || isRepaired || isTesting || isRestoration || isCancelled || isCannotRepair;
    const ts = timestampByStage['DIAGNOSING'] || (!isPast ? fallbackUpdated : null);
    const desc = isPast
      ? 'Hardware diagnostic assessment, component fault analysis, and micro-inspection completed.'
      : 'Hardware diagnostic assessment and multi-point circuit inspection under way.';
    trace.push({
      id: `stage-${safeTicketRef}-diagnosing`,
      action: 'STATUS_UPDATED',
      status: 'DIAGNOSING',
      title: 'Diagnosing',
      notes: desc,
      message: desc,
      statusText: isPast ? 'Completed' : 'Active',
      createdAt: ts,
      nepalTime: formatNepalTimestamp(ts),
    });
  }

  if (isDelivered || isRepaired || isTesting || isRestoration || Boolean(timestampByStage['RESTORATION'])) {
    const isPast = isDelivered || isRepaired || isTesting || isCancelled || isCannotRepair;
    const customNote = notesByStage['RESTORATION'] || '';
    const ts = timestampByStage['RESTORATION'] || (!isPast ? fallbackUpdated : null);
    const desc = isPast
      ? customNote
        ? `Component restoration and precision servicing successfully executed. (${customNote})`
        : 'Component restoration and precision servicing successfully executed by certified hardware engineers.'
      : 'Active hardware restoration and component servicing is currently in progress.';
    trace.push({
      id: `stage-${safeTicketRef}-restoration`,
      action: 'STATUS_UPDATED',
      status: 'RESTORATION',
      title: 'Restoration',
      notes: desc,
      message: desc,
      statusText: isPast ? 'Completed' : 'Active',
      createdAt: ts,
      nepalTime: formatNepalTimestamp(ts),
    });
  }

  if (isDelivered || isRepaired || isTesting || Boolean(timestampByStage['QA_TESTING'])) {
    const isPast = isDelivered || isRepaired || isCancelled || isCannotRepair;
    const ts = timestampByStage['QA_TESTING'] || (!isPast ? fallbackUpdated : null);
    const desc = isPast
      ? 'The repaired device completed comprehensive quality verification, electrical diagnostic check, and functionality testing.'
      : 'The repaired device is undergoing comprehensive quality verification, electrical diagnostic check, and calibration.';
    trace.push({
      id: `stage-${safeTicketRef}-qa`,
      action: 'STATUS_UPDATED',
      status: 'QA_TESTING',
      title: 'QA Testing',
      notes: desc,
      message: desc,
      statusText: isPast ? 'Completed' : 'Active',
      createdAt: ts,
      nepalTime: formatNepalTimestamp(ts),
    });
  }

  if (isDelivered || isRepaired) {
    const customNote = notesByStage['REPAIRED'] || '';
    const ts = timestampByStage['REPAIRED'] || (!isDelivered ? fallbackUpdated : null);
    const desc = customNote
      ? `The technical repair was successfully completed and quality verification passed. (${customNote})`
      : 'The technical repair was successfully completed and the device passed the required quality verification.';
    trace.push({
      id: `stage-${safeTicketRef}-repaired`,
      action: 'STATUS_UPDATED',
      status: 'REPAIRED',
      title: 'Repaired',
      notes: desc,
      message: desc,
      statusText: 'Completed',
      createdAt: ts,
      nepalTime: formatNepalTimestamp(ts),
    });
  }

  if (isDelivered) {
    const ts = timestampByStage['DELIVERED'] || fallbackDelivered;
    trace.push({
      id: `stage-${safeTicketRef}-delivered`,
      action: 'STATUS_UPDATED',
      status: 'DELIVERED',
      title: 'Delivered',
      notes: 'The device was safely delivered and handed over to the customer.',
      message: 'The device was safely delivered and handed over to the customer.',
      statusText: 'Completed',
      createdAt: ts,
      nepalTime: formatNepalTimestamp(ts),
    });
  }

  if (isCancelled) {
    const ts = timestampByStage['CANCELLED'] || fallbackUpdated;
    trace.push({
      id: `stage-${safeTicketRef}-cancelled`,
      action: 'STATUS_UPDATED',
      status: 'CANCELLED',
      title: 'Service Cancelled',
      notes: 'Repair service ticket was closed or cancelled upon customer consultation.',
      message: 'Repair service ticket was closed or cancelled upon customer consultation.',
      statusText: 'Closed',
      createdAt: ts,
      nepalTime: formatNepalTimestamp(ts),
    });
  } else if (isCannotRepair) {
    const ts = timestampByStage['CANNOT_REPAIR'] || fallbackUpdated;
    trace.push({
      id: `stage-${safeTicketRef}-cannot-repair`,
      action: 'STATUS_UPDATED',
      status: 'CANNOT_REPAIR',
      title: 'Cannot Repair',
      notes: 'Hardware damage exceeds viable safe restoration limits or replacement parts are unavailable.',
      message: 'Hardware damage exceeds viable safe restoration limits or replacement parts are unavailable.',
      statusText: 'Closed',
      createdAt: ts,
      nepalTime: formatNepalTimestamp(ts),
    });
  }

  return trace;
}

function maskCustomerName(rawName?: string | null): string {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return 'Valued Customer';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return `${parts[0].charAt(0)}***`;
  const first = `${parts[0].charAt(0)}***`;
  const lastRaw = parts[parts.length - 1];
  const last = lastRaw.length > 1 ? `${lastRaw.charAt(0)}***${lastRaw.slice(-1)}` : `${lastRaw.charAt(0)}***`;
  return `${first} ${last}`;
}

function maskCustomerPhone(rawPhone?: string | null): string | undefined {
  const digits = canonicalizeNepalPhone(rawPhone) || normalizePhoneDigits(rawPhone);
  if (!digits || digits.length < 6) return undefined;
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

function sanitizePublicRepairRecord(rep: any, allExplicitLogs: any[]): any {
  const normalizedBrand = normalizeDeviceBrand(rep.deviceBrand) || rep.deviceBrand || '';
  return {
    repairNumber: rep.repairNumber,
    customerName: maskCustomerName(rep.customerName),
    customerPhone: maskCustomerPhone(rep.customerPhone),
    deviceBrand: normalizedBrand,
    deviceModel: rep.deviceModel || '',
    problemDescription: rep.problemDescription || undefined,
    conditionNotes: rep.conditionNotes || undefined,
    accessoriesReceived: rep.accessoriesReceived || undefined,
    status: rep.status || 'RECEIVED',
    expectedCompletionDate: rep.expectedCompletionDate || undefined,
    receivingMethod: rep.receivingMethod || undefined,
    isCourierIn: Boolean(rep.isCourierIn),
    isCourierOut: Boolean(rep.isCourierOut),
    isReturnCourierDispatched: Boolean(rep.isReturnCourierDispatched),
    courierStatus: rep.courierStatus || undefined,
    returnCourierCompany: rep.returnCourierCompany || undefined,
    returnCourierTrackingNumber: rep.returnCourierTrackingNumber || undefined,
    returnCourierDispatchDate: rep.returnCourierDispatchDate || undefined,
    deliveredAt: rep.deliveredAt || undefined,
    hasBatteryWarranty: Boolean(rep.hasBatteryWarranty),
    batteryWarrantyPeriod: rep.batteryWarrantyPeriod || undefined,
    batteryWarrantyExpiry: rep.batteryWarrantyExpiry || undefined,
    createdAt: rep.createdAt || undefined,
    updatedAt: rep.updatedAt || undefined,
    timezone: NEPAL_TIMEZONE,
    logs: buildChronologicalPublicLogs(rep, allExplicitLogs),
  };
}

const PUBLIC_REPAIR_SELECT_FIELDS = `
  id,
  repairNumber,
  customerId,
  customerName,
  customerPhone,
  deviceBrand,
  deviceModel,
  problemDescription,
  conditionNotes,
  accessoriesReceived,
  status,
  expectedCompletionDate,
  receivingMethod,
  isCourierIn,
  isCourierOut,
  isReturnCourierDispatched,
  courierStatus,
  returnCourierCompany,
  returnCourierTrackingNumber,
  returnCourierDispatchDate,
  courierOutDeliveredDate,
  hasBatteryWarranty,
  batteryWarrantyPeriod,
  batteryWarrantyExpiry,
  createdAt,
  updatedAt
`;

// --- Primary Handler for Vercel Serverless Function ---
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (method !== 'GET' && method !== 'POST') {
    return res.status(405).json({
      success: false,
      code: 'METHOD_NOT_ALLOWED',
      error: TRACKING_ERROR_MESSAGES.METHOD_NOT_ALLOWED,
      message: TRACKING_ERROR_MESSAGES.METHOD_NOT_ALLOWED,
    });
  }

  if (!supabase) {
    return res.status(503).json({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
      message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
    });
  }

  try {
    const parsedQuery: Record<string, string> = {};
    if (req.query && typeof req.query === 'object') {
      for (const [k, v] of Object.entries(req.query)) {
        if (Array.isArray(v)) parsedQuery[k] = v[0] || '';
        else if (typeof v === 'string') parsedQuery[k] = v;
      }
    }
    if (req.url && req.url.includes('?')) {
      try {
        const urlParams = new URL(req.url, 'http://localhost').searchParams;
        urlParams.forEach((val, key) => {
          if (!parsedQuery[key]) parsedQuery[key] = val;
        });
      } catch (_) {}
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawRepairNumber =
      body.repairNumber ??
      parsedQuery.repairNumber ??
      body.ticketNumber ??
      parsedQuery.ticketNumber ??
      body.ticket ??
      parsedQuery.ticket ??
      body.job ??
      parsedQuery.job ??
      '';
    const rawPhone =
      body.phone ?? parsedQuery.phone ?? body.customerPhone ?? parsedQuery.customerPhone ?? '';

    const repairStr = String(rawRepairNumber || '').trim();
    const phoneStr = String(rawPhone || '').trim();

    if (!repairStr || !phoneStr) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_REQUIRED_FIELDS',
        error: TRACKING_ERROR_MESSAGES.MISSING_REQUIRED_FIELDS,
        message: TRACKING_ERROR_MESSAGES.MISSING_REQUIRED_FIELDS,
      });
    }

    const cleanRepairNumber = normalizeRepairNumberInput(repairStr);
    const phoneCheck = isValidPhoneInputFormat(phoneStr);

    if (!isValidRepairNumberFormat(cleanRepairNumber) || !phoneCheck.valid) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_INPUT',
        error: TRACKING_ERROR_MESSAGES.INVALID_INPUT,
        message: TRACKING_ERROR_MESSAGES.INVALID_INPUT,
      });
    }

    const ip = extractClientIp(req.headers, req.socket?.remoteAddress || req.ip);
    const now = new Date();
    const rate = await checkRateLimit(supabase, ip, cleanRepairNumber, now.getTime());
    if (!rate.allowed) {
      if (rate.retryAfterSec) {
        res.setHeader('Retry-After', String(rate.retryAfterSec));
      }
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: TRACKING_ERROR_MESSAGES.RATE_LIMITED,
        message: TRACKING_ERROR_MESSAGES.RATE_LIMITED,
      });
    }

    const escapedExact = escapePostgrestLikeLiteral(cleanRepairNumber);
    const { data: exactCandidates, error: exactErr } = await supabase
      .from('Repair')
      .select(PUBLIC_REPAIR_SELECT_FIELDS)
      .ilike('repairNumber', escapedExact)
      .order('createdAt', { ascending: false })
      .limit(15);

    if (exactErr) {
      console.error('[TRACK API EXACT QUERY ERROR]', exactErr);
      return res.status(503).json({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
        message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
      });
    }

    let candidates: any[] = Array.isArray(exactCandidates) ? exactCandidates : [];

    if (candidates.length === 0 && cleanRepairNumber.length >= 3) {
      const { data: suffixCandidates, error: suffixErr } = await supabase
        .from('Repair')
        .select(PUBLIC_REPAIR_SELECT_FIELDS)
        .ilike('repairNumber', `%-${escapedExact}`)
        .order('createdAt', { ascending: false })
        .limit(15);

      if (suffixErr) {
        console.error('[TRACK API SUFFIX QUERY ERROR]', suffixErr);
        return res.status(503).json({
          success: false,
          code: 'SERVICE_UNAVAILABLE',
          error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
          message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
        });
      }

      candidates = (suffixCandidates || []).filter((c) =>
        doesRepairNumberMatchCandidate(cleanRepairNumber, c?.repairNumber)
      );
    }

    if (candidates.length === 0) {
      await recordFailedAttempt(supabase, ip, cleanRepairNumber, now.getTime());
      return res.status(404).json({
        success: false,
        code: 'REPAIR_NOT_FOUND',
        repair: null,
        repairs: [],
        devices: [],
        error: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
        message: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
      });
    }

    const directMatched: any[] = [];
    const needsCustomerLookup: any[] = [];

    for (const cand of candidates) {
      if (isPhoneMatching(phoneStr, cand.customerPhone)) {
        directMatched.push(cand);
      } else if (cand.customerId) {
        needsCustomerLookup.push(cand);
      }
    }

    const allVerifiedMatches: any[] = [...directMatched];

    if (needsCustomerLookup.length > 0) {
      const customerIds = Array.from(new Set(needsCustomerLookup.map((c) => c.customerId).filter(Boolean)));
      const { data: linkedCustomers, error: custErr } = await supabase
        .from('Customer')
        .select('id, phone, alternativePhone')
        .in('id', customerIds);

      if (custErr) {
        console.error('[TRACK API CUSTOMER VERIFY ERROR]', custErr);
        return res.status(503).json({
          success: false,
          code: 'SERVICE_UNAVAILABLE',
          error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
          message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
        });
      }

      const custById = new Map<string, any>();
      for (const cust of linkedCustomers || []) {
        if (cust?.id) custById.set(cust.id, cust);
      }

      for (const cand of needsCustomerLookup) {
        const linked = custById.get(cand.customerId);
        if (
          linked &&
          (isPhoneMatching(phoneStr, linked.phone) || isPhoneMatching(phoneStr, linked.alternativePhone))
        ) {
          allVerifiedMatches.push(cand);
        }
      }
    }

    if (allVerifiedMatches.length === 0) {
      await recordFailedAttempt(supabase, ip, cleanRepairNumber, now.getTime());
      return res.status(404).json({
        success: false,
        code: 'REPAIR_NOT_FOUND',
        repair: null,
        repairs: [],
        devices: [],
        error: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
        message: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
      });
    }

    const allRepairIds = allVerifiedMatches.map((r) => r.id).filter(Boolean);
    let allExplicitLogs: any[] = [];
    if (allRepairIds.length > 0) {
      const { data: logRows, error: logErr } = await supabase
        .from('RepairLog')
        .select('id, repairId, status, message, createdAt')
        .in('repairId', allRepairIds)
        .order('createdAt', { ascending: true });

      if (logErr) {
        console.error('[TRACK API LOG QUERY ERROR]', logErr);
        return res.status(503).json({
          success: false,
          code: 'SERVICE_UNAVAILABLE',
          error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
          message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
        });
      }
      allExplicitLogs = logRows || [];
    }

    const trackableRepairs = filterPubliclyTrackableRepairs(allVerifiedMatches, allExplicitLogs, now);
    if (!trackableRepairs || trackableRepairs.length === 0) {
      return res.status(404).json({
        success: false,
        code: 'REPAIR_NOT_FOUND',
        repair: null,
        repairs: [],
        devices: [],
        error: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
        message: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
      });
    }

    const sanitizedAll = trackableRepairs.map((rep) => sanitizePublicRepairRecord(rep, allExplicitLogs));
    const sanitizedPrimary = sanitizedAll[0];

    return res.status(200).json({
      success: true,
      repair: sanitizedPrimary,
      repairs: sanitizedAll,
      devices: sanitizedAll,
      ...sanitizedPrimary,
    });
  } catch (err: any) {
    console.error('[TRACK API EXCEPTION]', err?.message || err);
    return res.status(500).json({
      success: false,
      code: 'INTERNAL_ERROR',
      error: TRACKING_ERROR_MESSAGES.INTERNAL_ERROR,
      message: TRACKING_ERROR_MESSAGES.INTERNAL_ERROR,
    });
  }
}
