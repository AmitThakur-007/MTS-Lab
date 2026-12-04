// api/_server/services/repairStatsService.ts
import { supabaseAdmin } from '../config/supabase';
import { normalizeRole } from '../middleware/rbac';

export const NEPAL_TIMEZONE = 'Asia/Kathmandu';
export const NPT_OFFSET_MINUTES = 5 * 60 + 45; // +345 mins
export const NPT_OFFSET_MS = NPT_OFFSET_MINUTES * 60 * 1000;

export type DateFilterPreset = 'ALL' | 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

export function getNepalCalendarInfo(refDate: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: NEPAL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour12: false
  });
  const parts = formatter.formatToParts(refDate);
  const y = parseInt(parts.find(p => p.type === 'year')?.value || '2026', 10);
  const m = parseInt(parts.find(p => p.type === 'month')?.value || '01', 10);
  const d = parseInt(parts.find(p => p.type === 'day')?.value || '01', 10);

  const pad = (n: number) => String(n).padStart(2, '0');
  const todayNpt = `${y}-${pad(m)}-${pad(d)}`;

  const todayMidnightUtc = Date.UTC(y, m - 1, d) - NPT_OFFSET_MS;

  const yesterdayDate = new Date(todayMidnightUtc - 24 * 60 * 60 * 1000 + NPT_OFFSET_MS);
  const yesterdayNpt = `${yesterdayDate.getUTCFullYear()}-${pad(yesterdayDate.getUTCMonth() + 1)}-${pad(yesterdayDate.getUTCDate())}`;

  const dow = new Date(todayMidnightUtc + NPT_OFFSET_MS).getUTCDay();
  const daysSinceMonday = (dow === 0 ? 6 : dow - 1);
  const weekStartDate = new Date(todayMidnightUtc - daysSinceMonday * 24 * 60 * 60 * 1000 + NPT_OFFSET_MS);
  const weekEndDate = new Date(todayMidnightUtc + (6 - daysSinceMonday) * 24 * 60 * 60 * 1000 + NPT_OFFSET_MS);
  const weekStartNpt = `${weekStartDate.getUTCFullYear()}-${pad(weekStartDate.getUTCMonth() + 1)}-${pad(weekStartDate.getUTCDate())}`;
  const weekEndNpt = `${weekEndDate.getUTCFullYear()}-${pad(weekEndDate.getUTCMonth() + 1)}-${pad(weekEndDate.getUTCDate())}`;

  const monthStartNpt = `${y}-${pad(m)}-01`;
  const lastDayDate = new Date(Date.UTC(y, m, 0));
  const monthEndNpt = `${y}-${pad(m)}-${pad(lastDayDate.getUTCDate())}`;

  return {
    todayNpt,
    yesterdayNpt,
    weekStartNpt,
    weekEndNpt,
    monthStartNpt,
    monthEndNpt
  };
}

export function getNptIsoBoundsForPreset(
  preset: DateFilterPreset,
  customStart?: string,
  customEnd?: string,
  refDate: Date = new Date()
): { startIso: string | null; endIso: string | null } {
  if (preset === 'ALL') {
    return { startIso: null, endIso: null };
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: NEPAL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour12: false
  });
  const parts = formatter.formatToParts(refDate);
  const y = parseInt(parts.find(p => p.type === 'year')?.value || '2026', 10);
  const m = parseInt(parts.find(p => p.type === 'month')?.value || '01', 10);
  const d = parseInt(parts.find(p => p.type === 'day')?.value || '01', 10);

  const nptMidnightToUtc = (year: number, month: number, day: number) => {
    return Date.UTC(year, month - 1, day) - NPT_OFFSET_MS;
  };

  const todayMidnightUtc = nptMidnightToUtc(y, m, d);
  const tomorrowMidnightUtc = todayMidnightUtc + 24 * 60 * 60 * 1000;

  if (preset === 'TODAY') {
    return {
      startIso: new Date(todayMidnightUtc).toISOString(),
      endIso: new Date(tomorrowMidnightUtc).toISOString()
    };
  }

  if (preset === 'YESTERDAY') {
    const yesterdayMidnightUtc = todayMidnightUtc - 24 * 60 * 60 * 1000;
    return {
      startIso: new Date(yesterdayMidnightUtc).toISOString(),
      endIso: new Date(todayMidnightUtc).toISOString()
    };
  }

  if (preset === 'THIS_WEEK') {
    // Current calendar week, Monday through Sunday
    const dow = new Date(todayMidnightUtc + NPT_OFFSET_MS).getUTCDay();
    const daysSinceMonday = (dow === 0 ? 6 : dow - 1);
    const weekStartUtc = todayMidnightUtc - daysSinceMonday * 24 * 60 * 60 * 1000;
    const nextWeekStartUtc = weekStartUtc + 7 * 24 * 60 * 60 * 1000;
    return {
      startIso: new Date(weekStartUtc).toISOString(),
      endIso: new Date(nextWeekStartUtc).toISOString()
    };
  }

  if (preset === 'THIS_MONTH') {
    const monthStartUtc = nptMidnightToUtc(y, m, 1);
    const nextMonthStartUtc = nptMidnightToUtc(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1);
    return {
      startIso: new Date(monthStartUtc).toISOString(),
      endIso: new Date(nextMonthStartUtc).toISOString()
    };
  }

  if (preset === 'CUSTOM') {
    if (!customStart && !customEnd) return { startIso: null, endIso: null };
    let startIso: string | null = null;
    let endIso: string | null = null;

    if (customStart) {
      if (customStart.includes('T')) {
        startIso = new Date(customStart).toISOString();
      } else {
        const [sy, sm, sd] = customStart.split('-').map(Number);
        if (!isNaN(sy) && !isNaN(sm) && !isNaN(sd)) {
          startIso = new Date(nptMidnightToUtc(sy, sm, sd)).toISOString();
        }
      }
    }
    if (customEnd) {
      if (customEnd.includes('T')) {
        endIso = new Date(customEnd).toISOString();
      } else {
        const [ey, em, ed] = customEnd.split('-').map(Number);
        if (!isNaN(ey) && !isNaN(em) && !isNaN(ed)) {
          // Half-open bound: start of day following customEnd (00:00:00 NPT)
          endIso = new Date(nptMidnightToUtc(ey, em, ed) + 24 * 60 * 60 * 1000).toISOString();
        }
      }
    }
    return { startIso, endIso };
  }

  return { startIso: null, endIso: null };
}

