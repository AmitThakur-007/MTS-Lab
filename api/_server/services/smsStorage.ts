import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { broadcastServerChange } from './realtimeSync';

export type SmsNotificationStatus =
  | 'DRAFT'
  | 'OPENED'
  | 'PENDING_CONFIRMATION'
  | 'STAFF_CONFIRMED_SENT'
  | 'PROVIDER_ACCEPTED'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'NOT_SENT'
  | 'CANCELLED'
  // Legacy aliases for backward compatibility with existing DB records
  | 'PREPARED'
  | 'READY_TO_SEND'
  | 'INITIATED'
  | 'SENT'
  | 'CARRIER_CONFIRMED_DELIVERED'
  | 'REQUIRES_GOOGLE_MESSAGES'
  | 'INVALID_PHONE';

export type SmsNotificationChannel =
  | 'WINDOWS_PHONE_LINK'
  | 'SMS_PROTOCOL'
  | 'WHATSAPP'
  | 'MANUAL_COPY'
  // Legacy alias
  | 'GOOGLE_MESSAGES_WEB'
  | 'MANUAL';

export interface SmsNotificationRecord {
  id: string;
  repairId: string;
  repairNumber: string;
  customerId?: string | null;
  customerName: string;
  customerPhoneRaw: string;
  customerPhoneNormalized: string;
  customerPhoneInternational: string;
  deviceModel: string;
  deviceBrand?: string | null;
  messageType:
    | 'REPAIR_COMPLETED_SMS'
    | 'REPAIR_COMPLETED_WHATSAPP'
    | 'DEVICE_RECEIVED_SMS'
    | 'DEVICE_RECEIVED_WHATSAPP';
  messageContent: string;
  characterCount: number;
  encodingType: 'GSM_7' | 'UNICODE';
  segmentCount: number;
  status: SmsNotificationStatus;
  channel: SmsNotificationChannel;
  senderStaffId: string;
  senderStaffName: string;
  senderStaffRole: string;
  failureReason?: string | null;
  retryCount?: number;
  notes?: string | null;
  initiatedAt: string;
  openedAt?: string | null;
  sentAt?: string | null;
  confirmedAt?: string | null;
  failedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// GSM 7-bit basic character set
const GSM_7_BASIC = new Set([
  '@', '£', '$', '¥', 'è', 'é', 'ù', 'ì', 'ò', 'Ç', '\n', 'Ø', 'ø', '\r', 'Å', 'å',
  'Δ', '_', 'Φ', 'Γ', 'Λ', 'Ω', 'Π', 'Ψ', 'Σ', 'Θ', 'Ξ', 'Æ', 'æ', 'ß', 'É',
  ' ', '!', '"', '#', '¤', '%', '&', "'", '(', ')', '*', '+', ',', '-', '.', '/',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ':', ';', '<', '=', '>', '?',
  '¡', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O',
  'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'Ä', 'Ö', 'Ñ', 'Ü', '§',
  '¿', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o',
  'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z', 'ä', 'ö', 'ñ', 'ü', 'à'
]);

// GSM 7-bit extended character set (each character costs 2 septets: ESC + Char)
const GSM_7_EXTENDED = new Set([
  '\f', '^', '{', '}', '\\', '[', '~', ']', '|', '€'
]);

/**
 * Validates text encoding and segment counts (GSM 03.38 vs Unicode)
 */
export function analyzeSmsEncodingServer(text: string): {
  encoding: 'GSM_7' | 'UNICODE';
  charCount: number;
  septetCount: number;
  unitsUsed: number;
  segmentCount: number;
  maxUnitsSingleSegment: number;
  isSingleSegment: boolean;
} {
  if (!text) {
    return {
      encoding: 'GSM_7',
      charCount: 0,
      septetCount: 0,
      unitsUsed: 0,
      segmentCount: 1,
      maxUnitsSingleSegment: 160,
      isSingleSegment: true,
    };
  }

  let isGsm = true;
  let septetCount = 0;

  for (const char of text) {
    if (GSM_7_BASIC.has(char)) {
      septetCount += 1;
    } else if (GSM_7_EXTENDED.has(char)) {
      septetCount += 2;
    } else {
      isGsm = false;
    }
  }

  const charCount = text.length;

  if (isGsm) {
    return {
      encoding: 'GSM_7',
      charCount,
      septetCount,
      unitsUsed: septetCount,
      segmentCount: septetCount === 0 ? 1 : Math.ceil(septetCount / 160),
      maxUnitsSingleSegment: 160,
      isSingleSegment: septetCount <= 160,
    };
  }

  return {
    encoding: 'UNICODE',
    charCount,
    septetCount: charCount,
    unitsUsed: charCount,
    segmentCount: charCount === 0 ? 1 : Math.ceil(charCount / 70),
    maxUnitsSingleSegment: 70,
    isSingleSegment: charCount <= 70,
  };
}

const DATA_DIR = path.join(process.cwd(), 'data');
const SMS_FILE = path.join(DATA_DIR, 'sms_notifications.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (e) {
    console.warn('[SMS STORAGE DIR WARN]', e);
  }
}

// In-memory cache synced with authoritative database
let smsCache: Map<string, SmsNotificationRecord> = new Map();
let isInitialized = false;
let isSyncingPromise: Promise<void> | null = null;

export function __setSmsCacheRecordsForTest(records: SmsNotificationRecord[]): () => void {
  const prevCache = smsCache;
  const prevInitialized = isInitialized;
  const nextCache = new Map<string, SmsNotificationRecord>();
  for (const r of records) {
    nextCache.set(r.id, r);
  }
  smsCache = nextCache;
  isInitialized = true;
  return () => {
    smsCache = prevCache;
    isInitialized = prevInitialized;
  };
}

