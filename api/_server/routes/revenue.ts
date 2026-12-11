import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize, normalizeRole } from '../middleware/rbac';
import { logAudit } from '../services/auditService';
import { broadcastServerChange } from '../services/realtimeSync';
import { initializeDamageStorage, queryDamageRecords } from '../services/damageStorage';
import { financialStorage, getCurrentNepalMonth } from '../services/financialStorage';
import { matchesBrandFilter, matchesDeviceSearchQuery, normalizeDeviceBrand } from '../../../src/lib/deviceBrands';
import { formatDeviceName } from '../../../src/lib/device';
import { formatNPR, roundFinancial } from '../../../src/lib/format';
import {
  AllocationMethod,
  ExpenseType,
  OverheadStatus,
  VolumeClassification,
  isValidReportingMonth,
  summarizePortfolioKPIs,
} from '../../../src/lib/financialEngine';

const router = Router();

// Allowed roles for Revenue Hub Access (strictly Super Admin and Admin only)
const REVENUE_ANALYTICS_ROLES = ['SUPER_ADMIN', 'ADMIN'];
const REVENUE_VIEW_ROLES = ['SUPER_ADMIN', 'ADMIN'];
const ALLOWED_PAYMENT_METHODS = new Set(['CASH', 'ESEWA', 'KHALTI', 'BANK', 'BANK_TRANSFER', 'CARD', 'OTHER']);
const ALLOWED_PAYMENT_TYPES = new Set(['SETTLEMENT', 'ADVANCE', 'PARTIAL']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (val: unknown): val is string => typeof val === 'string' && UUID_REGEX.test(val.trim());

function getUtcBufferedIsoBounds(startDate?: string | null, endDate?: string | null) {
  const bufferMs = 36 * 60 * 60 * 1000;
  let startIso: string | null = null;
  let endIso: string | null = null;
  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    const parsed = Date.parse(`${startDate}T00:00:00Z`);
    if (Number.isFinite(parsed)) {
      startIso = new Date(parsed - bufferMs).toISOString();
    }
  }
  if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    const parsed = Date.parse(`${endDate}T23:59:59Z`);
    if (Number.isFinite(parsed)) {
      endIso = new Date(parsed + bufferMs).toISOString();
    }
  }
  return { startIso, endIso };
}

/**
 * Calculates authoritative Nepal (NPT / UTC+05:45) calendar dates & date ranges.
 */
export function getNepalDateRange(
  timeframe: string,
  customStart?: string,
  customEnd?: string,
  reportingMonth?: string
) {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  const todayStr = `${y}-${m}-${d}`;
  const currentMonthStr = `${y}-${m}`;

  const shiftDays = (baseDate: Date, deltaDays: number) => {
    const dt = new Date(baseDate.getTime() + deltaDays * 24 * 60 * 60 * 1000);
    const p = formatter.formatToParts(dt);
    const sy = p.find((x) => x.type === 'year')?.value || y;
    const sm = p.find((x) => x.type === 'month')?.value || m;
    const sd = p.find((x) => x.type === 'day')?.value || d;
    return `${sy}-${sm}-${sd}`;
  };

  const getPreviousMonthStr = (ymStr: string) => {
    const [yrStr, moStr] = ymStr.split('-');
    const yr = parseInt(yrStr, 10);
    const mo = parseInt(moStr, 10);
    const prevMo = mo === 1 ? 12 : mo - 1;
    const prevYr = mo === 1 ? yr - 1 : yr;
    return {
      ym: `${prevYr}-${String(prevMo).padStart(2, '0')}`,
      year: prevYr,
      month: prevMo,
    };
  };

  const yesterdayStr = shiftDays(now, -1);
  const twoDaysAgoStr = shiftDays(now, -2);

  // Start of week (Sunday)
  const dayOfWeek = now.getDay();
  const startOfWeekStr = shiftDays(now, -dayOfWeek);
  const prevWeekStartStr = shiftDays(now, -dayOfWeek - 7);
  const prevWeekEndStr = shiftDays(now, -dayOfWeek - 1);

  const currentMonthNum = parseInt(m, 10);
  const currentYearNum = parseInt(y, 10);
  const lastMonthNum = currentMonthNum === 1 ? 12 : currentMonthNum - 1;
  const lastMonthYear = currentMonthNum === 1 ? currentYearNum - 1 : currentYearNum;
  const lastMonthStr = `${lastMonthYear}-${String(lastMonthNum).padStart(2, '0')}`;

  let startDate = `${currentMonthStr}-01`;
  let endDate = todayStr;
  let previousStartDate: string | null = null;
  let previousEndDate: string | null = null;
  let previousLabel: string | null = null;

  switch (timeframe?.toUpperCase()) {
    case 'TODAY':
      startDate = todayStr;
      endDate = todayStr;
      previousStartDate = yesterdayStr;
      previousEndDate = yesterdayStr;
      previousLabel = 'Yesterday';
      break;
    case 'YESTERDAY':
      startDate = yesterdayStr;
      endDate = yesterdayStr;
      previousStartDate = twoDaysAgoStr;
      previousEndDate = twoDaysAgoStr;
      previousLabel = 'Day Before Yesterday';
      break;
    case 'THIS_WEEK':
      startDate = startOfWeekStr;
      endDate = todayStr;
      previousStartDate = prevWeekStartStr;
      previousEndDate = prevWeekEndStr;
      previousLabel = 'Previous Week';
      break;
    case 'THIS_MONTH': {
      startDate = `${currentMonthStr}-01`;
      endDate = todayStr;
      const daysInPrev = new Date(lastMonthYear, lastMonthNum, 0).getDate();
      previousStartDate = `${lastMonthStr}-01`;
      previousEndDate = `${lastMonthStr}-${String(daysInPrev).padStart(2, '0')}`;
      previousLabel = `Previous Month (${lastMonthStr})`;
      break;
    }
    case 'LAST_MONTH': {
      const daysInLastMonth = new Date(lastMonthYear, lastMonthNum, 0).getDate();
      startDate = `${lastMonthStr}-01`;
      endDate = `${lastMonthStr}-${String(daysInLastMonth).padStart(2, '0')}`;
      const prior = getPreviousMonthStr(lastMonthStr);
      const daysInPrior = new Date(prior.year, prior.month, 0).getDate();
      previousStartDate = `${prior.ym}-01`;
      previousEndDate = `${prior.ym}-${String(daysInPrior).padStart(2, '0')}`;
      previousLabel = `Prior Month (${prior.ym})`;
      break;
    }
    case 'SELECTED_MONTH': {
      const targetMonth =
        reportingMonth && isValidReportingMonth(reportingMonth) ? reportingMonth.trim() : currentMonthStr;
      const [selYStr, selMStr] = targetMonth.split('-');
      const selY = parseInt(selYStr, 10);
      const selM = parseInt(selMStr, 10);
      const daysInSel = new Date(selY, selM, 0).getDate();
      startDate = `${targetMonth}-01`;
      endDate = `${targetMonth}-${String(daysInSel).padStart(2, '0')}`;
      const prior = getPreviousMonthStr(targetMonth);
      const daysInPrior = new Date(prior.year, prior.month, 0).getDate();
      previousStartDate = `${prior.ym}-01`;
      previousEndDate = `${prior.ym}-${String(daysInPrior).padStart(2, '0')}`;
      previousLabel = `Prior Month (${prior.ym})`;
      break;
    }
    case 'THIS_YEAR': {
      startDate = `${y}-01-01`;
      endDate = todayStr;
      const prevY = currentYearNum - 1;
      previousStartDate = `${prevY}-01-01`;
      previousEndDate = `${prevY}-12-31`;
      previousLabel = `${prevY}`;
      break;
    }
    case 'CUSTOM':
      if (customStart) startDate = customStart;
      if (customEnd) endDate = customEnd;
      break;
    case 'ALL':
      startDate = '2020-01-01';
      endDate = '2099-12-31';
      break;
    default:
      startDate = `${currentMonthStr}-01`;
      endDate = todayStr;
      break;
  }

  return {
    todayStr,
    yesterdayStr,
    currentMonthStr,
    startDate,
    endDate,
    previousStartDate,
    previousEndDate,
    previousLabel,
    year: y,
    month: m,
  };
}

/**
 * Format date to Nepal Date String YYYY-MM-DD
 */
export function toNepalDate(isoString?: string | null): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kathmandu',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

/**
 * Standardize Category from Repair Problem Description / Service
 */
export function classifyRepairCategory(problem: string = '', deviceBrand: string = ''): string {
  const p = (problem || '').toLowerCase();
  if (p.includes('display') || p.includes('screen') || p.includes('touch') || p.includes('glass') || p.includes('oled') || p.includes('lcd') || p.includes('fold') || p.includes('crack')) {
    if (p.includes('glass') || p.includes('oca')) return 'Glass & OCA Replacement';
    return 'Display & Touch Replacement';
  }
  if (p.includes('battery') || p.includes('drain') || p.includes('backup') || p.includes('swollen')) {
    return 'Battery Replacement';
  }
  if (p.includes('charging') || p.includes('port') || p.includes('cc') || p.includes('jack') || p.includes('type c') || p.includes('lightning')) {
    return 'Charging Port / PCB Flex';
  }
  if (p.includes('camera') || p.includes('lens') || p.includes('focus') || p.includes('blur')) {
    return 'Camera & Lens Module';
  }
  if (p.includes('back') || p.includes('housing') || p.includes('panel') || p.includes('body') || p.includes('frame')) {
    return 'Back Panel / Housing';
  }
  if (p.includes('ic') || p.includes('board') || p.includes('motherboard') || p.includes('power ic') || p.includes('cpu') || p.includes('short') || p.includes('restart') || p.includes('dead') || p.includes('audio ic') || p.includes('network ic')) {
    return 'Motherboard & IC Repair';
  }
  if (p.includes('speaker') || p.includes('earpiece') || p.includes('mic') || p.includes('sound') || p.includes('audio') || p.includes('ringer')) {
    return 'Speaker / Mic / Audio';
  }
  if (p.includes('water') || p.includes('liquid') || p.includes('moisture') || p.includes('wash')) {
    return 'Water Damage Restoration';
  }
  if (p.includes('software') || p.includes('flash') || p.includes('unlock') || p.includes('logo') || p.includes('bootloop') || p.includes('frp') || p.includes('imei') || p.includes('update')) {
    return 'Software & OS Servicing';
  }
  return 'Other Specialized Repair';
}

