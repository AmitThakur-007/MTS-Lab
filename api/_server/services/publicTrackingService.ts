import { SupabaseClient } from '@supabase/supabase-js';
import { filterPubliclyTrackableRepairs } from './trackingExpiration';
import { normalizeDeviceBrand } from '../../../src/lib/deviceBrands';

export const NEPAL_TIMEZONE = 'Asia/Kathmandu';

export interface TrackingApiResponse {
  statusCode: number;
  body: Record<string, any>;
  headers?: Record<string, string>;
}

export const TRACKING_ERROR_MESSAGES = {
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

// Bounded sliding-window rate limiter to protect against brute-force enumeration
interface RateBucket {
  timestamps: number[];
}
const IP_WINDOW_MS = 60 * 1000; // 1 minute
const IP_MAX_REQUESTS = 25;
const PAIR_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const PAIR_MAX_FAILURES = 10;
const MAX_RATE_ENTRIES = 2000;

const ipBuckets = new Map<string, RateBucket>();
const pairFailureBuckets = new Map<string, RateBucket>();

function pruneBucketMap(map: Map<string, RateBucket>, windowMs: number, now: number) {
  if (map.size <= MAX_RATE_ENTRIES) return;
  for (const [k, v] of map.entries()) {
    const recent = v.timestamps.filter((t) => now - t < windowMs);
    if (recent.length === 0) {
      map.delete(k);
    } else {
      v.timestamps = recent;
    }
    if (map.size <= MAX_RATE_ENTRIES * 0.75) break;
  }
}

export function clearTrackingRateLimitsForTests() {
  ipBuckets.clear();
  pairFailureBuckets.clear();
}

export function extractClientIp(headers?: Record<string, string | string[] | undefined>, fallbackIp?: string): string {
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

export function normalizeRepairNumberInput(raw?: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '')
    .trim();
}

export function isValidRepairNumberFormat(cleanRepairNumber: string): boolean {
  if (!cleanRepairNumber || cleanRepairNumber.length < 2 || cleanRepairNumber.length > 40) {
    return false;
  }
  // Strict allow-list: only letters, digits, hyphen, underscore, forward-slash, dot.
  // Blocks PostgREST operator injection characters like ',', '(', ')', '*', '%', quotes.
  return /^[A-Za-z0-9][A-Za-z0-9._\-\/]{1,39}$/.test(cleanRepairNumber);
}

export function isValidPhoneInputFormat(rawPhone: string): { valid: boolean; digits: string } {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed) {
    return { valid: false, digits: '' };
  }
  // Reject alphabetic or injection characters before stripping formatting
  if (!/^[+\d\s().-]+$/.test(trimmed)) {
    return { valid: false, digits: '' };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, digits };
  }
  return { valid: true, digits };
}

export function normalizePhoneDigits(phone?: string | null): string {
  if (!phone) return '';
  return String(phone).replace(/\D/g, '');
}

/**
 * Normalizes a phone string into canonical local Nepal digits:
 * Strips country code (+977 / 00977 / 977 when followed by >= 7 digits) and leading trunk '0'.
 */
export function canonicalizeNepalPhone(phone?: string | null): string {
  let digits = normalizePhoneDigits(phone);
  if (!digits) return '';

  if (digits.startsWith('00977') && digits.length >= 12) {
    digits = digits.slice(5);
  } else if (digits.startsWith('977') && digits.length >= 10) {
    digits = digits.slice(3);
  }

  // Strip leading trunk zero (e.g., 09841234567 -> 9841234567, 015364307 -> 15364307)
  while (digits.startsWith('0') && digits.length > 7) {
    digits = digits.slice(1);
  }

  return digits;
}

export function isPhoneMatching(providedPhoneRaw: string, recordPhone?: string | null): boolean {
  const providedDigits = normalizePhoneDigits(providedPhoneRaw);
  const recordDigits = normalizePhoneDigits(recordPhone);
  if (!providedDigits || !recordDigits) return false;

  if (providedDigits === recordDigits) return true;

  const pCanonical = canonicalizeNepalPhone(providedDigits);
  const dbCanonical = canonicalizeNepalPhone(recordDigits);
  if (!pCanonical || !dbCanonical) return false;

  if (pCanonical === dbCanonical) return true;

  // Handle 10-digit Nepal mobile matching when country codes vary
  if (pCanonical.length >= 10 && dbCanonical.length >= 10) {
    return pCanonical.slice(-10) === dbCanonical.slice(-10);
  }

  return false;
}

