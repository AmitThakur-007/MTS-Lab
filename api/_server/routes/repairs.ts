// api/_server/routes/repairs.ts
import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize, normalizeRole } from '../middleware/rbac';
import { logAudit, logAuditFromRequest } from '../services/auditService';
import { createExcelBuffer, parseExcelBuffer } from '../services/excelService';
import { broadcastServerChange } from '../services/realtimeSync';
import { createNotification } from '../services/notificationStorage';
import {
  createRepairTransferRequest,
  directTransferRepair,
  getMyTransferRequests,
  getTransferRequestById,
} from '../services/repairTransferService';
import {
  computeRepairDashboardStats,
  getNptIsoBoundsForPreset,
  DateFilterPreset
} from '../services/repairStatsService';
import {
  validateAndNormalizeNepalPhone,
  generateRepairCompletedSmsMessage,
  recordSmsNotification,
  getSmsNotificationsForRepair,
  updateSmsNotification,
  hasRecentSmsNotification,
  getRepairSmsSummary,
  getAllRepairSmsSummaries,
  prepareOrGetPendingNotification,
} from '../services/smsStorage';
import {
  DEFAULT_DEVICE_BRAND,
  getBrandSearchIlikeTerms,
  normalizeDeviceBrand,
  normalizeDeviceBrandOrDefault,
} from '../../../src/lib/deviceBrands';
import { formatDeviceName } from '../../../src/lib/device';
import { formatNPR, roundFinancial } from '../../../src/lib/format';
import { recordRepairPaymentAdjustmentAtomic, recordRepairPaymentAtomic } from '../services/paymentService';
import { isValidUuid, sanitizePostgrestLikeTerm, sanitizePostgrestTerm } from '../utils/securityHelpers';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

export const ALLOWED_SMS_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'];
const FRONT_DESK_OPS_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'];
// Strictly matches roles currently allowed to record repair payments via PATCH /api/repairs/:id
// (normalizeRole maps HEAD_TECHNICIAN and LEADTECHNICIAN to LEAD_TECHNICIAN; excludes USER,
// CUSTOMER, INVENTORY_MANAGER, ACCOUNTANT, TECHNICIAN, TECHNICAL_ASSISTANT).
const REPAIR_COUNTER_PAYMENT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN'];
const REPAIR_PAYMENT_ADJUSTMENT_ROLES = ['SUPER_ADMIN', 'ADMIN'];
const REPAIR_EXPORT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT'];
const OPS_REPAIR_VIEW_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'ACCOUNTANT',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
];
const RESTRICTED_BASIC_TECH_ROLES = new Set(['TECHNICIAN', 'TECHNICAL_ASSISTANT']);

const ALLOWED_INTAKE_PAYMENT_METHODS = new Set([
  'CASH',
  'ESEWA',
  'KHALTI',
  'BANK_TRANSFER',
  'CARD',
  'OTHER',
]);

function normalizeIntakePaymentMethod(raw?: unknown): string {
  const normalized = String(raw || 'CASH')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  return ALLOWED_INTAKE_PAYMENT_METHODS.has(normalized) ? normalized : 'CASH';
}

const intakeInFlightKeys = new Set<string>();
const intakeCompletedCache = new Map<string, { expiresAt: number; status: number; body: any }>();

function getIntakeIdempotencyKey(userId: string, clientRequestId?: unknown): string | null {
  if (typeof clientRequestId !== 'string') return null;
  const trimmed = clientRequestId.trim();
  if (!trimmed || trimmed.length > 128) return null;
  return `${userId}:${trimmed}`;
}

function getCachedIntakeResponse(key: string | null) {
  if (!key) return null;
  const now = Date.now();
  for (const [k, entry] of intakeCompletedCache.entries()) {
    if (entry.expiresAt <= now) {
      intakeCompletedCache.delete(k);
    }
  }
  const hit = intakeCompletedCache.get(key);
  return hit && hit.expiresAt > now ? hit : null;
}

function cacheIntakeResponse(key: string | null, status: number, body: any) {
  if (!key) return;
  if (intakeCompletedCache.size > 500) {
    const oldestKey = intakeCompletedCache.keys().next().value;
    if (oldestKey) intakeCompletedCache.delete(oldestKey);
  }
  intakeCompletedCache.set(key, {
    expiresAt: Date.now() + 30_000,
    status,
    body,
  });
}

const STATUS_CATEGORY_EXPANSION: Record<string, string[]> = {
  PENDING: ['PENDING'],
  RECEIVED: ['RECEIVED'],
  IN_PROGRESS: ['IN_PROCESS', 'IN_PROGRESS', 'DIAGNOSING', 'WAITING_FOR_PARTS', 'TESTING', 'REPAIRING'],
  REPAIRED: ['REPAIRED', 'READY_FOR_PICKUP', 'READY', 'READY_FOR_DELIVERY', 'REPROBLEM_FIXED', 'WARRANTY_FIXED'],
  DELIVERED: ['DELIVERED', 'COMPLETED', 'DISPATCHED_VIA_COURIER', 'COURIER_DISPATCHED'],
  RE_PROBLEM: ['RE_PROBLEM', 'REPROBLEM'],
  CANCELLED: ['CANCELLED', 'CANNOT_REPAIR'],
};

export function expandStatusFilterValues(rawStatus: string | string[]): string[] {
  const tokens = (Array.isArray(rawStatus) ? rawStatus : String(rawStatus).split(','))
    .map((s) => String(s).toUpperCase().trim())
    .filter(Boolean);

  const expanded = new Set<string>();
  for (const token of tokens) {
    if (STATUS_CATEGORY_EXPANSION[token]) {
      STATUS_CATEGORY_EXPANSION[token].forEach((s) => expanded.add(s));
    } else {
      expanded.add(token);
    }
  }
  return Array.from(expanded);
}

function scrubRepairFinancialFields<T extends Record<string, any>>(record: T): T {
  if (!record || typeof record !== 'object') return record;
  return {
    ...record,
    estimatedCost: null,
    advancePaid: null,
    totalPaid: null,
    paymentStatus: null,
    estimated_cost: null,
    advance_paid: null,
    total_paid: null,
    payment_status: null,
  } as T;
}

/**
 * Authoritatively enriches a repair entity with accurate timeline tracking timestamps:
 * - receivedAt: When the device was received by the laboratory.
 *   (Explicit receivedAt, or courierReceivedDate for courier intake, or createdAt for walk-in intake)
 * - assignedAt: When the technician was assigned (null if unassigned)
 */
export function enrichRepairTimeline<T extends Record<string, any>>(repair: T): T & { receivedAt: string; assignedAt: string | null } {
  if (!repair) return repair as any;
  const isCourier = Boolean(repair.isCourierIn || repair.receivingMethod === 'COURIER');
  const receivedAt = repair.receivedAt ||
    (isCourier && repair.courierReceivedDate ? repair.courierReceivedDate : repair.createdAt) ||
    new Date().toISOString();

  const assignedAt = repair.technicianId ? (repair.assignedAt || null) : null;

  return {
    ...repair,
    receivedAt,
    assignedAt,
  };
}

export function normalizeRepairRecord<T extends Record<string, any>>(repair: T): T & {
  device_brand: string | null;
  device_model: string | null;
  imei_sn: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  customer_address: string | null;
  problem_description: string | null;
  assigned_technician: any;
  assigned_technician_name: string | null;
  estimated_cost: number | null;
  advance_paid: number;
  total_paid: number;
  payment_status: string;
} {
  if (!repair) return repair as any;
  const rawBrand = repair.deviceBrand || repair.device_brand || repair.brand || null;
  const normalizedBrand = rawBrand ? normalizeDeviceBrand(String(rawBrand)) || String(rawBrand).trim() : null;
  const rawModel = repair.deviceModel || repair.device_model || repair.model || null;
  const imei = repair.imeiNumber || repair.imei_sn || repair.imei || null;
  const customerName = repair.customerName || repair.customer?.name || repair.customer_name || null;
  const customerPhone = repair.customerPhone || repair.customer?.phone || repair.customer_phone || null;
  const customerEmail = repair.customerEmail || repair.customer?.email || repair.customer_email || null;
  const customerAddress = repair.customerAddress || repair.customer?.address || repair.customer_address || null;
  const problemDesc = repair.problemDescription || repair.problem_description || repair.issue || null;
  const tech = repair.technician || repair.assigned_technician || null;
  const techName = repair.technician?.name || repair.assignedByName || repair.technician_name || null;
  const estCost = repair.estimatedCost != null ? Number(repair.estimatedCost) : (repair.estimated_cost != null ? Number(repair.estimated_cost) : null);
  const advPaid = repair.advancePaid != null ? Number(repair.advancePaid) : (repair.advance_paid != null ? Number(repair.advance_paid) : 0);
  const totPaid = repair.totalPaid != null ? Number(repair.totalPaid) : (repair.total_paid != null ? Number(repair.total_paid) : (advPaid || 0));
  const payStatus = repair.paymentStatus || repair.payment_status || (estCost && totPaid >= estCost ? 'PAID' : (totPaid > 0 ? 'PARTIAL' : 'UNPAID'));

  return {
    ...repair,
    deviceBrand: normalizedBrand ?? repair.deviceBrand ?? null,
    device_brand: normalizedBrand,
    device_model: rawModel,
    imei_sn: imei,
    customer_name: customerName,
    customer_phone: customerPhone,
    customer_email: customerEmail,
    customer_address: customerAddress,
    problem_description: problemDesc,
    assigned_technician: tech,
    assigned_technician_name: techName,
    estimated_cost: estCost,
    advance_paid: advPaid,
    total_paid: totPaid,
    payment_status: payStatus,
  };
}

const ALLOWED_REPAIR_COLUMNS = new Set([
  'customerId',
  'customerName',
  'customerPhone',
  'customerEmail',
  'customerAddress',
  'deviceBrand',
  'deviceModel',
  'imeiNumber',
  'deviceColor',
  'deviceCondition',
  'conditionNotes',
  'problemDescription',
  'accessoriesReceived',
  'estimatedCost',
  'advancePaid',
  'totalPaid',
  'paymentStatus',
  'status',
  'priority',
  'priorityUpdatedAt',
  'technicianId',
  'branchId',
  'expectedCompletionDate',
  'remarks',
  'partsUsed',
  'repairImages',
  'managerUpdatedAt',
  'managerUpdatedBy',
  'receivingMethod',
  'isCourierIn',
  'courierCompany',
  'courierTrackingNumber',
  'courierDate',
  'courierReceivedDate',
  'courierInPickupDate',
  'courierInStatus',
  'courierStatus',
  'courierInCharge',
  'courierInPaymentStatus',
  'courierNotes',
  'senderName',
  'senderPhone',
  'senderWhatsapp',
  'originDistrict',
  'originAddress',
  'isCourierOut',
  'returnCourierCompany',
  'returnCourierTrackingNumber',
  'returnCourierDispatchDate',
  'courierOutDeliveredDate',
  'courierOutStatus',
  'courierOutCharge',
  'courierOutPaymentStatus',
  'destinationDistrict',
  'destinationAddress',
  'receiverName',
  'receiverPhone',
  'receiverWhatsapp',
  'returnCourierNotes',
  'isReturnCourierDispatched',
  'returnCourierDispatchedAt',
  'returnCourierDispatchedById',
  'returnCourierDispatchedByName',
  'courierArchived',
  'assignedAt',
  'assignedById',
  'assignedByName',
  'hasBatteryWarranty',
  'batteryWarrantyPeriod',
  'batteryType',
  'batteryHealth',
  'batterySerial',
  'batteryWarrantyExpiry',
  'warrantyTerms'
]);