function loadLocalFile(): SmsNotificationRecord[] {
  try {
    if (fs.existsSync(SMS_FILE)) {
      const content = fs.readFileSync(SMS_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error(`[SMS READ ERROR: ${SMS_FILE}]`, err);
  }
  return [];
}

function saveLocalFile(data: SmsNotificationRecord[]): void {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  try {
    const tempPath = `${SMS_FILE}.tmp.${Date.now()}`;
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tempPath, SMS_FILE);
  } catch (err) {
    console.warn(`[SMS LOCAL WRITE WARN: ${SMS_FILE}]`, (err as any)?.message || err);
  }
}

function safeJsonParse(val: any): any {
  if (!val) return null;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
}

/**
 * Standardize status helpers
 */
export function isStatusSent(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return [
    'STAFF_CONFIRMED_SENT',
    'SENT',
    'PROVIDER_ACCEPTED',
    'DELIVERED',
    'READ',
    'CARRIER_CONFIRMED_DELIVERED',
  ].includes(s);
}

export function isStatusStaffConfirmed(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return ['STAFF_CONFIRMED_SENT', 'SENT'].includes(s);
}

export function isStatusDelivered(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return ['DELIVERED', 'CARRIER_CONFIRMED_DELIVERED'].includes(s);
}

export function isStatusPending(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return [
    'DRAFT',
    'PREPARED',
    'OPENED',
    'PENDING_CONFIRMATION',
    'READY_TO_SEND',
    'INITIATED',
  ].includes(s);
}

export function isStatusFailed(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return s === 'FAILED';
}

export function isStatusNotSent(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return ['NOT_SENT', 'CANCELLED'].includes(s);
}

/**
 * Format a Nepal date string (YYYY-MM-DD) in Asia/Kathmandu timezone
 */
export function getNptDateKey(isoDateString?: string | null): string {
  if (!isoDateString) return 'Unknown';
  try {
    const d = new Date(isoDateString);
    if (isNaN(d.getTime())) return String(isoDateString).substring(0, 10);
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kathmandu',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(d); // produces YYYY-MM-DD
  } catch {
    return String(isoDateString).substring(0, 10);
  }
}

function isMissingSmsTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || err.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function mapSmsTableRowToRecord(row: any): SmsNotificationRecord {
  return {
    id: String(row.id),
    repairId: String(row.repairId || ''),
    repairNumber: String(row.repairNumber || ''),
    customerId: row.customerId || null,
    customerName: String(row.customerName || 'Customer'),
    customerPhoneRaw: String(row.customerPhoneRaw || ''),
    customerPhoneNormalized: String(row.customerPhoneNormalized || ''),
    customerPhoneInternational: String(row.customerPhoneInternational || ''),
    deviceModel: String(row.deviceModel || 'Device'),
    deviceBrand: row.deviceBrand || null,
    messageType: (row.messageType || 'REPAIR_COMPLETED_SMS') as SmsNotificationRecord['messageType'],
    messageContent: String(row.messageContent || ''),
    characterCount: Number(row.characterCount || 0),
    encodingType: (row.encodingType || 'GSM_7') as 'GSM_7' | 'UNICODE',
    segmentCount: Number(row.segmentCount || 1),
    status: (row.status || 'DRAFT') as SmsNotificationStatus,
    channel: (row.channel || 'WINDOWS_PHONE_LINK') as SmsNotificationChannel,
    senderStaffId: String(row.senderStaffId || 'system'),
    senderStaffName: String(row.senderStaffName || 'Staff Member'),
    senderStaffRole: String(row.senderStaffRole || 'STAFF'),
    failureReason: row.failureReason || null,
    retryCount: Number(row.retryCount || 0),
    notes: row.notes || null,
    initiatedAt: row.initiatedAt ? new Date(row.initiatedAt).toISOString() : new Date(row.createdAt).toISOString(),
    openedAt: row.openedAt ? new Date(row.openedAt).toISOString() : null,
    sentAt: row.sentAt ? new Date(row.sentAt).toISOString() : null,
    confirmedAt: row.confirmedAt ? new Date(row.confirmedAt).toISOString() : null,
    failedAt: row.failedAt ? new Date(row.failedAt).toISOString() : null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function toSmsNotificationDbRow(record: SmsNotificationRecord) {
  return {
    id: record.id,
    repairId: record.repairId,
    repairNumber: record.repairNumber,
    customerId: record.customerId ?? null,
    customerName: record.customerName,
    customerPhoneRaw: record.customerPhoneRaw,
    customerPhoneNormalized: record.customerPhoneNormalized,
    customerPhoneInternational: record.customerPhoneInternational,
    deviceModel: record.deviceModel,
    deviceBrand: record.deviceBrand ?? null,
    messageType: record.messageType,
    messageContent: record.messageContent,
    characterCount: record.characterCount,
    encodingType: record.encodingType,
    segmentCount: record.segmentCount,
    status: record.status,
    channel: record.channel,
    senderStaffId: record.senderStaffId,
    senderStaffName: record.senderStaffName,
    senderStaffRole: record.senderStaffRole,
    failureReason: record.failureReason ?? null,
    retryCount: record.retryCount ?? 0,
    notes: record.notes ?? null,
    initiatedAt: record.initiatedAt,
    openedAt: record.openedAt ?? null,
    sentAt: record.sentAt ?? null,
    confirmedAt: record.confirmedAt ?? null,
    failedAt: record.failedAt ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function mapLegacyNotificationRowToRecord(row: any): SmsNotificationRecord {
  const meta = safeJsonParse(row.metadata) || {};
  const status = (row.priority || meta.status || 'STAFF_CONFIRMED_SENT') as SmsNotificationStatus;
  const channel = (meta.channel || (row.type === 'CUSTOMER_WHATSAPP' ? 'WHATSAPP' : 'WINDOWS_PHONE_LINK')) as SmsNotificationChannel;

  return {
    id: row.id,
    repairId: row.repairId || meta.repairId || '',
    repairNumber: row.repairNumber || meta.repairNumber || '',
    customerId: row.userId?.startsWith('customer:') ? null : (row.userId || meta.customerId || null),
    customerName: meta.customerName || 'Customer',
    customerPhoneRaw: meta.customerPhoneRaw || meta.phone || '',
    customerPhoneNormalized: meta.customerPhoneNormalized || meta.phone || '',
    customerPhoneInternational: meta.customerPhoneInternational || (meta.phone ? `+977${meta.phone}` : ''),
    deviceModel: meta.deviceModel || 'Device',
    deviceBrand: meta.deviceBrand || null,
    messageType: meta.messageType || (channel === 'WHATSAPP' ? 'REPAIR_COMPLETED_WHATSAPP' : 'REPAIR_COMPLETED_SMS'),
    messageContent: row.message || meta.messageContent || '',
    characterCount: meta.characterCount || (row.message ? row.message.length : 0),
    encodingType: meta.encodingType || 'GSM_7',
    segmentCount: meta.segmentCount || 1,
    status,
    channel,
    senderStaffId: row.senderId || meta.senderStaffId || 'system',
    senderStaffName: row.senderName || meta.senderStaffName || 'Staff Member',
    senderStaffRole: meta.senderStaffRole || 'STAFF',
    failureReason: meta.failureReason || null,
    retryCount: meta.retryCount || 0,
    notes: meta.notes || null,
    initiatedAt: meta.initiatedAt || row.createdAt,
    openedAt: meta.openedAt || null,
    sentAt: meta.sentAt || (isStatusSent(status) ? row.createdAt : null),
    confirmedAt: meta.confirmedAt || (isStatusSent(status) ? row.createdAt : null),
    failedAt: meta.failedAt || (status === 'FAILED' ? row.createdAt : null),
    createdAt: row.createdAt,
    updatedAt: meta.updatedAt || row.createdAt,
  };
}

/**
 * Synchronize authoritative records from dedicated SmsNotification table and Notification mirror.
 * Never reads operational SMS state from AuditLog.
 */
export async function syncSmsStorageFromDatabase(): Promise<void> {
  if (isSyncingPromise) {
    return isSyncingPromise;
  }

  isSyncingPromise = (async () => {
    try {
      // 1. First populate from local cache file if exists
      const localItems = loadLocalFile();
      for (const item of localItems) {
        if (item.id) {
          smsCache.set(item.id, item);
        }
      }

      // 2. Fetch authoritative records from dedicated SmsNotification table
      try {
        const { data: smsRows, error: smsErr } = await supabaseAdmin
          .from('SmsNotification')
          .select('*')
          .order('createdAt', { ascending: false });

        if (!smsErr && Array.isArray(smsRows)) {
          for (const row of smsRows) {
            const record = mapSmsTableRowToRecord(row);
            smsCache.set(record.id, record);
          }
        }
      } catch (smsFetchErr) {
        console.warn('[SMS TABLE SYNC WARN]', smsFetchErr);
      }

      // 3. Merge legacy Notification records (CUSTOMER_SMS / CUSTOMER_WHATSAPP) if not yet in smsCache
      const { data: dbNotifications, error: dbError } = await supabaseAdmin
        .from('Notification')
        .select('*')
        .in('type', ['CUSTOMER_SMS', 'CUSTOMER_WHATSAPP'])
        .order('createdAt', { ascending: false });

      if (!dbError && Array.isArray(dbNotifications)) {
        for (const row of dbNotifications) {
          if (!smsCache.has(row.id)) {
            const record = mapLegacyNotificationRowToRecord(row);
            smsCache.set(record.id, record);
          }
        }
      }

      // 4. Save synced cache to local file for fast offline reads
      saveLocalFile(Array.from(smsCache.values()));
      isInitialized = true;
    } catch (err) {
      console.error('[SMS STORAGE SYNC ERROR]', err);
    } finally {
      isSyncingPromise = null;
    }
  })();

  return isSyncingPromise;
}

export function initializeSmsStorage(): void {
  if (isInitialized) return;
  const localItems = loadLocalFile();
  for (const item of localItems) {
    if (item.id) {
      smsCache.set(item.id, item);
    }
  }
  isInitialized = true;
  // Trigger background database sync immediately
  syncSmsStorageFromDatabase().catch((e) => console.warn('[ASYNC DB SYNC WARN]', e));
}

/**
 * Ensures authoritative SMS database records are synchronized before reading statistics or lists.
 * This completely prevents the race condition where the first API request after login returned 0 records.
 */
export async function ensureSmsStorageSynced(forceRefresh = false): Promise<void> {
  initializeSmsStorage();
  if (!forceRefresh && isInitialized && !isSyncingPromise && smsCache.size > 0) {
    return;
  }
  return syncSmsStorageFromDatabase();
}

/**
 * Validate and normalize Nepal mobile numbers (98XXXXXXXX, 97XXXXXXXX, 96XXXXXXXX)
 */
export function validateAndNormalizeNepalPhone(rawPhone: string | null | undefined): {
  isValid: boolean;
  normalized: string; // 10 digits
  international: string; // +97798XXXXXXXX
  whatsappPhone: string; // 97798XXXXXXXX
  displayFormatted: string; // +977 98XXXXXXXX
  error?: string;
} {
  if (!rawPhone || typeof rawPhone !== 'string' || !rawPhone.trim()) {
    return {
      isValid: false,
      normalized: '',
      international: '',
      whatsappPhone: '',
      displayFormatted: '',
      error: 'Customer phone number is missing. Please update the customer information before sending SMS.',
    };
  }

  // Strip all non-digit characters
  let cleaned = rawPhone.replace(/\D/g, '');

  // Strip leading 977 if present and followed by 10 digits
  if (cleaned.startsWith('977') && cleaned.length >= 12) {
    cleaned = cleaned.substring(3);
  }

  // Strip leading 0 if present (e.g. 098XXXXXXXX)
  if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.substring(1);
  }

  // Valid Nepal mobile prefix: starts with 98, 97, or 96, length exactly 10
  const nepalMobileRegex = /^9[678]\d{8}$/;

  if (!nepalMobileRegex.test(cleaned)) {
    return {
      isValid: false,
      normalized: cleaned,
      international: '',
      whatsappPhone: '',
      displayFormatted: rawPhone.trim(),
      error: 'Invalid customer phone number. Must be a 10-digit Nepal mobile starting with 98, 97, or 96.',
    };
  }

  return {
    isValid: true,
    normalized: cleaned,
    international: `+977${cleaned}`,
    whatsappPhone: `977${cleaned}`,
    displayFormatted: `+977 ${cleaned.substring(0, 4)}-${cleaned.substring(4)}`,
  };
}

/**
 * Generate standard privacy-compliant SMS template for completed repairs.
 * Strict rule: Must fit in exactly ONE SMS (maximum 160 characters).
 */
export function generateRepairCompletedSmsMessage(params: {
  customerName?: string | null;
  deviceModel?: string | null;
  repairNumber?: string | null;
}): string {
  let cleanCustomer = (params.customerName || 'Customer').trim();
  let cleanModel = (params.deviceModel || 'device').trim();
  const cleanNumber = (params.repairNumber || 'N/A').trim();

  let msg = `Dear ${cleanCustomer}, your ${cleanModel} (Repair #${cleanNumber}) is repaired & ready for pickup at MTS Lab. Thank you.`;

  if (msg.length > 160 && cleanCustomer.length > 20) {
    cleanCustomer = cleanCustomer.slice(0, 18).trim() + '…';
    msg = `Dear ${cleanCustomer}, your ${cleanModel} (Repair #${cleanNumber}) is repaired & ready for pickup at MTS Lab. Thank you.`;
  }

  if (msg.length > 160 && cleanModel.length > 25) {
    cleanModel = cleanModel.slice(0, 22).trim() + '…';
    msg = `Dear ${cleanCustomer}, your ${cleanModel} (Repair #${cleanNumber}) is repaired & ready for pickup at MTS Lab. Thank you.`;
  }

  if (msg.length > 160) {
    msg = msg.slice(0, 160);
  }

  return msg;
}

/**
 * Standard MTS Lab SMS for Repaired Devices.
 * Strictly complies with max 160 GSM-7 characters and contains tracking link.
 */
export function generateRepairedDeviceSmsMessage(repairNumber: string): string {
  const cleanNumber = (repairNumber || 'N/A').trim();
  return `Dear Customer, your device (Repair No: ${cleanNumber}) is repaired and ready for collection. Track: https://www.mobiletechnologystation.com.np/track - MTS Lab`;
}

/**
 * Standard MTS Lab SMS for Received Devices.
 * Strictly complies with max 160 GSM-7 characters and contains tracking link.
 */
export function generateReceivedDeviceSmsMessage(repairNumber: string): string {
  const cleanNumber = (repairNumber || 'N/A').trim();
  return `Dear Customer, your device has been received by MTS Lab. Repair No: ${cleanNumber}. Track: https://www.mobiletechnologystation.com.np/track - MTS Lab`;
}

/**
 * Record a new SMS/notification record with authoritative persistence into SmsNotification
 * and Notification compatibility mirror (never touches AuditLog).
 */
export async function recordSmsNotification(
  data: Omit<SmsNotificationRecord, 'id' | 'createdAt' | 'updatedAt' | 'characterCount' | 'encodingType' | 'segmentCount'> & {
    characterCount?: number;
    encodingType?: 'GSM_7' | 'UNICODE';
    segmentCount?: number;
  }
): Promise<SmsNotificationRecord> {
  initializeSmsStorage();

  const msg = data.messageContent || '';
  const encodingInfo = analyzeSmsEncodingServer(msg);

  // Hard backend validation: strictly single segment required
  if (msg && !encodingInfo.isSingleSegment) {
    throw new Error(
      `Message exceeds single-segment limit (${encodingInfo.unitsUsed}/${encodingInfo.maxUnitsSingleSegment} ${encodingInfo.encoding}). Please shorten the message.`
    );
  }

  const id = uuidv4();
  const now = new Date().toISOString();

  const record: SmsNotificationRecord = {
    ...data,
    id,
    characterCount: msg.length,
    encodingType: encodingInfo.encoding,
    segmentCount: encodingInfo.segmentCount,
    createdAt: now,
    updatedAt: now,
  };

  // 1. Primary authoritative persistence into dedicated SmsNotification table
  let persistedPrimary = false;
  try {
    const { error: smsErr } = await supabaseAdmin
      .from('SmsNotification')
      .upsert(toSmsNotificationDbRow(record));
    if (!smsErr) {
      persistedPrimary = true;
    } else if (!isMissingSmsTableError(smsErr)) {
      console.error('[SMS TABLE RECORD ERROR]', smsErr);
    }
  } catch (err) {
    console.warn('[SMS TABLE RECORD WARN]', err);
  }

  // 2. Notification table mirror (preserves compatibility with Notification queries & existing tests)
  const isWhatsApp = record.channel === 'WHATSAPP';
  const dbUserId = record.customerId || record.senderStaffId || `customer:${record.customerPhoneNormalized}`;
  const dbTitle = isWhatsApp
    ? `WhatsApp Notification - Repair #${record.repairNumber || 'N/A'}`
    : `SMS Notification - Repair #${record.repairNumber || 'N/A'}`;

  const { error: dbError } = await supabaseAdmin.from('Notification').upsert({
    id: record.id,
    userId: dbUserId,
    title: dbTitle,
    message: record.messageContent,
    type: isWhatsApp ? 'CUSTOMER_WHATSAPP' : 'CUSTOMER_SMS',
    repairId: record.repairId || null,
    repairNumber: record.repairNumber || null,
    senderId: record.senderStaffId || null,
    senderName: record.senderStaffName || null,
    priority: record.status,
    isRead: isStatusSent(record.status),
    metadata: JSON.stringify(record),
    createdAt: record.createdAt,
  });

  if (dbError && !persistedPrimary) {
    console.error('[SMS DATABASE RECORD ERROR]', dbError);
    throw new Error(`Failed to permanently save notification to database: ${dbError.message}`);
  }

  // Update in-memory cache and local file
  smsCache.set(id, record);
  saveLocalFile(Array.from(smsCache.values()));

  await broadcastServerChange('SmsNotification', 'CREATE', id, record);

  return record;
}

/**
 * Update an existing SMS notification record in SmsNotification and Notification mirror.
 */
export async function updateSmsNotification(
  id: string,
  updates: Partial<SmsNotificationRecord>
): Promise<SmsNotificationRecord | null> {
  initializeSmsStorage();

  let existing = smsCache.get(id);

  // If not found in cache, check dedicated SmsNotification table first
  if (!existing) {
    try {
      const { data: smsRow, error: smsErr } = await supabaseAdmin
        .from('SmsNotification')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!smsErr && smsRow) {
        existing = mapSmsTableRowToRecord(smsRow);
        smsCache.set(id, existing);
      }
    } catch (_) {}
  }

  // Legacy Notification lookup fallback
  if (!existing) {
    const { data: dbRow, error } = await supabaseAdmin
      .from('Notification')
      .select('*')
      .eq('id', id)
      .single();

    if (!error && dbRow) {
      existing = mapLegacyNotificationRowToRecord(dbRow);
      smsCache.set(id, existing);
    }
  }

  if (!existing) return null;

  if (updates.messageContent !== undefined) {
    const encodingInfo = analyzeSmsEncodingServer(updates.messageContent);
    if (updates.messageContent && !encodingInfo.isSingleSegment) {
      throw new Error(
        `Message exceeds single-segment limit (${encodingInfo.unitsUsed}/${encodingInfo.maxUnitsSingleSegment} ${encodingInfo.encoding}).`
      );
    }
    updates.characterCount = updates.messageContent.length;
    updates.encodingType = encodingInfo.encoding;
    updates.segmentCount = encodingInfo.segmentCount;
  }

  const now = new Date().toISOString();
  const updated: SmsNotificationRecord = {
    ...existing,
    ...updates,
    updatedAt: now,
  };

  // 1. Primary persistence into dedicated SmsNotification table
  let persistedPrimary = false;
  try {
    const { error: smsUpdateErr } = await supabaseAdmin
      .from('SmsNotification')
      .upsert(toSmsNotificationDbRow(updated));
    if (!smsUpdateErr) {
      persistedPrimary = true;
    } else if (!isMissingSmsTableError(smsUpdateErr)) {
      console.error('[SMS TABLE UPDATE ERROR]', smsUpdateErr);
    }
  } catch (err) {
    console.warn('[SMS TABLE UPDATE WARN]', err);
  }

  // 2. Notification table mirror
  const isWhatsApp = updated.channel === 'WHATSAPP';
  const dbUserId = updated.customerId || updated.senderStaffId || `customer:${updated.customerPhoneNormalized}`;
  const dbTitle = isWhatsApp
    ? `WhatsApp Notification - Repair #${updated.repairNumber || 'N/A'}`
    : `SMS Notification - Repair #${updated.repairNumber || 'N/A'}`;

  const { error: dbUpdateError } = await supabaseAdmin.from('Notification').upsert({
    id: updated.id,
    userId: dbUserId,
    title: dbTitle,
    message: updated.messageContent,
    type: isWhatsApp ? 'CUSTOMER_WHATSAPP' : 'CUSTOMER_SMS',
    repairId: updated.repairId || null,
    repairNumber: updated.repairNumber || null,
    senderId: updated.senderStaffId || null,
    senderName: updated.senderStaffName || null,
    priority: updated.status,
    isRead: isStatusSent(updated.status),
    metadata: JSON.stringify(updated),
    createdAt: updated.createdAt,
  });

  if (dbUpdateError && !persistedPrimary) {
    console.error('[SMS DATABASE UPDATE ERROR]', dbUpdateError);
    throw new Error(`Failed to permanently update notification in database: ${dbUpdateError.message}`);
  }

  // Update in-memory cache and local file
  smsCache.set(id, updated);
  saveLocalFile(Array.from(smsCache.values()));

  await broadcastServerChange('SmsNotification', 'UPDATE', id, updated);

  return updated;
}

/**
 * Prepare or retrieve idempotent pending notification for a repair.
 * Prevents multiple duplicates when status is checked or updated repeatedly.
 */
export async function prepareOrGetPendingNotification(params: {
  repairId: string;
  repairNumber: string;
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  deviceModel: string;
  deviceBrand?: string | null;
  staffId: string;
  staffName: string;
  staffRole: string;
}): Promise<SmsNotificationRecord> {
  initializeSmsStorage();

  const phoneValidation = validateAndNormalizeNepalPhone(params.customerPhone);
  const existingNotifications = getSmsNotificationsForRepair(params.repairId);

  // If there is already a confirmed sent notification, return the latest
  const sentNotification = existingNotifications.find((n) => isStatusSent(n.status));
  if (sentNotification) {
    return sentNotification;
  }

  // If there is already an open/prepared draft, return it
  const draft = existingNotifications.find((n) => isStatusPending(n.status));
  if (draft) {
    return draft;
  }

  const defaultMsg = generateRepairCompletedSmsMessage({
    customerName: params.customerName,
    deviceModel: params.deviceModel,
    repairNumber: params.repairNumber,
  });

  const now = new Date().toISOString();

  return await recordSmsNotification({
    repairId: params.repairId,
    repairNumber: params.repairNumber,
    customerId: params.customerId || null,
    customerName: params.customerName,
    customerPhoneRaw: params.customerPhone,
    customerPhoneNormalized: phoneValidation.normalized || params.customerPhone,
    customerPhoneInternational: phoneValidation.international || params.customerPhone,
    deviceModel: params.deviceModel,
    deviceBrand: params.deviceBrand || null,
    messageType: 'REPAIR_COMPLETED_SMS',
    messageContent: defaultMsg,
    status: 'DRAFT',
    channel: 'WINDOWS_PHONE_LINK',
    senderStaffId: params.staffId,
    senderStaffName: params.staffName,
    senderStaffRole: params.staffRole,
    initiatedAt: now,
    notes: 'Automatically prepared upon repair completion',
  });
}

/**
 * Summary structure for repair SMS and WhatsApp status and counts
 */
export interface RepairSmsSummary {
  repairId: string;
  repairNumber?: string;
  status: 'NOT_SENT' | 'INITIATED' | 'SENT';
  normalizedStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'STAFF_CONFIRMED_SENT' | 'FAILED';
  smsStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED';
  whatsappStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED';
  count: number; // total confirmed sent messages (SMS + WhatsApp)
  smsCount: number; // confirmed sent SMS count
  whatsappCount: number; // confirmed sent WhatsApp count
  totalAttempts: number; // total attempts including initiated
  lastSentAt: string | null;
  lastSmsSentAt: string | null;
  lastWhatsappSentAt: string | null;
  lastChannel: SmsNotificationChannel | null;
  lastStaffName: string | null;
  lastRecordId: string | null;
  hasPendingConfirmation: boolean;
  pendingRecordId: string | null;
  pendingChannel: SmsNotificationChannel | null;
}

/**
 * Summary structure for customer-level notification tracking
 */
export interface CustomerNotificationSummary {
  customerId?: string | null;
  customerPhone?: string | null;
  smsStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED';
  whatsappStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED';
  overallStatus: 'NOT_SENT' | 'AWAITING_CONFIRMATION' | 'SENT' | 'FAILED';
  smsCount: number;
  whatsappCount: number;
  totalSent: number;
  totalAttempts: number;
  lastContactedAt: string | null;
  lastChannel: SmsNotificationChannel | null;
  lastStaffName: string | null;
  hasPendingConfirmation: boolean;
  pendingRecordId: string | null;
}

/**
 * Get all SMS notifications for a specific repair (matching either ID or repairNumber)
 */
export function getSmsNotificationsForRepair(repairIdOrNumber: string): SmsNotificationRecord[] {
  initializeSmsStorage();

  const results: SmsNotificationRecord[] = [];
  const searchKey = String(repairIdOrNumber || '').trim().toLowerCase();
  if (!searchKey) return results;

  for (const record of smsCache.values()) {
    const rId = String(record.repairId || '').trim().toLowerCase();
    const rNum = String(record.repairNumber || '').trim().toLowerCase();
    if (rId === searchKey || rNum === searchKey) {
      results.push(record);
    }
  }

  return results.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export const DEFAULT_SMS_REPORT_PAGE_SIZE = 20;
export const MAX_SMS_REPORT_PAGE_SIZE = 20;

export interface SmsPaginationMeta {
  page: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

function getNotificationActivityTimestamp(item: SmsNotificationRecord): string {
  if (isStatusFailed(item.status)) {
    return item.failedAt || item.updatedAt || item.createdAt;
  }
  if (isStatusPending(item.status)) {
    return item.initiatedAt || item.createdAt;
  }
  return item.confirmedAt || item.sentAt || item.createdAt;
}

function getNotificationActivityMs(item: SmsNotificationRecord): number {
  const ts = getNotificationActivityTimestamp(item);
  const ms = new Date(ts).getTime();
  if (Number.isFinite(ms)) return ms;
  const createdMs = new Date(item.createdAt).getTime();
  return Number.isFinite(createdMs) ? createdMs : 0;
}

export function buildPaginationMeta(
  totalRecords: number,
  requestedPage: number = 1,
  requestedPageSize: number = DEFAULT_SMS_REPORT_PAGE_SIZE,
  maxPageSize: number = MAX_SMS_REPORT_PAGE_SIZE
): SmsPaginationMeta {
  const safeTotal = Math.max(0, Number.isFinite(totalRecords) ? Math.floor(totalRecords) : 0);
  const parsedPageSize = Number.isFinite(requestedPageSize) ? Math.floor(requestedPageSize) : DEFAULT_SMS_REPORT_PAGE_SIZE;
  const pageSize = Math.min(maxPageSize, Math.max(1, parsedPageSize));
  const totalPages = Math.max(1, Math.ceil(safeTotal / pageSize));
  const parsedPage = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const page = safeTotal === 0 ? 1 : Math.min(Math.max(1, parsedPage), totalPages);

  return {
    page,
    pageSize,
    totalRecords: safeTotal,
    totalPages,
    hasPreviousPage: page > 1 && safeTotal > 0,
    hasNextPage: page < totalPages && safeTotal > 0,
  };
}

/**
 * Get all notifications with optional search, channel, status, metric, date filters, and deterministic pagination
 */
export function getAllSmsNotifications(options: {
  search?: string;
  status?: string;
  channel?: string;
  staffId?: string;
  metric?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
  page?: number;
  pageSize?: number;
  maxPageSize?: number;
  sortOrder?: 'asc' | 'desc';
} = {}): {
  items: SmsNotificationRecord[];
  total: number;
  totalRecords: number;
  page: number;
  pageSize: number;
  totalPages: number;
  pagination: SmsPaginationMeta;
} {
  initializeSmsStorage();

  let list = Array.from(smsCache.values());

  // Search filter (repairNumber, customerName, customerPhone, deviceModel, senderStaffName)
  if (options.search && options.search.trim()) {
    const term = options.search.trim().toLowerCase();
    list = list.filter((item) => {
      return (
        item.repairNumber?.toLowerCase().includes(term) ||
        item.customerName?.toLowerCase().includes(term) ||
        item.customerPhoneRaw?.toLowerCase().includes(term) ||
        item.customerPhoneNormalized?.toLowerCase().includes(term) ||
        item.deviceModel?.toLowerCase().includes(term) ||
        item.senderStaffName?.toLowerCase().includes(term)
      );
    });
  }

  // Metric-based filter for direct 1-to-1 clickable KPI cards
  if (options.metric && options.metric !== 'ALL') {
    const m = options.metric.toUpperCase();
    if (m === 'TOTAL_SMS_SENT') {
      list = list.filter((item) => item.channel !== 'WHATSAPP' && !item.messageType?.includes('WHATSAPP') && isStatusSent(item.status));
    } else if (m === 'SMS_CHANNEL_TOTAL' || m === 'SMS_ALL') {
      list = list.filter((item) => item.channel !== 'WHATSAPP' && !item.messageType?.includes('WHATSAPP'));
    } else if (m === 'STAFF_CONFIRMED') {
      list = list.filter((item) => item.channel !== 'WHATSAPP' && !item.messageType?.includes('WHATSAPP') && isStatusStaffConfirmed(item.status));
    } else if (m === 'CARRIER_DELIVERED') {
      list = list.filter((item) => item.channel !== 'WHATSAPP' && !item.messageType?.includes('WHATSAPP') && isStatusDelivered(item.status));
    } else if (m === 'FAILED_SMS') {
      list = list.filter((item) => item.channel !== 'WHATSAPP' && !item.messageType?.includes('WHATSAPP') && isStatusFailed(item.status));
    } else if (m === 'PENDING_DRAFT') {
      list = list.filter((item) => item.channel !== 'WHATSAPP' && !item.messageType?.includes('WHATSAPP') && isStatusPending(item.status));
    } else if (m === 'WHATSAPP_SENT') {
      list = list.filter((item) => (item.channel === 'WHATSAPP' || item.messageType?.includes('WHATSAPP')) && isStatusSent(item.status));
    } else if (m === 'WHATSAPP_ALL') {
      list = list.filter((item) => item.channel === 'WHATSAPP' || item.messageType?.includes('WHATSAPP'));
    }
  }

  // Status filter (when metric is not already filtering status)
  if (!options.metric && options.status && options.status !== 'ALL') {
    const s = options.status.toUpperCase();
    if (s === 'SENT' || s === 'STAFF_CONFIRMED_SENT') {
      list = list.filter((item) => isStatusSent(item.status));
    } else if (s === 'PENDING' || s === 'PREPARED' || s === 'DRAFT') {
      list = list.filter((item) => isStatusPending(item.status));
    } else if (s === 'FAILED') {
      list = list.filter((item) => isStatusFailed(item.status));
    } else if (s === 'NOT_SENT') {
      list = list.filter((item) => isStatusNotSent(item.status));
    } else {
      list = list.filter((item) => item.status === s);
    }
  }

  // Channel filter (when metric is not already filtering channel)
  if (!options.metric && options.channel && options.channel !== 'ALL') {
    if (options.channel === 'SMS_ONLY') {
      list = list.filter((item) => item.channel !== 'WHATSAPP' && !item.messageType?.includes('WHATSAPP'));
    } else {
      list = list.filter((item) => item.channel === options.channel);
    }
  }

  // Staff filter
  if (options.staffId) {
    list = list.filter((item) => item.senderStaffId === options.staffId);
  }

  // Date filters with accurate lifecycle timestamp evaluation
  if (options.startDate || options.endDate) {
    const startMs = options.startDate ? new Date(options.startDate).getTime() : null;
    const endMs = options.endDate ? new Date(options.endDate).getTime() : null;

    list = list.filter((item) => {
      const recTime = getNotificationActivityMs(item);
      if (startMs !== null && Number.isFinite(startMs) && recTime < startMs) return false;
      if (endMs !== null && Number.isFinite(endMs) && recTime >= endMs) return false; // Strict half-open interval: < endMs
      return true;
    });
  }

  // Deterministic sort by activity timestamp with createdAt + id tie-breakers
  const dir = options.sortOrder === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    const diff = getNotificationActivityMs(a) - getNotificationActivityMs(b);
    if (diff !== 0) return diff * dir;
    const createdDiff = (new Date(a.createdAt).getTime() || 0) - (new Date(b.createdAt).getTime() || 0);
    if (createdDiff !== 0) return createdDiff * dir;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const total = list.length;

  // Determine whether caller uses page-based pagination (report standard: max 20) or legacy offset/limit
  const usePageMode = options.page !== undefined || options.pageSize !== undefined;
  if (usePageMode) {
    const cap = options.maxPageSize ?? MAX_SMS_REPORT_PAGE_SIZE;
    const requestedSize = options.pageSize ?? options.limit ?? DEFAULT_SMS_REPORT_PAGE_SIZE;
    const pagination = buildPaginationMeta(total, options.page ?? 1, requestedSize, cap);
    const startIndex = (pagination.page - 1) * pagination.pageSize;
    const items = list.slice(startIndex, startIndex + pagination.pageSize);
    return {
      items,
      total,
      totalRecords: total,
      page: pagination.page,
      pageSize: pagination.pageSize,
      totalPages: pagination.totalPages,
      pagination,
    };
  }

  const safeLimit = Math.min(1000, Math.max(1, options.limit || DEFAULT_SMS_REPORT_PAGE_SIZE));
  const safeOffset = Math.max(0, options.offset || 0);
  const derivedPage = Math.floor(safeOffset / safeLimit) + 1;
  const pagination = buildPaginationMeta(total, derivedPage, safeLimit, 1000);
  const items = list.slice(safeOffset, safeOffset + safeLimit);

  return {
    items,
    total,
    totalRecords: total,
    page: pagination.page,
    pageSize: safeLimit,
    totalPages: pagination.totalPages,
    pagination,
  };
}

/**
 * Aggregated statistics calculation for the SMS Center and SMS Reports
 * Strictly calculates from authoritative recorded database entries.
 * Counts every notification record once, keeps SMS and WhatsApp strictly separate,
 * and accurately calculates unique customers notified.
 * Supports independent server-side pagination for Staff Activity and Daily Volume.
 */
export function getSmsStatistics(options: {
  startDate?: string;
  endDate?: string;
  staffPage?: number;
  staffPageSize?: number;
  staffSearch?: string;
  dailyPage?: number;
  dailyPageSize?: number;
  dailyOrder?: 'asc' | 'desc';
} = {}): {
  // SMS statistics
  totalSmsSent: number;
  smsChannelTotal: number;
  staffConfirmedSms: number;
  carrierConfirmedDelivered: number;
  failedSms: number;
  pendingSms: number;
  notSentSms: number;

  // WhatsApp statistics
  whatsappSent: number;
  whatsappPending: number;
  whatsappFailed: number;
  whatsappDelivered: number;
  whatsappRead: number;

  // Combined statistics
  totalNotifications: number;
  totalSms: number;
  totalWhatsApp: number;
  totalStaffConfirmed: number;
  totalPending: number;
  totalFailed: number;
  totalDelivered: number;
  uniqueCustomersNotified: number;
  uniqueCustomersNotNotified: number;

  // Breakdowns (paginated when staffPage/dailyPage or staffPageSize/dailyPageSize is supplied)
  staffActivity: Array<{
    staffId: string;
    staffName: string;
    staffRole: string;
    smsSent: number;
    whatsappSent: number;
    failed: number;
    pending: number;
    totalActions: number;
  }>;
  staffPagination: SmsPaginationMeta;
  staffSummary: {
    totalStaff: number;
    totalSmsSent: number;
    totalWhatsappSent: number;
    totalFailed: number;
    totalPending: number;
    totalActions: number;
  };
  dailyStats: Array<{
    date: string;
    smsSent: number;
    whatsappSent: number;
    failed: number;
    totalSent: number;
  }>;
  dailyPagination: SmsPaginationMeta;
  dailySummary: {
    totalDays: number;
    totalSmsSent: number;
    totalWhatsappSent: number;
    totalFailed: number;
    totalSent: number;
  };
} {
  initializeSmsStorage();

  const safeOptions = (options && typeof options === 'object') ? options : {};
  const allCached = Array.from(smsCache.values());

  const startMs = safeOptions.startDate ? new Date(safeOptions.startDate).getTime() : null;
  const endMs = safeOptions.endDate ? new Date(safeOptions.endDate).getTime() : null;

  // Filter list by accurate lifecycle timestamp
  const list = allCached.filter((item) => {
    if (startMs === null && endMs === null) return true;
    const itemMs = getNotificationActivityMs(item);
    if (startMs !== null && Number.isFinite(startMs) && itemMs < startMs) return false;
    if (endMs !== null && Number.isFinite(endMs) && itemMs >= endMs) return false; // Strict half-open: < endMs
    return true;
  });

  // SMS metrics
  let totalSmsSent = 0;
  let staffConfirmedSms = 0;
  let carrierConfirmedDelivered = 0;
  let failedSms = 0;
  let pendingSms = 0;
  let notSentSms = 0;
  let totalSms = 0;

  // WhatsApp metrics
  let whatsappSent = 0;
  let whatsappPending = 0;
  let whatsappFailed = 0;
  let whatsappDelivered = 0;
  let whatsappRead = 0;
  let totalWhatsApp = 0;

  // Unique customer tracking
  const notifiedCustomerKeys = new Set<string>();
  const allCustomerKeys = new Set<string>();

  const staffMap: Record<
    string,
    {
      staffId: string;
      staffName: string;
      staffRole: string;
      smsSent: number;
      whatsappSent: number;
      failed: number;
      pending: number;
      totalActions: number;
    }
  > = {};

  const dailyMap: Record<
    string,
    {
      date: string;
      smsSent: number;
      whatsappSent: number;
      failed: number;
      totalSent: number;
    }
  > = {};

  for (const record of list) {
    const isWhatsApp = record.channel === 'WHATSAPP' || record.messageType?.includes('WHATSAPP');
    const isSent = isStatusSent(record.status);
    const isStaffConfirmed = isStatusStaffConfirmed(record.status);
    const isDelivered = isStatusDelivered(record.status);
    const isRead = record.status === 'READ';
    const isFailed = isStatusFailed(record.status);
    const isPending = isStatusPending(record.status);
    const isNotSent = isStatusNotSent(record.status);

    // Customer identifier for uniqueness
    const custKey = record.customerId || record.customerPhoneNormalized || record.customerPhoneRaw || record.repairNumber;
    if (custKey) {
      allCustomerKeys.add(custKey);
      if (isSent) {
        notifiedCustomerKeys.add(custKey);
      }
    }

    if (isWhatsApp) {
      totalWhatsApp++;
      if (isSent) {
        whatsappSent++;
      }
      if (isPending) {
        whatsappPending++;
      }
      if (isFailed) {
        whatsappFailed++;
      }
      if (isDelivered) {
        whatsappDelivered++;
      }
      if (isRead) {
        whatsappRead++;
      }
    } else {
      // SMS channels
      totalSms++;
      if (isSent) {
        totalSmsSent++;
        if (isStaffConfirmed) {
          staffConfirmedSms++;
        }
        if (isDelivered) {
          carrierConfirmedDelivered++;
        }
      }
      if (isPending) {
        pendingSms++;
      }
      if (isFailed) {
        failedSms++;
      }
      if (isNotSent) {
        notSentSms++;
      }
    }

    // Staff activity aggregation
    const staffId = record.senderStaffId || 'unknown';
    if (!staffMap[staffId]) {
      staffMap[staffId] = {
        staffId,
        staffName: record.senderStaffName || 'Staff Member',
        staffRole: record.senderStaffRole || 'STAFF',
        smsSent: 0,
        whatsappSent: 0,
        failed: 0,
        pending: 0,
        totalActions: 0,
      };
    }

    staffMap[staffId].totalActions++;
    if (isWhatsApp && isSent) {
      staffMap[staffId].whatsappSent++;
    } else if (!isWhatsApp && isSent) {
      staffMap[staffId].smsSent++;
    }
    if (isFailed) staffMap[staffId].failed++;
    if (isPending) staffMap[staffId].pending++;

    // Daily activity aggregation using Nepal Timezone (YYYY-MM-DD) consistent with filter timestamp
    const dateKey = getNptDateKey(getNotificationActivityTimestamp(record));
    if (!dailyMap[dateKey]) {
      dailyMap[dateKey] = {
        date: dateKey,
        smsSent: 0,
        whatsappSent: 0,
        failed: 0,
        totalSent: 0,
      };
    }

    if (isWhatsApp && isSent) {
      dailyMap[dateKey].whatsappSent++;
      dailyMap[dateKey].totalSent++;
    } else if (!isWhatsApp && isSent) {
      dailyMap[dateKey].smsSent++;
      dailyMap[dateKey].totalSent++;
    }
    if (isFailed) dailyMap[dateKey].failed++;
  }

  // Combined metrics
  const totalNotifications = list.length;
  const totalStaffConfirmed = staffConfirmedSms + (whatsappSent - whatsappDelivered);
  const totalPending = pendingSms + whatsappPending;
  const totalFailed = failedSms + whatsappFailed;
  const totalDelivered = carrierConfirmedDelivered + whatsappDelivered;
  const uniqueCustomersNotified = notifiedCustomerKeys.size;
  const uniqueCustomersNotNotified = Math.max(0, allCustomerKeys.size - uniqueCustomersNotified);

  // Sort dailyStats deterministically (chronological ascending by default, or newest-first when dailyOrder === 'desc')
  const dailyDir = safeOptions.dailyOrder === 'desc' ? -1 : 1;
  const allDailyStats = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date) * dailyDir);

  const dailySummary = allDailyStats.reduce(
    (acc, day) => {
      acc.totalSmsSent += day.smsSent;
      acc.totalWhatsappSent += day.whatsappSent;
      acc.totalFailed += day.failed;
      acc.totalSent += day.totalSent;
      return acc;
    },
    {
      totalDays: allDailyStats.length,
      totalSmsSent: 0,
      totalWhatsappSent: 0,
      totalFailed: 0,
      totalSent: 0,
    }
  );

  // Sort staffActivity deterministically by sent count desc, totalActions desc, staffName asc, staffId asc
  let allStaffActivity = Object.values(staffMap).sort((a, b) => {
    const sentDiff = (b.smsSent + b.whatsappSent) - (a.smsSent + a.whatsappSent);
    if (sentDiff !== 0) return sentDiff;
    const actionsDiff = b.totalActions - a.totalActions;
    if (actionsDiff !== 0) return actionsDiff;
    const nameDiff = a.staffName.localeCompare(b.staffName);
    if (nameDiff !== 0) return nameDiff;
    return a.staffId.localeCompare(b.staffId);
  });

  if (safeOptions.staffSearch && safeOptions.staffSearch.trim()) {
    const term = safeOptions.staffSearch.trim().toLowerCase();
    allStaffActivity = allStaffActivity.filter(
      (s) => s.staffName.toLowerCase().includes(term) || s.staffRole.toLowerCase().includes(term)
    );
  }

  const staffSummary = allStaffActivity.reduce(
    (acc, s) => {
      acc.totalSmsSent += s.smsSent;
      acc.totalWhatsappSent += s.whatsappSent;
      acc.totalFailed += s.failed;
      acc.totalPending += s.pending;
      acc.totalActions += s.totalActions;
      return acc;
    },
    {
      totalStaff: allStaffActivity.length,
      totalSmsSent: 0,
      totalWhatsappSent: 0,
      totalFailed: 0,
      totalPending: 0,
      totalActions: 0,
    }
  );

  const paginateStaff = safeOptions.staffPage !== undefined || safeOptions.staffPageSize !== undefined;
  const staffPagination = paginateStaff
    ? buildPaginationMeta(
        allStaffActivity.length,
        safeOptions.staffPage ?? 1,
        safeOptions.staffPageSize ?? DEFAULT_SMS_REPORT_PAGE_SIZE,
        MAX_SMS_REPORT_PAGE_SIZE
      )
    : buildPaginationMeta(
        allStaffActivity.length,
        1,
        Math.max(1, allStaffActivity.length || DEFAULT_SMS_REPORT_PAGE_SIZE),
        Math.max(MAX_SMS_REPORT_PAGE_SIZE, allStaffActivity.length || DEFAULT_SMS_REPORT_PAGE_SIZE)
      );

  const staffActivity = paginateStaff
    ? allStaffActivity.slice(
        (staffPagination.page - 1) * staffPagination.pageSize,
        staffPagination.page * staffPagination.pageSize
      )
    : allStaffActivity;

  const paginateDaily = safeOptions.dailyPage !== undefined || safeOptions.dailyPageSize !== undefined;
  const dailyPagination = paginateDaily
    ? buildPaginationMeta(
        allDailyStats.length,
        safeOptions.dailyPage ?? 1,
        safeOptions.dailyPageSize ?? DEFAULT_SMS_REPORT_PAGE_SIZE,
        MAX_SMS_REPORT_PAGE_SIZE
      )
    : buildPaginationMeta(
        allDailyStats.length,
        1,
        Math.max(1, allDailyStats.length || DEFAULT_SMS_REPORT_PAGE_SIZE),
        Math.max(MAX_SMS_REPORT_PAGE_SIZE, allDailyStats.length || DEFAULT_SMS_REPORT_PAGE_SIZE)
      );

  const dailyStats = paginateDaily
    ? allDailyStats.slice(
        (dailyPagination.page - 1) * dailyPagination.pageSize,
        dailyPagination.page * dailyPagination.pageSize
      )
    : allDailyStats;

  return {
    totalSmsSent,
    smsChannelTotal: totalSms,
    staffConfirmedSms,
    carrierConfirmedDelivered,
    failedSms,
    pendingSms,
    notSentSms,

    whatsappSent,
    whatsappPending,
    whatsappFailed,
    whatsappDelivered,
    whatsappRead,

    totalNotifications,
    totalSms,
    totalWhatsApp,
    totalStaffConfirmed,
    totalPending,
    totalFailed,
    totalDelivered,
    uniqueCustomersNotified,
    uniqueCustomersNotNotified,

    staffActivity,
    staffPagination,
    staffSummary,
    dailyStats,
    dailyPagination,
    dailySummary,
  };
}

/**
 * Helper to compute RepairSmsSummary from a repair's history
 */
function buildRepairSmsSummary(repairIdOrNumber: string, history: SmsNotificationRecord[]): RepairSmsSummary {
  if (!history || history.length === 0) {
    return {
      repairId: repairIdOrNumber,
      status: 'NOT_SENT',
      normalizedStatus: 'NOT_SENT',
      smsStatus: 'NOT_SENT',
      whatsappStatus: 'NOT_SENT',
      count: 0,
      smsCount: 0,
      whatsappCount: 0,
      totalAttempts: 0,
      lastSentAt: null,
      lastSmsSentAt: null,
      lastWhatsappSentAt: null,
      lastChannel: null,
      lastStaffName: null,
      lastRecordId: null,
      hasPendingConfirmation: false,
      pendingRecordId: null,
      pendingChannel: null,
    };
  }

  const sorted = [...history].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const smsRecords = sorted.filter((h) => h.channel !== 'WHATSAPP' && !h.messageType?.includes('WHATSAPP'));
  const whatsappRecords = sorted.filter((h) => h.channel === 'WHATSAPP' || h.messageType?.includes('WHATSAPP'));

  const sentSms = smsRecords.filter((r) => isStatusSent(r.status));
  const pendingSms = smsRecords.filter((r) => isStatusPending(r.status));
  const failedSms = smsRecords.filter((r) => isStatusFailed(r.status));

  const sentWhatsapp = whatsappRecords.filter((r) => isStatusSent(r.status));
  const pendingWhatsapp = whatsappRecords.filter((r) => isStatusPending(r.status));
  const failedWhatsapp = whatsappRecords.filter((r) => isStatusFailed(r.status));

  let smsStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED' = 'NOT_SENT';
  if (sentSms.length > 0) smsStatus = 'SENT';
  else if (pendingSms.some((r) => r.status === 'OPENED' || r.status === 'INITIATED')) smsStatus = 'OPENED';
  else if (pendingSms.length > 0) smsStatus = 'PREPARED';
  else if (failedSms.length > 0) smsStatus = 'FAILED';

  let whatsappStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED' = 'NOT_SENT';
  if (sentWhatsapp.length > 0) whatsappStatus = 'SENT';
  else if (pendingWhatsapp.some((r) => r.status === 'OPENED' || r.status === 'INITIATED')) whatsappStatus = 'OPENED';
  else if (pendingWhatsapp.length > 0) whatsappStatus = 'PREPARED';
  else if (failedWhatsapp.length > 0) whatsappStatus = 'FAILED';

  const allSent = sorted.filter((r) => isStatusSent(r.status));
  const allPending = sorted.filter((r) => isStatusPending(r.status));
  const latestPending = sorted.find((r) => r.status === 'OPENED' || r.status === 'INITIATED' || r.status === 'PENDING_CONFIRMATION');

  const latestRecord = sorted[0];
  const mostRecentSent = allSent[0] || latestRecord;
  const mostRecentSmsSent = sentSms[0];
  const mostRecentWhatsappSent = sentWhatsapp[0];

  const hasSent = allSent.length > 0;
  const status: 'NOT_SENT' | 'INITIATED' | 'SENT' = hasSent
    ? 'SENT'
    : allPending.length > 0
    ? 'INITIATED'
    : 'NOT_SENT';

  let normalizedStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'STAFF_CONFIRMED_SENT' | 'FAILED' = 'NOT_SENT';
  if (hasSent) {
    normalizedStatus = 'STAFF_CONFIRMED_SENT';
  } else if (allPending.some((r) => r.status === 'OPENED' || r.status === 'INITIATED' || r.status === 'PENDING_CONFIRMATION')) {
    normalizedStatus = 'OPENED';
  } else if (allPending.length > 0) {
    normalizedStatus = 'PREPARED';
  } else if (sorted.some((r) => isStatusFailed(r.status))) {
    normalizedStatus = 'FAILED';
  }

  return {
    repairId: latestRecord?.repairId || repairIdOrNumber,
    repairNumber: latestRecord?.repairNumber,
    status,
    normalizedStatus,
    smsStatus,
    whatsappStatus,
    count: allSent.length,
    smsCount: sentSms.length,
    whatsappCount: sentWhatsapp.length,
    totalAttempts: sorted.length,
    lastSentAt: mostRecentSent?.sentAt || mostRecentSent?.confirmedAt || mostRecentSent?.createdAt || null,
    lastSmsSentAt: mostRecentSmsSent?.sentAt || mostRecentSmsSent?.confirmedAt || null,
    lastWhatsappSentAt: mostRecentWhatsappSent?.sentAt || mostRecentWhatsappSent?.confirmedAt || null,
    lastChannel: mostRecentSent?.channel || null,
    lastStaffName: mostRecentSent?.senderStaffName || null,
    lastRecordId: latestRecord?.id || null,
    hasPendingConfirmation: Boolean(latestPending),
    pendingRecordId: latestPending?.id || null,
    pendingChannel: latestPending?.channel || null,
  };
}

/**
 * Get aggregated SMS status summary for a single repair
 */
export function getRepairSmsSummary(repairIdOrNumber: string): RepairSmsSummary {
  initializeSmsStorage();
  const history = getSmsNotificationsForRepair(repairIdOrNumber);
  return buildRepairSmsSummary(repairIdOrNumber, history);
}

/**
 * Get all SMS summaries indexed by repairId and repairNumber
 */
export function getAllRepairSmsSummaries(): Record<string, RepairSmsSummary> {
  initializeSmsStorage();
  const map: Record<string, RepairSmsSummary> = {};

  const grouped: Record<string, SmsNotificationRecord[]> = {};
  for (const record of smsCache.values()) {
    if (record.repairId) {
      if (!grouped[record.repairId]) grouped[record.repairId] = [];
      grouped[record.repairId].push(record);
    }
  }

  for (const [repId, records] of Object.entries(grouped)) {
    const summary = buildRepairSmsSummary(repId, records);
    map[repId] = summary;
    if (summary.repairNumber) {
      map[summary.repairNumber] = summary;
    }
  }

  return map;
}

/**
 * Get all notifications for a specific customer by ID or phone number
 */
export function getSmsNotificationsForCustomer(
  customerId?: string | null,
  customerPhone?: string | null
): SmsNotificationRecord[] {
  initializeSmsStorage();

  const cId = (customerId || '').trim().toLowerCase();
  const cPhone = (customerPhone || '').replace(/\D/g, '');
  const cPhoneNorm = cPhone.length > 10 && cPhone.startsWith('977') ? cPhone.substring(3) : cPhone;

  const results: SmsNotificationRecord[] = [];

  for (const record of smsCache.values()) {
    let match = false;
    if (cId && record.customerId && record.customerId.toLowerCase() === cId) {
      match = true;
    }
    if (!match && cPhoneNorm) {
      const recPhone = (record.customerPhoneNormalized || record.customerPhoneRaw || '').replace(/\D/g, '');
      const recPhoneNorm = recPhone.length > 10 && recPhone.startsWith('977') ? recPhone.substring(3) : recPhone;
      if (recPhoneNorm && recPhoneNorm === cPhoneNorm) {
        match = true;
      }
    }
    if (match) {
      results.push(record);
    }
  }

  return results.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Get aggregated CustomerNotificationSummary for a specific customer
 */
export function getCustomerNotificationSummary(
  customerId?: string | null,
  customerPhone?: string | null
): CustomerNotificationSummary {
  const history = getSmsNotificationsForCustomer(customerId, customerPhone);

  if (!history || history.length === 0) {
    return {
      customerId: customerId || null,
      customerPhone: customerPhone || null,
      smsStatus: 'NOT_SENT',
      whatsappStatus: 'NOT_SENT',
      overallStatus: 'NOT_SENT',
      smsCount: 0,
      whatsappCount: 0,
      totalSent: 0,
      totalAttempts: 0,
      lastContactedAt: null,
      lastChannel: null,
      lastStaffName: null,
      hasPendingConfirmation: false,
      pendingRecordId: null,
    };
  }

  const smsRecords = history.filter((h) => h.channel !== 'WHATSAPP' && !h.messageType?.includes('WHATSAPP'));
  const whatsappRecords = history.filter((h) => h.channel === 'WHATSAPP' || h.messageType?.includes('WHATSAPP'));

  const sentSms = smsRecords.filter((r) => isStatusSent(r.status));
  const pendingSms = smsRecords.filter((r) => isStatusPending(r.status));
  const failedSms = smsRecords.filter((r) => isStatusFailed(r.status));

  const sentWhatsapp = whatsappRecords.filter((r) => isStatusSent(r.status));
  const pendingWhatsapp = whatsappRecords.filter((r) => isStatusPending(r.status));
  const failedWhatsapp = whatsappRecords.filter((r) => isStatusFailed(r.status));

  let smsStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED' = 'NOT_SENT';
  if (sentSms.length > 0) smsStatus = 'SENT';
  else if (pendingSms.some((r) => r.status === 'OPENED' || r.status === 'INITIATED')) smsStatus = 'OPENED';
  else if (pendingSms.length > 0) smsStatus = 'PREPARED';
  else if (failedSms.length > 0) smsStatus = 'FAILED';

  let whatsappStatus: 'NOT_SENT' | 'PREPARED' | 'OPENED' | 'SENT' | 'FAILED' = 'NOT_SENT';
  if (sentWhatsapp.length > 0) whatsappStatus = 'SENT';
  else if (pendingWhatsapp.some((r) => r.status === 'OPENED' || r.status === 'INITIATED')) whatsappStatus = 'OPENED';
  else if (pendingWhatsapp.length > 0) whatsappStatus = 'PREPARED';
  else if (failedWhatsapp.length > 0) whatsappStatus = 'FAILED';

  const allSent = history.filter((r) => isStatusSent(r.status));
  const allPending = history.filter((r) => isStatusPending(r.status));
  const latestPending = history.find((r) => r.status === 'OPENED' || r.status === 'INITIATED' || r.status === 'PENDING_CONFIRMATION');

  let overallStatus: 'NOT_SENT' | 'AWAITING_CONFIRMATION' | 'SENT' | 'FAILED' = 'NOT_SENT';
  if (allSent.length > 0) {
    overallStatus = 'SENT';
  } else if (allPending.some((r) => r.status === 'OPENED' || r.status === 'INITIATED' || r.status === 'PENDING_CONFIRMATION')) {
    overallStatus = 'AWAITING_CONFIRMATION';
  } else if (history.some((r) => isStatusFailed(r.status))) {
    overallStatus = 'FAILED';
  }

  const latestRecord = history[0];
  const mostRecentSent = allSent[0] || latestRecord;

  return {
    customerId: customerId || latestRecord?.customerId || null,
    customerPhone: customerPhone || latestRecord?.customerPhoneNormalized || null,
    smsStatus,
    whatsappStatus,
    overallStatus,
    smsCount: sentSms.length,
    whatsappCount: sentWhatsapp.length,
    totalSent: allSent.length,
    totalAttempts: history.length,
    lastContactedAt: mostRecentSent?.sentAt || mostRecentSent?.confirmedAt || mostRecentSent?.createdAt || null,
    lastChannel: mostRecentSent?.channel || null,
    lastStaffName: mostRecentSent?.senderStaffName || null,
    hasPendingConfirmation: Boolean(latestPending),
    pendingRecordId: latestPending?.id || null,
  };
}

/**
 * Get all CustomerNotificationSummaries indexed by customerId and normalized phone
 */
export function getAllCustomerNotificationSummaries(): Record<string, CustomerNotificationSummary> {
  initializeSmsStorage();
  const map: Record<string, CustomerNotificationSummary> = {};

  const groupedByCustomer: Record<string, SmsNotificationRecord[]> = {};

  for (const record of smsCache.values()) {
    const keys: string[] = [];
    if (record.customerId) keys.push(record.customerId);
    const p = (record.customerPhoneNormalized || record.customerPhoneRaw || '').replace(/\D/g, '');
    const pNorm = p.length > 10 && p.startsWith('977') ? p.substring(3) : p;
    if (pNorm) keys.push(`phone:${pNorm}`);

    for (const key of keys) {
      if (!groupedByCustomer[key]) groupedByCustomer[key] = [];
      groupedByCustomer[key].push(record);
    }
  }

  for (const [key, records] of Object.entries(groupedByCustomer)) {
    const summary = getCustomerNotificationSummary(
      records[0]?.customerId || null,
      records[0]?.customerPhoneNormalized || null
    );
    map[key] = summary;
  }

  return map;
}

/**
 * Get all notifications that are OPENED or PREPARED and awaiting staff confirmation
 */
export function getPendingConfirmations(): SmsNotificationRecord[] {
  initializeSmsStorage();
  const list = Array.from(smsCache.values());

  const pending = list.filter((r) => isStatusPending(r.status));

  return pending.sort((a, b) => {
    const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (diff !== 0) return diff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/**
 * Check if an SMS was already initiated or sent for a given repair
 */
export function hasRecentSmsNotification(
  repairId: string
): { hasSent: boolean; lastNotification?: SmsNotificationRecord } {
  const history = getSmsNotificationsForRepair(repairId);
  if (history.length === 0) {
    return { hasSent: false };
  }

  const active = history.find(
    (h) => isStatusSent(h.status) || h.status === 'OPENED' || h.status === 'INITIATED'
  );

  return {
    hasSent: !!active,
    lastNotification: active || history[0],
  };
}