/**
 * Safely parse partsUsed and extract parts cost
 */
export function extractPartsCost(
  partsUsed: any,
  _estimatedCost: number = 0,
  inventoryMap?: Map<string, { purchasePrice?: number | null }>
): { partsCost: number; partsSummary: string } {
  if (!partsUsed) {
    return { partsCost: 0, partsSummary: '' };
  }

  let cost = 0;
  let summary = '';

  const resolvePartCost = (p: any): number => {
    const inlineCost = Number(p?.purchasePrice ?? p?.cost ?? p?.price ?? 0);
    if (Number.isFinite(inlineCost) && inlineCost > 0) return inlineCost;
    const invId = p?.inventoryItemId || p?.itemId || p?.id;
    if (invId && inventoryMap?.has(String(invId))) {
      const invCost = Number(inventoryMap.get(String(invId))?.purchasePrice ?? 0);
      if (Number.isFinite(invCost) && invCost > 0) return invCost;
    }
    return 0;
  };

  if (typeof partsUsed === 'string') {
    try {
      const parsed = JSON.parse(partsUsed);
      if (Array.isArray(parsed)) {
        parsed.forEach((p: any) => {
          const itemCost = resolvePartCost(p);
          const qty = Math.max(0, Number(p?.quantity ?? 1) || 0);
          cost += itemCost * qty;
          const label = p?.name || p?.brand || 'Part';
          summary += summary ? `, ${label}` : label;
        });
      } else if (typeof parsed === 'object' && parsed !== null) {
        cost = resolvePartCost(parsed);
        summary = parsed.name || 'Component';
      }
    } catch {
      summary = partsUsed.trim();
      const match = partsUsed.match(/cost:?\s*(?:Rs\.?|NPR)\s*(\d+(\.\d+)?)/i) || partsUsed.match(/(\d+(?:\.\d+)?)\s*(npr|rs)/i);
      if (match && match[1]) {
        const parsedCost = parseFloat(match[1]);
        if (Number.isFinite(parsedCost) && parsedCost >= 0) {
          cost = parsedCost;
        }
      }
    }
  } else if (Array.isArray(partsUsed)) {
    partsUsed.forEach((p: any) => {
      const itemCost = resolvePartCost(p);
      const qty = Math.max(0, Number(p?.quantity ?? 1) || 0);
      cost += itemCost * qty;
      const label = p?.name || p?.brand || 'Part';
      summary += summary ? `, ${label}` : label;
    });
  }

  return { partsCost: roundFinancial(cost, 2), partsSummary: summary };
}