async function generateRepairNumber(offset: number = 0): Promise<string> {
  const currentYear = new Date().getFullYear();
  const { data: repairs } = await supabaseAdmin
    .from('Repair')
    .select('repairNumber')
    .ilike('repairNumber', `MTS-${currentYear}-%`)
    .order('repairNumber', { ascending: false })
    .limit(30);

  let maxNum = 1000;
  if (repairs && repairs.length > 0) {
    for (const r of repairs) {
      if (!r.repairNumber) continue;
      const match = r.repairNumber.match(/(\d+)$/);
      if (match && match[1]) {
        const parsed = parseInt(match[1], 10);
        if (!isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }
  }

  const nextNum = maxNum + 1 + offset;
  return `MTS-${currentYear}-${nextNum.toString().padStart(4, '0')}`;
}

async function generateWarrantyNumber(offset: number = 0): Promise<string> {
  const currentYear = new Date().getFullYear();
  const { data: records } = await supabaseAdmin
    .from('BatteryWarranty')
    .select('warrantyNumber')
    .ilike('warrantyNumber', `BW-${currentYear}-%`)
    .order('warrantyNumber', { ascending: false })
    .limit(20);

  let maxNum = 0;
  if (records && records.length > 0) {
    for (const r of records) {
      if (!r.warrantyNumber) continue;
      const match = r.warrantyNumber.match(/(\d+)$/);
      if (match && match[1]) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    }
  }

  const nextNum = maxNum + 1 + offset;
  return `BW-${currentYear}-${nextNum.toString().padStart(4, '0')}`;
}

function parseWarrantyDurationMonths(periodStr: any): number {
  const str = String(periodStr || '').toUpperCase().trim();
  if (str.includes('24') || str.includes('2_YEAR') || str.includes('2 YEAR') || str.includes('2YEAR') || str.includes('2_Y') || str === '2Y' || str === '2 YEARS') return 24;
  if (str.includes('12') || str.includes('1_YEAR') || str.includes('1 YEAR') || str.includes('1YEAR') || str.includes('1_Y') || str === '1Y' || str === '1 YEAR') return 12;
  if (str.includes('3')) return 3;
  return 6;
}

async function syncBatteryWarrantyFromRepair(repairData: any, reqUser: any) {
  try {
    if (!repairData || !repairData.id) return;

    const isWarrantyActive =
      repairData.hasBatteryWarranty === true ||
      repairData.hasBatteryWarranty === 'true';

    if (!isWarrantyActive) {
      // CRITICAL DATA RETENTION: Never delete Battery Warranty Hub records or claims.
      // If warranty is deactivated on the repair, mark its status as CANCELLED or detach,
      // ensuring warranty history and audit records remain permanently accessible.
      await supabaseAdmin
        .from('BatteryWarranty')
        .update({
          status: 'CANCELLED',
          updatedAt: new Date().toISOString()
        })
        .eq('repairId', repairData.id);
      return;
    }

    const { data: existing } = await supabaseAdmin
      .from('BatteryWarranty')
      .select('id, registrationDate')
      .eq('repairId', repairData.id)
      .limit(1);

    const months = parseWarrantyDurationMonths(repairData.batteryWarrantyPeriod);
    const periodLabel = months === 24 ? '2 Years' : (months === 12 ? '1 Year' : `${months} Months`);

    const regDate = existing && existing[0]?.registrationDate
      ? new Date(existing[0].registrationDate)
      : new Date(repairData.createdAt || Date.now());

    const expDate = new Date(regDate);
    if (months === 24) {
      expDate.setFullYear(expDate.getFullYear() + 2);
    } else if (months === 12) {
      expDate.setFullYear(expDate.getFullYear() + 1);
    } else {
      expDate.setMonth(expDate.getMonth() + months);
    }

    if (existing && existing.length > 0) {
      await supabaseAdmin
        .from('BatteryWarranty')
        .update({
          customerName: repairData.customerName,
          customerPhone: repairData.customerPhone,
          customerEmail: repairData.customerEmail || null,
          customerAddress: repairData.customerAddress || null,
          deviceBrand: repairData.deviceBrand,
          deviceModel: repairData.deviceModel,
          imeiNumber: repairData.imeiNumber ? String(repairData.imeiNumber).trim() : null,
          batteryType: repairData.batteryType || 'Original Replacement Battery',
          warrantyPeriod: periodLabel,
          expiryDate: expDate.toISOString(),
          status: 'ACTIVE',
          updatedAt: new Date().toISOString(),
        })
        .eq('id', existing[0].id);

      await broadcastServerChange('BatteryWarranty', 'UPDATE', existing[0].id);
    } else {
      const warrantyId = uuidv4();
      const warrantyNumber = await generateWarrantyNumber();
      await supabaseAdmin.from('BatteryWarranty').insert([
        {
          id: warrantyId,
          warrantyNumber,
          repairId: repairData.id,
          repairNumber: repairData.repairNumber,
          customerId: repairData.customerId || null,
          customerName: repairData.customerName,
          customerPhone: repairData.customerPhone,
          customerEmail: repairData.customerEmail || null,
          customerAddress: repairData.customerAddress || null,
          deviceBrand: repairData.deviceBrand,
          deviceModel: repairData.deviceModel,
          imeiNumber: repairData.imeiNumber ? String(repairData.imeiNumber).trim() : null,
          batteryType: repairData.batteryType || 'Original Replacement Battery',
          warrantyPeriod: periodLabel,
          registrationDate: regDate.toISOString(),
          expiryDate: expDate.toISOString(),
          status: 'ACTIVE',
          claimCount: 0,
          createdById: reqUser?.id || null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);

      await broadcastServerChange('BatteryWarranty', 'CREATE', warrantyId);
    }
  } catch (syncErr) {
    console.error('[SYNC BATTERY WARRANTY EXCEPTION]', syncErr);
  }
}

// ----------------------------------------------------
// 1. GET / — List repairs with filtering and search
// ----------------------------------------------------
router.get('/', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      status,
      technicianId,
      branchId,
      priority,
      brand,
      deviceBrand,
      search,
      receivingMethod,
      isCourierIn,
      isCourierOut,
      startDate,
      endDate,
      preset,
      scope,
      assignedToMeOnly,
      includeCompleted,
      limit,
      page = '1',
      paginate,
    } = req.query;
    const requestedBrand = (brand || deviceBrand) as string | undefined;

    const isPaginatedRequest = String(paginate).toLowerCase() === 'true' || req.query.format === 'paginated' || (req.query.page !== undefined && limit === undefined);
    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(
      Math.max(1, parseInt((limit as string) || (isPaginatedRequest ? '40' : '2000'), 10)),
      5000
    );
    const offset = (pageNum - 1) * limitNum;


    const buildBaseQuery = () => {
      let q = supabaseAdmin
        .from('Repair')
        .select('*, customer:Customer(id, customerId, name, phone, alternativePhone, email, district, municipality, address, landmark), technician:User!Repair_technicianId_fkey(id, name, role, email)', { count: 'exact' });

      if (isBasicTech || isAssignedToMeOnly || (isTechRole && scopeStr === 'active' && !technicianId)) {
        q = q.eq('technicianId', req.user!.id);
        q = q.not('status', 'in', '("CANCELLED","CANNOT_REPAIR")');
        if (scopeStr === 'active' || (!status && !isIncludeCompleted)) {
          q = q.not('status', 'in', '("REPAIRED","READY_FOR_PICKUP","READY","READY_FOR_DELIVERY","DELIVERED","COMPLETED","CANNOT_REPAIR","CANCELLED")');
        }
      } else if (technicianId && technicianId !== 'ALL') {
        if (String(technicianId).toLowerCase() === 'unassigned' || technicianId === 'null') {
          q = q.is('technicianId', null);
        } else {
          q = q.eq('technicianId', String(technicianId));
        }
      }

      if (status && status !== 'ALL') {
        const statusList = expandStatusFilterValues(status as string | string[]);
        if (statusList.length === 1) {
          q = q.eq('status', statusList[0]);
        } else if (statusList.length > 1) {
          q = q.in('status', statusList);
        }
      }

      if (priority && priority !== 'ALL') {
        q = q.eq('priority', String(priority));
      }

      if (requestedBrand && String(requestedBrand).toUpperCase() !== 'ALL') {
        const brandTerms = getBrandSearchIlikeTerms(String(requestedBrand))
          .map((t) => sanitizePostgrestLikeTerm(t, 80))
          .filter(Boolean);
        if (brandTerms.length > 0) {
          q = q.or(brandTerms.map((t) => `deviceBrand.ilike.${t}`).join(','));
        }
      }

      if (branchId && branchId !== 'ALL') {
        q = q.eq('branchId', String(branchId));
      }

      if (receivingMethod && receivingMethod !== 'ALL') {
        q = q.eq('receivingMethod', String(receivingMethod));
      }

      if (isCourierIn !== undefined) {
        q = q.eq('isCourierIn', isCourierIn === 'true');
      }

      if (isCourierOut !== undefined) {
        q = q.eq('isCourierOut', isCourierOut === 'true');
      }

      let effectiveStart = startDate ? String(startDate) : undefined;
      let effectiveEnd = endDate ? String(endDate) : undefined;

      if (preset && preset !== 'ALL') {
        const bounds = getNptIsoBoundsForPreset(preset as DateFilterPreset, effectiveStart, effectiveEnd);
        if (bounds.startIso) effectiveStart = bounds.startIso;
        if (bounds.endIso) effectiveEnd = bounds.endIso;
      } else if (effectiveStart || effectiveEnd) {
        const bounds = getNptIsoBoundsForPreset('CUSTOM', effectiveStart, effectiveEnd);
        if (bounds.startIso) effectiveStart = bounds.startIso;
        if (bounds.endIso) effectiveEnd = bounds.endIso;
      }

      if (effectiveStart) {
        q = q.gte('createdAt', effectiveStart);
      }

      if (effectiveEnd) {
        q = q.lt('createdAt', effectiveEnd);
      }

      if (search) {
        const s = sanitizePostgrestLikeTerm(search, 120);
        if (s) {
          const brandSearchClauses = Array.from(new Set(getBrandSearchIlikeTerms(s)))
            .map((t) => sanitizePostgrestLikeTerm(t, 80))
            .filter(Boolean)
            .map((t) => `deviceBrand.ilike.%${t}%`);
          q = q.or([
            `repairNumber.ilike.%${s}%`,
            `customerName.ilike.%${s}%`,
            `customerPhone.ilike.%${s}%`,
            ...brandSearchClauses,
            `deviceModel.ilike.%${s}%`,
            `imeiNumber.ilike.%${s}%`,
          ].join(','));
        }
      }

      return q;
    };

    const role = normalizeRole(req.user!.role);
    if (!OPS_REPAIR_VIEW_ROLES.includes(role)) {
      return res.status(403).json({ error: 'Access denied: Repair records are restricted to authorized operations personnel.' });
    }

    const scopeStr = String(scope || '').toLowerCase();
    const isAssignedToMeOnly = String(assignedToMeOnly || '').toLowerCase() === 'true';
    const isIncludeCompleted = String(includeCompleted || '').toLowerCase() === 'true';
    const isTechRole = ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT', 'TECH'].includes(role);
    const isBasicTech = RESTRICTED_BASIC_TECH_ROLES.has(role);

    // Fetch in 1000-row batches when limitNum > 1000 to bypass Supabase PostgREST single-page cap
    let repairs: any[] = [];
    let count: number | null = null;
    const CHUNK = 1000;

    let effectivePageNum = pageNum;
    if (limitNum <= CHUNK) {
      const { data, count: c, error } = await buildBaseQuery()
        .order('createdAt', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limitNum - 1);

      if (error) {
        console.error('[REPAIRS GET ERROR]', error);
        return res.status(500).json({ error: 'Failed to retrieve repairs list.' });
      }
      repairs = data || [];
      count = c;

      const cTotal = typeof count === 'number' ? count : repairs.length;
      if (isPaginatedRequest && cTotal > 0 && offset >= cTotal) {
        effectivePageNum = Math.max(1, Math.ceil(cTotal / limitNum));
        const safeOffset = (effectivePageNum - 1) * limitNum;
        const clampedRes = await buildBaseQuery()
          .order('createdAt', { ascending: false })
          .order('id', { ascending: false })
          .range(safeOffset, safeOffset + limitNum - 1);
        if (clampedRes.error) {
          console.error('[REPAIRS GET CLAMPED ERROR]', clampedRes.error);
          return res.status(500).json({ error: 'Failed to retrieve repairs list.' });
        }
        repairs = clampedRes.data || [];
      }
    } else {
      let currentOffset = offset;
      while (repairs.length < limitNum) {
        const take = Math.min(CHUNK, limitNum - repairs.length);
        const { data: batch, count: c, error } = await buildBaseQuery()
          .order('createdAt', { ascending: false })
          .order('id', { ascending: false })
          .range(currentOffset, currentOffset + take - 1);

        if (error) {
          console.error('[REPAIRS GET ERROR]', error);
          return res.status(500).json({ error: 'Failed to retrieve repairs list.' });
        }
        if (count === null && typeof c === 'number') count = c;
        if (!batch || batch.length === 0) break;
        repairs.push(...batch);
        if (batch.length < take) break;
        currentOffset += batch.length;
      }
    }

    const totalCount = typeof count === 'number' ? count : repairs.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / limitNum));

    res.setHeader('X-Total-Count', String(totalCount));
    res.setHeader('X-Page', String(effectivePageNum));
    res.setHeader('X-Limit', String(limitNum));
    res.setHeader('X-Total-Pages', String(totalPages));

    const smsSummaries = getAllRepairSmsSummaries();
    const repairsWithSms = (repairs || []).map((r: any) => {
      const enriched = enrichRepairTimeline(r);
      const baseRecord = {
        ...enriched,
        smsSummary: smsSummaries[r.id] || (r.repairNumber ? smsSummaries[r.repairNumber] : null) || {
          repairId: r.id,
          repairNumber: r.repairNumber,
          status: 'NOT_SENT',
          count: 0,
          totalAttempts: 0,
          lastSentAt: null,
          lastChannel: null,
          lastStaffName: null,
          lastRecordId: null,
        },
      };
      return isBasicTech ? scrubRepairFinancialFields(baseRecord) : baseRecord;
    });

    if (isPaginatedRequest) {
      return res.json({
        data: repairsWithSms,
        repairs: repairsWithSms,
        total: totalCount,
        page: effectivePageNum,
        limit: limitNum,
        totalPages,
      });
    }

    return res.json(repairsWithSms);

  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load repair records.' });
  }
});

// ----------------------------------------------------
// 1.5 GET /stats — Aggregated Repair Statistics by Date Filter (Nepal Timezone)
// ----------------------------------------------------
router.get('/stats', authenticate, authorize(OPS_REPAIR_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { preset = 'ALL', startDate, endDate, technicianId, branchId } = req.query;
    const stats = await computeRepairDashboardStats({
      preset: preset as DateFilterPreset,
      startDate: startDate ? String(startDate) : undefined,
      endDate: endDate ? String(endDate) : undefined,
      technicianId: technicianId ? String(technicianId) : undefined,
      branchId: branchId ? String(branchId) : undefined,
      userRole: req.user?.role,
      userId: req.user?.id
    });
    return res.json(stats);
  } catch (err: any) {
    console.error('[REPAIRS STATS ERROR]', err);
    return res.status(500).json({ error: 'Failed to compute repair statistics.' });
  }
});

// ----------------------------------------------------
// 1.8 GET /technician/completed-work — Authoritative Completed Work for Technician
// ----------------------------------------------------
router.get('/technician/completed-work', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'LEAD_TECHNICIAN', 'TECHNICIAN', 'TECHNICAL_ASSISTANT']), async (req: AuthRequest, res: Response) => {
  try {
    const role = normalizeRole(req.user!.role);
    const {
      preset = 'ALL',
      startDate,
      endDate,
      technicianId,
      search,
      page = '1',
      limit = '20'
    } = req.query as Record<string, string>;

    const targetTechId = (RESTRICTED_BASIC_TECH_ROLES.has(role) || !technicianId) ? req.user!.id : String(technicianId);

    const validPreset: DateFilterPreset = (['ALL', 'TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'CUSTOM'].includes(String(preset).toUpperCase())
      ? String(preset).toUpperCase()
      : 'ALL') as DateFilterPreset;

    const { startIso, endIso } = getNptIsoBoundsForPreset(validPreset, startDate, endDate);

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const COMPLETED_STATUSES = ['REPAIRED', 'READY_FOR_PICKUP', 'READY', 'DELIVERED', 'COMPLETED', 'REPROBLEM_FIXED'];

    let repairQuery = supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, problemDescription, status, priority, partsUsed, remarks, technicianId, assignedAt, assignedByName, createdAt, updatedAt')
      .eq('technicianId', targetTechId)
      .in('status', COMPLETED_STATUSES);

    if (search && search.trim()) {
      const q = sanitizePostgrestLikeTerm(search, 120);
      if (q) {
        repairQuery = repairQuery.or(`repairNumber.ilike.%${q}%,customerName.ilike.%${q}%,deviceModel.ilike.%${q}%,problemDescription.ilike.%${q}%`);
      }
    }

    const { data: repairs, error } = await repairQuery;

    if (error) {
      console.error('[TECHNICIAN COMPLETED WORK QUERY ERROR]', error);
      return res.status(500).json({ error: 'Failed to load completed repairs.' });
    }

    const rawList = Array.isArray(repairs) ? repairs : [];
    const repairIds = rawList.map(r => r.id);

    // Look up exact completion timestamps from RepairLog
    const completionDatesMap: Record<string, string> = {};
    if (repairIds.length > 0) {
      try {
        const { data: logs } = await supabaseAdmin
          .from('RepairLog')
          .select('repairId, status, createdAt')
          .in('repairId', repairIds)
          .in('status', ['REPAIRED', 'READY_FOR_PICKUP', 'REPROBLEM_FIXED'])
          .order('createdAt', { ascending: false })
          .order('id', { ascending: false });

        if (Array.isArray(logs)) {
          for (const l of logs) {
            if (!completionDatesMap[l.repairId]) {
              completionDatesMap[l.repairId] = l.createdAt;
            }
          }
        }
      } catch (logErr) {
        console.warn('[COMPLETED WORK LOG LOOKUP WARN]', logErr);
      }
    }

    const startMs = startIso ? new Date(startIso).getTime() : null;
    const endMs = endIso ? new Date(endIso).getTime() : null;

    const filtered = rawList.filter((repair) => {
      const compDate = completionDatesMap[repair.id] || repair.updatedAt || repair.createdAt;
      if (!compDate) return validPreset === 'ALL';

      if (startMs !== null || endMs !== null) {
        const compMs = new Date(compDate).getTime();
        if (startMs !== null && compMs < startMs) return false;
        if (endMs !== null && compMs >= endMs) return false;
      }
      return true;
    });

    // Sort by completion timestamp descending with deterministic id tie-breaker
    filtered.sort((a, b) => {
      const aTime = new Date(completionDatesMap[a.id] || a.updatedAt || a.createdAt).getTime();
      const bTime = new Date(completionDatesMap[b.id] || b.updatedAt || b.createdAt).getTime();
      return (bTime - aTime) || String(b.id).localeCompare(String(a.id));
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limitNum));
    const safePage = Math.min(pageNum, totalPages);
    const offset = (safePage - 1) * limitNum;
    const paged = filtered.slice(offset, offset + limitNum).map(r => ({
      ...r,
      completedAt: completionDatesMap[r.id] || r.updatedAt || r.createdAt
    }));

    return res.json({
      success: true,
      items: paged,
      total,
      page: safePage,
      limit: limitNum,
      totalPages,
      preset: validPreset
    });
  } catch (err: any) {
    console.error('[GET /technician/completed-work ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve technician completed work.' });
  }
});

export interface RepairsExportParams {
  status?: string | string[];
  search?: string;
  startDate?: string;
  endDate?: string;
  preset?: string;
  technicianId?: string;
  brand?: string;
  deviceBrand?: string;
}

