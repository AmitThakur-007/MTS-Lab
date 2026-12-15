import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { logAudit } from '../services/auditService';
import { broadcastServerChange } from '../services/realtimeSync';
import {
  validateAndNormalizeNepalPhone,
  generateRepairCompletedSmsMessage,
  generateRepairedDeviceSmsMessage,
  generateReceivedDeviceSmsMessage,
  analyzeSmsEncodingServer,
  recordSmsNotification,
  updateSmsNotification,
  getSmsNotificationsForRepair,
  getAllSmsNotifications,
  getSmsStatistics,
  getRepairSmsSummary,
  prepareOrGetPendingNotification,
  getPendingConfirmations,
  getSmsNotificationsForCustomer,
  getCustomerNotificationSummary,
  ensureSmsStorageSynced,
  SmsNotificationRecord,
  SmsNotificationStatus,
  SmsNotificationChannel,
} from '../services/smsStorage';
import { getNptIsoBoundsForPreset, DateFilterPreset } from '../services/repairStatsService';
import { getBrandSearchIlikeTerms, normalizeDeviceBrand } from '../../../src/lib/deviceBrands';
import { formatDeviceName } from '../../../src/lib/device';
import { isValidUuid, sanitizePostgrestLikeTerm } from '../utils/securityHelpers';

const router = Router();

// Roles with full or send permissions
const SMS_SEND_ROLES = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'];
// Roles with read-only or full access to stats and reports
const SMS_REPORT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'];
// Roles allowed to view history
const SMS_VIEW_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'];

function isRepairedStatusEligible(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return ['REPAIRED', 'READY_FOR_PICKUP', 'READY', 'READY_FOR_DELIVERY'].includes(s);
}

function resolveSmsDateBounds(
  filterPreset?: string,
  startDate?: string,
  endDate?: string
): { startDate?: string; endDate?: string } {
  let computedStartDate = startDate;
  let computedEndDate = endDate;

  if (filterPreset && filterPreset !== 'ALL') {
    const validPresets: DateFilterPreset[] = ['TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'CUSTOM'];
    if (validPresets.includes(filterPreset as DateFilterPreset)) {
      const bounds = getNptIsoBoundsForPreset(filterPreset as DateFilterPreset, startDate, endDate);
      computedStartDate = bounds.startIso || undefined;
      computedEndDate = bounds.endIso || undefined;
    } else if (filterPreset === 'LAST_7_DAYS') {
      const now = new Date();
      computedStartDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      computedEndDate = undefined;
    } else if (filterPreset === 'LAST_30_DAYS') {
      const now = new Date();
      computedStartDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      computedEndDate = undefined;
    }
  } else if (filterPreset === 'ALL') {
    computedStartDate = undefined;
    computedEndDate = undefined;
  }

  return { startDate: computedStartDate, endDate: computedEndDate };
}

function parsePositiveInt(val: string | undefined, fallback: number): number {
  if (!val) return fallback;
  const n = parseInt(val, 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

/**
 * 1. GET /api/sms/stats — High-accuracy backend-calculated SMS & WhatsApp statistics
 * Supports independent server-side pagination (max 20 records/page) for Staff Activity and Daily Volume.
 * Roles: SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
 */
router.get('/stats', authenticate, authorize(SMS_REPORT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    // Crucial: Wait for authoritative Supabase sync before computing stats so first request after login never returns 0!
    await ensureSmsStorageSynced();

    const {
      startDate,
      endDate,
      filterPreset,
      staffPage,
      staffPageSize,
      staffSearch,
      dailyPage,
      dailyPageSize,
      dailyOrder,
    } = req.query as {
      startDate?: string;
      endDate?: string;
      filterPreset?: string;
      staffPage?: string;
      staffPageSize?: string;
      staffSearch?: string;
      dailyPage?: string;
      dailyPageSize?: string;
      dailyOrder?: string;
    };

    const { startDate: computedStartDate, endDate: computedEndDate } = resolveSmsDateBounds(
      filterPreset,
      startDate,
      endDate
    );

    const parsedStaffPage = parsePositiveInt(staffPage, 1);
    const parsedStaffPageSize = Math.min(20, parsePositiveInt(staffPageSize, 20));
    const parsedDailyPage = parsePositiveInt(dailyPage, 1);
    const parsedDailyPageSize = Math.min(20, parsePositiveInt(dailyPageSize, 20));
    const parsedDailyOrder = dailyOrder === 'desc' ? 'desc' : 'asc';

    const stats = getSmsStatistics({
      startDate: computedStartDate,
      endDate: computedEndDate,
      staffPage: parsedStaffPage,
      staffPageSize: parsedStaffPageSize,
      staffSearch: staffSearch?.trim() || undefined,
      dailyPage: parsedDailyPage,
      dailyPageSize: parsedDailyPageSize,
      dailyOrder: parsedDailyOrder,
    });

    return res.json({
      success: true,
      filter: {
        startDate: computedStartDate || null,
        endDate: computedEndDate || null,
        filterPreset: filterPreset || 'ALL',
      },
      ...stats,
    });
  } catch (err: any) {
    console.error('[GET /api/sms/stats ERROR]', err);
    return res.status(500).json({ error: 'Failed to calculate SMS statistics.' });
  }
});

/**
 * 2. GET /api/sms/notifications — Searchable, filterable list of all notification records
 * Supports page-based pagination (max 20/page for reports) as well as legacy offset/limit for SMS Center modals.
 * Roles: SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
 */
router.get('/notifications', authenticate, authorize(SMS_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSmsStorageSynced();

    const {
      search,
      status,
      channel,
      staffId,
      metric,
      filterPreset,
      startDate,
      endDate,
      limit,
      offset,
      page,
      pageSize,
      sortOrder,
      centerMode,
    } = req.query as {
      search?: string;
      status?: string;
      channel?: string;
      staffId?: string;
      metric?: string;
      filterPreset?: string;
      startDate?: string;
      endDate?: string;
      limit?: string;
      offset?: string;
      page?: string;
      pageSize?: string;
      sortOrder?: string;
      centerMode?: string;
    };

    const { startDate: computedStartDate, endDate: computedEndDate } = resolveSmsDateBounds(
      filterPreset,
      startDate,
      endDate
    );

    const maxNotificationPageSize = centerMode === 'true' ? 35 : 20;
    const hasPageParams = page !== undefined || pageSize !== undefined;
    const requestedCenterSize = pageSize ?? limit;
    const result = getAllSmsNotifications({
      search,
      status,
      channel,
      staffId,
      metric,
      startDate: computedStartDate,
      endDate: computedEndDate,
      page: hasPageParams ? parsePositiveInt(page, 1) : undefined,
      pageSize: hasPageParams
        ? Math.min(maxNotificationPageSize, parsePositiveInt(requestedCenterSize, maxNotificationPageSize))
        : undefined,
      maxPageSize: maxNotificationPageSize,
      limit: !hasPageParams && limit ? parsePositiveInt(limit, 50) : undefined,
      offset: !hasPageParams && offset ? Math.max(0, parseInt(offset, 10) || 0) : undefined,
      sortOrder: sortOrder === 'asc' ? 'asc' : 'desc',
    });

    return res.json({
      success: true,
      filter: {
        startDate: computedStartDate || null,
        endDate: computedEndDate || null,
        filterPreset: filterPreset || 'ALL',
        metric: metric || 'ALL',
      },
      ...result,
    });
  } catch (err: any) {
    console.error('[GET /api/sms/notifications ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve SMS notifications.' });
  }
});