// ============================================================================
// 1. GET /api/revenue/overview — Authoritative Financial Overview & Intelligence
// ============================================================================
router.get('/overview', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const userRole = normalizeRole(currentUser.role || 'RECEPTIONIST');
    if (!REVENUE_VIEW_ROLES.includes(userRole)) {
      return res.status(403).json({ error: 'Forbidden: Access denied to financial hub.' });
    }

    const timeframe = (req.query.timeframe as string) || 'THIS_MONTH';
    const customStart = req.query.startDate as string;
    const customEnd = req.query.endDate as string;
    const reportingMonthParam = req.query.reportingMonth as string | undefined;
    const branchFilter = req.query.branchId as string;
    const technicianFilter = req.query.technicianId as string;
    const brandFilter = req.query.deviceBrand as string;
    const statusFilter = req.query.status as string;
    const paymentStatusFilter = req.query.paymentStatus as string;

    const {
      startDate,
      endDate,
      previousStartDate,
      previousEndDate,
      previousLabel,
      todayStr,
      currentMonthStr,
    } = getNepalDateRange(timeframe, customStart, customEnd, reportingMonthParam);

    // 1. Fetch Repairs with UTC-buffered date bounds so Asia/Kathmandu offsets never drop boundary rows
    const tfUpperCheck = timeframe.toUpperCase();
    const earliestRangeStart =
      previousStartDate && startDate && previousStartDate < startDate ? previousStartDate : startDate;
    const { startIso: repairBoundStartIso, endIso: repairBoundEndIso } =
      tfUpperCheck === 'ALL' ? { startIso: null, endIso: null } : getUtcBufferedIsoBounds(earliestRangeStart, endDate);

    let query = supabaseAdmin
      .from('Repair')
      .select(`
        id,
        repairNumber,
        customerId,
        customerName,
        customerPhone,
        customerEmail,
        deviceBrand,
        deviceModel,
        problemDescription,
        status,
        priority,
        estimatedCost,
        advancePaid,
        totalPaid,
        paymentStatus,
        technicianId,
        branchId,
        partsUsed,
        receivingMethod,
        isCourierIn,
        courierInCharge,
        courierInPaymentStatus,
        isCourierOut,
        courierOutCharge,
        courierOutPaymentStatus,
        createdAt,
        updatedAt
      `)
      .order('createdAt', { ascending: false });

    if (repairBoundStartIso) {
      query = query.gte('createdAt', repairBoundStartIso);
    }
    if (repairBoundEndIso) {
      query = query.lte('createdAt', repairBoundEndIso);
    }

    if (technicianFilter && technicianFilter !== 'ALL') {
      query = query.eq('technicianId', technicianFilter);
    }

    if (branchFilter && branchFilter !== 'ALL') {
      query = query.eq('branchId', branchFilter);
    }

    const tfUpper = (timeframe || 'THIS_MONTH').toUpperCase();
    const targetPeriodMonth =
      tfUpper === 'LAST_MONTH' || tfUpper === 'SELECTED_MONTH'
        ? startDate.slice(0, 7)
        : tfUpper === 'CUSTOM' && startDate && endDate && startDate.slice(0, 7) === endDate.slice(0, 7)
        ? startDate.slice(0, 7)
        : reportingMonthParam && isValidReportingMonth(reportingMonthParam)
        ? reportingMonthParam.trim()
        : currentMonthStr;

    const canViewCompanyOverhead = REVENUE_ANALYTICS_ROLES.includes(userRole);
    const needsMultiMonthActualOverhead =
      canViewCompanyOverhead &&
      (tfUpper === 'THIS_YEAR' ||
        tfUpper === 'ALL' ||
        (tfUpper === 'CUSTOM' && Boolean(startDate && endDate) && startDate.slice(0, 7) !== endDate.slice(0, 7)));

    const [
      { data: repairsData, error: repairsErr },
      damageResult,
      { data: usersData },
      { data: inventoryItems },
      periodOverheadRes,
      multiMonthActualRes,
      allocationWorkspace,
    ] = await Promise.all([
      query,
      initializeDamageStorage().then(() =>
        queryDamageRecords({
          includeArchived: false,
          startDate,
          endDate,
          limit: 2000,
        })
      ),
      supabaseAdmin.from('User').select('id, name, email, role, department').eq('isActive', true),
      supabaseAdmin.from('InventoryItem').select('id, name, brand, model, purchasePrice, sellingPrice, category'),
      canViewCompanyOverhead
        ? financialStorage.listFixedOverhead({
            accountingPeriod: targetPeriodMonth,
            status: 'ACTIVE',
          })
        : Promise.resolve({
            summary: {
              actualMonthlyOverhead: 0,
              budgetedMonthlyOverhead: 0,
              totalMonthlyOverhead: 0,
              totalAnnualEquivalent: 0,
              activeItemsCount: 0,
              categories: [],
              items: [],
            },
          }),
      needsMultiMonthActualOverhead
        ? financialStorage.listFixedOverhead({ status: 'ACTIVE', expenseType: 'ACTUAL' })
        : Promise.resolve(null),
      canViewCompanyOverhead
        ? financialStorage.getAllocationWorkspace({ reportingMonth: targetPeriodMonth })
        : Promise.resolve(null),
    ]);

    if (repairsErr) {
      console.error('[REVENUE REPAIRS QUERY ERROR]', repairsErr);
      return res.status(500).json({ error: 'Failed to retrieve repair financial records' });
    }

    const allRepairs = Array.isArray(repairsData) ? repairsData : [];
    const rawDamageRecords = Array.isArray(damageResult) ? damageResult : (damageResult?.records || []);

    const staffMap = new Map<string, any>();
    (usersData || []).forEach(u => staffMap.set(u.id, u));

    const inventoryMap = new Map<string, any>();
    (inventoryItems || []).forEach(item => inventoryMap.set(item.id, item));

    // =========================================================================
    // Filter Repairs according to Date Range & Additional Query Filters
    // =========================================================================
    const filteredRepairs = allRepairs.filter((r) => {
      const createdNepalDate = toNepalDate(r.createdAt);
      if (startDate && createdNepalDate < startDate) return false;
      if (endDate && createdNepalDate > endDate) return false;

      if (brandFilter && brandFilter !== 'ALL' && !matchesBrandFilter(r.deviceBrand, brandFilter)) {
        return false;
      }
      if (statusFilter && statusFilter !== 'ALL' && r.status !== statusFilter) {
        return false;
      }
      if (paymentStatusFilter && paymentStatusFilter !== 'ALL' && r.paymentStatus !== paymentStatusFilter) {
        return false;
      }
      return true;
    });

    const scopedRepairIds = new Set(filteredRepairs.map((r) => r.id));
    const scopedRepairNums = new Set(filteredRepairs.map((r) => r.repairNumber).filter(Boolean));
    const hasCustomRepairScope =
      Boolean(branchFilter && branchFilter !== 'ALL') ||
      Boolean(technicianFilter && technicianFilter !== 'ALL') ||
      Boolean(brandFilter && brandFilter !== 'ALL') ||
      Boolean(statusFilter && statusFilter !== 'ALL') ||
      Boolean(paymentStatusFilter && paymentStatusFilter !== 'ALL');

    const damageRecords = rawDamageRecords.filter((d: any) => {
      if (!hasCustomRepairScope) return true;
      const matchesRepair =
        (d.repairId && scopedRepairIds.has(d.repairId)) ||
        (d.repairNumber && scopedRepairNums.has(d.repairNumber));
      if (matchesRepair) return true;
      if (
        technicianFilter &&
        technicianFilter !== 'ALL' &&
        (!branchFilter || branchFilter === 'ALL') &&
        (!brandFilter || brandFilter === 'ALL') &&
        (!statusFilter || statusFilter === 'ALL') &&
        (!paymentStatusFilter || paymentStatusFilter === 'ALL')
      ) {
        return d.staffId === technicianFilter;
      }
      return false;
    });

    // Damage map by repairId or repairNumber
    const repairDamageMap = new Map<string, number>();
    let totalDamageLoss = 0;
    damageRecords.forEach((d: any) => {
      const cost = Number(d.estimatedCost || 0);
      totalDamageLoss += cost;
      if (d.repairId) {
        repairDamageMap.set(d.repairId, (repairDamageMap.get(d.repairId) || 0) + cost);
      }
      if (d.repairNumber) {
        repairDamageMap.set(d.repairNumber, (repairDamageMap.get(d.repairNumber) || 0) + cost);
      }
    });

    // =========================================================================
    // Aggregation Metrics
    // =========================================================================
    let grossRevenue = 0; // Total actual collected money
    let estimatedBilled = 0; // Total quoted ticket value
    let outstandingReceivables = 0; // Money still owed by customers
    let totalAdvanceCollected = 0;
    let totalSettlementCollected = 0;
    let totalPartsCost = 0;
    let completedRepairsCount = 0;
    let paidRepairsCount = 0;
    let partialRepairsCount = 0;
    let unpaidRepairsCount = 0;
    let courierInTotal = 0;
    let courierOutTotal = 0;

    const brandStatsMap = new Map<string, { brand: string; revenue: number; cost: number; profit: number; count: number }>();
    const categoryStatsMap = new Map<string, { category: string; revenue: number; cost: number; profit: number; count: number }>();
    const technicianStatsMap = new Map<string, { id: string; name: string; role: string; revenue: number; cost: number; profit: number; completedCount: number; activeCount: number }>();
    const dateTrendMap = new Map<string, { date: string; label: string; revenue: number; partsCost: number; damageCost: number; profit: number; count: number }>();

    filteredRepairs.forEach((r) => {
      const paid = Math.max(0, Number(r.totalPaid || 0));
      const est = Math.max(0, Number(r.estimatedCost || 0));
      const adv = Math.max(0, Number(r.advancePaid || 0));
      const status = r.status || 'RECEIVED';
      const isCancelled = status === 'CANCELLED' || status === 'CANNOT_REPAIR';

      grossRevenue += paid;
      estimatedBilled += est;
      totalAdvanceCollected += adv;
      if (paid > adv) {
        totalSettlementCollected += (paid - adv);
      }

      if (!isCancelled && est > paid) {
        outstandingReceivables += (est - paid);
      }

      // Courier revenue
      if (r.isCourierIn && r.courierInPaymentStatus === 'PAID') {
        courierInTotal += Number(r.courierInCharge || 0);
      }
      if (r.isCourierOut && r.courierOutPaymentStatus === 'PAID') {
        courierOutTotal += Number(r.courierOutCharge || 0);
      }

      // Parts Cost Calculation (with InventoryItem purchasePrice fallback)
      const { partsCost } = extractPartsCost(r.partsUsed, est, inventoryMap);
      totalPartsCost += partsCost;

      // Status Counters
      if (status === 'DELIVERED' || status === 'READY_FOR_PICKUP' || status === 'REPAIRED') {
        completedRepairsCount++;
      }

      if (paid >= est && est > 0) {
        paidRepairsCount++;
      } else if (paid > 0) {
        partialRepairsCount++;
      } else {
        unpaidRepairsCount++;
      }

      // Brand Stats
      const brandKey = normalizeDeviceBrand(r.deviceBrand) || 'Other';
      const bStat = brandStatsMap.get(brandKey) || { brand: brandKey, revenue: 0, cost: 0, profit: 0, count: 0 };
      bStat.revenue += paid;
      bStat.cost += partsCost;
      bStat.profit += (paid - partsCost);
      bStat.count += 1;
      brandStatsMap.set(brandKey, bStat);

      // Category Stats
      const categoryKey = classifyRepairCategory(r.problemDescription, r.deviceBrand);
      const cStat = categoryStatsMap.get(categoryKey) || { category: categoryKey, revenue: 0, cost: 0, profit: 0, count: 0 };
      cStat.revenue += paid;
      cStat.cost += partsCost;
      cStat.profit += (paid - partsCost);
      cStat.count += 1;
      categoryStatsMap.set(categoryKey, cStat);

      // Technician Stats
      const techId = r.technicianId || 'UNASSIGNED';
      const techUser = staffMap.get(techId);
      const techName = techUser ? techUser.name : (techId === 'UNASSIGNED' ? 'Unassigned' : 'Former Staff');
      const techRole = techUser ? techUser.role : 'STAFF';

      const tStat = technicianStatsMap.get(techId) || {
        id: techId,
        name: techName,
        role: techRole,
        revenue: 0,
        cost: 0,
        profit: 0,
        completedCount: 0,
        activeCount: 0,
      };

      tStat.revenue += paid;
      tStat.cost += partsCost;
      tStat.profit += (paid - partsCost);
      if (status === 'DELIVERED' || status === 'READY_FOR_PICKUP' || status === 'REPAIRED') {
        tStat.completedCount += 1;
      } else if (!isCancelled) {
        tStat.activeCount += 1;
      }
      technicianStatsMap.set(techId, tStat);

      // Time-series Trend aggregation
      const dateKey = toNepalDate(r.createdAt);
      if (dateKey) {
        const dStat = dateTrendMap.get(dateKey) || {
          date: dateKey,
          label: dateKey.slice(5), // MM-DD
          revenue: 0,
          partsCost: 0,
          damageCost: 0,
          profit: 0,
          count: 0,
        };
        dStat.revenue += paid;
        dStat.partsCost += partsCost;
        dStat.profit += (paid - partsCost);
        dStat.count += 1;
        dateTrendMap.set(dateKey, dStat);
      }
    });

    // Populate damage cost into date trends
    damageRecords.forEach((d: any) => {
      const dDate = d.damageDate;
      if (dDate) {
        const dStat = dateTrendMap.get(dDate) || {
          date: dDate,
          label: dDate.slice(5),
          revenue: 0,
          partsCost: 0,
          damageCost: 0,
          profit: 0,
          count: 0,
        };
        const cost = Number(d.estimatedCost || 0);
        dStat.damageCost += cost;
        dStat.profit -= cost;
        dateTrendMap.set(dDate, dStat);
      }
    });

    // Format Trend array sorted chronologically
    const trend = Array.from(dateTrendMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    // If trend is empty or single day, generate date points for visualization
    if (trend.length === 0 && startDate && endDate) {
      trend.push({
        date: startDate,
        label: startDate.slice(5),
        revenue: 0,
        partsCost: 0,
        damageCost: 0,
        profit: 0,
        count: 0,
      });
    }

    // Operating Expenses from Authoritative Monthly Fixed Overhead (ACTIVE ACTUAL entries)
    const { summary: periodOverheadSummary } = periodOverheadRes;

    let operatingExpenses = 0;
    const isMonthlyOrLongerScope =
      tfUpper === 'THIS_MONTH' ||
      tfUpper === 'LAST_MONTH' ||
      tfUpper === 'SELECTED_MONTH' ||
      tfUpper === 'THIS_YEAR' ||
      tfUpper === 'ALL' ||
      (tfUpper === 'CUSTOM' && Boolean(startDate && endDate));

    if (canViewCompanyOverhead) {
      if (tfUpper === 'THIS_MONTH' || tfUpper === 'LAST_MONTH' || tfUpper === 'SELECTED_MONTH') {
        operatingExpenses = roundFinancial(periodOverheadSummary.actualMonthlyOverhead, 2);
      } else if (tfUpper === 'CUSTOM' && startDate && endDate) {
        if (startDate.slice(0, 7) === endDate.slice(0, 7)) {
          operatingExpenses = roundFinancial(periodOverheadSummary.actualMonthlyOverhead, 2);
        } else if (multiMonthActualRes) {
          const allActiveActual = multiMonthActualRes.expenses;
          const startMonth = startDate.slice(0, 7);
          const endMonth = endDate.slice(0, 7);
          operatingExpenses = roundFinancial(
            allActiveActual
              .filter((e) => e.accountingPeriod >= startMonth && e.accountingPeriod <= endMonth)
              .reduce((sum, e) => sum + e.monthlyEquivalent, 0),
            2
          );
        }
      } else if ((tfUpper === 'THIS_YEAR' || tfUpper === 'ALL') && multiMonthActualRes) {
        const allActiveActual = multiMonthActualRes.expenses;
        const startMonth = startDate.slice(0, 7);
        const endMonth = endDate.slice(0, 7);
        operatingExpenses = roundFinancial(
          allActiveActual
            .filter((e) => e.accountingPeriod >= startMonth && e.accountingPeriod <= endMonth)
            .reduce((sum, e) => sum + e.monthlyEquivalent, 0),
          2
        );
      }
    }

    // Profit Calculations
    grossRevenue = roundFinancial(grossRevenue, 2);
    estimatedBilled = roundFinancial(estimatedBilled, 2);
    outstandingReceivables = roundFinancial(outstandingReceivables, 2);
    totalAdvanceCollected = roundFinancial(totalAdvanceCollected, 2);
    totalSettlementCollected = roundFinancial(totalSettlementCollected, 2);
    totalPartsCost = roundFinancial(totalPartsCost, 2);
    totalDamageLoss = roundFinancial(totalDamageLoss, 2);

    const totalDirectCostsAll = roundFinancial(totalPartsCost + totalDamageLoss, 2);
    const grossProfit = roundFinancial(grossRevenue - totalDirectCostsAll, 2);
    const netProfit = roundFinancial(grossProfit - operatingExpenses, 2);
    const grossMarginPct = grossRevenue > 0 ? roundFinancial((grossProfit / grossRevenue) * 100, 2) : null;
    const profitMargin = grossRevenue > 0 ? roundFinancial((netProfit / grossRevenue) * 100, 1) : 0;
    const netMarginPct = grossRevenue > 0 ? roundFinancial((netProfit / grossRevenue) * 100, 2) : null;
    const averageTicket = filteredRepairs.length > 0 ? roundFinancial(grossRevenue / filteredRepairs.length, 2) : 0;

    // Real Previous-Period Historical Comparison (never fabricated)
    let comparison: any = {
      available: false,
      previousLabel: previousLabel || null,
      previousRange: previousStartDate && previousEndDate ? { startDate: previousStartDate, endDate: previousEndDate } : null,
      revenuePctChange: null,
      directCostPctChange: null,
      grossProfitPctChange: null,
      netProfitPctChange: null,
      previousRevenue: 0,
      previousDirectCosts: 0,
      previousGrossProfit: 0,
      previousNetProfit: 0,
      previousRepairsCount: 0,
    };

    if (previousStartDate && previousEndDate) {
      const prevRepairs = allRepairs.filter((r) => {
        const createdNepalDate = toNepalDate(r.createdAt);
        if (!createdNepalDate || createdNepalDate < previousStartDate || createdNepalDate > previousEndDate) {
          return false;
        }
        if (brandFilter && brandFilter !== 'ALL' && !matchesBrandFilter(r.deviceBrand, brandFilter)) {
          return false;
        }
        if (statusFilter && statusFilter !== 'ALL' && r.status !== statusFilter) {
          return false;
        }
        if (paymentStatusFilter && paymentStatusFilter !== 'ALL' && r.paymentStatus !== paymentStatusFilter) {
          return false;
        }
        return true;
      });

      let prevRev = 0;
      let prevParts = 0;
      prevRepairs.forEach((r) => {
        const paid = Math.max(0, Number(r.totalPaid || 0));
        const est = Math.max(0, Number(r.estimatedCost || 0));
        prevRev += paid;
        prevParts += extractPartsCost(r.partsUsed, est, inventoryMap).partsCost;
      });

      const needsPrevMonthOh =
        canViewCompanyOverhead &&
        (tfUpper === 'THIS_MONTH' || tfUpper === 'LAST_MONTH' || tfUpper === 'SELECTED_MONTH');
      const needsPrevYearOh = canViewCompanyOverhead && tfUpper === 'THIS_YEAR' && !multiMonthActualRes;

      const [prevDamageRes, prevOhRes] = await Promise.all([
        queryDamageRecords({
          includeArchived: false,
          startDate: previousStartDate,
          endDate: previousEndDate,
          limit: 1000,
        }),
        needsPrevMonthOh
          ? financialStorage.listFixedOverhead({
              accountingPeriod: previousStartDate.slice(0, 7),
              status: 'ACTIVE',
            })
          : needsPrevYearOh
          ? financialStorage.listFixedOverhead({
              status: 'ACTIVE',
              expenseType: 'ACTUAL',
            })
          : Promise.resolve(null),
      ]);

      const rawPrevDamages: any[] = Array.isArray(prevDamageRes) ? prevDamageRes : (prevDamageRes?.records || []);
      const prevScopedIds = new Set(prevRepairs.map((r) => r.id));
      const prevScopedNums = new Set(prevRepairs.map((r) => r.repairNumber).filter(Boolean));
      const prevDamages = rawPrevDamages.filter((d: any) => {
        if (!hasCustomRepairScope) return true;
        if ((d.repairId && prevScopedIds.has(d.repairId)) || (d.repairNumber && prevScopedNums.has(d.repairNumber))) {
          return true;
        }
        if (
          technicianFilter &&
          technicianFilter !== 'ALL' &&
          (!branchFilter || branchFilter === 'ALL') &&
          (!brandFilter || brandFilter === 'ALL') &&
          (!statusFilter || statusFilter === 'ALL') &&
          (!paymentStatusFilter || paymentStatusFilter === 'ALL')
        ) {
          return d.staffId === technicianFilter;
        }
        return false;
      });
      const prevDmgCost = prevDamages.reduce((s: number, d: any) => s + Number(d.estimatedCost || 0), 0);

      let prevOverhead = 0;
      if (canViewCompanyOverhead) {
        if (needsPrevMonthOh && prevOhRes) {
          prevOverhead = roundFinancial(prevOhRes.summary.actualMonthlyOverhead, 2);
        } else if (tfUpper === 'THIS_YEAR') {
          const prevActual = multiMonthActualRes?.expenses || prevOhRes?.expenses || [];
          const pStartMonth = previousStartDate.slice(0, 7);
          const pEndMonth = previousEndDate.slice(0, 7);
          prevOverhead = roundFinancial(
            prevActual
              .filter((e) => e.accountingPeriod >= pStartMonth && e.accountingPeriod <= pEndMonth)
              .reduce((sum, e) => sum + e.monthlyEquivalent, 0),
            2
          );
        }
      }

      const prevDirect = roundFinancial(prevParts + prevDmgCost, 2);
      const prevGross = roundFinancial(prevRev - prevDirect, 2);
      const prevNet = roundFinancial(prevGross - prevOverhead, 2);
      const hasPriorActivity = prevRepairs.length > 0 || prevRev > 0 || prevOverhead > 0;

      const calcDelta = (curr: number, prev: number) =>
        Math.abs(prev) > 0.001 ? roundFinancial(((curr - prev) / Math.abs(prev)) * 100, 1) : null;

      comparison = {
        available: hasPriorActivity,
        previousLabel,
        previousRange: { startDate: previousStartDate, endDate: previousEndDate },
        revenuePctChange: hasPriorActivity ? calcDelta(grossRevenue, prevRev) : null,
        directCostPctChange: hasPriorActivity ? calcDelta(totalDirectCostsAll, prevDirect) : null,
        grossProfitPctChange: hasPriorActivity ? calcDelta(grossProfit, prevGross) : null,
        netProfitPctChange: hasPriorActivity ? calcDelta(netProfit, prevNet) : null,
        previousRevenue: roundFinancial(prevRev, 2),
        previousDirectCosts: prevDirect,
        previousGrossProfit: prevGross,
        previousNetProfit: prevNet,
        previousRepairsCount: prevRepairs.length,
      };
    }

    // Phase 1 Portfolio Summary (restricted to finance-authorized roles)
    const portfolioSummary = allocationWorkspace
      ? summarizePortfolioKPIs(allocationWorkspace.calculation)
      : null;

    // Convert Breakdown Maps to sorted Arrays
    const categoryBreakdown = Array.from(categoryStatsMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .map((c) => ({
        ...c,
        revenue: roundFinancial(c.revenue, 2),
        cost: roundFinancial(c.cost, 2),
        profit: roundFinancial(c.profit, 2),
        percentage: grossRevenue > 0 ? Math.round((c.revenue / grossRevenue) * 100) : 0,
        margin: c.revenue > 0 ? roundFinancial((c.profit / c.revenue) * 100, 1) : 0,
      }));

    const brandBreakdown = Array.from(brandStatsMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .map((b) => ({
        ...b,
        revenue: roundFinancial(b.revenue, 2),
        cost: roundFinancial(b.cost, 2),
        profit: roundFinancial(b.profit, 2),
        percentage: grossRevenue > 0 ? Math.round((b.revenue / grossRevenue) * 100) : 0,
      }));

    const technicianPerformance = Array.from(technicianStatsMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .map((t) => ({
        ...t,
        revenue: roundFinancial(t.revenue, 2),
        cost: roundFinancial(t.cost, 2),
        profit: roundFinancial(t.profit, 2),
      }));

    // Strategic Insights
    const mostProfitableCategory = categoryBreakdown.length > 0 ? categoryBreakdown[0] : null;
    const lowestProfitCategory = categoryBreakdown.length > 1 ? categoryBreakdown[categoryBreakdown.length - 1] : null;
    const topPerformingTechnician = technicianPerformance.length > 0 ? technicianPerformance[0] : null;

    return res.json({
      success: true,
      timeframe,
      reportingMonth: targetPeriodMonth,
      dateRange: { startDate, endDate },
      role: userRole,
      summary: {
        grossRevenue,
        estimatedBilled,
        outstandingReceivables,
        totalAdvanceCollected,
        totalSettlementCollected,
        totalPartsCost,
        totalDamageLoss,
        totalDirectCosts: totalDirectCostsAll,
        operatingExpenses,
        grossProfit,
        grossMarginPct,
        netProfit,
        profitMargin,
        netMarginPct,
        averageTicket,
        isMonthlyOrLongerScope,
        isOverheadRestricted: !canViewCompanyOverhead,
        totalRepairsCount: filteredRepairs.length,
        completedRepairsCount,
        paidRepairsCount,
        partialRepairsCount,
        unpaidRepairsCount,
        courierInTotal: roundFinancial(courierInTotal, 2),
        courierOutTotal: roundFinancial(courierOutTotal, 2),
        ...(canViewCompanyOverhead
          ? {
              fixedOverheadReference: {
                accountingPeriod: targetPeriodMonth,
                actualMonthlyOverhead: roundFinancial(periodOverheadSummary.actualMonthlyOverhead, 2),
                budgetedMonthlyOverhead: roundFinancial(periodOverheadSummary.budgetedMonthlyOverhead, 2),
                totalMonthlyOverhead: roundFinancial(periodOverheadSummary.totalMonthlyOverhead, 2),
              },
            }
          : {}),
        ...(portfolioSummary && allocationWorkspace
          ? {
              portfolioSummary: {
                ...portfolioSummary,
                allocationMethod: allocationWorkspace.calculation.method,
                isReconciled: allocationWorkspace.calculation.isReconciled,
              },
            }
          : {}),
      },
      comparison,
      trend,
      categoryBreakdown,
      brandBreakdown,
      technicianPerformance,
      insights: {
        mostProfitableCategory,
        lowestProfitCategory,
        topPerformingTechnician,
        damageLossImpact: totalDamageLoss,
        operatingExpensesImpact: operatingExpenses,
        partsCostRatio: grossRevenue > 0 ? Math.round((totalPartsCost / grossRevenue) * 100) : 0,
      },
    });
  } catch (err: any) {
    console.error('[REVENUE OVERVIEW ERROR]', err);
    return res.status(500).json({ error: 'Internal financial calculation failure: ' + (err.message || err) });
  }
});

// ============================================================================
// 2. GET /api/revenue/repairs — Granular Repair Profitability Ledger
// ============================================================================
router.get('/repairs', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const userRole = normalizeRole(currentUser.role || 'RECEPTIONIST');
    if (!REVENUE_VIEW_ROLES.includes(userRole)) {
      return res.status(403).json({ error: 'Forbidden: Access denied.' });
    }

    const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
    const limit = Math.min(100, Math.max(5, parseInt((req.query.limit as string) || '20', 10)));
    const search = ((req.query.search as string) || '').trim().toLowerCase();
    const timeframe = (req.query.timeframe as string) || 'ALL';
    const customStart = req.query.startDate as string;
    const customEnd = req.query.endDate as string;
    const reportingMonthParam = req.query.reportingMonth as string | undefined;
    const statusFilter = req.query.status as string;
    const paymentStatusFilter = req.query.paymentStatus as string;
    const brandFilter = req.query.brand as string;
    const techFilter = req.query.technicianId as string;
    const sortBy = (req.query.sortBy as string) || 'createdAt';
    const sortOrder = (req.query.sortOrder as string) === 'asc' ? 'asc' : 'desc';

    const { startDate, endDate } = getNepalDateRange(timeframe, customStart, customEnd, reportingMonthParam);

    const repairsBounds =
      timeframe.toUpperCase() === 'ALL' ? { startIso: null, endIso: null } : getUtcBufferedIsoBounds(startDate, endDate);

    // Query repairs from Supabase
    let query = supabaseAdmin
      .from('Repair')
      .select(`
        id,
        repairNumber,
        customerId,
        customerName,
        customerPhone,
        customerEmail,
        deviceBrand,
        deviceModel,
        problemDescription,
        status,
        priority,
        estimatedCost,
        advancePaid,
        totalPaid,
        paymentStatus,
        technicianId,
        branchId,
        partsUsed,
        receivingMethod,
        isCourierIn,
        courierInCharge,
        courierInPaymentStatus,
        isCourierOut,
        courierOutCharge,
        courierOutPaymentStatus,
        createdAt,
        updatedAt
      `)
      .order('createdAt', { ascending: false });

    if (repairsBounds.startIso) {
      query = query.gte('createdAt', repairsBounds.startIso);
    }
    if (repairsBounds.endIso) {
      query = query.lte('createdAt', repairsBounds.endIso);
    }

    if (techFilter && techFilter !== 'ALL') {
      query = query.eq('technicianId', techFilter);
    }

    const [
      { data: repairsData, error },
      { data: usersData },
      { data: inventoryItems },
      damageResult,
    ] = await Promise.all([
      query,
      supabaseAdmin.from('User').select('id, name, email, role'),
      supabaseAdmin.from('InventoryItem').select('id, purchasePrice'),
      initializeDamageStorage().then(() => queryDamageRecords({ includeArchived: false, limit: 2000 })),
    ]);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const rawList = Array.isArray(repairsData) ? repairsData : [];

    const staffMap = new Map<string, any>();
    (usersData || []).forEach((u) => staffMap.set(u.id, u));

    const inventoryMap = new Map<string, any>();
    (inventoryItems || []).forEach((item) => inventoryMap.set(item.id, item));

    const damageRecords = Array.isArray(damageResult) ? damageResult : (damageResult?.records || []);
    const damageByRepair = new Map<string, number>();
    damageRecords.forEach((d: any) => {
      const cost = Number(d.estimatedCost || 0);
      if (d.repairId) damageByRepair.set(d.repairId, (damageByRepair.get(d.repairId) || 0) + cost);
      if (d.repairNumber) damageByRepair.set(d.repairNumber, (damageByRepair.get(d.repairNumber) || 0) + cost);
    });

    // Transform and calculate repair-level profitability
    let enrichedList = rawList.map((r) => {
      const paid = Math.max(0, Number(r.totalPaid || 0));
      const est = Math.max(0, Number(r.estimatedCost || 0));
      const adv = Math.max(0, Number(r.advancePaid || 0));
      const balanceDue = roundFinancial(Math.max(0, est - paid), 2);
      const { partsCost, partsSummary } = extractPartsCost(r.partsUsed, est, inventoryMap);
      const damageCost = roundFinancial(damageByRepair.get(r.id) || damageByRepair.get(r.repairNumber) || 0, 2);
      const totalDirectCost = roundFinancial(partsCost + damageCost, 2);
      const grossProfit = roundFinancial(paid - totalDirectCost, 2);
      const profitMargin = paid > 0 ? roundFinancial((grossProfit / paid) * 100, 1) : 0;
      const technician = r.technicianId ? staffMap.get(r.technicianId)?.name || 'Former Staff' : 'Unassigned';

      return {
        id: r.id,
        repairNumber: r.repairNumber,
        customerId: r.customerId,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        customerEmail: r.customerEmail,
        deviceBrand: r.deviceBrand,
        deviceModel: r.deviceModel,
        problemDescription: r.problemDescription,
        category: classifyRepairCategory(r.problemDescription, r.deviceBrand),
        status: r.status,
        priority: r.priority,
        technicianId: r.technicianId,
        technicianName: technician,
        estimatedCost: est,
        advancePaid: adv,
        totalPaid: paid,
        balanceDue,
        paymentStatus: r.paymentStatus || (paid >= est && est > 0 ? 'PAID' : (paid > 0 ? 'PARTIAL' : 'UNPAID')),
        partsUsed: r.partsUsed,
        partsSummary,
        partsCost,
        damageCost,
        totalDirectCost,
        grossProfit,
        profitMargin,
        receivingMethod: r.receivingMethod,
        isCourierIn: r.isCourierIn,
        courierInCharge: r.courierInCharge,
        courierInPaymentStatus: r.courierInPaymentStatus,
        isCourierOut: r.isCourierOut,
        courierOutCharge: r.courierOutCharge,
        courierOutPaymentStatus: r.courierOutPaymentStatus,
        createdAt: r.createdAt,
        nepalDate: toNepalDate(r.createdAt),
      };
    });

    // Apply In-Memory Filtering
    enrichedList = enrichedList.filter((item) => {
      if (timeframe !== 'ALL') {
        if (startDate && item.nepalDate < startDate) return false;
        if (endDate && item.nepalDate > endDate) return false;
      }
      if (statusFilter && statusFilter !== 'ALL' && item.status !== statusFilter) {
        return false;
      }
      if (paymentStatusFilter && paymentStatusFilter !== 'ALL' && item.paymentStatus !== paymentStatusFilter) {
        return false;
      }
      if (brandFilter && brandFilter !== 'ALL' && !matchesBrandFilter(item.deviceBrand, brandFilter)) {
        return false;
      }
      if (search) {
        const matchSearch =
          (item.repairNumber || '').toLowerCase().includes(search) ||
          (item.customerName || '').toLowerCase().includes(search) ||
          (item.customerPhone || '').toLowerCase().includes(search) ||
          matchesDeviceSearchQuery(item.deviceBrand, item.deviceModel, search) ||
          (item.problemDescription || '').toLowerCase().includes(search) ||
          (item.technicianName || '').toLowerCase().includes(search);
        if (!matchSearch) return false;
      }
      return true;
    });

    // Sort deterministically with id tie-breaker
    enrichedList.sort((a: any, b: any) => {
      let valA = a[sortBy];
      let valB = b[sortBy];
      let diff = 0;
      if (typeof valA === 'string' || typeof valB === 'string') {
        diff = sortOrder === 'asc'
          ? String(valA || '').localeCompare(String(valB || ''))
          : String(valB || '').localeCompare(String(valA || ''));
      } else {
        valA = Number(valA || 0);
        valB = Number(valB || 0);
        diff = sortOrder === 'asc' ? valA - valB : valB - valA;
      }
      if (diff !== 0) return diff;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const totalCount = enrichedList.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / limit));
    const safePage = totalCount === 0 ? 1 : Math.min(page, totalPages);
    const startIndex = (safePage - 1) * limit;
    const paginatedList = enrichedList.slice(startIndex, startIndex + limit);

    // Summary of this filtered slice
    const totalFilteredRevenue = enrichedList.reduce((sum, item) => sum + item.totalPaid, 0);
    const totalFilteredProfit = enrichedList.reduce((sum, item) => sum + item.grossProfit, 0);
    const totalFilteredReceivables = enrichedList.reduce((sum, item) => sum + item.balanceDue, 0);

    return res.json({
      success: true,
      repairs: paginatedList,
      pagination: {
        page: safePage,
        limit,
        totalCount,
        totalPages,
      },
      sliceSummary: {
        totalFilteredRevenue,
        totalFilteredProfit,
        totalFilteredReceivables,
      },
    });
  } catch (err: any) {
    console.error('[REVENUE REPAIRS ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve repair profitability ledger.' });
  }
});