export async function exportRepairsExcelBuffer(params: RepairsExportParams = {}) {
  const { status, search, startDate, endDate, preset, technicianId } = params;

  let effectiveStart = startDate ? String(startDate) : undefined;
  let effectiveEnd = endDate ? String(endDate) : undefined;

  if (preset && preset !== 'ALL') {
    const bounds = getNptIsoBoundsForPreset(preset as DateFilterPreset, effectiveStart, effectiveEnd);
    if (bounds.startIso) effectiveStart = bounds.startIso;
    if (bounds.endIso) effectiveEnd = bounds.endIso;
  } else if (effectiveStart || effectiveEnd) {
    const bounds = getNptIsoBoundsForPreset('CUSTOM', effectiveStart, effectiveEnd);
    if (bounds.startIso) effectiveStart = bounds.startIso;
    if (bounds.endIso) effectiveEnd = bounds.endIso;
  }

  const allRepairs: any[] = [];
  const CHUNK = 1000;
  let offset = 0;

  while (true) {
    let query = supabaseAdmin
      .from('Repair')
      .select('*, technician:User!Repair_technicianId_fkey(name)')
      .order('createdAt', { ascending: false })
      .range(offset, offset + CHUNK - 1);

    if (status && status !== 'ALL') {
      const statusList = expandStatusFilterValues(status);
      if (statusList.length === 1) {
        query = query.eq('status', statusList[0]);
      } else if (statusList.length > 1) {
        query = query.in('status', statusList);
      }
    }

    if (technicianId && technicianId !== 'ALL') {
      if (String(technicianId).toLowerCase() === 'unassigned' || technicianId === 'null') {
        query = query.is('technicianId', null);
      } else {
        query = query.eq('technicianId', String(technicianId));
      }
    }

    const exportBrand = params.brand || params.deviceBrand;
    if (exportBrand && String(exportBrand).toUpperCase() !== 'ALL') {
      const brandTerms = getBrandSearchIlikeTerms(String(exportBrand))
        .map((t) => sanitizePostgrestLikeTerm(t, 80))
        .filter(Boolean);
      if (brandTerms.length > 0) {
        query = query.or(brandTerms.map((t) => `deviceBrand.ilike.${t}`).join(','));
      }
    }

    if (effectiveStart) query = query.gte('createdAt', effectiveStart);
    if (effectiveEnd) query = query.lt('createdAt', effectiveEnd);

    if (search) {
      const s = sanitizePostgrestLikeTerm(search, 120);
      if (s) {
        const brandSearchClauses = Array.from(new Set(getBrandSearchIlikeTerms(s)))
          .map((t) => sanitizePostgrestLikeTerm(t, 80))
          .filter(Boolean)
          .map((t) => `deviceBrand.ilike.%${t}%`);
        query = query.or([
          `repairNumber.ilike.%${s}%`,
          `customerName.ilike.%${s}%`,
          `customerPhone.ilike.%${s}%`,
          ...brandSearchClauses,
          `deviceModel.ilike.%${s}%`,
          `imeiNumber.ilike.%${s}%`,
        ].join(','));
      }
    }

    const { data: batch, error } = await query;
    if (error) {
      throw new Error(error.message || 'Failed to query repairs for export.');
    }
    if (!batch || batch.length === 0) break;
    allRepairs.push(...batch);
    if (batch.length < CHUNK) break;
    offset += batch.length;
  }

  const formatNptDateTime = (iso?: string | null) => {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kathmandu',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(iso)).replace(',', '');
    } catch {
      return '';
    }
  };

  const rows = allRepairs.map((r: any) => ({
    'Repair Number': r.repairNumber,
    'Customer Name': r.customerName,
    'Phone': r.customerPhone,
    'Device Brand': normalizeDeviceBrand(r.deviceBrand) || r.deviceBrand,
    'Device Model': r.deviceModel,
    'IMEI': r.imeiNumber || 'N/A',
    'Problem': r.problemDescription,
    'Status': r.status,
    'Priority': r.priority || 'NORMAL',
    'Estimated Cost (NPR)': Number(r.estimatedCost || 0),
    'Advance Paid (NPR)': Number(r.advancePaid || 0),
    'Total Paid (NPR)': Number(r.totalPaid ?? r.advancePaid ?? 0),
    'Payment Status': r.paymentStatus || 'UNPAID',
    'Technician': r.technician?.name || 'Unassigned',
    'Created (NPT)': formatNptDateTime(r.createdAt),
  }));

  const buffer = await createExcelBuffer('Repairs', rows);
  const dateStamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date());
  return {
    buffer,
    filename: `MTS_Repairs_${dateStamp}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    rowCount: rows.length,
  };
}

// ----------------------------------------------------
// 2. GET /export — Export repairs to Excel (filtered & NPT-calibrated)
// ----------------------------------------------------
router.get('/export', authenticate, authorize(REPAIR_EXPORT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const result = await exportRepairsExcelBuffer({
      status: req.query.status as string | string[] | undefined,
      search: req.query.search as string | undefined,
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
      preset: req.query.preset as string | undefined,
      technicianId: req.query.technicianId as string | undefined,
      brand: req.query.brand as string | undefined,
      deviceBrand: req.query.deviceBrand as string | undefined,
    });
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.send(result.buffer);
  } catch (err: any) {
    console.error('[REPAIRS EXPORT ERROR]', err);
    return res.status(500).json({ error: 'Failed to export repairs.' });
  }
});

// ----------------------------------------------------
// 3. GET /import/template — Excel Template
// ----------------------------------------------------
router.get('/import/template', authenticate, authorize(FRONT_DESK_OPS_ROLES), async (_req: Request, res: Response) => {
  const sampleData = [
    {
      'Customer Name': 'Ram Bahadur',
      'Customer Phone': '9841234567',
      'Customer Email': 'ram@example.com',
      'Customer Address': 'New Road, Kathmandu',
      'Device Brand': DEFAULT_DEVICE_BRAND,
      'Device Model': 'iPhone 13 Pro',
      'IMEI / Serial': '354892019283741',
      'Problem Description': 'Broken OLED screen, touch not working',
      'Estimated Cost': 18500,
      'Advance Paid': 5000,
      'Remarks': 'Urgent repair requested by customer'
    }
  ];
  const buffer = await createExcelBuffer('Import Template', sampleData);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'attachment; filename="MTS_Lab_Repair_Import_Template.xlsx"');
  return res.send(buffer);
});

// ----------------------------------------------------
// 4. POST /import/preview — Excel Upload Preview (Row-Level Validation + Duplicate Check)
// ----------------------------------------------------
router.post('/import/preview', authenticate, authorize(FRONT_DESK_OPS_ROLES), upload.single('file') as any, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No Excel file provided for import preview.' });
    }
    const rows = await parseExcelBuffer(req.file.buffer);
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'The uploaded spreadsheet has no data rows.' });
    }

    // Fetch existing active/recent IMEIs & phone+model signatures to detect duplicates accurately
    const { data: existingRepairs } = await supabaseAdmin
      .from('Repair')
      .select('repairNumber, customerPhone, deviceModel, imeiNumber, status')
      .order('createdAt', { ascending: false })
      .limit(2000);

    const existingImeis = new Set<string>();
    const existingActiveSignatures = new Set<string>();
    (existingRepairs || []).forEach((er: any) => {
      if (er.imeiNumber && String(er.imeiNumber).trim().length >= 6) {
        existingImeis.add(String(er.imeiNumber).trim().toLowerCase());
      }
      const normPhone = String(er.customerPhone || '').replace(/\D/g, '').slice(-10);
      const normModel = String(er.deviceModel || '').trim().toLowerCase();
      const sUpper = String(er.status || '').toUpperCase().trim();
      if (normPhone && normModel && !['DELIVERED', 'COMPLETED', 'CANCELLED', 'CANNOT_REPAIR'].includes(sUpper)) {
        existingActiveSignatures.add(`${normPhone}::${normModel}`);
      }
    });

    const seenInFileImeis = new Set<string>();
    const seenInFileSignatures = new Set<string>();

    const items = rows.map((r: any, idx: number) => {
      const rowNumber = idx + 2; // Excel row 1 is header
      const customerName = String(r['Customer Name'] || r['customerName'] || r['Name'] || '').trim();
      const customerPhoneRaw = String(r['Customer Phone'] || r['customerPhone'] || r['Phone'] || '').trim();
      const customerEmail = String(r['Customer Email'] || r['customerEmail'] || r['Email'] || '').trim();
      const customerAddress = String(r['Customer Address'] || r['customerAddress'] || r['Address'] || '').trim();
      const rawDeviceBrand = String(r['Device Brand'] || r['deviceBrand'] || r['Brand'] || '').trim();
      const deviceBrand = normalizeDeviceBrandOrDefault(rawDeviceBrand, DEFAULT_DEVICE_BRAND);
      const deviceModel = String(r['Device Model'] || r['deviceModel'] || r['Model'] || '').trim();
      const imeiNumber = String(r['IMEI / Serial'] || r['IMEI'] || r['imeiNumber'] || '').trim();
      const problemDescription = String(r['Problem Description'] || r['problemDescription'] || r['Problem'] || '').trim();
      const estNum = Number(r['Estimated Cost'] ?? r['estimatedCost'] ?? 0);
      const advNum = Number(r['Advance Paid'] ?? r['advancePaid'] ?? 0);
      const remarks = String(r['Remarks'] || r['remarks'] || '').trim();
      const requestedStatus = String(r['Status'] || r['status'] || 'RECEIVED').toUpperCase().trim();

      const errors: string[] = [];
      const warnings: string[] = [];

      if (!customerName) errors.push('Customer Name is required.');
      if (!customerPhoneRaw) {
        errors.push('Customer Phone is required.');
      } else {
        const phoneCheck = validateAndNormalizeNepalPhone(customerPhoneRaw);
        if (!phoneCheck.isValid) {
          const digits = customerPhoneRaw.replace(/\D/g, '');
          if (digits.length < 7 || digits.length > 15) {
            errors.push('Phone number must be a valid Nepal phone number (e.g. 9841234567).');
          } else {
            warnings.push('Phone number is non-mobile or international format; saved as provided.');
          }
        }
      }

      if (!deviceModel) errors.push('Device Model is required.');
      if (!problemDescription) warnings.push('Problem Description missing — will default to "General diagnostic & repair".');
      if (isNaN(estNum) || estNum < 0) errors.push('Estimated Cost must be a valid non-negative number.');
      if (isNaN(advNum) || advNum < 0) errors.push('Advance Paid must be a valid non-negative number.');

      let isDuplicate = false;
      const imeiKey = imeiNumber.length >= 6 ? imeiNumber.toLowerCase() : '';
      const normPhone = customerPhoneRaw.replace(/\D/g, '').slice(-10);
      const sigKey = normPhone && deviceModel ? `${normPhone}::${deviceModel.toLowerCase()}` : '';

      if (errors.length === 0) {
        if (imeiKey && (existingImeis.has(imeiKey) || seenInFileImeis.has(imeiKey))) {
          isDuplicate = true;
          warnings.push(`Duplicate IMEI/Serial detected (${imeiNumber}). Skipped to prevent duplicate entry.`);
        } else if (sigKey && (existingActiveSignatures.has(sigKey) || seenInFileSignatures.has(sigKey))) {
          isDuplicate = true;
          warnings.push(`Active duplicate workorder already exists for ${customerPhoneRaw} (${deviceModel}).`);
        }

        if (imeiKey) seenInFileImeis.add(imeiKey);
        if (sigKey) seenInFileSignatures.add(sigKey);
      }

      const status: 'VALID' | 'DUPLICATE' | 'INVALID' =
        errors.length > 0 ? 'INVALID' : isDuplicate ? 'DUPLICATE' : 'VALID';

      return {
        rowNumber,
        status,
        data: {
          customerName,
          customerPhone: customerPhoneRaw,
          customerEmail,
          customerAddress,
          deviceBrand,
          deviceModel,
          imeiNumber,
          problemDescription: problemDescription || 'General diagnostic & repair',
          estimatedCost: isNaN(estNum) || estNum < 0 ? 0 : estNum,
          advancePaid: isNaN(advNum) || advNum < 0 ? 0 : advNum,
          remarks,
          status: requestedStatus || 'RECEIVED',
        },
        errors,
        warnings,
      };
    });

    const validRows = items.filter((i) => i.status === 'VALID').length;
    const duplicateRows = items.filter((i) => i.status === 'DUPLICATE').length;
    const invalidRows = items.filter((i) => i.status === 'INVALID').length;

    return res.json({
      success: true,
      totalRows: items.length,
      validRows,
      duplicateRows,
      invalidRows,
      items,
    });
  } catch (err: any) {
    return res.status(400).json({ error: 'Failed to parse Excel file. Ensure valid .xlsx format.' });
  }
});

// ----------------------------------------------------
// 5. POST /import/confirm — Batch Import Confirm
// ----------------------------------------------------
router.post('/import/confirm', authenticate, authorize(FRONT_DESK_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { items } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No repair items to import.' });
    }

    const ALLOWED_IMPORT_STATUSES = new Set(['PENDING', 'RECEIVED', 'DIAGNOSING', 'IN_PROCESS', 'REPAIRED', 'READY_FOR_PICKUP']);
    const importedRepairs: any[] = [];

    for (let i = 0; i < items.length; i++) {
      const rawItem = items[i];
      const item = rawItem?.data && typeof rawItem.data === 'object' ? rawItem.data : rawItem;
      if (!item?.customerName || !item?.customerPhone || !item?.deviceModel) continue;

      const cleanPhone = String(item.customerPhone).trim();
      const cleanName = String(item.customerName).trim();
      const cleanEmail = item.customerEmail ? String(item.customerEmail).trim() : null;
      const cleanAddress = item.customerAddress ? String(item.customerAddress).trim() : null;

      // Match or create Customer record cleanly
      let customerId: string | null = null;
      try {
        const phoneCheck = validateAndNormalizeNepalPhone(cleanPhone);
        const searchPhone = phoneCheck.isValid ? phoneCheck.normalized : cleanPhone;
        const safeSearchPhone = sanitizePostgrestTerm(searchPhone, 40);
        const safeCleanPhone = sanitizePostgrestTerm(cleanPhone, 40);
        const { data: existingCust } = safeSearchPhone
          ? await supabaseAdmin
              .from('Customer')
              .select('id')
              .or(`phone.eq.${safeSearchPhone},phone.eq.${safeCleanPhone || safeSearchPhone}`)
              .limit(1)
              .maybeSingle()
          : { data: null };

        if (existingCust?.id) {
          customerId = existingCust.id;
        } else {
          const newCustId = uuidv4();
          const { data: createdCust } = await supabaseAdmin
            .from('Customer')
            .insert([{
              id: newCustId,
              name: cleanName,
              phone: searchPhone,
              email: cleanEmail,
              address: cleanAddress,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }])
            .select('id')
            .single();
          if (createdCust?.id) customerId = createdCust.id;
        }
      } catch (custErr) {
        console.warn('[IMPORT CUSTOMER LINK WARN]', custErr);
      }

      const repairNumber = await generateRepairNumber(importedRepairs.length);
      const repairId = uuidv4();
      const est = Math.max(0, Number(item.estimatedCost || 0) || 0);
      const adv = Math.max(0, Number(item.advancePaid || 0) || 0);
      const requestedStatus = String(item.status || 'RECEIVED').toUpperCase().trim();
      const safeStatus = ALLOWED_IMPORT_STATUSES.has(requestedStatus) ? requestedStatus : 'RECEIVED';
      const nowIso = new Date().toISOString();

      const newRepair = {
        id: repairId,
        repairNumber,
        customerId,
        customerName: cleanName,
        customerPhone: cleanPhone,
        customerEmail: cleanEmail,
        customerAddress: cleanAddress,
        deviceBrand: normalizeDeviceBrandOrDefault(item.deviceBrand, DEFAULT_DEVICE_BRAND),
        deviceModel: String(item.deviceModel).trim(),
        imeiNumber: item.imeiNumber ? String(item.imeiNumber).trim() : null,
        problemDescription: item.problemDescription ? String(item.problemDescription).trim() : 'General diagnostic & repair',
        estimatedCost: est,
        advancePaid: adv,
        totalPaid: adv,
        paymentStatus: adv > 0 ? (est > 0 && adv >= est ? 'PAID' : 'PARTIAL') : 'UNPAID',
        status: safeStatus,
        priority: 'NORMAL',
        remarks: item.remarks ? String(item.remarks).trim() : null,
        createdById: req.user!.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const { data: importRpcRows, error: insertErr } = await supabaseAdmin.rpc('create_repair_with_payment', {
        p_repair: newRepair,
        p_payment_id: null,
        p_payment_method: 'CASH',
        p_payment_reference: null,
        p_create_payment_row: false,
      });
      const importRpcRow: any = Array.isArray(importRpcRows) ? importRpcRows[0] : importRpcRows;
      const created = importRpcRow?.repair || null;

      if (!insertErr && created) {
        importedRepairs.push(created);
        try {
          await supabaseAdmin.from('RepairLog').insert([{
            id: uuidv4(),
            repairId: created.id,
            status: safeStatus,
            message: `Repair imported via Excel batch by ${req.user!.name || 'Staff'}`,
            createdAt: nowIso,
          }]);
        } catch (_) {}
      }
    }

    if (importedRepairs.length > 0) {
      await logAuditFromRequest(req, {
        action: 'IMPORT_REPAIRS_EXCEL',
        resource: 'Repair',
        status: 'SUCCESS',
        details: {
          importedCount: importedRepairs.length,
          repairNumbers: importedRepairs.map((r) => r.repairNumber),
        },
      }).catch(() => {});

      await broadcastServerChange('Repair', 'CREATE', importedRepairs[0].id);
    }

    return res.json({
      success: true,
      importedCount: importedRepairs.length,
      count: importedRepairs.length,
      repairs: importedRepairs,
      message: `Successfully imported ${importedRepairs.length} repair record(s).`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process batch repair import.' });
  }
});

// ----------------------------------------------------
// 6. POST /bulk-delete — Bulk Delete Repairs
// ----------------------------------------------------
router.post('/bulk-delete', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No repair IDs specified.' });
    }
    const { error } = await supabaseAdmin.rpc('delete_repairs_locked', {
      p_repair_ids: ids,
    });
    if (error) {
      return res.status(500).json({ error: 'Failed to bulk delete repairs.' });
    }

    // Broadcast realtime event for each deleted record to synchronize all open role dashboards
    await Promise.allSettled(
      ids.map((delId) => broadcastServerChange('Repair', 'DELETE', delId))
    );

    await logAuditFromRequest(req, {
      action: 'BULK_DELETE_REPAIRS',
      resource: 'Repair',
      details: { count: ids.length, ids }
    }).catch(() => {});

    return res.json({ success: true, message: `Successfully deleted ${ids.length} repair records.` });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to bulk delete repairs.' });
  }
});

// ----------------------------------------------------
// 6.5 GET /sms-summaries — All Repairs SMS Summaries & Counts
// ----------------------------------------------------
router.get('/sms-summaries', authenticate, authorize(ALLOWED_SMS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const summaries = getAllRepairSmsSummaries();
    return res.json(summaries);
  } catch (err: any) {
    console.error('[GET SMS SUMMARIES ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve SMS summaries.' });
  }
});

// ----------------------------------------------------
// 7. GET /:id — Get Single Repair Details
// ----------------------------------------------------
router.get('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ error: 'Invalid repair ID.' });
    }

    const role = normalizeRole(req.user!.role);
    if (!OPS_REPAIR_VIEW_ROLES.includes(role)) {
      return res.status(403).json({ error: 'Access denied: Repair ticket access requires authorized operations clearance.' });
    }

    const isBasicTech = RESTRICTED_BASIC_TECH_ROLES.has(role);

    const { data: repair, error } = await supabaseAdmin
      .from('Repair')
      .select('*, customer:Customer(*), technician:User!Repair_technicianId_fkey(id, name, email, role)')
      .eq('id', id)
      .single();

    let resolvedRepair = (!error && repair) ? repair : null;
    if (!resolvedRepair) {
      const { data: byNum } = await supabaseAdmin
        .from('Repair')
        .select('*, customer:Customer(*), technician:User!Repair_technicianId_fkey(id, name, email, role)')
        .eq('repairNumber', id)
        .single();
      if (byNum) resolvedRepair = byNum;
    }

    if (!resolvedRepair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    if (isBasicTech) {
      const st = String(resolvedRepair.status || '').toUpperCase().trim();
      if (st === 'CANCELLED' || st === 'CANNOT_REPAIR') {
        return res.status(404).json({ error: 'Repair ticket not found or has been cancelled.' });
      }
      if (resolvedRepair.technicianId !== req.user!.id) {
        return res.status(403).json({ error: 'Access denied: You can only view repair tickets assigned to you.' });
      }
    }

    const normalized = normalizeRepairRecord({
      ...enrichRepairTimeline(resolvedRepair),
      smsSummary: getRepairSmsSummary(resolvedRepair.id),
    });

    return res.json(isBasicTech ? scrubRepairFinancialFields(normalized) : normalized);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load repair record.' });
  }
});

// ----------------------------------------------------
// 8. GET /:id/notes — Get Notes for a Repair
// ----------------------------------------------------
router.get('/:id/notes', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const role = normalizeRole(req.user!.role);
    if (!OPS_REPAIR_VIEW_ROLES.includes(role)) {
      return res.status(403).json({ error: 'Access denied: Repair notes are restricted to operations personnel.' });
    }

    if (RESTRICTED_BASIC_TECH_ROLES.has(role)) {
      const { data: repairRec } = await supabaseAdmin
        .from('Repair')
        .select('id, technicianId')
        .eq('id', id)
        .maybeSingle();
      if (!repairRec) {
        return res.status(404).json({ error: 'Repair ticket not found.' });
      }
      if (repairRec.technicianId !== req.user!.id) {
        return res.status(403).json({ error: 'Access denied: You can only view notes for repairs assigned to you.' });
      }
    }

    const { data: notes, error } = await supabaseAdmin
      .from('TechnicianNote')
      .select('*')
      .eq('repairId', id)
      .order('createdAt', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'Failed to retrieve notes.' });
    }
    return res.json(notes || []);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load notes.' });
  }
});

// ----------------------------------------------------
// 9. POST / & POST /repair — Single Repair Intake
// ----------------------------------------------------
router.post('/', authenticate, authorize(FRONT_DESK_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  const idemKey = getIntakeIdempotencyKey(req.user!.id, req.body?.clientRequestId);
  try {
    const cached = getCachedIntakeResponse(idemKey);
    if (cached) {
      return res.status(cached.status).json(cached.body);
    }
    if (idemKey) {
      if (intakeInFlightKeys.has(idemKey)) {
        return res.status(409).json({ error: 'This repair intake submission is already being processed.' });
      }
      intakeInFlightKeys.add(idemKey);
    }

    const {
      customerId,
      customerName,
      customerPhone,
      customerAlternativePhone,
      customerEmail,
      customerDistrict,
      customerMunicipality,
      customerAddress,
      customerLandmark,
      customerNotes,
      deviceBrand,
      deviceModel,
      imeiNumber,
      deviceColor,
      deviceCondition,
      conditionNotes,
      problemDescription,
      accessoriesReceived,
      estimatedCost,
      advancePaid,
      paymentMethod,
      technicianId,
      branchId,
      priority = 'NORMAL',
      expectedCompletionDate,
      remarks,
      receivingMethod = 'WALK_IN',
      isCourierIn = false,
      courierCompany,
      courierTrackingNumber,
      courierDate,
      courierReceivedDate,
      senderName,
      senderPhone,
      originDistrict,
      originAddress,
      courierNotes,
      hasBatteryWarranty = false,
      batteryWarrantyPeriod,
      batteryType,
      batteryHealth,
      batterySerial,
    } = req.body;

    const trimmedCustomerName = typeof customerName === 'string' ? customerName.trim() : '';
    const trimmedCustomerPhone = typeof customerPhone === 'string' ? customerPhone.trim() : '';
    const trimmedDeviceModel = typeof deviceModel === 'string' ? deviceModel.trim() : '';

    if (!trimmedCustomerName || !trimmedCustomerPhone || !trimmedDeviceModel) {
      return res.status(400).json({ error: 'Customer name, phone, and device model are required.' });
    }
    if (trimmedDeviceModel.length > 120) {
      return res.status(400).json({ error: 'Device model name must be 120 characters or fewer.' });
    }

    const estCostParsed = estimatedCost === null || estimatedCost === undefined || estimatedCost === '' ? 0 : Number(estimatedCost);
    const advPaidParsed = advancePaid === null || advancePaid === undefined || advancePaid === '' ? 0 : Number(advancePaid);
    if (!Number.isFinite(estCostParsed) || estCostParsed < 0) {
      return res.status(400).json({ error: 'Estimated cost must be a valid non-negative number.' });
    }
    if (!Number.isFinite(advPaidParsed) || advPaidParsed < 0) {
      return res.status(400).json({ error: 'Advance deposit must be a valid non-negative number.' });
    }

    let resolvedCustomerId = customerId;
    if (!resolvedCustomerId) {
      const { data: existingCustomers } = await supabaseAdmin
        .from('Customer')
        .select('id')
        .eq('phone', customerPhone.trim())
        .limit(1);

      if (existingCustomers && existingCustomers.length > 0) {
        resolvedCustomerId = existingCustomers[0].id;
        // Update customer details if provided
        await supabaseAdmin
          .from('Customer')
          .update({
            name: customerName.trim(),
            alternativePhone: customerAlternativePhone ? customerAlternativePhone.trim() : undefined,
            email: customerEmail ? customerEmail.trim() : undefined,
            district: customerDistrict ? customerDistrict.trim() : undefined,
            municipality: customerMunicipality ? customerMunicipality.trim() : undefined,
            address: customerAddress ? customerAddress.trim() : undefined,
            landmark: customerLandmark ? customerLandmark.trim() : undefined,
            notes: customerNotes ? customerNotes.trim() : undefined,
            updatedAt: new Date().toISOString()
          })
          .eq('id', resolvedCustomerId);
      } else {
        const newCusId = uuidv4();
        const { data: createdCus } = await supabaseAdmin
          .from('Customer')
          .insert([
            {
              id: newCusId,
              customerId: `CUS-${Date.now().toString().slice(-5)}`,
              name: customerName.trim(),
              phone: customerPhone.trim(),
              alternativePhone: customerAlternativePhone ? customerAlternativePhone.trim() : null,
              email: customerEmail ? customerEmail.trim() : null,
              district: customerDistrict ? customerDistrict.trim() : null,
              municipality: customerMunicipality ? customerMunicipality.trim() : null,
              address: customerAddress ? customerAddress.trim() : null,
              landmark: customerLandmark ? customerLandmark.trim() : null,
              notes: customerNotes ? customerNotes.trim() : null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ])
          .select('id')
          .single();

        if (createdCus) {
          resolvedCustomerId = createdCus.id;
          await broadcastServerChange('Customer', 'CREATE', newCusId);
        }
      }
    }

    const repairNumber = await generateRepairNumber();
    const repairId = uuidv4();
    const estCostNum = estCostParsed;
    const advPaidNum = advPaidParsed;
    const normalizedPaymentMethod = normalizeIntakePaymentMethod(paymentMethod);
    const paymentStatus = advPaidNum >= estCostNum && estCostNum > 0 ? 'PAID' : (advPaidNum > 0 ? 'PARTIAL' : 'UNPAID');

    const isWarrantyExplicit = hasBatteryWarranty === true || hasBatteryWarranty === 'true';

    const newRepair = {
      id: repairId,
      repairNumber,
      customerId: resolvedCustomerId || null,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail ? customerEmail.trim() : null,
      customerAddress: customerAddress ? customerAddress.trim() : null,
      deviceBrand: normalizeDeviceBrandOrDefault(typeof deviceBrand === 'string' ? deviceBrand : '', DEFAULT_DEVICE_BRAND),
      deviceModel: deviceModel.trim(),
      imeiNumber: imeiNumber ? String(imeiNumber).trim() : null,
      deviceColor: deviceColor || null,
      deviceCondition: deviceCondition || 'FAIR',
      conditionNotes: conditionNotes || null,
      problemDescription: problemDescription || '',
      accessoriesReceived: accessoriesReceived || null,
      estimatedCost: estCostNum,
      advancePaid: advPaidNum,
      totalPaid: advPaidNum,
      paymentStatus,
      status: 'RECEIVED',
      priority,
      technicianId: technicianId || null,
      assignedAt: technicianId ? new Date().toISOString() : null,
      assignedById: technicianId ? req.user!.id : null,
      assignedByName: technicianId ? (req.user!.name || 'Staff') : null,
      branchId: branchId || req.user!.branchId || null,
      expectedCompletionDate: expectedCompletionDate || null,
      remarks: remarks || null,
      receivingMethod,
      isCourierIn: Boolean(isCourierIn),
      courierCompany: courierCompany || null,
      courierTrackingNumber: courierTrackingNumber || null,
      courierDate: courierDate || null,
      courierReceivedDate: courierReceivedDate || null,
      senderName: senderName || null,
      senderPhone: senderPhone || null,
      originDistrict: originDistrict || null,
      originAddress: originAddress || null,
      courierNotes: courierNotes || null,
      hasBatteryWarranty: isWarrantyExplicit,
      batteryWarrantyPeriod: isWarrantyExplicit ? (batteryWarrantyPeriod || '6_MONTHS') : null,
      batteryType: isWarrantyExplicit ? (batteryType || 'Original Replacement Battery') : null,
      batteryHealth: isWarrantyExplicit ? (batteryHealth || null) : null,
      batterySerial: isWarrantyExplicit ? (batterySerial || null) : null,
      createdById: req.user!.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const intakePaymentId = advPaidNum > 0 ? uuidv4() : null;
    const { data: createRpcRows, error } = await supabaseAdmin.rpc('create_repair_with_payment', {
      p_repair: newRepair,
      p_payment_id: intakePaymentId,
      p_payment_method: normalizedPaymentMethod,
      p_payment_reference: 'Intake Advance Deposit',
      p_create_payment_row: true,
    });
    const createRpcRow: any = Array.isArray(createRpcRows) ? createRpcRows[0] : createRpcRows;
    const created = createRpcRow?.repair || null;

    if (error || !created) {
      console.error('[REPAIR CREATE ERROR]', error);
      return res.status(500).json({ error: 'Failed to create repair ticket.' });
    }

    if (createRpcRow?.payment_created && createRpcRow?.payment_id) {
      await broadcastServerChange('Payment', 'CREATE', createRpcRow.payment_id);
    }

    if (isWarrantyExplicit) {
      await syncBatteryWarrantyFromRepair(created, req.user);
    }

    let assignedTechName: string | null = null;
    if (created.technicianId) {
      try {
        const { data: techUser } = await supabaseAdmin.from('User').select('name').eq('id', created.technicianId).single();
        if (techUser?.name) assignedTechName = techUser.name;
      } catch (tErr) {
        console.warn('[TECH LOOKUP WARN]', tErr);
      }
    }

    const logId = uuidv4();
    await supabaseAdmin.from('RepairLog').insert([
      {
        id: logId,
        repairId: created.id,
        status: 'RECEIVED',
        message: assignedTechName
          ? `Repair intake recorded by ${req.user!.name || 'Staff'} (Assigned to: ${assignedTechName}).`
          : `Repair intake recorded by ${req.user!.name || 'Staff'}.`,
        createdAt: new Date().toISOString(),
      },
    ]);
    await broadcastServerChange('RepairLog', 'CREATE', logId);

    await logAuditFromRequest(req, {
      action: 'REPAIR_CREATED',
      resource: 'Repair',
      resourceId: created.id,
      status: 'SUCCESS',
      details: {
        repairNumber: created.repairNumber,
        customerName: created.customerName,
        customerPhone: created.customerPhone,
        deviceBrand: created.deviceBrand,
        deviceModel: created.deviceModel,
        status: created.status,
        priority: created.priority,
        technicianId: created.technicianId,
        technicianName: assignedTechName,
        estimatedCost: created.estimatedCost,
        advancePaid: created.advancePaid,
        paymentMethod: advPaidNum > 0 ? normalizedPaymentMethod : undefined,
      },
      newValue: {
        repairNumber: created.repairNumber,
        status: created.status,
        priority: created.priority,
        technicianId: created.technicianId,
        technicianName: assignedTechName,
        estimatedCost: created.estimatedCost,
        advancePaid: created.advancePaid,
      },
    });

    // Dispatch realtime notification to assigned technician or role
    if (created.technicianId) {
      try {
        const isUrgent = created.priority === 'URGENT';
        const isHigh = created.priority === 'HIGH';
        const priorityEmoji = isUrgent ? '🔴' : isHigh ? '🟠' : '📋';
        await createNotification({
          userId: created.technicianId,
          title: `${priorityEmoji} ${isUrgent ? 'Urgent Repair Assigned' : 'New Repair Assigned'}: #${created.repairNumber}`,
          message: `${formatDeviceName(created.deviceBrand, created.deviceModel).fullName} (${created.customerName || 'Customer'}) assigned by ${req.user!.name}. Problem: ${created.problemDescription || 'Inspection required'}`,
          type: isUrgent ? 'REPAIR_URGENT' : 'REPAIR_ASSIGNED',
          priority: created.priority || 'NORMAL',
          repairId: created.id,
          repairNumber: created.repairNumber,
          senderId: req.user!.id,
          senderName: req.user!.name,
          senderRole: req.user!.role,
        });
      } catch (notifErr) {
        console.warn('[REPAIR INTAKE NOTIF WARN]', notifErr);
      }
    }

    await broadcastServerChange('Repair', 'CREATE', created.id, created);

    const responsePayload = enrichRepairTimeline(created);
    cacheIntakeResponse(idemKey, 201, responsePayload);
    return res.status(201).json(responsePayload);
  } catch (err: any) {
    console.error('[CREATE REPAIR ERROR]', err);
    return res.status(500).json({ error: 'Failed to register repair ticket.' });
  } finally {
    if (idemKey) {
      intakeInFlightKeys.delete(idemKey);
    }
  }
});