/**
 * 2.1 GET /api/sms/notifications/export — Full filtered dataset for CSV export
 * Roles: SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
 */
router.get('/notifications/export', authenticate, authorize(SMS_REPORT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSmsStorageSynced();

    const { search, status, channel, staffId, metric, filterPreset, startDate, endDate } = req.query as {
      search?: string;
      status?: string;
      channel?: string;
      staffId?: string;
      metric?: string;
      filterPreset?: string;
      startDate?: string;
      endDate?: string;
    };

    const { startDate: computedStartDate, endDate: computedEndDate } = resolveSmsDateBounds(
      filterPreset,
      startDate,
      endDate
    );

    const result = getAllSmsNotifications({
      search,
      status,
      channel,
      staffId,
      metric,
      startDate: computedStartDate,
      endDate: computedEndDate,
      limit: 1000,
      offset: 0,
    });

    return res.json({
      success: true,
      items: result.items,
      total: result.total,
    });
  } catch (err: any) {
    console.error('[GET /api/sms/notifications/export ERROR]', err);
    return res.status(500).json({ error: 'Failed to export SMS notifications.' });
  }
});

/**
 * 2.5 GET /api/sms/pending-confirmations — List of all messages opened/prepared awaiting staff verification
 * Roles: SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
 */
router.get('/pending-confirmations', authenticate, authorize(SMS_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSmsStorageSynced();
    const pending = getPendingConfirmations();
    const { page, limit, pageSize: queryPageSize } = req.query as { page?: string; limit?: string; pageSize?: string };
    const hasPagination = page !== undefined || limit !== undefined || queryPageSize !== undefined;

    if (hasPagination) {
      const pageSize = Math.min(35, parsePositiveInt(queryPageSize ?? limit, 35));
      const total = pending.length;
      const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
      const requestedPage = parsePositiveInt(page, 1);
      const safePage = total === 0 ? 1 : Math.min(requestedPage, totalPages);
      const startIndex = (safePage - 1) * pageSize;
      const items = pending.slice(startIndex, startIndex + pageSize);
      return res.json({
        success: true,
        items,
        total,
        totalRecords: total,
        page: safePage,
        limit: pageSize,
        pageSize,
        totalPages,
        pagination: {
          currentPage: safePage,
          pageSize,
          totalRecords: total,
          totalPages,
        },
      });
    }

    return res.json({
      success: true,
      items: pending,
      total: pending.length,
    });
  } catch (err: any) {
    console.error('[GET /api/sms/pending-confirmations ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve pending confirmations.' });
  }
});

/**
 * 2.6 GET /api/sms/customer/:id — Complete notification history and summary for a customer
 * Roles: SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
 */
router.get('/customer/:id', authenticate, authorize(SMS_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSmsStorageSynced();
    const { id } = req.params;
    const { phone } = req.query as { phone?: string };

    const history = getSmsNotificationsForCustomer(id, phone);
    const summary = getCustomerNotificationSummary(id, phone);

    return res.json({
      success: true,
      customerId: id,
      summary,
      history,
      total: history.length,
    });
  } catch (err: any) {
    console.error('[GET /api/sms/customer/:id ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve customer notification records.' });
  }
});

/**
 * 3. GET /api/sms/pending-repairs — Repairs currently completed awaiting customer notification
 * Roles: SUPER_ADMIN, ADMIN, RECEPTIONIST, MANAGER (read-only for manager)
 */
