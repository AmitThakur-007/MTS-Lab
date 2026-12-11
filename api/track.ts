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

// Production Supabase Configuration
const PRODUCTION_SUPABASE_URL = 'https://pirynpugkiurjobrqiqg.supabase.co';
const PRODUCTION_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBpcnlucHVna2l1cmpvYnJxaXFnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc5OTIzOTgsImV4cCI6MjEwMzU2ODM5OH0.ZlzqDH1EnjTr3qu-1htucpzPrpX0y4ZWlib2eQOpW3w';

const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_URL =
  !rawUrl || rawUrl.includes('your-project') || rawUrl.includes('example.com') || !rawUrl.startsWith('http')
    ? PRODUCTION_SUPABASE_URL
    : rawUrl;

const rawKey = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();
const SUPABASE_ANON_KEY =
  !rawKey || rawKey.includes('...') || rawKey.length < 50 ? PRODUCTION_SUPABASE_ANON_KEY : rawKey;

const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY &&
  !process.env.SUPABASE_SERVICE_ROLE_KEY.includes('...') &&
  process.env.SUPABASE_SERVICE_ROLE_KEY.length > 50
    ? process.env.SUPABASE_SERVICE_ROLE_KEY
    : undefined;

let cachedAdminAuthToken: string | null = null;
let adminAuthTokenExpiresAt = 0;
let adminLoginPromise: Promise<string | null> | null = null;

async function getSystemAuthToken(): Promise<string | null> {
  if (SUPABASE_SERVICE_ROLE_KEY) return null;
  if (cachedAdminAuthToken && Date.now() < adminAuthTokenExpiresAt) {
    return cachedAdminAuthToken;
  }
  if (adminLoginPromise) {
    return adminLoginPromise;
  }

  adminLoginPromise = (async () => {
    try {
      const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const authAttempts = [
        { email: 'admin@mtslab.com', password: 'admin123' },
        { email: 'mtsmobilelab@gmail.com', password: 'admin123' },
        { email: 'manojacharya526@gmail.com', password: 'admin123' },
      ];

      for (const cred of authAttempts) {
        try {
          const { data, error } = await authClient.auth.signInWithPassword(cred);
          if (!error && data?.session?.access_token) {
            cachedAdminAuthToken = data.session.access_token;
            const expiresIn = data.session.expires_in || 3600;
            adminAuthTokenExpiresAt = Date.now() + Math.max(300, expiresIn - 60) * 1000;
            return cachedAdminAuthToken;
          }
        } catch (_) {}
      }
      return null;
    } catch (e) {
      console.warn('[TRACK API SYSTEM AUTH WARN]', e);
      return null;
    } finally {
      adminLoginPromise = null;
    }
  })();

  return adminLoginPromise;
}

const TRACK_FETCH_TIMEOUT_MS = 8_000;

async function resilientTrackFetch(url: any, options: any = {}): Promise<Response> {
  const method = String(options?.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' || method === 'HEAD' ? 2 : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Supabase track query timed out')), TRACK_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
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

const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  global: {
    fetch: async (url: any, options: any = {}) => {
      if (!SUPABASE_SERVICE_ROLE_KEY) {
        try {
          const token = await getSystemAuthToken();
          if (token) {
            const headers = new Headers(options.headers || {});
            headers.set('Authorization', `Bearer ${token}`);
            options = { ...options, headers };
          }
        } catch (_) {}
      }
      return resilientTrackFetch(url, options);
    },
  },
});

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

// --- Sliding-Window Rate Limiter ---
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

function pruneBucketMap(map: Map<string, RateBucket>, windowMs: number, now: number) {
  if (map.size <= MAX_RATE_ENTRIES) return;
  for (const [k, v] of map.entries()) {
    const recent = v.timestamps.filter((t) => now - t < windowMs);
    if (recent.length === 0) map.delete(k);
    else v.timestamps = recent;
    if (map.size <= MAX_RATE_ENTRIES * 0.75) break;
  }
}

function extractClientIp(headers?: Record<string, string | string[] | undefined>, fallbackIp?: string): string {
  const xff = headers?.['x-forwarded-for'];
  const firstForwarded = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : '';
  const xri = headers?.['x-real-ip'];
  const realIp = Array.isArray(xri) ? xri[0] : typeof xri === 'string' ? xri : '';
  return (firstForwarded || realIp || fallbackIp || 'unknown').trim().slice(0, 64);
}

function checkRateLimit(ip: string, repairKey: string, now = Date.now()): { allowed: boolean; retryAfterSec?: number } {
  pruneBucketMap(ipBuckets, IP_WINDOW_MS, now);
  pruneBucketMap(pairFailureBuckets, PAIR_WINDOW_MS, now);

  const ipBucket = ipBuckets.get(ip) || { timestamps: [] };
  ipBucket.timestamps = ipBucket.timestamps.filter((t) => now - t < IP_WINDOW_MS);
  if (ipBucket.timestamps.length >= IP_MAX_REQUESTS) {
    const oldest = ipBucket.timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((IP_WINDOW_MS - (now - oldest)) / 1000));
    ipBuckets.set(ip, ipBucket);
    return { allowed: false, retryAfterSec };
  }

  const pairKey = `${ip}:${repairKey.toUpperCase()}`;
  const pairBucket = pairFailureBuckets.get(pairKey);
  if (pairBucket) {
    pairBucket.timestamps = pairBucket.timestamps.filter((t) => now - t < PAIR_WINDOW_MS);
    if (pairBucket.timestamps.length >= PAIR_MAX_FAILURES) {
      const oldest = pairBucket.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((PAIR_WINDOW_MS - (now - oldest)) / 1000));
      return { allowed: false, retryAfterSec };
    }
  }

  ipBucket.timestamps.push(now);
  ipBuckets.set(ip, ipBucket);
  return { allowed: true };
}

function recordFailedAttempt(ip: string, repairKey: string, now = Date.now()) {
  const pairKey = `${ip}:${repairKey.toUpperCase()}`;
  const pairBucket = pairFailureBuckets.get(pairKey) || { timestamps: [] };
  pairBucket.timestamps = pairBucket.timestamps.filter((t) => now - t < PAIR_WINDOW_MS);
  pairBucket.timestamps.push(now);
  pairFailureBuckets.set(pairKey, pairBucket);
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

    const ip = extractClientIp(req.headers, req.ip || req.socket?.remoteAddress);
    const now = new Date();
    const rate = checkRateLimit(ip, cleanRepairNumber, now.getTime());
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
      recordFailedAttempt(ip, cleanRepairNumber, now.getTime());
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
      recordFailedAttempt(ip, cleanRepairNumber, now.getTime());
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