// ----------------------------------------------------
// 10. POST /batch & POST /repairs/batch & POST /repair/batch — Multi-device Batch Registration
// ----------------------------------------------------
const handleBatchRepairIntake = async (req: AuthRequest, res: Response) => {
  const createdRepairs: any[] = [];
  const idemKey = getIntakeIdempotencyKey(req.user!.id, req.body?.clientRequestId);
  try {
    const cached = getCachedIntakeResponse(idemKey);
    if (cached) {
      return res.status(cached.status).json(cached.body);
    }
    if (idemKey) {
      if (intakeInFlightKeys.has(idemKey)) {
        return res.status(409).json({ error: 'This batch repair intake submission is already being processed.' });
      }
      intakeInFlightKeys.add(idemKey);
    }

    const rawCustomer = req.body.customer || {};
    const customer = {
      id: rawCustomer.id || req.body.customerId,
      name: (rawCustomer.name || req.body.customerName || '').trim(),
      phone: (rawCustomer.phone || req.body.customerPhone || '').trim(),
      email: (rawCustomer.email || req.body.customerEmail || '').trim() || null,
      district: (rawCustomer.district || req.body.customerDistrict || '').trim() || null,
      municipality: (rawCustomer.municipality || req.body.customerMunicipality || '').trim() || null,
      address: (rawCustomer.address || req.body.customerAddress || '').trim() || null,
      landmark: (rawCustomer.landmark || req.body.customerLandmark || '').trim() || null,
      alternativePhone: (rawCustomer.alternativePhone || req.body.customerAlternativePhone || '').trim() || null,
      notes: (rawCustomer.notes || req.body.customerNotes || '').trim() || null,
    };
    const devices = req.body.devices || [];

    if (!customer.name || !customer.phone) {
      return res.status(400).json({ error: 'Customer name and phone number are required.' });
    }

    if (!Array.isArray(devices) || devices.length === 0) {
      return res.status(400).json({ error: 'At least one device must be included in batch intake.' });
    }

    // Validate that all devices have a valid device model and non-negative financials
    for (let i = 0; i < devices.length; i++) {
      const dev = devices[i];
      const trimmedModel = typeof dev?.deviceModel === 'string' ? dev.deviceModel.trim() : '';
      if (!dev || !trimmedModel) {
        return res.status(400).json({ error: `Device #${i + 1} is missing a valid device model.` });
      }
      if (trimmedModel.length > 120) {
        return res.status(400).json({ error: `Device #${i + 1}: Device model name must be 120 characters or fewer.` });
      }
      const estParsed = dev.estimatedCost === null || dev.estimatedCost === undefined || dev.estimatedCost === '' ? 0 : Number(dev.estimatedCost);
      const advParsed = dev.advancePaid === null || dev.advancePaid === undefined || dev.advancePaid === '' ? 0 : Number(dev.advancePaid);
      if (!Number.isFinite(estParsed) || estParsed < 0) {
        return res.status(400).json({ error: `Device #${i + 1}: Estimated cost must be non-negative.` });
      }
      if (!Number.isFinite(advParsed) || advParsed < 0) {
        return res.status(400).json({ error: `Device #${i + 1}: Advance deposit must be non-negative.` });
      }
    }

    // 1. Resolve or Create Customer
    let resolvedCustomerId = customer.id;
    let resolvedCustomerObj: any = null;

    if (resolvedCustomerId) {
      const { data: existingCus } = await supabaseAdmin
        .from('Customer')
        .select('*')
        .eq('id', resolvedCustomerId)
        .single();

      if (existingCus) {
        resolvedCustomerObj = existingCus;
        // Update customer details if provided
        const { data: updatedCus } = await supabaseAdmin
          .from('Customer')
          .update({
            name: customer.name.trim(),
            phone: customer.phone.trim(),
            alternativePhone: customer.alternativePhone ? customer.alternativePhone.trim() : existingCus.alternativePhone,
            email: customer.email ? customer.email.trim() : existingCus.email,
            district: customer.district ? customer.district.trim() : existingCus.district,
            municipality: customer.municipality ? customer.municipality.trim() : existingCus.municipality,
            address: customer.address ? customer.address.trim() : existingCus.address,
            landmark: customer.landmark ? customer.landmark.trim() : existingCus.landmark,
            notes: customer.notes ? customer.notes.trim() : existingCus.notes,
            updatedAt: new Date().toISOString()
          })
          .eq('id', resolvedCustomerId)
          .select('*')
          .single();
        if (updatedCus) resolvedCustomerObj = updatedCus;
      }
    }

    if (!resolvedCustomerObj) {
      const { data: existingByPhone } = await supabaseAdmin
        .from('Customer')
        .select('*')
        .eq('phone', customer.phone.trim())
        .limit(1);

      if (existingByPhone && existingByPhone.length > 0) {
        resolvedCustomerId = existingByPhone[0].id;
        resolvedCustomerObj = existingByPhone[0];
        // Update customer details if provided
        const { data: updatedCus } = await supabaseAdmin
          .from('Customer')
          .update({
            name: customer.name.trim(),
            alternativePhone: customer.alternativePhone ? customer.alternativePhone.trim() : existingByPhone[0].alternativePhone,
            email: customer.email ? customer.email.trim() : existingByPhone[0].email,
            district: customer.district ? customer.district.trim() : existingByPhone[0].district,
            municipality: customer.municipality ? customer.municipality.trim() : existingByPhone[0].municipality,
            address: customer.address ? customer.address.trim() : existingByPhone[0].address,
            landmark: customer.landmark ? customer.landmark.trim() : existingByPhone[0].landmark,
            notes: customer.notes ? customer.notes.trim() : existingByPhone[0].notes,
            updatedAt: new Date().toISOString()
          })
          .eq('id', resolvedCustomerId)
          .select('*')
          .single();
        if (updatedCus) resolvedCustomerObj = updatedCus;
      } else {
        const newCusId = uuidv4();
        const newCustomerNumber = `CUS-${Date.now().toString().slice(-5)}`;
        const { data: createdCus, error: cusErr } = await supabaseAdmin
          .from('Customer')
          .insert([
            {
              id: newCusId,
              customerId: newCustomerNumber,
              name: customer.name.trim(),
              phone: customer.phone.trim(),
              alternativePhone: customer.alternativePhone ? customer.alternativePhone.trim() : null,
              email: customer.email ? customer.email.trim() : null,
              district: customer.district ? customer.district.trim() : null,
              municipality: customer.municipality ? customer.municipality.trim() : null,
              address: customer.address ? customer.address.trim() : null,
              landmark: customer.landmark ? customer.landmark.trim() : null,
              notes: customer.notes ? customer.notes.trim() : null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ])
          .select('*')
          .single();

        if (cusErr) {
          console.error('[CUSTOMER CREATE BATCH ERROR]', cusErr);
        }
        if (createdCus) {
          resolvedCustomerId = createdCus.id;
          resolvedCustomerObj = createdCus;
          await broadcastServerChange('Customer', 'CREATE', newCusId, createdCus);
        }
      }
    }

    // 2. Iterate through devices and perform atomic creation
    for (let i = 0; i < devices.length; i++) {
      const dev = devices[i];
      const repairNumber = await generateRepairNumber(i);
      const repairId = uuidv4();
      const estCostNum = parseFloat(dev.estimatedCost || 0) || 0;
      const advPaidNum = parseFloat(dev.advancePaid || 0) || 0;
      const normalizedPaymentMethod = normalizeIntakePaymentMethod(dev.paymentMethod);
      const paymentStatus = advPaidNum >= estCostNum && estCostNum > 0 ? 'PAID' : (advPaidNum > 0 ? 'PARTIAL' : 'UNPAID');
      const isWarrantyExplicit = dev.hasBatteryWarranty === true || dev.hasBatteryWarranty === 'true';

      const newRepair = {
        id: repairId,
        repairNumber,
        customerId: resolvedCustomerId || null,
        customerName: customer.name.trim(),
        customerPhone: customer.phone.trim(),
        customerEmail: customer.email ? customer.email.trim() : null,
        customerAddress: customer.address ? customer.address.trim() : null,
        deviceBrand: normalizeDeviceBrandOrDefault(typeof dev.deviceBrand === 'string' ? dev.deviceBrand : '', DEFAULT_DEVICE_BRAND),
        deviceModel: dev.deviceModel.trim(),
        imeiNumber: dev.imeiNumber ? String(dev.imeiNumber).trim() : null,
        deviceColor: dev.deviceColor || null,
        deviceCondition: dev.deviceCondition || 'FAIR',
        conditionNotes: dev.conditionNotes || null,
        problemDescription: dev.problemDescription || '',
        accessoriesReceived: dev.accessoriesReceived || null,
        estimatedCost: estCostNum,
        advancePaid: advPaidNum,
        totalPaid: advPaidNum,
        paymentStatus,
        status: dev.status || 'RECEIVED',
        priority: dev.priority || 'NORMAL',
        technicianId: dev.technicianId || null,
        assignedAt: dev.technicianId ? new Date().toISOString() : null,
        assignedById: dev.technicianId ? req.user!.id : null,
        assignedByName: dev.technicianId ? (req.user!.name || 'Staff') : null,
        branchId: req.user!.branchId || null,
        expectedCompletionDate: dev.expectedCompletionDate || null,
        remarks: dev.remarks || null,
        receivingMethod: dev.receivingMethod || 'WALK_IN',
        isCourierIn: Boolean(dev.isCourierIn),
        courierCompany: dev.courierCompany || null,
        courierTrackingNumber: dev.courierTrackingNumber || null,
        courierDate: dev.courierDate || null,
        courierReceivedDate: dev.courierReceivedDate || null,
        senderName: dev.senderName || null,
        senderPhone: dev.senderPhone || null,
        originDistrict: dev.originDistrict || null,
        originAddress: dev.originAddress || null,
        courierNotes: dev.courierNotes || null,
        hasBatteryWarranty: isWarrantyExplicit,
        batteryWarrantyPeriod: isWarrantyExplicit ? (dev.batteryWarrantyPeriod || '6_MONTHS') : null,
        batteryType: isWarrantyExplicit ? (dev.batteryType || 'Original Replacement Battery') : null,
        batteryHealth: isWarrantyExplicit ? (dev.batteryHealth || null) : null,
        batterySerial: isWarrantyExplicit ? (dev.batterySerial || null) : null,
        createdById: req.user!.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const batchPaymentId = advPaidNum > 0 ? uuidv4() : null;
      const { data: batchRpcRows, error: insertErr } = await supabaseAdmin.rpc('create_repair_with_payment', {
        p_repair: newRepair,
        p_payment_id: batchPaymentId,
        p_payment_method: normalizedPaymentMethod,
        p_payment_reference: 'Intake Advance Deposit',
        p_create_payment_row: true,
      });
      const batchRpcRow: any = Array.isArray(batchRpcRows) ? batchRpcRows[0] : batchRpcRows;
      const created = batchRpcRow?.repair || null;

      if (insertErr || !created) {
        console.error(`[BATCH REPAIR DEVICE ${i + 1} INSERT ERROR]`, insertErr);
        // Rollback any repairs created in this transaction
        if (createdRepairs.length > 0) {
          const insertedIds = createdRepairs.map((r: any) => r.id);
          await supabaseAdmin.rpc('delete_repairs_locked', { p_repair_ids: insertedIds });
        }
        return res.status(500).json({ error: `Failed to create repair ticket for device #${i + 1} (${dev.deviceModel}). Batch rolled back.` });
      }

      if (batchRpcRow?.payment_created && batchRpcRow?.payment_id) {
        await broadcastServerChange('Payment', 'CREATE', batchRpcRow.payment_id);
      }

      if (isWarrantyExplicit) {
        await syncBatteryWarrantyFromRepair(created, req.user);
      }

      let assignedBatchTechName: string | null = null;
      if (created.technicianId) {
        try {
          const { data: techUser } = await supabaseAdmin.from('User').select('name').eq('id', created.technicianId).single();
          if (techUser?.name) assignedBatchTechName = techUser.name;
        } catch (tErr) {
          console.warn('[TECH BATCH LOOKUP WARN]', tErr);
        }
      }

      const logId = uuidv4();
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: created.id,
          status: 'RECEIVED',
          message: assignedBatchTechName
            ? `Multi-device intake recorded by ${req.user!.name || 'Staff'} (Device ${i + 1} of ${devices.length}, Assigned to: ${assignedBatchTechName}).`
            : `Multi-device intake recorded by ${req.user!.name || 'Staff'} (Device ${i + 1} of ${devices.length}).`,
          createdAt: new Date().toISOString(),
        },
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);

      if (created.technicianId) {
        try {
          const isUrgent = created.priority === 'URGENT';
          const isHigh = created.priority === 'HIGH';
          const priorityEmoji = isUrgent ? '🔴' : isHigh ? '🟠' : '📋';
          await createNotification({
            userId: created.technicianId,
            title: `${priorityEmoji} ${isUrgent ? 'Urgent Repair Assigned' : 'New Repair Assigned'}: #${created.repairNumber}`,
            message: `${formatDeviceName(created.deviceBrand, created.deviceModel).fullName} (${created.customerName || 'Customer'}) assigned by ${req.user!.name}. Problem: ${created.problemDescription || 'Inspection required'}`,
            type: isUrgent ? 'REPAIR_URGENT' : 'REPAIR_ASSIGNED',
            priority: created.priority || 'NORMAL',
            repairId: created.id,
            repairNumber: created.repairNumber,
            senderId: req.user!.id,
            senderName: req.user!.name,
            senderRole: req.user!.role,
          });
        } catch (notifErr) {
          console.warn('[BATCH REPAIR NOTIF WARN]', notifErr);
        }
      }

      await broadcastServerChange('Repair', 'CREATE', created.id, created);

      await logAudit({
        userId: req.user!.id,
        action: 'REPAIR_CREATED',
        resource: 'Repair',
        resourceId: created.id,
        details: {
          repairNumber: created.repairNumber,
          customerName: created.customerName,
          deviceModel: created.deviceModel,
          batchIndex: i + 1,
          totalDevices: devices.length,
          advancePaid: created.advancePaid,
          paymentMethod: advPaidNum > 0 ? normalizedPaymentMethod : undefined,
        },
      });

      createdRepairs.push(enrichRepairTimeline(created));
    }

    const responsePayload = {
      success: true,
      totalRegistered: createdRepairs.length,
      count: createdRepairs.length,
      repairs: createdRepairs,
      customer: resolvedCustomerObj || customer
    };
    cacheIntakeResponse(idemKey, 201, responsePayload);
    return res.status(201).json(responsePayload);
  } catch (batchErr: any) {
    console.error('[BATCH REPAIR INTAKE EXCEPTION]', batchErr);
    // Cleanup any partially created repairs
    if (createdRepairs.length > 0) {
      try {
        const insertedIds = createdRepairs.map((r: any) => r.id);
        await supabaseAdmin.rpc('delete_repairs_locked', { p_repair_ids: insertedIds });
      } catch (rollbackErr) {
        console.error('[ROLLBACK EXCEPTION]', rollbackErr);
      }
    }
    console.error('[BATCH REPAIR INTAKE ERROR]', batchErr);
    return res.status(500).json({ error: 'Failed to process batch repair intake.' });
  } finally {
    if (idemKey) {
      intakeInFlightKeys.delete(idemKey);
    }
  }
};