router.get('/pending-repairs', authenticate, authorize(SMS_VIEW_ROLES), async (_req: AuthRequest, res: Response) => {
  try {
    const { data: repairs, error } = await supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, status, priority, createdAt, updatedAt')
      .in('status', ['REPAIRED', 'READY_FOR_PICKUP', 'READY', 'READY_FOR_DELIVERY'])
      .order('updatedAt', { ascending: false })
      .limit(100);

    if (error) {
      console.warn('[FETCH PENDING REPAIRS DB WARN]', error);
    }

    const items = (repairs || []).map((repair) => {
      const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
      const summary = getRepairSmsSummary(repair.id);
      const deviceModelFull = formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName;

      const defaultMsg = generateRepairCompletedSmsMessage({
        customerName: repair.customerName,
        deviceModel: deviceModelFull,
        repairNumber: repair.repairNumber,
      });

      return {
        repairId: repair.id,
        repairNumber: repair.repairNumber,
        customerName: repair.customerName,
        customerPhoneRaw: repair.customerPhone,
        phoneValidation,
        deviceModel: deviceModelFull,
        deviceBrand: repair.deviceBrand || null,
        status: repair.status,
        completedAt: repair.updatedAt,
        defaultMessage: defaultMsg,
        smsSummary: summary,
      };
    });

    return res.json({
      success: true,
      repairs: items,
      count: items.length,
    });
  } catch (err: any) {
    console.error('[GET /api/sms/pending-repairs ERROR]', err);
    return res.status(500).json({ error: 'Failed to load pending repaired devices.' });
  }
});

/**
 * 3.1 GET /api/sms/devices/repaired — Retrieve repaired devices filtered by date (NPT) and search
 * Roles: SUPER_ADMIN, ADMIN, RECEPTIONIST, MANAGER
 */
router.get('/devices/repaired', authenticate, authorize(SMS_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSmsStorageSynced();

    const {
      preset = 'THIS_MONTH',
      startDate,
      endDate,
      search,
      page = '1',
      limit = '35',
      pageSize: queryPageSize,
      refDate: queryRefDate,
      referenceDate,
    } = req.query as {
      preset?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
      page?: string;
      limit?: string;
      pageSize?: string;
      refDate?: string;
      referenceDate?: string;
    };

    const rawPreset = (typeof preset === 'string' && preset.trim()) ? preset.trim().toUpperCase() : 'THIS_MONTH';
    const validPreset: DateFilterPreset = (['ALL', 'TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'CUSTOM'].includes(rawPreset)
      ? rawPreset
      : 'THIS_MONTH') as DateFilterPreset;

    const evaluationRefDate = (queryRefDate || referenceDate)
      ? new Date(String(queryRefDate || referenceDate))
      : new Date();

    const { startIso, endIso } = getNptIsoBoundsForPreset(validPreset, startDate, endDate, evaluationRefDate);

    const pageNum = parsePositiveInt(page, 1);
    const limitNum = Math.min(35, parsePositiveInt(queryPageSize ?? limit, 35));

    const REPAIRED_STATUS_LIST = ['REPAIRED', 'READY_FOR_PICKUP', 'repaired', 'ready_for_pickup', 'Repaired'];
    const BATCH_SIZE = 1000;
    const rawList: any[] = [];
    const trimmedSearch = search ? sanitizePostgrestLikeTerm(search, 120) : '';

    // 1. Query Repair records in deterministic batches whose current status is REPAIRED (devices waiting for customer collection)
    for (let batchOffset = 0; batchOffset < 10000; batchOffset += BATCH_SIZE) {
      let repairQuery = supabaseAdmin
        .from('Repair')
        .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, problemDescription, status, priority, courierReceivedDate, isCourierIn, expectedCompletionDate, createdAt, updatedAt')
        .in('status', REPAIRED_STATUS_LIST)
        .order('updatedAt', { ascending: false })
        .order('id', { ascending: true })
        .range(batchOffset, batchOffset + BATCH_SIZE - 1);

      if (trimmedSearch) {
        const brandClauses = Array.from(new Set(getBrandSearchIlikeTerms(trimmedSearch)))
          .map((t) => sanitizePostgrestLikeTerm(t, 80))
          .filter(Boolean)
          .map((t) => `deviceBrand.ilike.%${t}%`);
        repairQuery = repairQuery.or([
          `repairNumber.ilike.%${trimmedSearch}%`,
          `customerName.ilike.%${trimmedSearch}%`,
          `customerPhone.ilike.%${trimmedSearch}%`,
          ...brandClauses,
          `deviceModel.ilike.%${trimmedSearch}%`,
        ].join(','));
      }

      const { data: batchRows, error } = await repairQuery;
      if (error) {
        console.error('[REPAIRED DEVICES QUERY ERROR]', error);
        return res.status(500).json({ error: error.message || 'Failed to retrieve repaired devices.' });
      }
      if (!Array.isArray(batchRows) || batchRows.length === 0) break;
      rawList.push(...batchRows);
      if (batchRows.length < BATCH_SIZE) break;
    }

    // 2. Lookup authoritative completion timestamps from RepairLog (chunked .in() to prevent URL limits)
    const completionDatesMap: Record<string, string> = {};
    const repairIds = rawList.map(r => r.id);

    for (let i = 0; i < repairIds.length; i += 200) {
      const idChunk = repairIds.slice(i, i + 200);
      try {
        const { data: logs, error: logsError } = await supabaseAdmin
          .from('RepairLog')
          .select('repairId, status, createdAt')
          .in('repairId', idChunk)
          .in('status', REPAIRED_STATUS_LIST)
          .order('createdAt', { ascending: false });

        if (!logsError && Array.isArray(logs)) {
          for (const log of logs) {
            if (!completionDatesMap[log.repairId]) {
              completionDatesMap[log.repairId] = log.createdAt;
            }
          }
        }
      } catch (logErr) {
        console.warn('[REPAIR LOG LOOKUP WARN]', logErr);
      }
    }

    // 3. Filter by NPT bounds on actual completion date using strict half-open interval [startIso, endIso)
    const startMs = startIso ? new Date(startIso).getTime() : null;
    const endMs = endIso ? new Date(endIso).getTime() : null;

    const filtered = rawList.filter((repair) => {
      const compDate = completionDatesMap[repair.id] || repair.updatedAt || repair.createdAt;
      if (!compDate) {
        return validPreset === 'ALL';
      }

      if (startMs !== null || endMs !== null) {
        const compMs = new Date(compDate).getTime();
        if (startMs !== null && compMs < startMs) return false;
        if (endMs !== null && compMs >= endMs) return false; // Strict half-open: < endMs
      }

      return true;
    });

    // 4. Sort by completion date descending with deterministic id tie-breaker
    filtered.sort((a, b) => {
      const aComp = new Date(completionDatesMap[a.id] || a.updatedAt || a.createdAt).getTime();
      const bComp = new Date(completionDatesMap[b.id] || b.updatedAt || b.createdAt).getTime();
      if (bComp !== aComp) return bComp - aComp;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const total = filtered.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limitNum);
    const safePage = total === 0 ? 1 : Math.min(pageNum, totalPages);
    const offset = (safePage - 1) * limitNum;
    const pagedItems = filtered.slice(offset, offset + limitNum);

    // Diagnostic logging without customer PII
    console.log(`[SMS CENTER REPAIRED DEVICES] Preset: ${validPreset}, Start: ${startIso || 'NONE'}, End: ${endIso || 'NONE'}, Status: REPAIRED, ResultCount: ${pagedItems.length}, Total: ${total}`);

    const items = pagedItems.map((repair) => {
      const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
      const summary = getRepairSmsSummary(repair.id);
      const isCourier = Boolean(repair.isCourierIn);
      const receivedDate = (isCourier && repair.courierReceivedDate ? repair.courierReceivedDate : repair.createdAt);
      const completedDate = completionDatesMap[repair.id] || repair.updatedAt;
      const suggestedMessage = generateRepairedDeviceSmsMessage(repair.repairNumber);

      return {
        id: repair.id,
        repairId: repair.id,
        repairNumber: repair.repairNumber,
        customerId: repair.customerId,
        customerName: repair.customerName,
        customerPhoneRaw: repair.customerPhone,
        customerPhone: phoneValidation.normalized || repair.customerPhone,
        phoneValidation,
        deviceBrand: repair.deviceBrand || '',
        deviceModel: repair.deviceModel || 'Device',
        problemDescription: repair.problemDescription || 'Inspection & Repair',
        status: repair.status,
        receivedDate,
        completedDate,
        smsSummary: summary,
        suggestedSms: suggestedMessage,
        suggestedWhatsApp: suggestedMessage,
      };
    });

    return res.json({
      success: true,
      items,
      total,
      totalRecords: total,
      page: safePage,
      limit: limitNum,
      pageSize: limitNum,
      totalPages,
      pagination: {
        currentPage: safePage,
        pageSize: limitNum,
        totalRecords: total,
        totalPages,
      },
      filter: {
        preset: validPreset,
        startIso,
        endIso,
      },
    });
  } catch (err: any) {
    console.error('[GET /api/sms/devices/repaired ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve repaired devices.' });
  }
});