// ============================================================================
// 3. POST /api/revenue/payments — Record Repair Payment or Settlement
// ============================================================================
router.post('/payments', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { repairId, amount, method, reference, notes, type } = req.body || {};

    if (!isUuid(repairId)) {
      return res.status(400).json({ error: 'Valid repair UUID is required.' });
    }

    if (amount === undefined || amount === null || amount === '' || typeof amount === 'boolean') {
      return res.status(400).json({ error: 'Payment amount must be a valid finite number.' });
    }
    const rawPayAmount = Number(amount);
    if (!Number.isFinite(rawPayAmount) || rawPayAmount <= 0 || rawPayAmount > 100_000_000) {
      return res.status(400).json({ error: 'Payment amount must be greater than 0 and within valid financial bounds.' });
    }
    const payAmount = roundFinancial(rawPayAmount, 2);

    const normalizedMethod = String(method || 'CASH').trim().toUpperCase();
    if (!ALLOWED_PAYMENT_METHODS.has(normalizedMethod)) {
      return res.status(400).json({ error: 'Unsupported payment method.' });
    }

    const normalizedType = type ? String(type).trim().toUpperCase() : 'SETTLEMENT';
    if (!ALLOWED_PAYMENT_TYPES.has(normalizedType)) {
      return res.status(400).json({ error: 'Invalid payment type.' });
    }

    const normalizedRef = reference !== undefined && reference !== null ? String(reference).trim() : null;
    if (normalizedRef && normalizedRef.length > 120) {
      return res.status(400).json({ error: 'Payment reference must be 120 characters or fewer.' });
    }

    const normalizedNotes = notes !== undefined && notes !== null ? String(notes).trim() : null;
    if (normalizedNotes && normalizedNotes.length > 500) {
      return res.status(400).json({ error: 'Payment notes must be 500 characters or fewer.' });
    }

    // 1. Fetch current repair
    const { data: repair, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('*')
      .eq('id', repairId)
      .single();

    if (fetchErr || !repair) {
      return res.status(404).json({ error: 'Repair record not found.' });
    }

    // Duplicate/concurrent payment guard (10s window)
    const tenSecondsAgoIso = new Date(Date.now() - 10_000).toISOString();
    const { data: recentMatchingPayments } = await supabaseAdmin
      .from('Payment')
      .select('id, amount, method, reference, createdAt')
      .eq('repairId', repairId)
      .gte('createdAt', tenSecondsAgoIso);

    if (
      Array.isArray(recentMatchingPayments) &&
      recentMatchingPayments.some(
        (p: any) =>
          roundFinancial(Number(p.amount || 0), 2) === payAmount &&
          String(p.method || 'CASH').trim().toUpperCase() === normalizedMethod &&
          (!normalizedRef || String(p.reference || '').trim() === normalizedRef)
      )
    ) {
      return res.status(409).json({
        error: 'Duplicate payment submission detected. Please wait a few seconds before retrying.',
      });
    }

    const currentTotalPaid = Number(repair.totalPaid || 0);
    const currentEstCost = Number(repair.estimatedCost || 0);
    const newTotalPaid = roundFinancial(currentTotalPaid + payAmount, 2);
    const newPaymentStatus =
      newTotalPaid >= currentEstCost && currentEstCost > 0 ? 'PAID' : newTotalPaid > 0 ? 'PARTIAL' : 'UNPAID';

    // 2. Insert into Payment table (atomic step 1: abort if payment ledger insert fails)
    const paymentId = uuidv4();
    const { error: payInsertErr } = await supabaseAdmin
      .from('Payment')
      .insert({
        id: paymentId,
        repairId,
        amount: payAmount,
        method: normalizedMethod,
        reference: normalizedRef || null,
        createdAt: new Date().toISOString(),
      });

    if (payInsertErr) {
      console.error('[PAYMENT INSERT ERROR]', payInsertErr);
      return res.status(500).json({ error: 'Failed to persist payment ledger entry: ' + payInsertErr.message });
    }

    // 3. Update Repair table (rollback Payment row if Repair update fails)
    const updatePayload: any = {
      totalPaid: newTotalPaid,
      paymentStatus: newPaymentStatus,
      updatedAt: new Date().toISOString(),
    };

    if (normalizedType === 'ADVANCE' && Number(repair.advancePaid || 0) === 0) {
      updatePayload.advancePaid = payAmount;
    }

    const { error: repairUpdateErr } = await supabaseAdmin
      .from('Repair')
      .update(updatePayload)
      .eq('id', repairId);

    if (repairUpdateErr) {
      await supabaseAdmin.from('Payment').delete().eq('id', paymentId);
      return res.status(500).json({ error: 'Failed to update repair payment status: ' + repairUpdateErr.message });
    }

    // 4. Authoritative Audit Logs (Global + Financial Audit Trail)
    await logAudit({
      userId: currentUser.id,
      userName: currentUser.name,
      userRole: currentUser.role,
      action: 'PAYMENT_RECORDED',
      resource: 'Repair',
      resourceId: repairId,
      details: {
        repairNumber: repair.repairNumber,
        customerName: repair.customerName,
        paymentAmount: payAmount,
        previousTotalPaid: currentTotalPaid,
        newTotalPaid,
        method: normalizedMethod,
        type: normalizedType,
        reference: normalizedRef,
        notes: normalizedNotes,
        paymentStatus: newPaymentStatus,
      },
    });

    await financialStorage.recordPaymentAudit(
      {
        paymentId,
        repairId,
        repairNumber: repair.repairNumber,
        amount: payAmount,
        method: normalizedMethod,
        previousTotalPaid: currentTotalPaid,
        newTotalPaid,
        paymentStatus: newPaymentStatus,
        notes: normalizedNotes,
      },
      getActor(req)
    );

    // 5. Broadcast real-time change
    broadcastServerChange('repair', 'UPDATE', repairId, {
      totalPaid: newTotalPaid,
      paymentStatus: newPaymentStatus,
    });

    return res.json({
      success: true,
      message: `Payment of ${formatNPR(payAmount)} recorded successfully for ${repair.repairNumber}.`,
      payment: {
        id: paymentId,
        repairId,
        amount: payAmount,
        method: normalizedMethod,
        reference: normalizedRef,
        newTotalPaid,
        paymentStatus: newPaymentStatus,
      },
    });
  } catch (err: any) {
    console.error('[RECORD PAYMENT ERROR]', err);
    return res.status(500).json({ error: 'Failed to record payment.' });
  }
});