// Register batch endpoint under multiple matching routes for zero-failure resilience
router.post('/batch', authenticate, authorize(FRONT_DESK_OPS_ROLES), handleBatchRepairIntake);
router.post('/repairs/batch', authenticate, authorize(FRONT_DESK_OPS_ROLES), handleBatchRepairIntake);
router.post('/repair/batch', authenticate, authorize(FRONT_DESK_OPS_ROLES), handleBatchRepairIntake);

// ----------------------------------------------------
// 11. PATCH /:id & PUT /:id — Update Repair
// ----------------------------------------------------
const handleRepairUpdate = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const rawBody = req.body || {};

    const role = normalizeRole(req.user!.role);
    if (['USER', 'CUSTOMER', 'INVENTORY_MANAGER', 'ACCOUNTANT'].includes(role)) {
      return res.status(403).json({ error: 'Access denied: Your role does not permit modifying repair tickets.' });
    }

    // Fetch existing repair first to verify permissions and assignments
    const { data: existingRepair, error: preFetchErr } = await supabaseAdmin
      .from('Repair')
      .select('*')
      .eq('id', id)
      .single();

    if (preFetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    // Prevent unauthorized updates to already cancelled repairs
    const existingStatus = String(existingRepair.status || '').toUpperCase().trim();
    if (existingStatus === 'CANCELLED') {
      if (['TECHNICIAN', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT', 'TECH'].includes(role)) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_REPAIR_UPDATE',
          resource: 'Repair',
          resourceId: id,
          status: 'DENIED',
          details: { reason: 'Cancelled repairs cannot be modified by technicians.', attemptedStatus: rawBody.status, existingStatus },
        }).catch(() => {});
        return res.status(403).json({ error: 'Access denied: Cancelled repairs cannot be modified by technicians.' });
      }
      if (rawBody.status && String(rawBody.status).toUpperCase().trim() !== 'CANCELLED') {
        if (!['SUPER_ADMIN', 'ADMIN', 'MANAGER'].includes(role)) {
          logAuditFromRequest(req, {
            action: 'UNAUTHORIZED_REPAIR_UPDATE',
            resource: 'Repair',
            resourceId: id,
            status: 'DENIED',
            details: { reason: 'Only Administrators and Managers can re-open or restore a cancelled repair.', attemptedStatus: rawBody.status, existingStatus },
          }).catch(() => {});
          return res.status(403).json({ error: 'Access denied: Only Administrators and Managers can re-open or restore a cancelled repair.' });
        }
      }
    }

    // Role-based authorization: Technicians & Technical Assistants can ONLY update repairs assigned to them
    if (RESTRICTED_BASIC_TECH_ROLES.has(role)) {
      if (existingRepair.technicianId !== req.user!.id) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_REPAIR_UPDATE',
          resource: 'Repair',
          resourceId: id,
          status: 'DENIED',
          details: { reason: 'Technicians can only modify repairs assigned to them.', assignedTechnicianId: existingRepair.technicianId, attemptTechnicianId: req.user!.id },
        }).catch(() => {});
        return res.status(403).json({ error: 'Access denied: You can only modify repairs assigned to you.' });
      }

      const FORBIDDEN_TECHNICIAN_STATUSES = [
        'DELIVERED',
        'READY_FOR_PICKUP',
        'READY',
        'READY_FOR_DELIVERY',
        'RE_PROBLEM',
        'REPROBLEM',
        'CANCELLED'
      ];
      if (rawBody.status && FORBIDDEN_TECHNICIAN_STATUSES.includes(String(rawBody.status).toUpperCase().trim())) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_REPAIR_UPDATE',
          resource: 'Repair',
          resourceId: id,
          status: 'DENIED',
          details: { reason: `Technicians cannot set status "${rawBody.status}".`, attemptedStatus: rawBody.status },
        }).catch(() => {});
        return res.status(403).json({
          error: `Access denied: Technicians cannot set status "${rawBody.status}". Only Managers, Admins, and Receptionists can mark repairs as Delivered, Ready for Pickup, Re-Problem, or Cancelled.`
        });
      }
    }

    if (rawBody.status && String(rawBody.status).toUpperCase().trim() === 'CANCELLED') {
      if (!['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(role)) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_REPAIR_UPDATE',
          resource: 'Repair',
          resourceId: id,
          status: 'DENIED',
          details: { reason: 'Only Super Admins, Admins, Managers, and Receptionists can cancel repairs.', attemptedStatus: 'CANCELLED' },
        }).catch(() => {});
        return res.status(403).json({
          error: 'Access denied: Only Super Admins, Admins, Managers, and Receptionists can cancel repairs.'
        });
      }
    }

    const updateData: Record<string, any> = {};
    for (const key of Object.keys(rawBody)) {
      if (ALLOWED_REPAIR_COLUMNS.has(key)) {
        updateData[key] = rawBody[key];
      }
    }
    if (updateData.deviceBrand !== undefined) {
      updateData.deviceBrand = normalizeDeviceBrandOrDefault(
        typeof updateData.deviceBrand === 'string' ? updateData.deviceBrand : '',
        DEFAULT_DEVICE_BRAND
      );
    }
    if (updateData.deviceBrand !== undefined) {
      updateData.deviceBrand = normalizeDeviceBrandOrDefault(
        typeof updateData.deviceBrand === 'string' ? updateData.deviceBrand : '',
        DEFAULT_DEVICE_BRAND
      );
    }

    if (RESTRICTED_BASIC_TECH_ROLES.has(role)) {
      delete updateData.estimatedCost;
      delete updateData.advancePaid;
      delete updateData.totalPaid;
      delete updateData.paymentStatus;
      delete updateData.technicianId;
      delete updateData.assignedAt;
      delete updateData.assignedById;
      delete updateData.assignedByName;
    } else if (rawBody.totalPaid !== undefined) {
      // Stop stale PATCH/PUT requests (including old browser tabs) from overwriting totalPaid.
      // Reject attempts that actually change totalPaid so old payment tabs fail loudly instead of
      // pretending a payment was recorded; strip unchanged echoed values (e.g. old EditRepairModal).
      const rawTotalPaid = rawBody.totalPaid;
      const existingTotalPaid = roundFinancial(Math.max(0, Number(existingRepair.totalPaid ?? 0)), 2);
      const parsedTotalPaid =
        rawTotalPaid === null || rawTotalPaid === '' || typeof rawTotalPaid === 'boolean'
          ? NaN
          : Number(rawTotalPaid);
      if (
        rawTotalPaid !== null &&
        rawTotalPaid !== '' &&
        (!Number.isFinite(parsedTotalPaid) || roundFinancial(Math.max(0, parsedTotalPaid), 2) !== existingTotalPaid)
      ) {
        return res.status(409).json({
          error: 'Payment totals cannot be overwritten through repair edits. Please refresh the page and use Record Payment.',
        });
      }
      delete updateData.totalPaid;
    }

    // Always strip totalPaid so PATCH/PUT can never clobber concurrent Payment writes
    delete updateData.totalPaid;

    if (updateData.estimatedCost !== undefined) updateData.estimatedCost = Math.max(0, parseFloat(updateData.estimatedCost) || 0);
    if (updateData.advancePaid !== undefined) updateData.advancePaid = Math.max(0, parseFloat(updateData.advancePaid) || 0);

    // Keep paymentStatus synchronized inside the locked PostgreSQL transaction when costs/advance change without explicit override
    const shouldRecomputePaymentStatus =
      updateData.paymentStatus === undefined &&
      (updateData.estimatedCost !== undefined || updateData.advancePaid !== undefined);

    if (rawBody.hasBatteryWarranty !== undefined) {
      const isWarranty = rawBody.hasBatteryWarranty === true || rawBody.hasBatteryWarranty === 'true';
      updateData.hasBatteryWarranty = isWarranty;
      if (!isWarranty) {
        updateData.batteryWarrantyPeriod = null;
        updateData.batteryType = null;
      }
    }

    updateData.updatedAt = new Date().toISOString();

    const { data: updateRpcRows, error } = await supabaseAdmin.rpc('update_repair_locked', {
      p_repair_id: id,
      p_patch: updateData,
      p_recompute_payment_status: shouldRecomputePaymentStatus,
    });
    const updateRpcRow: any = Array.isArray(updateRpcRows) ? updateRpcRows[0] : updateRpcRows;
    const updated = updateRpcRow?.repair || null;

    if (error) {
      console.error('[REPAIR UPDATE ERROR]', error);
      return res.status(500).json({ error: 'Failed to update repair.' });
    }

    if (!updated) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    if (rawBody.hasBatteryWarranty !== undefined || updated.hasBatteryWarranty !== undefined) {
      await syncBatteryWarrantyFromRepair({ ...updated, ...rawBody, id, repairNumber: updated.repairNumber }, req.user);
    }

    const newStatusStr = rawBody.status ? String(rawBody.status).toUpperCase().trim() : undefined;
    if (newStatusStr && newStatusStr !== existingStatus) {
      const logId = uuidv4();
      try {
        await supabaseAdmin.from('RepairLog').insert([
          {
            id: logId,
            repairId: id,
            status: rawBody.status,
            message: rawBody.remarks || `Status updated to ${rawBody.status} by ${req.user!.name || 'Staff'}`,
            createdAt: new Date().toISOString(),
          },
        ]);
        await broadcastServerChange('RepairLog', 'CREATE', logId);
      } catch (logErr) {
        console.warn('[REPAIR LOG NON FATAL]', logErr);
      }
    }

    // Priority alert dispatch if priority was changed
    const oldPriority = (existingRepair.priority || 'NORMAL').toUpperCase().trim();
    const newPriority = rawBody.priority ? String(rawBody.priority).toUpperCase().trim() : undefined;
    if (newPriority && newPriority !== oldPriority && updated.technicianId) {
      if (['URGENT', 'HIGH', 'MEDIUM'].includes(newPriority)) {
        const priorityEmoji: Record<string, string> = {
          URGENT: '🔴',
          HIGH: '🟠',
          MEDIUM: '🟡'
        };
        const emoji = priorityEmoji[newPriority] || '🔔';
        try {
          await createNotification({
            userId: updated.technicianId,
            title: `${emoji} ${newPriority} Priority Assigned: Job #${updated.repairNumber}`,
            message: `Priority was updated to ${newPriority} by ${req.user!.name || 'Staff'}.`,
            type: newPriority === 'URGENT' ? 'REPAIR_URGENT' : 'REPAIR_ALERT',
            priority: newPriority as any,
            repairId: id,
            repairNumber: updated.repairNumber,
            senderId: req.user!.id,
            senderName: req.user!.name,
            senderRole: req.user!.role
          });
        } catch (pNotifErr) {
          console.warn('[PRIORITY NOTIFICATION NON-FATAL]', pNotifErr);
        }
      }
    }

    // Compute diff of modified fields for granular audit tracking
    const diffPrevious: Record<string, any> = {};
    const diffNext: Record<string, any> = {};
    for (const key of Object.keys(updateData)) {
      if (key === 'updatedAt') continue;
      if (existingRepair[key] !== updated[key]) {
        diffPrevious[key] = existingRepair[key];
        diffNext[key] = updated[key];
      }
    }

    const statusChanged = rawBody.status && String(rawBody.status).trim() !== String(existingRepair.status || '').trim();
    const priorityChanged = newPriority && newPriority !== oldPriority;
    const paymentChanged = (updateData.estimatedCost !== undefined && updateData.estimatedCost !== existingRepair.estimatedCost) ||
                          (updateData.advancePaid !== undefined && updateData.advancePaid !== existingRepair.advancePaid);

    if (statusChanged) {
      if (isRepairedStatusEligible(updated.status)) {
        try {
          const deviceModelFull = formatDeviceName(updated.deviceBrand, updated.deviceModel).fullName;
          prepareOrGetPendingNotification({
            repairId: updated.id,
            repairNumber: updated.repairNumber,
            customerId: updated.customerId,
            customerName: updated.customerName,
            customerPhone: updated.customerPhone,
            deviceModel: deviceModelFull,
            deviceBrand: normalizeDeviceBrand(updated.deviceBrand) || updated.deviceBrand,
            staffId: req.user!.id,
            staffName: req.user!.name || 'Staff',
            staffRole: req.user!.role,
          }).catch((e) => console.warn('[AUTO PREPARE SMS WARN]', e));
        } catch (_) {}
      }

      await logAuditFromRequest(req, {
        action: 'REPAIR_STATUS_CHANGED',
        resource: 'Repair',
        resourceId: id,
        status: 'SUCCESS',
        details: {
          repairNumber: updated.repairNumber,
          customerName: updated.customerName,
          oldStatus: existingRepair.status,
          newStatus: updated.status,
          remarks: rawBody.remarks || null,
        },
        previousValue: { status: existingRepair.status },
        newValue: { status: updated.status },
      });
    }

    if (priorityChanged) {
      await logAuditFromRequest(req, {
        action: 'REPAIR_PRIORITY_CHANGED',
        resource: 'Repair',
        resourceId: id,
        status: 'SUCCESS',
        details: {
          repairNumber: updated.repairNumber,
          oldPriority,
          newPriority,
        },
        previousValue: { priority: oldPriority },
        newValue: { priority: newPriority },
      });
    }

    if (paymentChanged) {
      await logAuditFromRequest(req, {
        action: 'REPAIR_PAYMENT_UPDATED',
        resource: 'Repair',
        resourceId: id,
        status: 'SUCCESS',
        details: {
          repairNumber: updated.repairNumber,
          estimatedCost: updated.estimatedCost,
          advancePaid: updated.advancePaid,
          totalPaid: updated.totalPaid,
        },
        previousValue: {
          estimatedCost: existingRepair.estimatedCost,
          advancePaid: existingRepair.advancePaid,
          totalPaid: existingRepair.totalPaid,
        },
        newValue: {
          estimatedCost: updated.estimatedCost,
          advancePaid: updated.advancePaid,
          totalPaid: updated.totalPaid,
        },
      });
    }

    if (Object.keys(diffNext).length > 0 && !statusChanged && !priorityChanged && !paymentChanged) {
      await logAuditFromRequest(req, {
        action: 'REPAIR_UPDATED',
        resource: 'Repair',
        resourceId: id,
        status: 'SUCCESS',
        details: {
          repairNumber: updated.repairNumber,
          changedFields: Object.keys(diffNext),
        },
        previousValue: diffPrevious,
        newValue: diffNext,
      });
    }

    await broadcastServerChange('Repair', 'UPDATE', id, updated);

    return res.json(RESTRICTED_BASIC_TECH_ROLES.has(role) ? scrubRepairFinancialFields(updated) : updated);
  } catch (err: any) {
    console.error('[REPAIR UPDATE EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to update repair.' });
  }
};