/**
 * 3.2 GET /api/sms/devices/received — Retrieve received devices filtered by date (NPT) and search
 * Roles: SUPER_ADMIN, ADMIN, RECEPTIONIST, MANAGER
 */
router.get('/devices/received', authenticate, authorize(SMS_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSmsStorageSynced();

    const {
      preset = 'THIS_MONTH',
      startDate,
      endDate,
      search,
      page = '1',
      limit = '35',
      pageSize: queryPageSize,
      refDate: queryRefDate,
      referenceDate,
    } = req.query as {
      preset?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
      page?: string;
      limit?: string;
      pageSize?: string;
      refDate?: string;
      referenceDate?: string;
    };

    const rawPreset = (typeof preset === 'string' && preset.trim()) ? preset.trim().toUpperCase() : 'THIS_MONTH';
    const validPreset: DateFilterPreset = (['ALL', 'TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'CUSTOM'].includes(rawPreset)
      ? rawPreset
      : 'THIS_MONTH') as DateFilterPreset;

    const evaluationRefDate = (queryRefDate || referenceDate)
      ? new Date(String(queryRefDate || referenceDate))
      : new Date();

    const { startIso, endIso } = getNptIsoBoundsForPreset(validPreset, startDate, endDate, evaluationRefDate);

    const pageNum = parsePositiveInt(page, 1);
    const limitNum = Math.min(35, parsePositiveInt(queryPageSize ?? limit, 35));

    const BATCH_SIZE = 1000;
    const trimmedSearch = search ? sanitizePostgrestLikeTerm(search, 120) : '';
    const applySearchFilter = (q: any) => {
      if (!trimmedSearch) return q;
      const brandClauses = Array.from(new Set(getBrandSearchIlikeTerms(trimmedSearch)))
        .map((t) => sanitizePostgrestLikeTerm(t, 80))
        .filter(Boolean)
        .map((t) => `deviceBrand.ilike.%${t}%`);
      return q.or([
        `repairNumber.ilike.%${trimmedSearch}%`,
        `customerName.ilike.%${trimmedSearch}%`,
        `customerPhone.ilike.%${trimmedSearch}%`,
        ...brandClauses,
        `deviceModel.ilike.%${trimmedSearch}%`,
      ].join(','));
    };

    const repairsMap = new Map<string, any>();

    if (startIso && endIso) {
      // 1. Database-side query by createdAt in [startIso, endIso)
      for (let batchOffset = 0; batchOffset < 10000; batchOffset += BATCH_SIZE) {
        let standardQuery = supabaseAdmin
          .from('Repair')
          .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, problemDescription, status, priority, courierReceivedDate, isCourierIn, expectedCompletionDate, createdAt, updatedAt')
          .gte('createdAt', startIso)
          .lt('createdAt', endIso)
          .order('createdAt', { ascending: false })
          .order('id', { ascending: true })
          .range(batchOffset, batchOffset + BATCH_SIZE - 1);

        standardQuery = applySearchFilter(standardQuery);

        const { data: regularRepairs, error: regError } = await standardQuery;
        if (regError) {
          console.error('[RECEIVED REGULAR QUERY ERROR]', regError);
          break;
        }
        if (!Array.isArray(regularRepairs) || regularRepairs.length === 0) break;
        for (const r of regularRepairs) {
          repairsMap.set(r.id, r);
        }
        if (regularRepairs.length < BATCH_SIZE) break;
      }

      // 2. Query courier-in repairs where courierReceivedDate is in [startIso, endIso)
      for (let batchOffset = 0; batchOffset < 10000; batchOffset += BATCH_SIZE) {
        let courierQuery = supabaseAdmin
          .from('Repair')
          .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, problemDescription, status, priority, courierReceivedDate, isCourierIn, expectedCompletionDate, createdAt, updatedAt')
          .eq('isCourierIn', true)
          .gte('courierReceivedDate', startIso)
          .lt('courierReceivedDate', endIso)
          .order('courierReceivedDate', { ascending: false })
          .order('id', { ascending: true })
          .range(batchOffset, batchOffset + BATCH_SIZE - 1);

        courierQuery = applySearchFilter(courierQuery);

        const { data: courierRepairs, error: courError } = await courierQuery;
        if (courError) {
          console.warn('[RECEIVED COURIER QUERY WARN]', courError);
          break;
        }
        if (!Array.isArray(courierRepairs) || courierRepairs.length === 0) break;
        for (const r of courierRepairs) {
          repairsMap.set(r.id, r);
        }
        if (courierRepairs.length < BATCH_SIZE) break;
      }
    } else {
      // ALL preset: query all repairs in deterministic batches
      for (let batchOffset = 0; batchOffset < 15000; batchOffset += BATCH_SIZE) {
        let allQuery = supabaseAdmin
          .from('Repair')
          .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, problemDescription, status, priority, courierReceivedDate, isCourierIn, expectedCompletionDate, createdAt, updatedAt')
          .order('createdAt', { ascending: false })
          .order('id', { ascending: true })
          .range(batchOffset, batchOffset + BATCH_SIZE - 1);

        allQuery = applySearchFilter(allQuery);

        const { data: allRepairs, error: allError } = await allQuery;
        if (allError) {
          console.error('[RECEIVED ALL QUERY ERROR]', allError);
          return res.status(500).json({ error: allError.message || 'Failed to retrieve received devices.' });
        }
        if (!Array.isArray(allRepairs) || allRepairs.length === 0) break;
        for (const r of allRepairs) {
          repairsMap.set(r.id, r);
        }
        if (allRepairs.length < BATCH_SIZE) break;
      }
    }

    const rawList = Array.from(repairsMap.values());

    const startMs = startIso ? new Date(startIso).getTime() : null;
    const endMs = endIso ? new Date(endIso).getTime() : null;

    // Filter by NPT bounds on actual device received date (courierReceivedDate if courier, else createdAt)
    // with strict half-open interval: recMs >= startMs && recMs < endMs
    const filtered = rawList.filter((repair) => {
      const isCourier = Boolean(repair.isCourierIn);
      const receivedDate = (isCourier && repair.courierReceivedDate ? repair.courierReceivedDate : repair.createdAt);
      if (!receivedDate) return true;
      if (startMs !== null || endMs !== null) {
        const recMs = new Date(receivedDate).getTime();
        if (startMs !== null && recMs < startMs) return false;
        if (endMs !== null && recMs >= endMs) return false; // Strict half-open: < endMs
      }
      return true;
    });

    filtered.sort((a, b) => {
      const aDate = new Date(a.isCourierIn && a.courierReceivedDate ? a.courierReceivedDate : a.createdAt).getTime();
      const bDate = new Date(b.isCourierIn && b.courierReceivedDate ? b.courierReceivedDate : b.createdAt).getTime();
      if (bDate !== aDate) return bDate - aDate;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const total = filtered.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limitNum);
    const safePage = total === 0 ? 1 : Math.min(pageNum, totalPages);
    const offset = (safePage - 1) * limitNum;
    const pagedItems = filtered.slice(offset, offset + limitNum);

    const items = pagedItems.map((repair) => {
      const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
      const summary = getRepairSmsSummary(repair.id);
      const isCourier = Boolean(repair.isCourierIn);
      const receivedDate = (isCourier && repair.courierReceivedDate ? repair.courierReceivedDate : repair.createdAt);
      const suggestedMessage = generateReceivedDeviceSmsMessage(repair.repairNumber);

      return {
        id: repair.id,
        repairId: repair.id,
        repairNumber: repair.repairNumber,
        customerId: repair.customerId,
        customerName: repair.customerName,
        customerPhoneRaw: repair.customerPhone,
        customerPhone: phoneValidation.normalized || repair.customerPhone,
        phoneValidation,
        deviceBrand: repair.deviceBrand || '',
        deviceModel: repair.deviceModel || 'Device',
        problemDescription: repair.problemDescription || 'Inspection & Repair',
        status: repair.status,
        receivedDate,
        smsSummary: summary,
        suggestedSms: suggestedMessage,
        suggestedWhatsApp: suggestedMessage,
      };
    });

    return res.json({
      success: true,
      items,
      total,
      totalRecords: total,
      page: safePage,
      limit: limitNum,
      pageSize: limitNum,
      totalPages,
      pagination: {
        currentPage: safePage,
        pageSize: limitNum,
        totalRecords: total,
        totalPages,
      },
      filter: {
        preset: validPreset,
        startIso,
        endIso,
      },
    });
  } catch (err: any) {
    console.error('[GET /api/sms/devices/received ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve received devices.' });
  }
});