// ============================================================================
// 4. GET /api/revenue/transactions — Financial Transaction Journal
// ============================================================================
router.get('/transactions', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const userRole = normalizeRole(currentUser.role || 'RECEPTIONIST');
    if (!REVENUE_VIEW_ROLES.includes(userRole)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Fetch payments and recent repairs
    const { data: payments } = await supabaseAdmin
      .from('Payment')
      .select('*')
      .order('createdAt', { ascending: false })
      .order('id', { ascending: false })
      .limit(2000);

    const { data: repairs } = await supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, customerName, customerPhone, deviceBrand, deviceModel, totalPaid, advancePaid, estimatedCost, paymentStatus, createdAt, createdById')
      .order('createdAt', { ascending: false })
      .order('id', { ascending: false })
      .limit(2000);

    const repairMap = new Map<string, any>();
    (repairs || []).forEach(r => repairMap.set(r.id, r));

    // Construct unified ledger & track Payment totals per repairId so intake advances are never dropped
    const ledger: any[] = [];
    const recordedPaymentTotalsByRepair = new Map<string, number>();

    (payments || []).forEach(p => {
      const rep = repairMap.get(p.repairId);
      const amt = roundFinancial(Number(p.amount || 0), 2);
      if (p.repairId) {
        recordedPaymentTotalsByRepair.set(
          p.repairId,
          (recordedPaymentTotalsByRepair.get(p.repairId) || 0) + amt
        );
      }
      ledger.push({
        id: p.id,
        date: p.createdAt,
        nepalDate: toNepalDate(p.createdAt),
        type: 'PAYMENT_RECEIVED',
        repairNumber: rep ? rep.repairNumber : 'REPAIR-DIRECT',
        customerName: rep ? rep.customerName : 'Walk-in Customer',
        customerPhone: rep ? rep.customerPhone : '',
        description: `Customer payment for ${rep ? formatDeviceName(rep.deviceBrand, rep.deviceModel).fullName : 'Repair Service'}`,
        amount: amt,
        method: p.method || 'CASH',
        reference: p.reference || 'N/A',
        status: 'COMPLETED',
      });
    });

    // Reconcile intake advance / direct counter collections not represented in Payment rows
    (repairs || []).forEach(r => {
      const totalPaid = roundFinancial(Number(r.totalPaid || 0), 2);
      const recordedPaymentsSum = roundFinancial(recordedPaymentTotalsByRepair.get(r.id) || 0, 2);
      const unloggedCollection = roundFinancial(totalPaid - recordedPaymentsSum, 2);
      if (unloggedCollection > 0.01) {
        ledger.push({
          id: `tx-${r.id}`,
          date: r.createdAt,
          nepalDate: toNepalDate(r.createdAt),
          type: recordedPaymentsSum > 0 ? 'INTAKE_ADVANCE' : 'INTAKE_COLLECTION',
          repairNumber: r.repairNumber,
          customerName: r.customerName,
          customerPhone: r.customerPhone,
          description: `${recordedPaymentsSum > 0 ? 'Intake advance' : 'Repair collection'} for ${formatDeviceName(r.deviceBrand, r.deviceModel).fullName}`,
          amount: unloggedCollection,
          method: 'CASH / DIRECT',
          reference: r.repairNumber,
          status: 'COMPLETED',
        });
      }
    });

    ledger.sort((a, b) => {
      const diff = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (diff !== 0) return diff;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const pageParam = req.query.page;
    const limitParam = req.query.limit;
    const isPaginated = pageParam !== undefined || limitParam !== undefined;

    if (isPaginated) {
      const limitNum = Math.min(200, Math.max(1, parseInt(String(limitParam || '35'), 10) || 35));
      const requestedPage = Math.max(1, parseInt(String(pageParam || '1'), 10) || 1);
      const total = ledger.length;
      const totalPages = Math.max(1, Math.ceil(total / limitNum));
      const safePage = total === 0 ? 1 : Math.min(requestedPage, totalPages);
      const offset = (safePage - 1) * limitNum;
      return res.json({
        success: true,
        transactions: ledger.slice(offset, offset + limitNum),
        count: total,
        pagination: {
          page: safePage,
          limit: limitNum,
          total,
          totalPages,
        },
      });
    }

    return res.json({
      success: true,
      transactions: ledger,
      count: ledger.length,
    });
  } catch (err: any) {
    console.error('[TRANSACTIONS ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve transaction journal.' });
  }
});