export interface ComputeRepairStatsParams {
  preset?: DateFilterPreset;
  startDate?: string;
  endDate?: string;
  technicianId?: string;
  branchId?: string;
  userRole?: string;
  userId?: string;
}

const RESTRICTED_BASIC_TECH_ROLES = new Set(['TECHNICIAN', 'TECHNICAL_ASSISTANT']);

export async function computeRepairDashboardStats(params: ComputeRepairStatsParams) {
  const {
    preset = 'ALL',
    startDate,
    endDate,
    technicianId,
    branchId,
    userRole = 'SUPER_ADMIN',
    userId
  } = params;

  const calInfo = getNepalCalendarInfo();
  const { startIso, endIso } = getNptIsoBoundsForPreset(preset, startDate, endDate);
  const normalizedUserRole = normalizeRole(userRole);
  const isBasicTech = RESTRICTED_BASIC_TECH_ROLES.has(normalizedUserRole);

  // Batch-fetch all matching repairs to bypass PostgREST default 1000-row cap
  const allRecords: any[] = [];
  const BATCH_SIZE = 1000;
  let offset = 0;

  while (true) {
    let query = supabaseAdmin
      .from('Repair')
      .select('id, status, priority, estimatedCost, advancePaid, totalPaid, createdAt, updatedAt, technicianId, branchId, expectedCompletionDate')
      .order('createdAt', { ascending: false })
      .range(offset, offset + BATCH_SIZE - 1);

    if (branchId && branchId !== 'ALL') {
      query = query.eq('branchId', String(branchId));
    }
    if (isBasicTech && userId) {
      query = query.eq('technicianId', String(userId));
      query = query.not('status', 'in', '("CANCELLED","CANNOT_REPAIR")');
    } else if (technicianId && technicianId !== 'ALL') {
      if (String(technicianId).toLowerCase() === 'unassigned' || technicianId === 'null') {
        query = query.is('technicianId', null);
      } else {
        query = query.eq('technicianId', String(technicianId));
      }
    }
    if (startIso) {
      query = query.gte('createdAt', startIso);
    }
    if (endIso) {
      query = query.lt('createdAt', endIso);
    }

    const { data: batch, error } = await query;
    if (error) {
      throw error;
    }
    if (!batch || batch.length === 0) break;
    allRecords.push(...batch);
    if (batch.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
  }

  // Canonical Status Sets
  const PENDING_LIST = ['PENDING'];
  const RECEIVED_LIST = ['RECEIVED'];
  const IN_PROGRESS_LIST = ['IN_PROCESS', 'IN_PROGRESS', 'DIAGNOSING', 'WAITING_FOR_PARTS', 'TESTING', 'REPAIRING'];
  const REPAIRED_LIST = ['REPAIRED', 'REPROBLEM_FIXED', 'WARRANTY_FIXED'];
  const READY_LIST = ['READY_FOR_PICKUP', 'READY', 'READY_FOR_DELIVERY'];
  const REPAIRED_OR_READY_LIST = [...REPAIRED_LIST, ...READY_LIST];
  const DELIVERED_LIST = ['DELIVERED', 'COMPLETED', 'DISPATCHED_VIA_COURIER', 'COURIER_DISPATCHED'];
  const RE_PROBLEM_LIST = ['RE_PROBLEM', 'REPROBLEM'];
  const CANNOT_REPAIR_LIST = ['CANNOT_REPAIR'];
  const CANCELLED_LIST = ['CANCELLED'];

  // 1. Authoritative System-Wide Accumulators
  let totalRecords = 0;
  let activeRepairs = 0;
  let pending = 0;
  let received = 0;
  let inProgress = 0;
  let repaired = 0;
  let ready = 0;
  let delivered = 0;
  let reProblem = 0;
  let cannotRepair = 0;
  let cancelledOnly = 0;
  let unassigned = 0;
  let assigned = 0;
  let urgentPriorityCount = 0;
  let highPriorityCount = 0;
  let estimatedTotalSum = 0;
  let totalPaidSum = 0;
  let pendingReceivables = 0;

  // 2. Personal / User-Assigned Accumulators (for the authenticated user or requested technician)
  const targetUserId = userId || (technicianId && technicianId !== 'ALL' && technicianId !== 'unassigned' ? technicianId : null);
  let myAssignedTotal = 0;
  let myActiveTotal = 0;
  let myInProgress = 0;
  let myWaitingParts = 0;
  let myPending = 0;
  let myRepaired = 0;
  let myDelivered = 0;
  let myUrgent = 0;
  let myHigh = 0;
  let myMedium = 0;
  let myOverdue = 0;
  let myReProblem = 0;

  const nowMs = Date.now();

  for (const r of allRecords) {
    totalRecords++;
    const s = (r.status || '').toUpperCase().trim();
    const p = (r.priority || 'NORMAL').toUpperCase().trim();

    const isDelivered = DELIVERED_LIST.includes(s);
    const isCancelledOnly = CANCELLED_LIST.includes(s);
    const isCannotRepair = CANNOT_REPAIR_LIST.includes(s);
    const isCancelledAny = isCancelledOnly || isCannotRepair;
    const isActive = !isDelivered && !isCancelledAny;

    if (isActive) {
      activeRepairs++;
      if (!r.technicianId) {
        unassigned++;
      } else {
        assigned++;
      }
      if (p === 'URGENT') urgentPriorityCount++;
      if (p === 'HIGH') highPriorityCount++;
    }

    if (PENDING_LIST.includes(s)) {
      pending++;
    } else if (RECEIVED_LIST.includes(s)) {
      received++;
    } else if (IN_PROGRESS_LIST.includes(s)) {
      inProgress++;
    } else if (REPAIRED_LIST.includes(s)) {
      repaired++;
    } else if (READY_LIST.includes(s)) {
      ready++;
    } else if (isDelivered) {
      delivered++;
    } else if (RE_PROBLEM_LIST.includes(s)) {
      reProblem++;
    } else if (isCannotRepair) {
      cannotRepair++;
    } else if (isCancelledOnly) {
      cancelledOnly++;
    }

    if (!isBasicTech) {
      const paidRaw = r.totalPaid ?? r.advancePaid ?? 0;
      const estRaw = r.estimatedCost ?? 0;
      const paid = Number(paidRaw);
      const est = Number(estRaw);
      const safePaid = isNaN(paid) ? 0 : paid;
      const safeEst = isNaN(est) ? 0 : est;

      if (!isCancelledAny) {
        estimatedTotalSum += safeEst;
        if (safePaid < safeEst) {
          pendingReceivables += (safeEst - safePaid);
        }
      }
      totalPaidSum += safePaid;
    }

    // Accumulate target user personal workbench statistics if matching
    if (targetUserId && String(r.technicianId) === String(targetUserId)) {
      myAssignedTotal++;
      if (isActive) {
        myActiveTotal++;
        if (IN_PROGRESS_LIST.includes(s)) myInProgress++;
        if (s === 'WAITING_FOR_PARTS') myWaitingParts++;
        if (PENDING_LIST.includes(s) || RECEIVED_LIST.includes(s)) myPending++;
        if (p === 'URGENT') myUrgent++;
        if (p === 'HIGH') myHigh++;
        if (p === 'MEDIUM') myMedium++;
        if (RE_PROBLEM_LIST.includes(s)) myReProblem++;

        // Overdue calculation: expectedCompletionDate earlier than current time
        if (r.expectedCompletionDate) {
          const dueMs = new Date(r.expectedCompletionDate).getTime();
          if (!isNaN(dueMs) && dueMs < nowMs) {
            myOverdue++;
          }
        }
      }
      if (REPAIRED_OR_READY_LIST.includes(s)) myRepaired++;
      if (isDelivered) myDelivered++;
    }
  }

  // Calculate actual completion timeframes for the technician's completed jobs
  let myCompletedToday = 0;
  let myCompletedThisWeek = 0;
  let myCompletedThisMonth = 0;

  if (targetUserId) {
    const completedRepairIds = allRecords
      .filter(r => String(r.technicianId) === String(targetUserId) && (REPAIRED_OR_READY_LIST.includes((r.status || '').toUpperCase()) || DELIVERED_LIST.includes((r.status || '').toUpperCase())))
      .map(r => r.id);

    if (completedRepairIds.length > 0) {
      try {
        const { data: compLogs } = await supabaseAdmin
          .from('RepairLog')
          .select('repairId, createdAt')
          .in('repairId', completedRepairIds)
          .in('status', ['REPAIRED', 'READY_FOR_PICKUP', 'REPROBLEM_FIXED'])
          .order('createdAt', { ascending: false });

        const earliestCompMap: Record<string, string> = {};
        if (Array.isArray(compLogs)) {
          for (const l of compLogs) {
            if (!earliestCompMap[l.repairId]) {
              earliestCompMap[l.repairId] = l.createdAt;
            }
          }
        }

        const todayBounds = getNptIsoBoundsForPreset('TODAY');
        const weekBounds = getNptIsoBoundsForPreset('THIS_WEEK');
        const monthBounds = getNptIsoBoundsForPreset('THIS_MONTH');

        const tStart = todayBounds.startIso ? new Date(todayBounds.startIso).getTime() : 0;
        const tEnd = todayBounds.endIso ? new Date(todayBounds.endIso).getTime() : Infinity;
        const wStart = weekBounds.startIso ? new Date(weekBounds.startIso).getTime() : 0;
        const wEnd = weekBounds.endIso ? new Date(weekBounds.endIso).getTime() : Infinity;
        const mStart = monthBounds.startIso ? new Date(monthBounds.startIso).getTime() : 0;
        const mEnd = monthBounds.endIso ? new Date(monthBounds.endIso).getTime() : Infinity;

        for (const repId of completedRepairIds) {
          const repObj = allRecords.find(r => r.id === repId);
          const compDate = earliestCompMap[repId] || repObj?.updatedAt || repObj?.createdAt;
          if (compDate) {
            const cMs = new Date(compDate).getTime();
            if (cMs >= tStart && cMs < tEnd) myCompletedToday++;
            if (cMs >= wStart && cMs < wEnd) myCompletedThisWeek++;
            if (cMs >= mStart && cMs < mEnd) myCompletedThisMonth++;
          }
        }
      } catch (logErr) {
        console.warn('[TECH COMPLETED STATS WARN]', logErr);
      }
    }
  }

  const totalCancelled = cancelledOnly + cannotRepair;

  const systemMetrics = {
    total: totalRecords,
    totalRecords,
    totalRepairs: totalRecords,
    activeTotal: activeRepairs,
    activeRepairs,
    pending,
    received,
    pendingRepairs: pending + received,
    inProgress,
    inProgressRepairs: inProgress,
    repaired,
    ready,
    readyForPickup: ready,
    readyForPickupRepairs: ready,
    repairedOrReady: repaired + ready,
    delivered,
    completed: delivered,
    completedRepairs: delivered,
    reProblem,
    reproblem: reProblem,
    cannotRepair,
    cannotRepairCount: cannotRepair,
    cancelledOnly,
    cancelled: totalCancelled,
    cancelledCount: totalCancelled,
    unassigned,
    unassignedRepairs: unassigned,
    assigned,
    urgentPriorityCount,
    highPriorityCount,
    estimatedTotalSum,
    totalPaidSum,
    totalRevenue: totalPaidSum,
    pendingReceivables
  };

  const userAssignedMetrics = {
    assignedTotal: myAssignedTotal,
    activeTotal: myActiveTotal,
    inProgress: myInProgress,
    waitingParts: myWaitingParts,
    pending: myPending,
    repaired: myRepaired,
    delivered: myDelivered,
    completed: myRepaired + myDelivered,
    completedTotal: myRepaired + myDelivered,
    urgent: myUrgent,
    high: myHigh,
    medium: myMedium,
    priorityTotal: myUrgent + myHigh + myMedium,
    overdue: myOverdue,
    overdueCount: myOverdue,
    completedToday: myCompletedToday,
    completedThisWeek: myCompletedThisWeek,
    completedThisMonth: myCompletedThisMonth,
    reProblem: myReProblem
  };

  return {
    preset,
    startIso,
    endIso,
    calendar: calInfo,
    metrics: systemMetrics,
    system: systemMetrics,
    userAssigned: userAssignedMetrics,
    myBench: userAssignedMetrics,
    ...systemMetrics
  };
}