/**
 * 4. GET /api/sms/repair/:id — SMS status, validation & history for a specific repair
 * Roles: SUPER_ADMIN, ADMIN, MANAGER, RECEPTIONIST
 */
router.get('/repair/:id', authenticate, authorize(SMS_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSmsStorageSynced();
    const { id } = req.params;
    const repairLookup = supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, customerId, customerName, customerPhone, deviceBrand, deviceModel, status, priority, expectedCompletionDate, createdAt, updatedAt');
    const { data: repair, error } = await (isValidUuid(id)
      ? repairLookup.eq('id', id)
      : repairLookup.eq('repairNumber', String(id).trim())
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

    const encodingAnalysis = analyzeSmsEncodingServer(defaultMessage);
    const history = getSmsNotificationsForRepair(repair.id);
    const smsSummary = getRepairSmsSummary(repair.id);

    // Deep link URLs for Windows Phone Link, SMS URI and WhatsApp
    const smsProtocolUrl = phoneValidation.isValid
      ? `sms:${phoneValidation.international}?body=${encodeURIComponent(defaultMessage)}`
      : null;

    const whatsappUrl = phoneValidation.isValid
      ? `https://wa.me/${phoneValidation.whatsappPhone}?text=${encodeURIComponent(defaultMessage)}`
      : null;

    return res.json({
      success: true,
      eligible,
      repairId: repair.id,
      repairNumber: repair.repairNumber,
      customerName: repair.customerName,
      deviceModel: deviceModelFull,
      customerPhoneRaw: repair.customerPhone,
      phoneValidation,
      defaultMessage,
      encodingAnalysis,
      history,
      smsSummary,
      smsProtocolUrl,
      whatsappUrl,
    });
  } catch (err: any) {
    console.error('[GET /api/sms/repair/:id ERROR]', err);
    return res.status(500).json({ error: 'Failed to inspect repair notification status.' });
  }
});