// ============================================================================
// PHASE 1 FINANCIAL FOUNDATION ENDPOINTS
// Strictly protected by REVENUE_ANALYTICS_ROLES (SUPER_ADMIN, ADMIN)
// ============================================================================

function getActor(req: AuthRequest) {
  return {
    id: req.user?.id || null,
    name: req.user?.name || req.user?.email || 'Staff',
    role: req.user?.role || null,
  };
}

// 5. GET /api/revenue/catalog-sources — Existing RepairPrice, Product & InventoryItem catalog bridge
router.get('/catalog-sources', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (_req: AuthRequest, res: Response) => {
  try {
    const [repairPricesRes, productsRes, inventoryRes] = await Promise.all([
      supabaseAdmin
        .from('RepairPrice')
        .select('id, brand, model, category, serviceName, problem, price, status')
        .eq('status', 'ACTIVE')
        .limit(400),
      supabaseAdmin
        .from('Product')
        .select('id, name, category, price, discountPrice, stockQuantity')
        .limit(300),
      supabaseAdmin
        .from('InventoryItem')
        .select('id, name, brand, model, sku, category, purchasePrice, sellingPrice, status')
        .eq('status', 'ACTIVE')
        .limit(400),
    ]);

    return res.json({
      success: true,
      repairServices: Array.isArray(repairPricesRes.data) ? repairPricesRes.data : [],
      products: Array.isArray(productsRes.data) ? productsRes.data : [],
      inventoryItems: Array.isArray(inventoryRes.data) ? inventoryRes.data : [],
    });
  } catch (err: any) {
    console.error('[CATALOG SOURCES ERROR]', err);
    return res.status(500).json({ error: 'Failed to load existing catalog items.' });
  }
});