router.patch('/:id', authenticate, handleRepairUpdate);
router.put('/:id', authenticate, handleRepairUpdate);

// ----------------------------------------------------
// 12. PATCH /:id/technician-update — Technician Progress
// ----------------------------------------------------
router.patch('/:id/technician-update', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'LEAD_TECHNICIAN', 'TECHNICIAN', 'TECHNICAL_ASSISTANT']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      status,
      estimatedDeliveryDate,
      expectedCompletionDate,
      sparePartsUsed,
      partsUsed,
      technicianNotes,
      note,
      remarks
    } = req.body;

    const { data: existingRepair, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Repair job not found.' });
    }

    const existingStatus = String(existingRepair.status || '').toUpperCase().trim();
    if (existingStatus === 'CANCELLED' || existingStatus === 'CANNOT_REPAIR') {
      return res.status(400).json({ error: 'This repair is cancelled and cannot be updated.' });
    }

    const role = normalizeRole(req.user!.role);
    if (RESTRICTED_BASIC_TECH_ROLES.has(role)) {
      // 1. Ownership check: Must be assigned to this technician
      if (existingRepair.technicianId !== req.user!.id) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_REPAIR_UPDATE',
          resource: 'Repair',
          resourceId: id,
          status: 'DENIED',
          details: { reason: 'Technicians can only update repairs assigned to them.', assignedTechnicianId: existingRepair.technicianId, attemptTechnicianId: req.user!.id },
        }).catch(() => {});
        return res.status(403).json({ error: 'Access denied: You can only update repairs assigned to you.' });
      }

      // 2. Status restrictions: Delivered, Ready for Pickup, Re-Problem, Cancelled cannot be set by technicians
      const FORBIDDEN_TECHNICIAN_STATUSES = [
        'DELIVERED',
        'READY_FOR_PICKUP',
        'READY',
        'READY_FOR_DELIVERY',
        'RE_PROBLEM',
        'REPROBLEM',
        'CANCELLED'
      ];
      if (status && FORBIDDEN_TECHNICIAN_STATUSES.includes(String(status).toUpperCase().trim())) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_REPAIR_UPDATE',
          resource: 'Repair',
          resourceId: id,
          status: 'DENIED',
          details: { reason: `Technicians cannot set status "${status}".`, attemptedStatus: status },
        }).catch(() => {});
        return res.status(403).json({
          error: `Access denied: Technicians cannot set status "${status}". Only Managers, Admins, and Receptionists can mark repairs as Delivered, Ready for Pickup, Re-Problem, or Cancelled.`
        });
      }
    }

    const updatePayload: any = {
      updatedAt: new Date().toISOString()
    };

    if (status) updatePayload.status = status;
    const resolvedDueDate = expectedCompletionDate || estimatedDeliveryDate;
    if (resolvedDueDate) updatePayload.expectedCompletionDate = resolvedDueDate;
    const resolvedParts = partsUsed !== undefined ? partsUsed : sparePartsUsed;
    if (resolvedParts !== undefined) updatePayload.partsUsed = resolvedParts;
    const resolvedRemarks = technicianNotes !== undefined ? technicianNotes : (note !== undefined ? note : remarks);
    if (resolvedRemarks !== undefined) updatePayload.remarks = resolvedRemarks;

    const { data: updatedRepair, error: updateErr } = await supabaseAdmin
      .from('Repair')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      console.error('[TECHNICIAN UPDATE ERROR]', updateErr);
      return res.status(500).json({ error: 'Failed to update repair progress.' });
    }

    // Insert RepairLog entry for audit history
    if (status && status !== existingRepair.status) {
      const logId = uuidv4();
      try {
        await supabaseAdmin.from('RepairLog').insert([
          {
            id: logId,
            repairId: id,
            status: status,
            message: resolvedRemarks ? `Status updated to ${status}. Note: ${resolvedRemarks}` : `Status updated to ${status} by ${req.user?.name || 'Technician'}`,
            createdAt: new Date().toISOString(),
          },
        ]);
        await broadcastServerChange('RepairLog', 'CREATE', logId);
      } catch (logErr) {
        console.warn('[REPAIR LOG NON FATAL]', logErr);
      }

      if (isRepairedStatusEligible(status)) {
        try {
          const devModel = formatDeviceName(updatedRepair.deviceBrand, updatedRepair.deviceModel).fullName;
          prepareOrGetPendingNotification({
            repairId: updatedRepair.id,
            repairNumber: updatedRepair.repairNumber,
            customerId: updatedRepair.customerId,
            customerName: updatedRepair.customerName,
            customerPhone: updatedRepair.customerPhone,
            deviceModel: devModel,
            deviceBrand: normalizeDeviceBrand(updatedRepair.deviceBrand) || updatedRepair.deviceBrand,
            staffId: req.user!.id,
            staffName: req.user!.name || 'Staff',
            staffRole: req.user!.role,
          }).catch((e) => console.warn('[AUTO PREPARE SMS WARN]', e));
        } catch (_) {}
      }
    }

    // Dispatch notification to repair creator / manager
    try {
      if (existingRepair.createdById && existingRepair.createdById !== req.user?.id) {
        await createNotification({
          userId: existingRepair.createdById,
          title: `Repair Progress: #${updatedRepair.repairNumber || id.slice(0, 8)}`,
          message: `${req.user?.name || 'Technician'} updated repair status to ${status || existingRepair.status}. Note: ${resolvedRemarks || 'No notes added'}`,
          type: 'REPAIR_STATUS',
          priority: 'NORMAL',
          repairId: id,
          repairNumber: updatedRepair.repairNumber,
          senderId: req.user?.id,
          senderName: req.user?.name,
          senderRole: req.user?.role,
        });
      }
    } catch (notifErr) {
      console.warn('[NOTIFICATION DISPATCH WARN - NON FATAL]', notifErr);
    }

    await logAuditFromRequest(req, {
      action: status && status !== existingRepair.status ? 'REPAIR_STATUS_CHANGED' : 'REPAIR_PROGRESS_UPDATED',
      resource: 'Repair',
      resourceId: id,
      status: 'SUCCESS',
      details: {
        repairNumber: updatedRepair.repairNumber,
        oldStatus: existingRepair.status,
        newStatus: updatedRepair.status,
        partsUsed: resolvedParts,
        remarks: resolvedRemarks,
      },
      previousValue: {
        status: existingRepair.status,
        partsUsed: existingRepair.partsUsed,
        remarks: existingRepair.remarks,
      },
      newValue: {
        status: updatedRepair.status,
        partsUsed: updatedRepair.partsUsed,
        remarks: updatedRepair.remarks,
      },
    });

    await broadcastServerChange('Repair', 'UPDATE', id, updatedRepair);

    const safeUpdated = RESTRICTED_BASIC_TECH_ROLES.has(role)
      ? scrubRepairFinancialFields(updatedRepair)
      : updatedRepair;

    return res.json({
      success: true,
      message: 'Repair progress updated successfully.',
      ...safeUpdated,
      repair: safeUpdated
    });
  } catch (err: any) {
    console.error('[TECHNICIAN UPDATE EXCEPTION]', err);
    return res.status(500).json({ error: 'Server error updating repair.' });
  }
});

// ----------------------------------------------------
// 13. POST /:id/alert — Urgent Alert & Priority Escalation
// ----------------------------------------------------
router.post('/:id/alert', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'LEAD_TECHNICIAN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { priority, message } = req.body;

    const VALID_PRIORITIES = ['NORMAL', 'MEDIUM', 'HIGH', 'URGENT'];
    const resolvedPriority = priority ? String(priority).toUpperCase().trim() : 'NORMAL';

    if (!VALID_PRIORITIES.includes(resolvedPriority)) {
      return res.status(400).json({ error: `Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}` });
    }

    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Alert message is required.' });
    }

    const { data: existingRepair, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('*, technician:User!Repair_technicianId_fkey(id, name)')
      .eq('id', id)
      .single();

    if (fetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Repair not found.' });
    }

    if (!existingRepair.technicianId) {
      return res.status(400).json({ error: 'Cannot alert technician — no technician is assigned to this repair.' });
    }

    const { data: updatedRepair, error: updateErr } = await supabaseAdmin
      .from('Repair')
      .update({
        priority: resolvedPriority,
        priorityUpdatedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      console.error('[ALERT PRIORITY DB UPDATE ERROR]', updateErr);
      return res.status(500).json({ error: 'Failed to update repair priority.' });
    }

    const logId = uuidv4();
    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: id,
          status: updatedRepair.status,
          message: `[Priority Alert] ${resolvedPriority} — ${String(message).trim()} (Dispatched by ${req.user!.name || 'Staff'})`,
          createdAt: new Date().toISOString()
        }
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (logErr) {
      console.warn('[REPAIR LOG NON FATAL]', logErr);
    }

    const priorityEmoji: Record<string, string> = {
      URGENT: '🔴',
      HIGH: '🟠',
      MEDIUM: '🟡',
      NORMAL: '⚪'
    };
    const emoji = priorityEmoji[resolvedPriority] || '🔔';
    const notifTitle = `${emoji} ${resolvedPriority} Alert: Job #${updatedRepair.repairNumber}`;
    const notifMessage = String(message).trim() || `Priority alert from ${req.user!.name}`;

    await createNotification({
      userId: updatedRepair.technicianId,
      title: notifTitle,
      message: notifMessage,
      type: resolvedPriority === 'URGENT' ? 'REPAIR_URGENT' : 'REPAIR_ALERT',
      priority: resolvedPriority as any,
      repairId: id,
      repairNumber: updatedRepair.repairNumber,
      senderId: req.user!.id,
      senderName: req.user!.name,
      senderRole: req.user!.role,
    });

    await broadcastServerChange('Repair', 'UPDATE', id, updatedRepair);

    return res.json({
      success: true,
      message: `${resolvedPriority} priority alert dispatched to ${existingRepair.technician?.name || 'assigned technician'}.`,
      repair: updatedRepair
    });
  } catch (err: any) {
    console.error('[ALERT TECHNICIAN EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to dispatch alert.' });
  }
});