/**
 * 5. POST /api/sms/prepare — Prepare draft notification for a repaired device
 * STRICT RBAC: SUPER_ADMIN, ADMIN, RECEPTIONIST. MANAGER is strictly blocked!
 */
router.post('/prepare', authenticate, authorize(SMS_SEND_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { repairId } = req.body;
    if (!repairId) {
      return res.status(400).json({ error: 'repairId is required.' });
    }

    const repairLookup = supabaseAdmin
      .from('Repair')
      .select('*');
    const { data: repair } = await (isValidUuid(repairId)
      ? repairLookup.eq('id', repairId)
      : repairLookup.eq('repairNumber', String(repairId).trim())
    ).single();

    if (!repair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    if (!isRepairedStatusEligible(repair.status)) {
      return res.status(400).json({
        error: `Customer completed SMS can only be prepared for repairs with status REPAIRED or READY FOR PICKUP. Current: ${repair.status}`,
      });
    }

    const deviceModelFull = formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName;

    const record = await prepareOrGetPendingNotification({
      repairId: repair.id,
      repairNumber: repair.repairNumber,
      customerId: repair.customerId || null,
      customerName: repair.customerName,
      customerPhone: repair.customerPhone,
      deviceModel: deviceModelFull,
      deviceBrand: normalizeDeviceBrand(repair.deviceBrand) || repair.deviceBrand || null,
      staffId: req.user!.id,
      staffName: req.user!.name || 'Staff',
      staffRole: req.user!.role,
    });

    return res.json({
      success: true,
      record,
      smsSummary: getRepairSmsSummary(repair.id),
    });
  } catch (err: any) {
    console.error('[POST /api/sms/prepare ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to prepare SMS notification.' });
  }
});

/**
 * 6. POST /api/sms/open — Triggered when staff clicks "Send via Phone Link", "Send via WhatsApp", or "Send via SMS"
 * Marks notification as OPENED with target channel.
 * STRICT RBAC: SUPER_ADMIN, ADMIN, RECEPTIONIST. MANAGER is strictly blocked!
 */