// 6. UNIT ECONOMICS ROUTES
router.get('/unit-economics', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const reportingMonth = (req.query.reportingMonth as string) || getCurrentNepalMonth();
    const category = (req.query.category as string) || 'ALL';
    const volumeClassification = ((req.query.volumeClassification as string) || 'ALL') as 'ALL' | VolumeClassification;
    const includeInactive = req.query.includeInactive === 'true';

    const items = await financialStorage.listUnitEconomics({
      reportingMonth,
      category,
      volumeClassification,
      includeInactive,
    });

    return res.json({ success: true, reportingMonth, items });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to fetch unit economics records.' });
  }
});

router.post('/unit-economics', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const created = await financialStorage.createUnitEconomics(req.body, getActor(req));
    return res.status(201).json({ success: true, item: created });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to create unit economics record.' });
  }
});

router.put('/unit-economics/:id', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const updated = await financialStorage.updateUnitEconomics(req.params.id, req.body, getActor(req));
    return res.json({ success: true, item: updated });
  } catch (err: any) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    return res.status(status).json({ error: err.message || 'Failed to update unit economics record.' });
  }
});

router.delete('/unit-economics/:id', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const archived = await financialStorage.archiveUnitEconomics(req.params.id, getActor(req));
    return res.json({ success: true, item: archived });
  } catch (err: any) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    return res.status(status).json({ error: err.message || 'Failed to archive unit economics record.' });
  }
});

// 7. MONTHLY FIXED OVERHEAD ROUTES
router.get('/overhead', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const accountingPeriod = (req.query.accountingPeriod as string) || getCurrentNepalMonth();
    const category = (req.query.category as string) || 'ALL';
    const status = ((req.query.status as string) || 'ALL') as 'ALL' | OverheadStatus;
    const expenseType = ((req.query.expenseType as string) || 'ALL') as 'ALL' | ExpenseType;

    const result = await financialStorage.listFixedOverhead({
      accountingPeriod,
      category,
      status,
      expenseType,
    });

    return res.json({ success: true, accountingPeriod, ...result });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to fetch monthly fixed overhead.' });
  }
});

router.post('/overhead', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const created = await financialStorage.createFixedOverhead(req.body, getActor(req));
    return res.status(201).json({ success: true, item: created });
  } catch (err: any) {
    const status = String(err.message || '').includes('Duplicate') ? 409 : 400;
    return res.status(status).json({ error: err.message || 'Failed to create overhead expense.' });
  }
});

router.put('/overhead/:id', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const updated = await financialStorage.updateFixedOverhead(req.params.id, req.body, getActor(req));
    return res.json({ success: true, item: updated });
  } catch (err: any) {
    const msg = String(err.message || '');
    const status = msg.includes('not found') ? 404 : msg.includes('Duplicate') ? 409 : 400;
    return res.status(status).json({ error: msg || 'Failed to update overhead expense.' });
  }
});

router.patch('/overhead/:id/status', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const nextStatus = req.body?.status as OverheadStatus;
    if (!['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid overhead status. Expected ACTIVE, INACTIVE, or ARCHIVED.' });
    }
    const updated = await financialStorage.updateFixedOverhead(req.params.id, { status: nextStatus }, getActor(req));
    return res.json({ success: true, item: updated });
  } catch (err: any) {
    const msg = String(err.message || '');
    const status = msg.includes('not found') ? 404 : msg.includes('Duplicate') ? 409 : 400;
    return res.status(status).json({ error: msg || 'Failed to update overhead status.' });
  }
});

// 8. MULTI-PRODUCT OVERHEAD ALLOCATION ENGINE ROUTES
router.get('/allocation', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const reportingMonth = (req.query.reportingMonth as string) || getCurrentNepalMonth();
    const expenseTypeScope = req.query.expenseTypeScope as 'ALL' | ExpenseType | undefined;
    const volumeScope = req.query.volumeScope as 'ALL' | VolumeClassification | undefined;

    const workspace = await financialStorage.getAllocationWorkspace({
      reportingMonth,
      expenseTypeScope,
      volumeScope,
    });

    return res.json({ success: true, ...workspace });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to load overhead allocation workspace.' });
  }
});

router.put('/allocation', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const {
      reportingMonth,
      method,
      targetUnitEconomicsId,
      customPercentages,
      expenseTypeScope,
      volumeScope,
      notes,
    } = req.body || {};

    if (!['SINGLE_PRODUCT', 'CUSTOM_PERCENTAGE', 'REVENUE_WEIGHTED', 'VOLUME_WEIGHTED'].includes(method)) {
      return res.status(400).json({ error: 'Invalid overhead allocation method.' });
    }

    const result = await financialStorage.saveAllocationConfig(
      {
        reportingMonth: reportingMonth || getCurrentNepalMonth(),
        method: method as AllocationMethod,
        targetUnitEconomicsId,
        customPercentages,
        expenseTypeScope,
        volumeScope,
        notes,
      },
      getActor(req)
    );

    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to save overhead allocation.' });
  }
});

// 9. HISTORICAL SNAPSHOTS & FINANCIAL AUDIT LOG ROUTES
router.get('/snapshots', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const reportingMonth = (req.query.reportingMonth as string) || 'ALL';
    const snapshots = await financialStorage.listSnapshots(reportingMonth);
    return res.json({ success: true, snapshots });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to list historical snapshots.' });
  }
});

router.post('/snapshots', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { reportingMonth, label, expenseTypeScope, volumeScope } = req.body || {};
    const snapshot = await financialStorage.createFinancialSnapshot(
      {
        reportingMonth: reportingMonth || getCurrentNepalMonth(),
        label,
        expenseTypeScope,
        volumeScope,
      },
      getActor(req)
    );
    return res.status(201).json({ success: true, snapshot });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to create financial snapshot.' });
  }
});

router.get('/audit-logs', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const limit = parseInt(String(req.query.limit || '100'), 10) || 100;
    const events = await financialStorage.listFinancialAuditEvents(limit);
    return res.json({ success: true, events });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to load financial audit trail.' });
  }
});