// ----------------------------------------------------
// 13b. POST /:id/cancel & PATCH /:id/cancel — Cancel Repair Device/Service
// Accessible to SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
// ----------------------------------------------------
const handleCancelRepair = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { reason, remarks, note } = req.body || {};

    const cancellationReason = (reason || 'Customer cancelled / withdrew repair').trim();
    const extraNote = (remarks || note || '').trim();
    const fullCancellationSummary = extraNote 
      ? `${cancellationReason}: ${extraNote}`
      : cancellationReason;

    // Fetch existing repair
    const { data: existingRepair, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('*, customer:Customer(*), technician:User!Repair_technicianId_fkey(id, name, email, role)')
      .eq('id', id)
      .single();

    if (fetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    const previousStatus = existingRepair.status;
    const updatePayload: Record<string, any> = {
      status: 'CANCELLED',
      updatedAt: new Date().toISOString()
    };

    // Safely append to remarks without destroying existing remarks or problem description
    const timestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' });
    const cancelRemarkLine = `[CANCELLED on ${timestamp} by ${req.user!.name} (${req.user!.role})]: ${fullCancellationSummary}`;
    if (existingRepair.remarks) {
      updatePayload.remarks = `${existingRepair.remarks}\n${cancelRemarkLine}`;
    } else {
      updatePayload.remarks = cancelRemarkLine;
    }

    const { data: updatedRepair, error: updateErr } = await supabaseAdmin
      .from('Repair')
      .update(updatePayload)
      .eq('id', id)
      .select('*, customer:Customer(*), technician:User!Repair_technicianId_fkey(id, name, email, role)')
      .single();

    if (updateErr || !updatedRepair) {
      console.error('[CANCEL REPAIR DB ERROR]', updateErr);
      return res.status(500).json({ error: 'Failed to cancel repair in database.' });
    }

    // Insert audit log in RepairLog
    const logId = uuidv4();
    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: id,
          status: 'CANCELLED',
          message: `Device marked CANCELLED from ${previousStatus}. Reason: ${fullCancellationSummary}`,
          createdAt: new Date().toISOString()
        }
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (logErr) {
      console.warn('[CANCEL REPAIR LOG NON FATAL]', logErr);
    }

    // Audit log
    await logAudit({
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'CANCEL_REPAIR',
      resource: 'Repair',
      resourceId: id,
      previousValue: { status: previousStatus },
      newValue: { status: 'CANCELLED', reason: fullCancellationSummary }
    });

    // Notify assigned technician if any that device was cancelled
    if (existingRepair.technicianId) {
      try {
        await createNotification({
          userId: existingRepair.technicianId,
          title: `🚫 Job #${existingRepair.repairNumber} Cancelled`,
          message: `Repair #${existingRepair.repairNumber} (${formatDeviceName(existingRepair.deviceBrand, existingRepair.deviceModel).fullName}) was cancelled by ${req.user!.name}. Reason: ${fullCancellationSummary}`,
          type: 'REPAIR_ALERT',
          priority: 'NORMAL',
          repairId: id,
          repairNumber: existingRepair.repairNumber,
          senderId: req.user!.id,
          senderName: req.user!.name,
          senderRole: req.user!.role,
        });
      } catch (nErr) {
        console.warn('[CANCEL TECH NOTIF WARN]', nErr);
      }
    }

    // Broadcast realtime update to all connected clients
    await broadcastServerChange('Repair', 'UPDATE', id, updatedRepair);

    return res.json({
      success: true,
      message: `Repair #${existingRepair.repairNumber} successfully marked as Cancelled.`,
      repair: updatedRepair
    });
  } catch (err: any) {
    console.error('[CANCEL REPAIR EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to cancel repair.' });
  }
};

router.post('/:id/cancel', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), handleCancelRepair);
router.patch('/:id/cancel', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), handleCancelRepair);

// Re-open / Restore Cancelled Repair (SUPER_ADMIN, ADMIN, MANAGER)
router.post('/:id/reopen', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { targetStatus = 'PENDING', note = '' } = req.body || {};

    const { data: existingRepair, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('*, customer:Customer(*), technician:User!Repair_technicianId_fkey(id, name, email, role)')
      .eq('id', id)
      .single();

    if (fetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    const timestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' });
    const reopenNote = `[RE-OPENED on ${timestamp} by ${req.user!.name} (${req.user!.role}) to ${targetStatus}]: ${note || 'Restored from Cancelled'}`;
    const newRemarks = existingRepair.remarks ? `${existingRepair.remarks}\n${reopenNote}` : reopenNote;

    const { data: updatedRepair, error: updateErr } = await supabaseAdmin
      .from('Repair')
      .update({
        status: targetStatus,
        remarks: newRemarks,
        updatedAt: new Date().toISOString()
      })
      .eq('id', id)
      .select('*, customer:Customer(*), technician:User!Repair_technicianId_fkey(id, name, email, role)')
      .single();

    if (updateErr || !updatedRepair) {
      return res.status(500).json({ error: 'Failed to re-open repair.' });
    }

    const logId = uuidv4();
    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: id,
          status: targetStatus,
          message: `Ticket re-opened from CANCELLED to ${targetStatus} by ${req.user!.name}`,
          createdAt: new Date().toISOString()
        }
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (lErr) {
      console.warn('[REOPEN LOG NON FATAL]', lErr);
    }

    await broadcastServerChange('Repair', 'UPDATE', id, updatedRepair);

    // Audit log
    await logAudit({
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'REOPEN_REPAIR',
      resource: 'Repair',
      resourceId: id,
      previousValue: { status: 'CANCELLED' },
      newValue: { status: targetStatus, note: reopenNote }
    });

    return res.json({
      success: true,
      message: `Repair #${existingRepair.repairNumber} re-opened to ${targetStatus}.`,
      repair: updatedRepair
    });
  } catch (err: any) {
    console.error('[REOPEN REPAIR EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to re-open repair.' });
  }
});

// ----------------------------------------------------
// 14. POST /:id/assign — Assign Technician
// ----------------------------------------------------
router.post('/:id/assign', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'LEAD_TECHNICIAN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { technicianId } = req.body;

    const normalizedTechId = (technicianId && String(technicianId).trim() !== '' && String(technicianId).toLowerCase() !== 'unassigned' && String(technicianId).toLowerCase() !== 'null')
      ? String(technicianId).trim()
      : null;

    let techName: string | null = null;
    if (normalizedTechId) {
      const { data: tech } = await supabaseAdmin.from('User').select('name').eq('id', normalizedTechId).single();
      techName = tech?.name || null;
    }

    const { data: existingRepair } = await supabaseAdmin
      .from('Repair')
      .select('technicianId, assignedByName, repairNumber')
      .eq('id', id)
      .maybeSingle();

    const { data: updated, error } = await supabaseAdmin
      .from('Repair')
      .update({
        technicianId: normalizedTechId,
        assignedAt: normalizedTechId ? new Date().toISOString() : null,
        assignedById: normalizedTechId ? req.user!.id : null,
        assignedByName: normalizedTechId ? (req.user!.name || 'Staff') : null,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*, customer:Customer(*), technician:User!Repair_technicianId_fkey(id, name, role, email)')
      .single();

    if (error) {
      return res.status(500).json({ error: 'Failed to assign technician.' });
    }

    const logId = uuidv4();
    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: id,
          status: updated.status,
          message: normalizedTechId
            ? `Assigned to technician: ${techName || 'Technician'} by ${req.user!.name || 'Staff'}`
            : `Repair unassigned by ${req.user!.name || 'Staff'}`,
          createdAt: new Date().toISOString(),
        },
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (logErr) {
      console.warn('[REPAIR LOG NON FATAL]', logErr);
    }

    await logAuditFromRequest(req, {
      action: normalizedTechId ? 'REPAIR_ASSIGNED' : 'REPAIR_UNASSIGNED',
      resource: 'Repair',
      resourceId: id,
      status: 'SUCCESS',
      details: {
        repairNumber: updated.repairNumber,
        assignedTechnicianId: normalizedTechId,
        assignedTechnicianName: techName,
        previousTechnicianName: existingRepair?.assignedByName || null,
      },
      previousValue: {
        technicianId: existingRepair?.technicianId || null,
        assignedByName: existingRepair?.assignedByName || null,
      },
      newValue: {
        technicianId: normalizedTechId,
        assignedByName: techName,
      },
    });

    // Dispatch realtime notification to newly assigned technician
    if (normalizedTechId) {
      try {
        const isUrgent = updated.priority === 'URGENT';
        const isHigh = updated.priority === 'HIGH';
        const priorityEmoji = isUrgent ? '🔴' : isHigh ? '🟠' : '📋';
        await createNotification({
          userId: normalizedTechId,
          title: `${priorityEmoji} ${isUrgent ? 'Urgent Repair Assigned' : 'Repair Assigned'}: #${updated.repairNumber}`,
          message: `${formatDeviceName(updated.deviceBrand, updated.deviceModel).fullName} (${updated.customerName || 'Customer'}) assigned to you by ${req.user!.name}. Priority: ${updated.priority || 'NORMAL'}.`,
          type: isUrgent ? 'REPAIR_URGENT' : 'REPAIR_ASSIGNED',
          priority: updated.priority || 'NORMAL',
          repairId: updated.id,
          repairNumber: updated.repairNumber,
          senderId: req.user!.id,
          senderName: req.user!.name,
          senderRole: req.user!.role,
        });
      } catch (notifErr) {
        console.warn('[ASSIGN NOTIF WARN]', notifErr);
      }
    }

    await broadcastServerChange('Repair', 'UPDATE', id, updated);

    return res.json(enrichRepairTimeline(updated));
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to assign technician.' });
  }
});

// ----------------------------------------------------
// 15. POST /:id/notes — Add Technician Note
// ----------------------------------------------------
router.post('/:id/notes', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { note, isInternal = true } = req.body;

    const role = normalizeRole(req.user!.role);
    if (!OPS_REPAIR_VIEW_ROLES.includes(role)) {
      return res.status(403).json({ error: 'Access denied: Adding repair notes is restricted to operations personnel.' });
    }

    if (!note) {
      return res.status(400).json({ error: 'Note text is required.' });
    }

    const { data: repairRec } = await supabaseAdmin
      .from('Repair')
      .select('repairNumber, technicianId, createdById')
      .eq('id', id)
      .maybeSingle();

    if (!repairRec) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    if (RESTRICTED_BASIC_TECH_ROLES.has(role) && repairRec.technicianId !== req.user!.id) {
      return res.status(403).json({ error: 'Access denied: You can only add notes to repairs assigned to you.' });
    }

    const noteId = uuidv4();
    const newNote = {
      id: noteId,
      repairId: id,
      technicianId: req.user!.id,
      authorName: req.user!.name,
      authorRole: req.user!.role,
      note: note.trim(),
      isInternal: Boolean(isInternal),
      createdAt: new Date().toISOString(),
    };

    const { data: created, error } = await supabaseAdmin.from('TechnicianNote').insert([newNote]).select('*').single();

    if (error) {
      return res.status(500).json({ error: 'Failed to save note.' });
    }

    // Notify assigned technician or managers if note is from another user
    try {
      const { data: repairRec } = await supabaseAdmin.from('Repair').select('repairNumber, technicianId, createdById').eq('id', id).single();
      if (repairRec) {
        const targetUser = repairRec.technicianId !== req.user!.id ? repairRec.technicianId : repairRec.createdById;
        if (targetUser && targetUser !== req.user!.id) {
          await createNotification({
            userId: targetUser,
            title: `New Note on Repair #${repairRec.repairNumber}`,
            message: `${req.user!.name} (${req.user!.role}) added a note: "${note.slice(0, 100)}${note.length > 100 ? '...' : ''}"`,
            type: 'REPAIR_NOTE',
            priority: 'NORMAL',
            repairId: id,
            repairNumber: repairRec.repairNumber,
            senderId: req.user!.id,
            senderName: req.user!.name,
            senderRole: req.user!.role,
          });
        }
      }
    } catch (notifErr) {
      console.warn('[REPAIR NOTE NOTIF WARN]', notifErr);
    }

    await broadcastServerChange('TechnicianNote', 'CREATE', noteId, created);

    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to add repair note.' });
  }
});

// ----------------------------------------------------
// 16. POST /:id/courier-dispatch — Courier Dispatch & Outbound Logistics
// ----------------------------------------------------
router.post('/:id/courier-dispatch', authenticate, authorize(FRONT_DESK_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      courierCompany,
      returnCourierCompany,
      trackingNumber,
      returnCourierTrackingNumber,
      returnCourierDispatchDate,
      destinationDistrict,
      destinationAddress,
      receiverName,
      receiverPhone,
      receiverWhatsapp,
      courierOutCharge,
      courierOutPaymentStatus,
      courierOutStatus,
      notes,
      returnCourierNotes,
      status
    } = req.body;

    const company = (returnCourierCompany || courierCompany || '').trim();
    const tracking = (returnCourierTrackingNumber || trackingNumber || '').trim();
    const now = new Date().toISOString();
    const userId = req.user?.id || 'system';
    const userName = req.user?.name || 'Staff';

    const updatePayload: any = {
      isCourierOut: true,
      returnCourierCompany: company || null,
      returnCourierTrackingNumber: tracking || null,
      returnCourierDispatchDate: returnCourierDispatchDate || now.split('T')[0],
      destinationDistrict: destinationDistrict ? String(destinationDistrict).trim() : null,
      destinationAddress: destinationAddress ? String(destinationAddress).trim() : null,
      receiverName: receiverName ? String(receiverName).trim() : null,
      receiverPhone: receiverPhone ? String(receiverPhone).trim() : null,
      receiverWhatsapp: receiverWhatsapp ? String(receiverWhatsapp).trim() : null,
      returnCourierNotes: returnCourierNotes || notes || null,
      isReturnCourierDispatched: true,
      returnCourierDispatchedAt: now,
      returnCourierDispatchedById: userId,
      returnCourierDispatchedByName: userName,
      courierOutStatus: courierOutStatus || 'DISPATCHED',
      courierStatus: 'DISPATCHED',
      courierOutPaymentStatus: courierOutPaymentStatus || 'UNPAID',
      updatedAt: now,
    };

    if (courierOutCharge !== undefined && courierOutCharge !== null && courierOutCharge !== '') {
      updatePayload.courierOutCharge = Number(courierOutCharge);
    }

    if (status) {
      updatePayload.status = status;
    } else {
      updatePayload.status = 'DISPATCHED_VIA_COURIER';
    }

    const { data: updated, error } = await supabaseAdmin
      .from('Repair')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      console.error('[COURIER DISPATCH UPDATE ERROR]', error);
      return res.status(500).json({ error: 'Failed to record courier dispatch.' });
    }

    try {
      const logId = uuidv4();
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: id,
          status: updatePayload.status || updated.status,
          message: `Courier logistics updated: ${company || 'Courier'} (AWB #${tracking || 'N/A'}) by ${userName || 'Staff'}`,
          createdAt: now
        }
      ]);
      broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (logErr) {
      console.warn('[REPAIR LOG NON FATAL]', logErr);
    }

    await broadcastServerChange('Repair', 'UPDATE', id, updated);

    return res.json({ success: true, message: 'Repair courier logistics updated successfully.', repair: updated });
  } catch (err: any) {
    console.error('[COURIER DISPATCH EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to record courier dispatch.' });
  }
});

// ----------------------------------------------------
// 17. POST /:id/re-problem — Mark Re-problem
// ----------------------------------------------------
router.post('/:id/re-problem', authenticate, authorize(FRONT_DESK_OPS_ROLES), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { description } = req.body;

    const { data: updated, error } = await supabaseAdmin
      .from('Repair')
      .update({
        status: 'RE_PROBLEM',
        remarks: `Warranty recurring problem: ${description}`,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      return res.status(500).json({ error: 'Failed to register re-problem status.' });
    }

    await broadcastServerChange('Repair', 'UPDATE', id, updated);

    return res.json({ success: true, message: 'Repair marked as Re-Problem under warranty.', repair: updated });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update re-problem.' });
  }
});

// ----------------------------------------------------
// 18. DELETE /:id — Delete Repair
// ----------------------------------------------------
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { error } = await supabaseAdmin.rpc('delete_repairs_locked', {
      p_repair_ids: [id],
    });

    if (error) {
      return res.status(500).json({ error: 'Failed to delete repair.' });
    }

    await broadcastServerChange('Repair', 'DELETE', id);

    return res.json({ success: true, message: 'Repair deleted successfully.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete repair record.' });
  }
});

// ----------------------------------------------------
// 18.5 POST /:id/payments — Counter Payment Recording (WorkorderDrawer & RepairRecordDetail)
// Narrow check matching roles already allowed to take payments on those screens via PATCH /:id.
// Does NOT grant any access to /api/revenue/* analytics or reports.
// ----------------------------------------------------
router.post('/:id/payments', authenticate, authorize(REPAIR_COUNTER_PAYMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = req.params;
    const role = normalizeRole(currentUser.role);

    if (!isValidUuid(id)) {
      return res.status(400).json({ error: 'Valid repair UUID is required.' });
    }

    // Match existing PATCH /:id rule: technicians (including LEAD_TECHNICIAN) cannot modify CANCELLED repairs
    const { data: existingRepair, error: preFetchErr } = await supabaseAdmin
      .from('Repair')
      .select('id, status, remarks')
      .eq('id', id)
      .single();

    if (preFetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    if (String(existingRepair.status || '').toUpperCase().trim() === 'CANCELLED' && role === 'LEAD_TECHNICIAN') {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_REPAIR_UPDATE',
        resource: 'Repair',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Cancelled repairs cannot be modified by technicians.' },
      }).catch(() => {});
      return res.status(403).json({ error: 'Access denied: Cancelled repairs cannot be modified by technicians.' });
    }

    const { amount, method, reference, notes, type, idempotencyKey: bodyIdempotencyKey } = req.body || {};
    const headerIdempotencyKey =
      typeof req.get === 'function' ? req.get('Idempotency-Key') : (req.headers?.['idempotency-key'] as unknown);
    const rawIdempotencyKey = bodyIdempotencyKey !== undefined ? bodyIdempotencyKey : headerIdempotencyKey;

    const result = await recordRepairPaymentAtomic({
      repairId: id,
      amount,
      method,
      reference,
      notes,
      type,
      rawIdempotencyKey,
      actorUser: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
      },
      financialActor: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
      },
    });

    if (result.status !== 200) {
      return res.status(result.status).json(result.body);
    }

    let latestRepair: any = null;
    if (result.outcome === 'RECORDED' && result.notes && result.storedPayment) {
      const paymentLine = `[Payment ${new Date().toISOString()}]: ${formatNPR(result.storedPayment.amount)} — ${result.notes}`;
      const nextRemarks = `${existingRepair.remarks || ''}\n${paymentLine}`.trim();
      const { data: remarkRows } = await supabaseAdmin.rpc('update_repair_locked', {
        p_repair_id: id,
        p_patch: { remarks: nextRemarks, updatedAt: new Date().toISOString() },
        p_recompute_payment_status: false,
      });
      const remarkRow: any = Array.isArray(remarkRows) ? remarkRows[0] : remarkRows;
      latestRepair = remarkRow?.repair || null;
    }

    if (!latestRepair) {
      const { data: refetched } = await supabaseAdmin
        .from('Repair')
        .select('*')
        .eq('id', id)
        .single();
      latestRepair = refetched || null;
    }

    return res.status(200).json({
      ...result.body,
      repair: latestRepair,
    });
  } catch (err: any) {
    console.error('[COUNTER RECORD PAYMENT ERROR]', err);
    return res.status(500).json({ error: 'Failed to record payment.' });
  }
});