router.post('/open', authenticate, authorize(SMS_SEND_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const {
      repairId,
      smsRecordId,
      customMessage,
      channel = 'WINDOWS_PHONE_LINK',
      notificationType = 'REPAIR_COMPLETED',
    } = req.body;

    if (!repairId && !smsRecordId) {
      return res.status(400).json({ error: 'repairId or smsRecordId is required.' });
    }

    const repairLookup = supabaseAdmin
      .from('Repair')
      .select('*');
    const { data: repair } = await (isValidUuid(repairId)
      ? repairLookup.eq('id', repairId)
      : repairLookup.eq('repairNumber', String(repairId).trim())
    ).single();

    if (!repair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    // Phone validation
    const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
    if (!phoneValidation.isValid) {
      return res.status(400).json({
        error: phoneValidation.error || 'Invalid customer phone number.',
        phoneValidation,
      });
    }

    // Generate standard message based on notificationType if customMessage not provided
    const isReceivedNotification = notificationType === 'DEVICE_RECEIVED';
    const finalMessage = customMessage && typeof customMessage === 'string' && customMessage.trim()
      ? customMessage.trim()
      : isReceivedNotification
      ? generateReceivedDeviceSmsMessage(repair.repairNumber)
      : generateRepairedDeviceSmsMessage(repair.repairNumber);

    const encodingInfo = analyzeSmsEncodingServer(finalMessage);
    if (!encodingInfo.isSingleSegment) {
      return res.status(400).json({
        error: `Message exceeds single-segment SMS limit (${encodingInfo.septetCount}/${encodingInfo.maxUnitsSingleSegment} units). Please shorten before sending.`,
        encodingInfo,
      });
    }

    const nowIso = new Date().toISOString();
    let record: SmsNotificationRecord | null = null;

    if (smsRecordId) {
      record = await updateSmsNotification(smsRecordId, {
        status: 'OPENED',
        channel: channel as SmsNotificationChannel,
        openedAt: nowIso,
        messageContent: finalMessage,
      });
    }

    const calculatedMessageType = isReceivedNotification
      ? (channel === 'WHATSAPP' ? 'DEVICE_RECEIVED_WHATSAPP' : 'DEVICE_RECEIVED_SMS')
      : (channel === 'WHATSAPP' ? 'REPAIR_COMPLETED_WHATSAPP' : 'REPAIR_COMPLETED_SMS');

    if (!record) {
      // Find existing prepared draft
      const history = getSmsNotificationsForRepair(repair.id);
      const draft = history.find(
        (h) => h.status === 'PREPARED' || h.status === 'OPENED' || h.status === 'READY_TO_SEND' || h.status === 'INITIATED'
      );

      if (draft) {
        record = await updateSmsNotification(draft.id, {
          status: 'OPENED',
          channel: channel as SmsNotificationChannel,
          openedAt: nowIso,
          messageContent: finalMessage,
        });
      } else {
        const deviceModelFull = formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName;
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
          messageType: calculatedMessageType,
          messageContent: finalMessage,
          status: 'OPENED',
          channel: channel as SmsNotificationChannel,
          senderStaffId: req.user!.id,
          senderStaffName: req.user!.name || 'Staff',
          senderStaffRole: req.user!.role,
          notes: `Messaging opened via ${channel} (${notificationType}) by ${req.user!.name}`,
          initiatedAt: nowIso,
          openedAt: nowIso,
        });
      }
    }

    const smsProtocolUrl = `sms:${phoneValidation.international}?body=${encodeURIComponent(finalMessage)}`;
    const whatsappUrl = `https://wa.me/${phoneValidation.whatsappPhone}?text=${encodeURIComponent(finalMessage)}`;

    return res.json({
      success: true,
      message: 'Messaging application opened. Awaiting staff confirmation.',
      record,
      smsSummary: getRepairSmsSummary(repair.id),
      smsProtocolUrl,
      whatsappUrl,
    });
  } catch (err: any) {
    console.error('[POST /api/sms/open ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to open messaging workflow.' });
  }
});

/**
 * 7. POST /api/sms/confirm — Explicit staff confirmation after sending
 * STRICT RBAC: SUPER_ADMIN, ADMIN, RECEPTIONIST. MANAGER is strictly blocked!
 */
router.post('/confirm', authenticate, authorize(SMS_SEND_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const {
      smsRecordId,
      repairId,
      status = 'STAFF_CONFIRMED_SENT', // 'STAFF_CONFIRMED_SENT' | 'FAILED' | 'NOT_SENT' | 'CANCELLED'
      failureReason,
      notes,
    } = req.body;

    if (!smsRecordId && !repairId) {
      return res.status(400).json({ error: 'smsRecordId or repairId is required.' });
    }

    let recordId = smsRecordId;
    const targetRepairId = repairId;

    if (!recordId && targetRepairId) {
      const history = getSmsNotificationsForRepair(targetRepairId);
      const active = history.find(
        (h) => h.status === 'OPENED' || h.status === 'PREPARED' || h.status === 'INITIATED' || h.status === 'DRAFT' || h.status === 'PENDING_CONFIRMATION'
      );
      if (active) {
        recordId = active.id;
      } else {
        // Fallback: If no pending draft exists, prepare one on the fly for this repair
        const repairLookup = supabaseAdmin
          .from('Repair')
          .select('*');
        const { data: repairTicket } = await (isValidUuid(targetRepairId)
          ? repairLookup.eq('id', targetRepairId)
          : repairLookup.eq('repairNumber', String(targetRepairId).trim())
        ).single();

        if (repairTicket) {
          const deviceModelFull = formatDeviceName(repairTicket.deviceBrand, repairTicket.deviceModel).fullName;
          const prepared = await prepareOrGetPendingNotification({
            repairId: repairTicket.id,
            repairNumber: repairTicket.repairNumber,
            customerId: repairTicket.customerId || null,
            customerName: repairTicket.customerName,
            customerPhone: repairTicket.customerPhone,
            deviceModel: deviceModelFull,
            deviceBrand: normalizeDeviceBrand(repairTicket.deviceBrand) || repairTicket.deviceBrand || null,
            staffId: req.user!.id,
            staffName: req.user!.name || 'Staff',
            staffRole: req.user!.role,
          });
          recordId = prepared.id;
        }
      }
    }

    if (!recordId) {
      return res.status(404).json({ error: 'No active notification record found to confirm.' });
    }

    const nowIso = new Date().toISOString();
    const isSent = status === 'STAFF_CONFIRMED_SENT';
    const isFailed = status === 'FAILED';
    const isNotSent = status === 'NOT_SENT';

    const targetStatus = isSent
      ? 'STAFF_CONFIRMED_SENT'
      : isFailed
      ? 'FAILED'
      : isNotSent
      ? 'NOT_SENT'
      : 'CANCELLED';

    const updated = await updateSmsNotification(recordId, {
      status: targetStatus,
      sentAt: isSent ? nowIso : undefined,
      confirmedAt: isSent ? nowIso : undefined,
      failedAt: isFailed ? nowIso : undefined,
      failureReason: isFailed ? (failureReason || 'Staff reported failed') : undefined,
      notes: notes || (isNotSent ? 'Staff confirmed not sent' : undefined),
      senderStaffId: req.user!.id,
      senderStaffName: req.user!.name || 'Staff',
      senderStaffRole: req.user!.role,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Notification record could not be updated in the database.' });
    }

    // Append to repair log for traceability
    const logId = uuidv4();
    try {
      const channelLabel =
        updated.channel === 'WHATSAPP'
          ? 'WhatsApp'
          : updated.channel === 'WINDOWS_PHONE_LINK'
          ? 'Windows Phone Link'
          : updated.channel === 'SMS_PROTOCOL'
          ? 'SMS Protocol'
          : 'SMS';

      await supabaseAdmin.from('RepairLog').insert([
        {
          id: logId,
          repairId: updated.repairId,
          status: 'REPAIRED',
          message: isSent
            ? `Customer notification confirmed sent via ${channelLabel} to ${updated.customerPhoneNormalized} by ${req.user!.name} (${req.user!.role}).`
            : `Customer notification via ${channelLabel} marked as ${targetStatus}: ${failureReason || 'No reason provided'} by ${req.user!.name} (${req.user!.role}).`,
          createdAt: nowIso,
        },
      ]);
      await broadcastServerChange('RepairLog', 'CREATE', logId);
    } catch (_) {}

    await logAudit({
      userId: req.user!.id,
      action: isSent ? 'SMS_NOTIFICATION_CONFIRMED_SENT' : 'SMS_NOTIFICATION_STATUS_UPDATE',
      resource: 'Repair',
      resourceId: updated.repairId,
      details: {
        notificationId: updated.id,
        repairNumber: updated.repairNumber,
        customerName: updated.customerName,
        phone: updated.customerPhoneNormalized,
        channel: updated.channel,
        status: updated.status,
        failureReason: updated.failureReason,
        confirmedByStaffId: req.user!.id,
        confirmedByStaffName: req.user!.name,
        confirmedByStaffRole: req.user!.role,
        confirmedAt: nowIso,
      },
    });

    await broadcastServerChange('Repair', 'UPDATE', updated.repairId);

    return res.json({
      success: true,
      message: isSent ? 'Notification confirmed sent successfully.' : `Notification marked as ${targetStatus}.`,
      record: updated,
      smsSummary: getRepairSmsSummary(updated.repairId),
    });
  } catch (err: any) {
    console.error('[POST /api/sms/confirm ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to confirm SMS notification.' });
  }
});