// 10. PHASE 2 STRUCTURED FINANCIAL REPORTS ENDPOINT
router.get('/reports', authenticate, authorize(REVENUE_ANALYTICS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const reportingMonthRaw = String(req.query.reportingMonth || getCurrentNepalMonth()).trim();
    const reportingMonth = isValidReportingMonth(reportingMonthRaw) ? reportingMonthRaw : getCurrentNepalMonth();

    const [yrStr, moStr] = reportingMonth.split('-');
    const yr = parseInt(yrStr, 10);
    const mo = parseInt(moStr, 10);
    const prevMo = mo === 1 ? 12 : mo - 1;
    const prevYr = mo === 1 ? yr - 1 : yr;
    const previousMonth = `${prevYr}-${String(prevMo).padStart(2, '0')}`;

    // Repair ledger actuals for reportingMonth (Asia/Kathmandu dates, UTC-buffered DB scan)
    const { startDate, endDate } = getNepalDateRange('SELECTED_MONTH', undefined, undefined, reportingMonth);
    const reportBounds = getUtcBufferedIsoBounds(startDate, endDate);
    let reportRepairQuery = supabaseAdmin
      .from('Repair')
      .select('id, totalPaid, estimatedCost, partsUsed, problemDescription, deviceBrand, createdAt, status');
    if (reportBounds.startIso) {
      reportRepairQuery = reportRepairQuery.gte('createdAt', reportBounds.startIso);
    }
    if (reportBounds.endIso) {
      reportRepairQuery = reportRepairQuery.lte('createdAt', reportBounds.endIso);
    }

    const [
      currentWorkspace,
      previousWorkspace,
      allOverheadData,
      allUnitEconomics,
      { data: repairsInDb },
      { data: inventoryItems },
    ] = await Promise.all([
      financialStorage.getAllocationWorkspace({ reportingMonth }),
      financialStorage.getAllocationWorkspace({ reportingMonth: previousMonth }),
      financialStorage.listFixedOverhead({ status: 'ALL' }),
      financialStorage.listUnitEconomics({ reportingMonth: 'ALL', includeInactive: false }),
      reportRepairQuery,
      supabaseAdmin.from('InventoryItem').select('id, purchasePrice'),
    ]);

    const inventoryMap = new Map<string, any>();
    (inventoryItems || []).forEach((it: any) => inventoryMap.set(it.id, it));

    const monthRepairs = (repairsInDb || []).filter((r: any) => {
      const d = toNepalDate(r.createdAt);
      return d && d >= startDate && d <= endDate;
    });
    const repairActualRevenue = roundFinancial(
      monthRepairs.reduce((s: number, r: any) => s + Math.max(0, Number(r.totalPaid || 0)), 0),
      2
    );
    const repairPartsCost = roundFinancial(
      monthRepairs.reduce(
        (s: number, r: any) => s + extractPartsCost(r.partsUsed, Number(r.estimatedCost || 0), inventoryMap).partsCost,
        0
      ),
      2
    );

    const calc = currentWorkspace.calculation;
    const prevCalc = previousWorkspace.calculation;

    // 1. Revenue Report (Strict separation of Actual vs Projected)
    const actualLines = calc.lines.filter((l) => l.volumeClassification === 'ACTUAL');
    const projectedLines = calc.lines.filter((l) => l.volumeClassification === 'PROJECTED');
    const actualPortfolioRevenue = roundFinancial(actualLines.reduce((s, l) => s + l.monthlyRevenue, 0), 2);
    const projectedPortfolioRevenue = roundFinancial(projectedLines.reduce((s, l) => s + l.monthlyRevenue, 0), 2);

    const periodTrendMap = new Map<string, { reportingMonth: string; actualRevenue: number; projectedRevenue: number; totalRevenue: number; directCosts: number; totalUnits: number }>();
    for (const line of allUnitEconomics) {
      const m = line.reportingMonth;
      const entry = periodTrendMap.get(m) || {
        reportingMonth: m,
        actualRevenue: 0,
        projectedRevenue: 0,
        totalRevenue: 0,
        directCosts: 0,
        totalUnits: 0,
      };
      const rev = line.sellingPricePerUnit * line.monthlyVolume;
      const dc = line.directCostPerUnit * line.monthlyVolume;
      if (line.volumeClassification === 'PROJECTED') {
        entry.projectedRevenue += rev;
      } else {
        entry.actualRevenue += rev;
      }
      entry.totalRevenue += rev;
      entry.directCosts += dc;
      entry.totalUnits += line.monthlyVolume;
      periodTrendMap.set(m, entry);
    }

    // 2. Direct Cost Report
    const directCostLines = currentWorkspace.unitEconomicsLines.map((raw) => {
      const calculatedLine = calc.lines.find((l) => l.id === raw.id);
      const prevLine = prevCalc.lines.find((l) => l.name === raw.name || (raw.sku && l.sku === raw.sku));
      return {
        id: raw.id,
        name: raw.name,
        sku: raw.sku || null,
        category: raw.category,
        volumeClassification: raw.volumeClassification,
        directCostMode: raw.directCostMode,
        directCostPerUnit: raw.directCostPerUnit,
        monthlyVolume: raw.monthlyVolume,
        totalDirectCost: calculatedLine ? calculatedLine.monthlyDirectCosts : raw.directCostPerUnit * raw.monthlyVolume,
        components: {
          sparePartCost: raw.sparePartCost,
          inboundTransportCost: raw.inboundTransportCost,
          customsImportCost: raw.customsImportCost,
          packagingCost: raw.packagingCost,
          adhesiveOcaCost: raw.adhesiveOcaCost,
          consumablesCost: raw.consumablesCost,
          otherDirectCost: raw.otherDirectCost,
          extraCostComponents: raw.extraCostComponents || [],
        },
        previousPeriodDirectCostPerUnit: prevLine ? prevLine.directCostPerUnit : null,
        previousPeriodTotalDirectCost: prevLine ? prevLine.monthlyDirectCosts : null,
      };
    });

    // 3. Fixed Overhead Report (Category breakdown, Monthly vs Annual treatment, Multi-month history)
    const overheadHistoryMap = new Map<string, { accountingPeriod: string; actualMonthly: number; budgetedMonthly: number; totalMonthly: number; activeItems: number }>();
    for (const exp of allOverheadData.expenses) {
      if (exp.status !== 'ACTIVE') continue;
      const bucket = overheadHistoryMap.get(exp.accountingPeriod) || {
        accountingPeriod: exp.accountingPeriod,
        actualMonthly: 0,
        budgetedMonthly: 0,
        totalMonthly: 0,
        activeItems: 0,
      };
      if (exp.expenseType === 'ACTUAL') {
        bucket.actualMonthly += exp.monthlyEquivalent;
      } else {
        bucket.budgetedMonthly += exp.monthlyEquivalent;
      }
      bucket.totalMonthly += exp.monthlyEquivalent;
      bucket.activeItems += 1;
      overheadHistoryMap.set(exp.accountingPeriod, bucket);
    }

    const monthlyOverheadItems = currentWorkspace.overheadSummary.items.map((item) => ({
      ...item,
      conversionFormula: item.frequency === 'ANNUAL' ? 'Annual Amount / 12' : 'Direct Monthly',
    }));

    // 4. Allocation Report
    const allocationReport = {
      method: calc.method,
      totalOverhead: calc.totalOverhead,
      allocatedOverhead: calc.allocatedOverhead,
      unallocatedOverhead: calc.unallocatedOverhead,
      reconciledTotal: calc.reconciledTotal,
      isReconciled: calc.isReconciled,
      totalPercentageAssigned: calc.totalPercentageAssigned,
      expenseTypeScope: currentWorkspace.expenseTypeScope,
      volumeScope: currentWorkspace.volumeScope,
      lines: calc.lines.map((l) => ({
        id: l.id,
        name: l.name,
        sku: l.sku,
        volumeClassification: l.volumeClassification,
        allocationPercentage: l.allocationPercentage,
        allocatedOverhead: l.allocatedOverhead,
        allocatedOverheadPerUnit: l.allocatedOverheadPerUnit,
      })),
    };

    // 5. Profitability Report
    const profitabilityReport = {
      companySummary: calc.companySummary,
      previousCompanySummary: prevCalc.lines.length > 0 || prevCalc.totalOverhead > 0 ? prevCalc.companySummary : null,
      lines: calc.lines,
    };

    return res.json({
      success: true,
      reportingMonth,
      previousMonth,
      revenueReport: {
        repairActualRevenue,
        repairTicketsCount: monthRepairs.length,
        actualPortfolioRevenue,
        projectedPortfolioRevenue,
        totalPortfolioRevenue: roundFinancial(calc.companySummary.totalRevenue, 2),
        byProduct: calc.lines.map((l) => ({
          id: l.id,
          name: l.name,
          sku: l.sku,
          category: l.category,
          volumeClassification: l.volumeClassification,
          units: l.monthlyVolume,
          sellingPricePerUnit: l.sellingPricePerUnit,
          revenue: l.monthlyRevenue,
        })),
        byPeriod: Array.from(periodTrendMap.values()).sort((a, b) => a.reportingMonth.localeCompare(b.reportingMonth)),
      },
      directCostReport: {
        repairPartsCost,
        totalPortfolioDirectCosts: roundFinancial(calc.companySummary.totalDirectCosts, 2),
        previousPeriodDirectCosts: prevCalc.lines.length > 0 ? roundFinancial(prevCalc.companySummary.totalDirectCosts, 2) : null,
        lines: directCostLines,
      },
      fixedOverheadReport: {
        summary: currentWorkspace.overheadSummary,
        items: monthlyOverheadItems,
        history: Array.from(overheadHistoryMap.values()).sort((a, b) => b.accountingPeriod.localeCompare(a.accountingPeriod)),
      },
      allocationReport,
      profitabilityReport,
    });
  } catch (err: any) {
    console.error('[REVENUE REPORTS ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to generate structured financial reports.' });
  }
});

export default router;