// ----------------------------------------------------
// 18.6 POST /:id/payments/adjustment — Admin-Only Append-Only Payment Adjustment
// Strictly restricted to SUPER_ADMIN and ADMIN. Never edits or deletes prior Payment rows.
// ----------------------------------------------------
router.post('/:id/payments/adjustment', authenticate, authorize(REPAIR_PAYMENT_ADJUSTMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = req.params;
    if (!isValidUuid(id)) {
      return res.status(400).json({ error: 'Valid repair UUID is required.' });
    }

    const { data: existingRepair, error: preFetchErr } = await supabaseAdmin
      .from('Repair')
      .select('id, remarks')
      .eq('id', id)
      .single();

    if (preFetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    const { amount, method, reason, idempotencyKey: bodyIdempotencyKey } = req.body || {};
    const headerIdempotencyKey =
      typeof req.get === 'function' ? req.get('Idempotency-Key') : (req.headers?.['idempotency-key'] as unknown);
    const rawIdempotencyKey = bodyIdempotencyKey !== undefined ? bodyIdempotencyKey : headerIdempotencyKey;

    const result = await recordRepairPaymentAdjustmentAtomic({
      repairId: id,
      amount,
      method,
      reason,
      rawIdempotencyKey,
      actorUser: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
      },
      financialActor: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
      },
    });

    if (result.status !== 200) {
      return res.status(result.status).json(result.body);
    }

    let latestRepair: any = null;
    if (result.outcome === 'RECORDED' && result.notes && result.storedPayment) {
      const adjLine = `[Payment Adjustment ${new Date().toISOString()}]: ${formatNPR(result.storedPayment.amount)} — ${result.notes}`;
      const nextRemarks = `${existingRepair.remarks || ''}\n${adjLine}`.trim();
      const { data: remarkRows } = await supabaseAdmin.rpc('update_repair_locked', {
        p_repair_id: id,
        p_patch: { remarks: nextRemarks, updatedAt: new Date().toISOString() },
        p_recompute_payment_status: false,
      });
      const remarkRow: any = Array.isArray(remarkRows) ? remarkRows[0] : remarkRows;
      latestRepair = remarkRow?.repair || null;
    }

    if (!latestRepair) {
      const { data: refetched } = await supabaseAdmin
        .from('Repair')
        .select('*')
        .eq('id', id)
        .single();
      latestRepair = refetched || null;
    }

    return res.status(200).json({
      ...result.body,
      repair: latestRepair,
    });
  } catch (err: any) {
    console.error('[PAYMENT ADJUSTMENT ERROR]', err);
    return res.status(500).json({ error: 'Failed to record payment adjustment.' });
  }
});

// ----------------------------------------------------
// 19. POST /:id/transfer-request — Technician Transfer Request
// ----------------------------------------------------
router.post('/:id/transfer-request', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'LEAD_TECHNICIAN', 'TECHNICIAN', 'TECHNICAL_ASSISTANT']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { targetTechnicianId, reason } = req.body;

    const result = await createRepairTransferRequest({
      repairId: id,
      senderId: req.user!.id,
      senderName: req.user!.name,
      senderRole: req.user!.role,
      targetTechnicianId,
      reason,
    });

    if (!result.success) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }

    return res.status(201).json({
      success: true,
      message: 'Transfer request submitted successfully.',
      transferRequest: result.data,
    });
  } catch (err: any) {
    console.error('[POST /repairs/:id/transfer-request ERROR]', err);
    return res.status(500).json({ error: 'Failed to submit transfer request.' });
  }
});

// ----------------------------------------------------
// 20. POST /:id/transfer — Manager Direct Transfer / Reassignment
// ----------------------------------------------------
router.post('/:id/transfer', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'LEAD_TECHNICIAN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { targetTechnicianId, reason, priority } = req.body;

    const result = await directTransferRepair({
      repairId: id,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      targetTechnicianId,
      reason: reason || 'Direct management reassignment',
      priority,
    });

    if (!result.success) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }

    return res.json(result.data);
  } catch (err: any) {
    console.error('[POST /repairs/:id/transfer ERROR]', err);
    return res.status(500).json({ error: 'Failed to transfer repair.' });
  }
});

// ====================================================
// GOOGLE MESSAGES FOR WEB: REPAIR COMPLETED SMS
// Roles allowed: SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
// Unauthorized: TECHNICIAN, LEAD_TECHNICIAN, CUSTOMER
// ====================================================

function isRepairedStatusEligible(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return ['REPAIRED', 'READY_FOR_PICKUP', 'READY', 'READY_FOR_DELIVERY', 'REPROBLEM_FIXED', 'WARRANTY_FIXED'].includes(s);
}

// ----------------------------------------------------
// 21. GET /:id/sms-status — Retrieve SMS Readiness & History for Repair
// ----------------------------------------------------
router.get('/:id/sms-status', authenticate, authorize(ALLOWED_SMS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const repairLookupQuery = supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, status');
    const { data: repair, error } = await (isValidUuid(id)
      ? repairLookupQuery.eq('id', id)
      : repairLookupQuery.eq('repairNumber', String(id).trim())
    ).single();

    if (error || !repair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    const eligible = isRepairedStatusEligible(repair.status);
    const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
    const deviceModelFull = formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName;
    const defaultMessage = generateRepairCompletedSmsMessage({
      customerName: repair.customerName,
      deviceModel: deviceModelFull,
      repairNumber: repair.repairNumber,
    });

    const history = getSmsNotificationsForRepair(repair.id);
    const recentCheck = hasRecentSmsNotification(repair.id);

    const googleMessagesUrl = 'https://messages.google.com/web/';
    const smsProtocolUrl = phoneValidation.isValid
      ? `sms:${phoneValidation.international}?body=${encodeURIComponent(defaultMessage)}`
      : null;

    return res.json({
      eligible,
      repairId: repair.id,
      repairNumber: repair.repairNumber,
      customerName: repair.customerName,
      deviceModel: deviceModelFull,
      customerPhoneRaw: repair.customerPhone,
      phoneValidation,
      defaultMessage,
      history,
      smsSummary: getRepairSmsSummary(repair.id),
      hasRecentSent: recentCheck.hasSent,
      lastNotification: recentCheck.lastNotification,
      googleMessagesUrl,
      smsProtocolUrl,
    });
  } catch (err: any) {
    console.error('[GET SMS STATUS ERROR]', err);
    return res.status(500).json({ error: 'Failed to inspect SMS readiness.' });
  }
});

// ----------------------------------------------------
// 22. POST /:id/send-sms — Prepare / Initiate / Record Customer SMS
// ----------------------------------------------------
router.post('/:id/send-sms', authenticate, authorize(ALLOWED_SMS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      smsRecordId,
      customMessage,
      channel = 'GOOGLE_MESSAGES_WEB',
      action = 'INITIATED', // 'INITIATED' | 'SENT'
      notes,
    } = req.body || {};

    const repairLookupQuery = supabaseAdmin
      .from('Repair')
      .select('*');
    const { data: repair, error } = await (isValidUuid(id)
      ? repairLookupQuery.eq('id', id)
      : repairLookupQuery.eq('repairNumber', String(id).trim())
    ).single();

    if (error || !repair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    // Must be in REPAIRED or READY status
    if (!isRepairedStatusEligible(repair.status)) {
      return res.status(400).json({
        error: `Customer completed SMS can only be sent for repairs with status REPAIRED or READY FOR PICKUP. Current status: ${repair.status}`
      });
    }

    // Phone validation
    const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
    if (!phoneValidation.isValid) {
      return res.status(400).json({
        error: phoneValidation.error || 'Invalid customer phone number. Please update the customer information before sending SMS.',
        phoneValidation,
      });
    }

    const deviceModelFull = formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName;

    // Strict business rule: exactly ONE SMS, maximum 160 characters
    if (customMessage && typeof customMessage === 'string' && customMessage.length > 160) {
      return res.status(400).json({
        error: 'Message must not exceed 160 characters. Exactly one SMS (max 160 characters) is permitted per send action.'
      });
    }

    // Use custom message if provided and non-empty, otherwise standard template
    const finalMessage = customMessage && typeof customMessage === 'string' && customMessage.trim()
      ? customMessage.trim()
      : generateRepairCompletedSmsMessage({
          customerName: repair.customerName,
          deviceModel: deviceModelFull,
          repairNumber: repair.repairNumber,
        });

    if (!finalMessage || finalMessage.length > 160) {
      return res.status(400).json({
        error: 'Message must not exceed 160 characters. Exactly one SMS (max 160 characters) is permitted per send action.'
      });
    }

    const isDirectSent = action === 'SENT';
    const nowIso = new Date().toISOString();

    let record: any = null;

    // 1. If smsRecordId provided, update existing initiated record
    if (smsRecordId) {
      record = await updateSmsNotification(smsRecordId, {
        status: isDirectSent ? 'SENT' : 'INITIATED',
        sentAt: isDirectSent ? nowIso : undefined,
        confirmedAt: isDirectSent ? nowIso : undefined,
        notes: notes || undefined,
        messageContent: finalMessage,
      });
    }

    // 2. Prevent accidental double sends within 2.5 seconds on exact same repair ticket
    if (!record) {
      const recentHistory = getSmsNotificationsForRepair(repair.id);
      if (recentHistory.length > 0) {
        const last = recentHistory[0];
        const timeDiff = Date.now() - new Date(last.createdAt).getTime();
        if (timeDiff < 2500 && last.messageContent === finalMessage) {
          // If the previous was initiated and current action is SENT, upgrade it
          if (last.status === 'INITIATED' && isDirectSent) {
            record = await updateSmsNotification(last.id, {
              status: 'SENT',
              sentAt: nowIso,
              confirmedAt: nowIso,
              notes: notes || 'Upgraded initiated SMS to SENT',
            });
          } else {
            // Return existing record smoothly without creating duplicate
            return res.status(200).json({
              success: true,
              message: last.status === 'SENT' ? 'SMS already sent.' : 'SMS workflow already prepared.',
              record: last,
              smsSummary: getRepairSmsSummary(repair.id),
              googleMessagesUrl: 'https://messages.google.com/web/',
              smsProtocolUrl: `sms:${phoneValidation.international}?body=${encodeURIComponent(finalMessage)}`,
            });
          }
        }
      }
    }

    // 3. If still no record, create a new record
    if (!record) {
      record = await recordSmsNotification({
        repairId: repair.id,
        repairNumber: repair.repairNumber,
        customerId: repair.customerId || null,
        customerName: repair.customerName,
        customerPhoneRaw: repair.customerPhone,
        customerPhoneNormalized: phoneValidation.normalized,
        customerPhoneInternational: phoneValidation.international,
        deviceModel: deviceModelFull,
        deviceBrand: normalizeDeviceBrand(repair.deviceBrand) || repair.deviceBrand || null,
        messageType: 'REPAIR_COMPLETED_SMS',
        messageContent: finalMessage,
        status: isDirectSent ? 'SENT' : 'INITIATED',
        channel: channel === 'SMS_PROTOCOL' ? 'SMS_PROTOCOL' : 'GOOGLE_MESSAGES_WEB',
        senderStaffId: req.user!.id,
        senderStaffName: req.user!.name || 'Staff',
        senderStaffRole: req.user!.role,
        notes: notes || null,
        initiatedAt: nowIso,
        sentAt: isDirectSent ? nowIso : null,
        confirmedAt: isDirectSent ? nowIso : null,
      });
    }

    // Record audit in RepairLog
    const logId = uuidv4();
    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: repair.id,
          status: repair.status,
          message: isDirectSent
            ? `Customer SMS confirmed sent to ${phoneValidation.displayFormatted} via ${record.channel === 'GOOGLE_MESSAGES_WEB' ? 'Google Messages for Web' : 'SMS'} by ${req.user!.name || 'Staff'} (${req.user!.role}).`
            : `Customer SMS notification prepared for ${phoneValidation.displayFormatted} via Google Messages for Web by ${req.user!.name || 'Staff'} (${req.user!.role}).`,
          createdAt: nowIso,
        },
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (logErr) {
      console.warn('[REPAIR LOG SMS AUDIT WARN]', logErr);
    }

    await logAudit({
      userId: req.user!.id,
      action: 'SMS_NOTIFICATION_DISPATCHED',
      resource: 'Repair',
      resourceId: repair.id,
      details: {
        repairNumber: repair.repairNumber,
        customerName: repair.customerName,
        phone: phoneValidation.normalized,
        status: record.status,
        channel: record.channel,
      },
    });

    // Notify connected clients that this repair has updated SMS status
    await broadcastServerChange('Repair', 'UPDATE', repair.id);

    const googleMessagesUrl = 'https://messages.google.com/web/';
    const smsProtocolUrl = `sms:${phoneValidation.international}?body=${encodeURIComponent(finalMessage)}`;

    return res.status(201).json({
      success: true,
      message: isDirectSent ? 'SMS sent successfully.' : 'SMS workflow prepared for Google Messages.',
      record,
      smsSummary: getRepairSmsSummary(repair.id),
      googleMessagesUrl,
      smsProtocolUrl,
    });
  } catch (err: any) {
    console.error('[SEND SMS ERROR]', err);
    return res.status(500).json({ error: 'Failed to process SMS notification workflow.' });
  }
});

// ----------------------------------------------------
// 23. POST /:id/confirm-sms — Confirm Manual Send in Google Messages
// ----------------------------------------------------
router.post('/:id/confirm-sms', authenticate, authorize(ALLOWED_SMS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    let { smsRecordId, notes } = req.body || {};

    const repairLookupQuery = supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, customerName, customerPhone');
    const { data: repair } = await (isValidUuid(id)
      ? repairLookupQuery.eq('id', id)
      : repairLookupQuery.eq('repairNumber', String(id).trim())
    ).single();

    if (!repair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    const nowIso = new Date().toISOString();
    let updatedRecord = null;

    if (!smsRecordId) {
      const history = getSmsNotificationsForRepair(repair.id);
      const pending = history.find((h) => h.status === 'INITIATED');
      if (pending) {
        smsRecordId = pending.id;
      }
    }

    if (smsRecordId) {
      updatedRecord = await updateSmsNotification(smsRecordId, {
        status: 'SENT',
        sentAt: nowIso,
        confirmedAt: nowIso,
        notes: notes || undefined,
      });
    } else {
      const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
      updatedRecord = await recordSmsNotification({
        repairId: repair.id,
        repairNumber: repair.repairNumber,
        customerName: repair.customerName,
        customerPhoneRaw: repair.customerPhone,
        customerPhoneNormalized: phoneValidation.normalized || repair.customerPhone,
        customerPhoneInternational: phoneValidation.international || repair.customerPhone,
        deviceModel: 'Device',
        messageType: 'REPAIR_COMPLETED_SMS',
        messageContent: generateRepairCompletedSmsMessage({
          customerName: repair.customerName,
          deviceModel: 'Device',
          repairNumber: repair.repairNumber,
        }),
        status: 'SENT',
        channel: 'GOOGLE_MESSAGES_WEB',
        senderStaffId: req.user!.id,
        senderStaffName: req.user!.name || 'Staff',
        senderStaffRole: req.user!.role,
        notes: notes || 'Confirmed sent in Google Messages',
        initiatedAt: nowIso,
        sentAt: nowIso,
        confirmedAt: nowIso,
      });
    }

    const logId = uuidv4();
    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: repair.id,
          status: 'REPAIRED',
          message: `Customer SMS confirmed sent in Google Messages by ${req.user!.name || 'Staff'} (${req.user!.role}). Customer: ${repair.customerName}.`,
          createdAt: nowIso,
        },
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (_) {}

    await broadcastServerChange('Repair', 'UPDATE', repair.id);

    return res.json({
      success: true,
      message: 'SMS send confirmed successfully.',
      record: updatedRecord,
      smsSummary: getRepairSmsSummary(repair.id),
    });
  } catch (err: any) {
    console.error('[CONFIRM SMS ERROR]', err);
    return res.status(500).json({ error: 'Failed to confirm SMS send.' });
  }
});

// ----------------------------------------------------
// 24. GET /:id/sms-logs — Get SMS Log History
// ----------------------------------------------------
router.get('/:id/sms-logs', authenticate, authorize(ALLOWED_SMS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const logs = getSmsNotificationsForRepair(id);
    return res.json(logs);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve SMS logs.' });
  }
});

export default router;