export function escapePostgrestLikeLiteral(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function formatNepalTimestamp(val?: string | Date | number | null): string {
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

function maskCustomerName(rawName?: string | null): string {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return 'Valued Customer';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return `${parts[0].charAt(0)}***`;
  }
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

function extractPublicNote(msg?: string | null): string | null {
  if (!msg) return null;
  const match = msg.match(/Note:\s*([^.\n]+)/i) || msg.match(/Note:\s*(.+)$/i);
  if (match && match[1]) {
    let note = match[1].trim();
    // Strip accidental staff attributions or phone numbers
    note = note.replace(/\bby\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*/gi, '').trim();
    if (note && !note.toLowerCase().startsWith('by ') && note.length <= 200) {
      return note;
    }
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

/**
 * Builds chronological (oldest -> newest) customer-safe status history with Asia/Kathmandu timestamps.
 */
export function buildChronologicalPublicLogs(rep: any, allExplicitLogs: any[] = []): any[] {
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
    if (l.createdAt && !timestampByStage[stageKey]) {
      timestampByStage[stageKey] = l.createdAt;
    }
    const note = extractPublicNote(l.message);
    if (note) {
      notesByStage[stageKey] = note;
    }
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

  // 1. Received / Intake (chronologically first)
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

  // 2. Diagnosing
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

  // 3. Restoration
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

  // 4. QA Testing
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

  // 5. Repaired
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

  // 6. Delivered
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

  // 7. Terminal Cancelled / Cannot Repair (chronologically last)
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

/**
 * Strictly sanitizes a repair record for public unauthenticated response.
 * Strips internal database IDs, staff identifiers, private customer contact/address info,
 * financial values, and internal staff remarks.
 */
export function sanitizePublicRepairRecord(rep: any, allExplicitLogs: any[] = []) {
  const normalizedBrand = normalizeDeviceBrand(rep.deviceBrand) || rep.deviceBrand || '';
  const logs = buildChronologicalPublicLogs(rep, allExplicitLogs);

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
    logs,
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

function doesRepairNumberMatchCandidate(cleanInput: string, candidateRepairNumber?: string | null): boolean {
  const dbNum = String(candidateRepairNumber || '').trim().replace(/^#+/, '').toUpperCase();
  const userNum = cleanInput.toUpperCase();
  if (!dbNum || !userNum) return false;
  if (dbNum === userNum) return true;
  // Allow suffix lookup only on segmented ticket codes (e.g., "4201" matches "MTS-2026-4201")
  if (userNum.length >= 3 && dbNum.endsWith(`-${userNum}`)) return true;
  return false;
}

export interface ExecuteTrackingParams {
  method?: string;
  query?: Record<string, any>;
  body?: Record<string, any>;
  headers?: Record<string, string | string[] | undefined>;
  clientIp?: string;
  supabase: SupabaseClient;
  now?: Date;
}

export async function executePublicRepairTracking(params: ExecuteTrackingParams): Promise<TrackingApiResponse> {
  const method = (params.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { statusCode: 200, body: {} };
  }
  if (method !== 'GET' && method !== 'POST') {
    return {
      statusCode: 405,
      body: {
        success: false,
        code: 'METHOD_NOT_ALLOWED',
        error: TRACKING_ERROR_MESSAGES.METHOD_NOT_ALLOWED,
        message: TRACKING_ERROR_MESSAGES.METHOD_NOT_ALLOWED,
      },
    };
  }

  try {
    const query = params.query || {};
    const body = params.body && typeof params.body === 'object' ? params.body : {};

    const rawRepairNumber =
      body.repairNumber ??
      query.repairNumber ??
      body.ticketNumber ??
      query.ticketNumber ??
      body.ticket ??
      query.ticket ??
      body.job ??
      query.job ??
      '';

    const rawPhone =
      body.phone ??
      query.phone ??
      body.customerPhone ??
      query.customerPhone ??
      '';

    const repairStr = String(rawRepairNumber || '').trim();
    const phoneStr = String(rawPhone || '').trim();

    // 1. Both repair number and registered phone number are strictly required
    if (!repairStr || !phoneStr) {
      return {
        statusCode: 400,
        body: {
          success: false,
          code: 'MISSING_REQUIRED_FIELDS',
          error: TRACKING_ERROR_MESSAGES.MISSING_REQUIRED_FIELDS,
          message: TRACKING_ERROR_MESSAGES.MISSING_REQUIRED_FIELDS,
        },
      };
    }

    const cleanRepairNumber = normalizeRepairNumberInput(repairStr);
    const phoneCheck = isValidPhoneInputFormat(phoneStr);

    if (!isValidRepairNumberFormat(cleanRepairNumber) || !phoneCheck.valid) {
      return {
        statusCode: 400,
        body: {
          success: false,
          code: 'INVALID_INPUT',
          error: TRACKING_ERROR_MESSAGES.INVALID_INPUT,
          message: TRACKING_ERROR_MESSAGES.INVALID_INPUT,
        },
      };
    }

    // 2. Rate limiting & brute-force protection
    const ip = extractClientIp(params.headers, params.clientIp);
    const now = params.now || new Date();
    const rate = checkRateLimit(ip, cleanRepairNumber, now.getTime());
    if (!rate.allowed) {
      return {
        statusCode: 429,
        headers: rate.retryAfterSec ? { 'Retry-After': String(rate.retryAfterSec) } : undefined,
        body: {
          success: false,
          code: 'RATE_LIMITED',
          error: TRACKING_ERROR_MESSAGES.RATE_LIMITED,
          message: TRACKING_ERROR_MESSAGES.RATE_LIMITED,
        },
      };
    }

    const { supabase } = params;
    const escapedExact = escapePostgrestLikeLiteral(cleanRepairNumber);

    // 3. Safe parameterized Repair lookup (exact match prioritized first)
    const { data: exactCandidates, error: exactErr } = await supabase
      .from('Repair')
      .select(PUBLIC_REPAIR_SELECT_FIELDS)
      .ilike('repairNumber', escapedExact)
      .order('createdAt', { ascending: false })
      .limit(15);

    if (exactErr) {
      console.error('[PUBLIC TRACK EXACT QUERY ERROR]', exactErr);
      return {
        statusCode: 503,
        body: {
          success: false,
          code: 'SERVICE_UNAVAILABLE',
          error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
          message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
        },
      };
    }

    let candidates: any[] = Array.isArray(exactCandidates) ? exactCandidates : [];

    // Fallback to segmented suffix lookup (e.g., "4201" -> "MTS-2026-4201") only when exact finds nothing
    if (candidates.length === 0 && cleanRepairNumber.length >= 3) {
      const { data: suffixCandidates, error: suffixErr } = await supabase
        .from('Repair')
        .select(PUBLIC_REPAIR_SELECT_FIELDS)
        .ilike('repairNumber', `%-${escapedExact}`)
        .order('createdAt', { ascending: false })
        .limit(15);

      if (suffixErr) {
        console.error('[PUBLIC TRACK SUFFIX QUERY ERROR]', suffixErr);
        return {
          statusCode: 503,
          body: {
            success: false,
            code: 'SERVICE_UNAVAILABLE',
            error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
            message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
          },
        };
      }

      candidates = (suffixCandidates || []).filter((c) =>
        doesRepairNumberMatchCandidate(cleanRepairNumber, c?.repairNumber)
      );
    }

    if (candidates.length === 0) {
      recordFailedAttempt(ip, cleanRepairNumber, now.getTime());
      return {
        statusCode: 404,
        body: {
          success: false,
          code: 'REPAIR_NOT_FOUND',
          repair: null,
          repairs: [],
          devices: [],
          error: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
          message: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
        },
      };
    }

    // 4. Server-side customer phone ownership verification (direct + linked Customer record)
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
        console.error('[PUBLIC TRACK CUSTOMER VERIFY ERROR]', custErr);
        return {
          statusCode: 503,
          body: {
            success: false,
            code: 'SERVICE_UNAVAILABLE',
            error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
            message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
          },
        };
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
      return {
        statusCode: 404,
        body: {
          success: false,
          code: 'REPAIR_NOT_FOUND',
          repair: null,
          repairs: [],
          devices: [],
          error: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
          message: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
        },
      };
    }

    // 5. Query RepairLog in chronological order for timeline timestamps & delivery expiration check
    const allRepairIds = allVerifiedMatches.map((r) => r.id).filter(Boolean);
    let allExplicitLogs: any[] = [];
    if (allRepairIds.length > 0) {
      const { data: logRows, error: logErr } = await supabase
        .from('RepairLog')
        .select('id, repairId, status, message, createdAt')
        .in('repairId', allRepairIds)
        .order('createdAt', { ascending: true });

      if (logErr) {
        console.error('[PUBLIC TRACK LOG QUERY ERROR]', logErr);
        return {
          statusCode: 503,
          body: {
            success: false,
            code: 'SERVICE_UNAVAILABLE',
            error: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
            message: TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE,
          },
        };
      }
      allExplicitLogs = logRows || [];
    }

    // 6. Enforce Nepal calendar-day delivery expiration rule
    const trackableRepairs = filterPubliclyTrackableRepairs(allVerifiedMatches, allExplicitLogs, now);
    if (!trackableRepairs || trackableRepairs.length === 0) {
      return {
        statusCode: 404,
        body: {
          success: false,
          code: 'REPAIR_NOT_FOUND',
          repair: null,
          repairs: [],
          devices: [],
          error: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
          message: TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND,
        },
      };
    }

    const sanitizedAll = trackableRepairs.map((rep) => sanitizePublicRepairRecord(rep, allExplicitLogs));
    const sanitizedPrimary = sanitizedAll[0];

    return {
      statusCode: 200,
      body: {
        success: true,
        repair: sanitizedPrimary,
        repairs: sanitizedAll,
        devices: sanitizedAll,
        ...sanitizedPrimary,
      },
    };
  } catch (err: any) {
    console.error('[PUBLIC TRACK UNEXPECTED EXCEPTION]', err?.message || err);
    return {
      statusCode: 500,
      body: {
        success: false,
        code: 'INTERNAL_ERROR',
        error: TRACKING_ERROR_MESSAGES.INTERNAL_ERROR,
        message: TRACKING_ERROR_MESSAGES.INTERNAL_ERROR,
      },
    };
  }
}