/**
 * 8. POST /api/sms/resend — Resend / Retry a notification without overwriting historical log
 * STRICT RBAC: SUPER_ADMIN, ADMIN, RECEPTIONIST. MANAGER is strictly blocked!
 */
router.post('/resend', authenticate, authorize(SMS_SEND_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { repairId, customMessage, channel = 'WINDOWS_PHONE_LINK', notes } = req.body;
    if (!repairId) {
      return res.status(400).json({ error: 'repairId is required.' });
    }

    const repairLookup = supabaseAdmin
      .from('Repair')
      .select('*');
    const { data: repair } = await (isValidUuid(repairId)
      ? repairLookup.eq('id', repairId)
      : repairLookup.eq('repairNumber', String(repairId).trim())
    ).single();

    if (!repair) {
      return res.status(404).json({ error: 'Repair ticket not found.' });
    }

    const phoneValidation = validateAndNormalizeNepalPhone(repair.customerPhone);
    if (!phoneValidation.isValid) {
      return res.status(400).json({ error: phoneValidation.error || 'Invalid phone number.' });
    }

    const deviceModelFull = formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName;
    const finalMessage = customMessage && typeof customMessage === 'string' && customMessage.trim()
      ? customMessage.trim()
      : generateRepairCompletedSmsMessage({
          customerName: repair.customerName,
          deviceModel: deviceModelFull,
          repairNumber: repair.repairNumber,
        });

    const encodingInfo = analyzeSmsEncodingServer(finalMessage);
    if (!encodingInfo.isSingleSegment) {
      return res.status(400).json({
        error: `Message exceeds single-segment limit (${encodingInfo.unitsUsed}/${encodingInfo.maxUnitsSingleSegment}).`,
      });
    }

    const nowIso = new Date().toISOString();
    const existingHistory = getSmsNotificationsForRepair(repair.id);
    const retryCount = existingHistory.length;

    const record = await recordSmsNotification({
      repairId: repair.id,
      repairNumber: repair.repairNumber,
      customerId: repair.customerId || null,
      customerName: repair.customerName,
      customerPhoneRaw: repair.customerPhone,
      customerPhoneNormalized: phoneValidation.normalized,
      customerPhoneInternational: phoneValidation.international,
      deviceModel: deviceModelFull,
      deviceBrand: normalizeDeviceBrand(repair.deviceBrand) || repair.deviceBrand || null,
      messageType: channel === 'WHATSAPP' ? 'REPAIR_COMPLETED_WHATSAPP' : 'REPAIR_COMPLETED_SMS',
      messageContent: finalMessage,
      status: 'OPENED',
      channel: channel as SmsNotificationChannel,
      senderStaffId: req.user!.id,
      senderStaffName: req.user!.name || 'Staff',
      senderStaffRole: req.user!.role,
      notes: notes || `Retry attempt #${retryCount + 1}`,
      retryCount: retryCount + 1,
      initiatedAt: nowIso,
      openedAt: nowIso,
    });

    const smsProtocolUrl = `sms:${phoneValidation.international}?body=${encodeURIComponent(finalMessage)}`;
    const whatsappUrl = `https://wa.me/${phoneValidation.whatsappPhone}?text=${encodeURIComponent(finalMessage)}`;

    return res.status(201).json({
      success: true,
      message: 'New notification attempt created and opened.',
      record,
      smsSummary: getRepairSmsSummary(repair.id),
      smsProtocolUrl,
      whatsappUrl,
    });
  } catch (err: any) {
    console.error('[POST /api/sms/resend ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to resend SMS.' });
  }
});

export default router;
