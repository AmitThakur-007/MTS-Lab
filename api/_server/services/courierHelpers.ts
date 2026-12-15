// api/_server/services/courierHelpers.ts
import { getNepalCalendarInfo, NPT_OFFSET_MS } from './repairStatsService';
import { matchesDeviceSearchQuery } from '../../../src/lib/deviceBrands';
import { formatDeviceName } from '../../../src/lib/device';

export type CourierDirection = 'INCOMING' | 'OUTGOING';
export type CourierTabFilter = 'ALL' | 'INCOMING' | 'OUTGOING';

export interface CourierQueryFilters {
  type?: string;
  status?: string;
  courierCompany?: string;
  district?: string;
  paymentStatus?: string;
  dateRange?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  archived?: string;
}

export const COURIER_RECORD_COLUMNS = [
  'id',
  'repairNumber',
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
  'receivingMethod',
  'isCourierIn',
  'courierInStatus',
  'courierCompany',
  'courierTrackingNumber',
  'courierDate',
  'courierReceivedDate',
  'courierInPickupDate',
  'senderName',
  'senderPhone',
  'senderWhatsapp',
  'originDistrict',
  'originAddress',
  'courierInCharge',
  'courierInPaymentStatus',
  'courierNotes',
  'courierStatus',
  'isCourierOut',
  'courierOutStatus',
  'returnCourierCompany',
  'returnCourierTrackingNumber',
  'returnCourierDispatchDate',
  'courierOutDeliveredDate',
  'destinationDistrict',
  'destinationAddress',
  'receiverName',
  'receiverPhone',
  'receiverWhatsapp',
  'courierOutCharge',
  'courierOutPaymentStatus',
  'returnCourierNotes',
  'isReturnCourierDispatched',
  'returnCourierDispatchedAt',
  'returnCourierDispatchedById',
  'returnCourierDispatchedByName',
  'courierArchived',
  'hasBatteryWarranty',
  'batteryWarrantyPeriod',
  'batteryType',
  'batteryWarrantyExpiry',
  'createdById',
  'createdAt',
  'updatedAt',
  'customer:customerId(id, customerId, name, phone, alternativePhone, district, municipality, address)'
].join(', ');

export const DEFAULT_COURIER_PAGE_SIZE = 30;
export const MAX_COURIER_PAGE_SIZE = 100;

export function sanitizeCourierSearchTerm(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[,()*"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function isCourierRecordArchived(r: any): boolean {
  if (!r) return false;
  return Boolean(r.courierArchived) || String(r.courierStatus || '').toUpperCase() === 'ARCHIVED';
}

export function isCourierRecordOutbound(r: any): boolean {
  if (!r) return false;
  const statusUpper = String(r.courierStatus || '').toUpperCase();
  return Boolean(
    r.isCourierOut ||
      r.isReturnCourierDispatched ||
      r.courierOutStatus ||
      statusUpper === 'COURIER_DISPATCHED'
  );
}

export function resolveCourierDirection(r: any, tab: CourierTabFilter = 'ALL'): CourierDirection {
  if (tab === 'INCOMING' && r?.isCourierIn) return 'INCOMING';
  if (tab === 'OUTGOING' && isCourierRecordOutbound(r)) return 'OUTGOING';
  return isCourierRecordOutbound(r) ? 'OUTGOING' : 'INCOMING';
}

export function resolveEffectiveCourierStatus(
  r: any,
  preferredDirection?: CourierDirection
): string {
  if (!r) return 'PENDING';
  if (isCourierRecordArchived(r)) return 'ARCHIVED';

  const dir = preferredDirection || resolveCourierDirection(r);
  const repairStatus = String(r.status || '').toUpperCase().trim();
  const courierStatus = String(r.courierStatus || '').toUpperCase().trim();

  if (dir === 'OUTGOING') {
    const outStatus = String(r.courierOutStatus || '').toUpperCase().trim();
    if (outStatus) return normalizeCourierStatusValue(outStatus);
    if (courierStatus && courierStatus !== 'RECEIVED_AT_LAB') {
      return normalizeCourierStatusValue(courierStatus);
    }
    if (repairStatus === 'DELIVERED') return 'DELIVERED';
    if (repairStatus === 'CANCELLED') return 'CANCELLED';
    return 'DISPATCHED';
  }

  const inStatus = String(r.courierInStatus || '').toUpperCase().trim();
  if (inStatus) return normalizeCourierStatusValue(inStatus);
  if (courierStatus) return normalizeCourierStatusValue(courierStatus);
  if (repairStatus === 'DELIVERED') return 'DELIVERED';
  if (repairStatus === 'CANCELLED') return 'CANCELLED';
  return 'RECEIVED_AT_LAB';
}

export function normalizeCourierStatusValue(raw: string): string {
  const s = String(raw || '').toUpperCase().trim();
  if (!s) return 'PENDING';
  if (s === 'COURIER_DISPATCHED' || s === 'DISPATCHED_VIA_COURIER') return 'DISPATCHED';
  if (s === 'RECEIVED') return 'RECEIVED_AT_LAB';
  if (s === 'READY') return 'READY_FOR_DISPATCH';
  return s;
}

function parseNptDateBoundaryIso(dateStr: string, endOfDay: boolean): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) {
    const parsed = new Date(String(dateStr));
    if (isNaN(parsed.getTime())) return null;
    if (endOfDay) parsed.setHours(23, 59, 59, 999);
    else parsed.setHours(0, 0, 0, 0);
    return parsed.toISOString();
  }
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  const startUtcMs = Date.UTC(y, mo - 1, d) - NPT_OFFSET_MS;
  const targetMs = endOfDay ? startUtcMs + 24 * 60 * 60 * 1000 - 1 : startUtcMs;
  return new Date(targetMs).toISOString();
}

export function getNptBoundsForCourierDateRange(
  dateRange?: string,
  startDate?: string,
  endDate?: string,
  refDate: Date = new Date()
): { startIso: string | null; endIso: string | null } {
  const preset = String(dateRange || 'ALL').toUpperCase().trim();
  const cal = getNepalCalendarInfo(refDate);

  if (preset === 'TODAY') {
    return {
      startIso: parseNptDateBoundaryIso(cal.todayNpt, false),
      endIso: parseNptDateBoundaryIso(cal.todayNpt, true),
    };
  }

  if (preset === 'YESTERDAY') {
    return {
      startIso: parseNptDateBoundaryIso(cal.yesterdayNpt, false),
      endIso: parseNptDateBoundaryIso(cal.yesterdayNpt, true),
    };
  }

  if (preset === 'LAST_7_DAYS' || preset === 'LAST_30_DAYS') {
    const daysBack = preset === 'LAST_7_DAYS' ? 6 : 29;
    const todayStartMs = new Date(parseNptDateBoundaryIso(cal.todayNpt, false)!).getTime();
    const startMs = todayStartMs - daysBack * 24 * 60 * 60 * 1000;
    return {
      startIso: new Date(startMs).toISOString(),
      endIso: parseNptDateBoundaryIso(cal.todayNpt, true),
    };
  }

  if (preset === 'CUSTOM' || startDate || endDate) {
    return {
      startIso: startDate ? parseNptDateBoundaryIso(startDate, false) : null,
      endIso: endDate ? parseNptDateBoundaryIso(endDate, true) : null,
    };
  }

  return { startIso: null, endIso: null };
}

function getRelevantActivityIso(r: any, tab: CourierTabFilter = 'ALL'): string {
  const dir = resolveCourierDirection(r, tab);
  if (dir === 'OUTGOING') {
    return String(
      r.returnCourierDispatchDate ||
        r.returnCourierDispatchedAt ||
        r.courierDate ||
        r.createdAt ||
        ''
    );
  }
  return String(
    r.courierReceivedDate ||
      r.courierDate ||
      r.createdAt ||
      ''
  );
}

export function matchesCourierFilters(r: any, filters: CourierQueryFilters): boolean {
  if (!r) return false;
  const isCourierAny = Boolean(r.isCourierIn || r.isCourierOut || r.isReturnCourierDispatched);
  if (!isCourierAny) return false;

  const archived = isCourierRecordArchived(r);
  const archivedFilter = String(filters.archived || 'false').toLowerCase();
  if (archivedFilter === 'only' || filters.status === 'ARCHIVED') {
    if (!archived) return false;
  } else if (archivedFilter !== 'all' && archivedFilter !== 'true') {
    if (archived) return false;
  }

  const tab: CourierTabFilter =
    filters.type === 'INCOMING'
      ? 'INCOMING'
      : filters.type === 'OUTGOING'
      ? 'OUTGOING'
      : 'ALL';

  if (tab === 'INCOMING' && !r.isCourierIn) return false;
  if (tab === 'OUTGOING' && !isCourierRecordOutbound(r)) return false;

  const effectiveDir = resolveCourierDirection(r, tab);

  if (filters.status && filters.status !== 'ALL' && filters.status !== 'ARCHIVED') {
    const targetStatus = normalizeCourierStatusValue(filters.status);
    const effective = resolveEffectiveCourierStatus(r, effectiveDir);
    if (targetStatus === 'PENDING') {
      const pendingSet = new Set([
        'COURIER_REQUESTED',
        'PICKUP_SCHEDULED',
        'PICKED_UP',
        'READY_FOR_DISPATCH',
        'COURIER_BOOKED',
      ]);
      if (!pendingSet.has(effective)) return false;
    } else if (effective !== targetStatus) {
      return false;
    }
  }

  if (filters.courierCompany && filters.courierCompany !== 'ALL') {
    const target = filters.courierCompany.trim().toLowerCase();
    const cIn = String(r.courierCompany || '').trim().toLowerCase();
    const cOut = String(r.returnCourierCompany || '').trim().toLowerCase();
    if (tab === 'INCOMING') {
      if (cIn !== target) return false;
    } else if (tab === 'OUTGOING') {
      if (cOut !== target && cIn !== target) return false;
    } else if (cIn !== target && cOut !== target) {
      return false;
    }
  }

  if (filters.district && filters.district !== 'ALL') {
    const target = filters.district.trim().toLowerCase();
    const dIn = String(r.originDistrict || '').trim().toLowerCase();
    const dOut = String(r.destinationDistrict || '').trim().toLowerCase();
    const dCust = String(r.customer?.district || '').trim().toLowerCase();
    if (dIn !== target && dOut !== target && dCust !== target) return false;
  }

  if (filters.paymentStatus && filters.paymentStatus !== 'ALL') {
    const targetPay = filters.paymentStatus.trim().toUpperCase();
    const pIn = String(r.courierInPaymentStatus || 'UNPAID').trim().toUpperCase();
    const pOut = String(r.courierOutPaymentStatus || 'UNPAID').trim().toUpperCase();
    if (effectiveDir === 'OUTGOING') {
      if (pOut !== targetPay) return false;
    } else if (pIn !== targetPay) {
      return false;
    }
  }

  const { startIso, endIso } = getNptBoundsForCourierDateRange(
    filters.dateRange,
    filters.startDate,
    filters.endDate
  );
  if (startIso || endIso) {
    const dateCandidate =
      getRelevantActivityIso(r, tab) || String(r.createdAt || r.updatedAt || '');
    const ts = dateCandidate ? new Date(dateCandidate).getTime() : NaN;
    if (isNaN(ts)) return false;
    if (startIso && ts < new Date(startIso).getTime()) return false;
    if (endIso && ts > new Date(endIso).getTime()) return false;
  }

  const cleanSearch = sanitizeCourierSearchTerm(filters.search).toLowerCase();
  if (cleanSearch) {
    const haystack = [
      r.repairNumber,
      r.courierTrackingNumber,
      r.returnCourierTrackingNumber,
      r.customerName,
      r.customerPhone,
      r.senderName,
      r.senderPhone,
      r.receiverName,
      r.receiverPhone,
      r.imeiNumber,
      r.deviceBrand,
      r.deviceModel,
      r.courierCompany,
      r.returnCourierCompany,
      r.originDistrict,
      r.destinationDistrict,
      r.originAddress,
      r.destinationAddress,
      r.customer?.district,
      r.courierNotes,
      r.returnCourierNotes,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (!haystack.includes(cleanSearch) && !matchesDeviceSearchQuery(r.deviceBrand, r.deviceModel, cleanSearch)) return false;
  }

  return true;
}

export function sortCourierRecords<T extends Record<string, any>>(
  records: T[],
  sortBy: string = 'latest',
  tab: CourierTabFilter = 'ALL'
): T[] {
  const copy = [...records];
  const getTime = (v?: string | null) => {
    if (!v) return 0;
    const t = new Date(v).getTime();
    return isNaN(t) ? 0 : t;
  };

  copy.sort((a, b) => {
    switch (sortBy) {
      case 'oldest':
        return getTime(a.createdAt) - getTime(b.createdAt);
      case 'customer': {
        const na = String(a.customerName || a.senderName || a.receiverName || '').toLowerCase();
        const nb = String(b.customerName || b.senderName || b.receiverName || '').toLowerCase();
        return na.localeCompare(nb);
      }
      case 'district': {
        const da = String(
          (isCourierRecordOutbound(a) ? a.destinationDistrict : a.originDistrict) ||
            a.customer?.district ||
            'zzz'
        ).toLowerCase();
        const db = String(
          (isCourierRecordOutbound(b) ? b.destinationDistrict : b.originDistrict) ||
            b.customer?.district ||
            'zzz'
        ).toLowerCase();
        return da.localeCompare(db) || getTime(b.updatedAt) - getTime(a.updatedAt);
      }
      case 'status': {
        const sa = resolveEffectiveCourierStatus(a, resolveCourierDirection(a, tab));
        const sb = resolveEffectiveCourierStatus(b, resolveCourierDirection(b, tab));
        return sa.localeCompare(sb) || getTime(b.updatedAt) - getTime(a.updatedAt);
      }
      case 'dispatchDate': {
        const dA = getTime(a.returnCourierDispatchDate || a.courierReceivedDate || a.courierDate || a.createdAt);
        const dB = getTime(b.returnCourierDispatchDate || b.courierReceivedDate || b.courierDate || b.createdAt);
        return dB - dA;
      }
      case 'latest':
      default:
        return getTime(b.updatedAt || b.createdAt) - getTime(a.updatedAt || a.createdAt);
    }
  });

  return copy;
}

export function paginateCourierRecords<T>(
  items: T[],
  pageParam?: string | number,
  limitParam?: string | number
) {
  const parsedLimit = Number(limitParam);
  const limit = Number.isFinite(parsedLimit) && parsedLimit >= 1
    ? Math.min(Math.floor(parsedLimit), MAX_COURIER_PAGE_SIZE)
    : DEFAULT_COURIER_PAGE_SIZE;

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const parsedPage = Number(pageParam);
  const requestedPage = Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.floor(parsedPage) : 1;
  const page = Math.min(requestedPage, totalPages);

  const offset = (page - 1) * limit;
  const data = items.slice(offset, offset + limit);
  const startIndex = total === 0 ? 0 : offset + 1;
  const endIndex = total === 0 ? 0 : offset + data.length;

  return {
    shipments: data,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      startIndex,
      endIndex,
      hasPrev: page > 1,
      hasNext: page < totalPages,
    },
  };
}

export function computeCourierStats(records: any[], refDate: Date = new Date()) {
  const activeRecords = (records || []).filter(
    (r) => r && (r.isCourierIn || r.isCourierOut || r.isReturnCourierDispatched) && !isCourierRecordArchived(r)
  );

  const cal = getNepalCalendarInfo(refDate);
  const todayStartIso = parseNptDateBoundaryIso(cal.todayNpt, false)!;
  const todayEndIso = parseNptDateBoundaryIso(cal.todayNpt, true)!;
  const todayStartMs = new Date(todayStartIso).getTime();
  const todayEndMs = new Date(todayEndIso).getTime();

  let incomingTotal = 0;
  let outgoingTotal = 0;
  let incomingToday = 0;
  let outgoingToday = 0;
  let pendingCount = 0;
  let inTransit = 0;
  let receivedAtLab = 0;
  let readyForDispatch = 0;
  let dispatched = 0;
  let delivered = 0;
  let returnedCount = 0;
  let cancelledCount = 0;
  let totalCharges = 0;
  let unpaidCharges = 0;

  for (const r of activeRecords) {
    const isOut = isCourierRecordOutbound(r);
    const isIn = Boolean(r.isCourierIn);

    const createdMs = r.createdAt ? new Date(r.createdAt).getTime() : NaN;
    const isCreatedToday = !isNaN(createdMs) && createdMs >= todayStartMs && createdMs <= todayEndMs;

    if (isIn) {
      incomingTotal++;
      if (isCreatedToday) incomingToday++;
    }
    if (isOut) {
      outgoingTotal++;
      const dispatchMs = r.returnCourierDispatchDate
        ? new Date(r.returnCourierDispatchDate).getTime()
        : createdMs;
      if (!isNaN(dispatchMs) && dispatchMs >= todayStartMs && dispatchMs <= todayEndMs) {
        outgoingToday++;
      }
    }

    const effective = resolveEffectiveCourierStatus(r, isOut ? 'OUTGOING' : 'INCOMING');

    if (effective === 'IN_TRANSIT' || effective === 'OUT_FOR_DELIVERY') {
      inTransit++;
    } else if (effective === 'RECEIVED_AT_LAB') {
      receivedAtLab++;
    } else if (effective === 'READY_FOR_DISPATCH') {
      readyForDispatch++;
      pendingCount++;
    } else if (effective === 'DISPATCHED') {
      dispatched++;
    } else if (effective === 'DELIVERED') {
      delivered++;
    } else if (effective === 'RETURNED') {
      returnedCount++;
    } else if (effective === 'CANCELLED') {
      cancelledCount++;
    } else if (
      effective === 'COURIER_REQUESTED' ||
      effective === 'PICKUP_SCHEDULED' ||
      effective === 'PICKED_UP' ||
      effective === 'COURIER_BOOKED'
    ) {
      pendingCount++;
    }

    const inCharge = Number(r.courierInCharge) || 0;
    const outCharge = Number(r.courierOutCharge) || 0;
    totalCharges += inCharge + outCharge;

    if (inCharge > 0 && String(r.courierInPaymentStatus || 'UNPAID').toUpperCase() !== 'PAID') {
      unpaidCharges += inCharge;
    }
    if (outCharge > 0 && String(r.courierOutPaymentStatus || 'UNPAID').toUpperCase() !== 'PAID') {
      unpaidCharges += outCharge;
    }
  }

  return {
    totalShipments: activeRecords.length,
    incomingTotal,
    outgoingTotal,
    incomingToday,
    outgoingToday,
    pendingCount,
    inTransit,
    receivedAtLab,
    readyForDispatch,
    dispatched,
    delivered,
    returnedCount,
    cancelledCount,
    totalCharges,
    unpaidCharges,
  };
}

function csvSafeCell(val: unknown): string {
  let str = val === null || val === undefined ? '' : String(val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  // Neutralize CSV formula injection including leading-whitespace formula prefixes (Excel / Google Sheets)
  const trimmedStart = str.replace(/^[\s\uFEFF\xA0]+/, '');
  if (/^[=+\-@]/.test(trimmedStart) || /^[\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCourierCsvExport(records: any[], tab: CourierTabFilter = 'ALL'): string {
  const headers = [
    'Repair Number',
    'Direction',
    'Customer Name',
    'Contact Name',
    'Phone',
    'District',
    'Address',
    'Device',
    'IMEI',
    'Courier Partner',
    'AWB Tracking Number',
    'Milestone Status',
    'Courier Charge (NPR)',
    'Payment Status',
    'Activity Date',
    'Notes',
  ];

  const lines = records.map((s) => {
    const dir = resolveCourierDirection(s, tab);
    const isOut = dir === 'OUTGOING';
    const contactName = isOut
      ? s.receiverName || s.customerName || ''
      : s.senderName || s.customerName || '';
    const contactPhone = isOut
      ? s.receiverPhone || s.customerPhone || ''
      : s.senderPhone || s.customerPhone || '';
    const district = isOut
      ? s.destinationDistrict || s.customer?.district || ''
      : s.originDistrict || s.customer?.district || '';
    const address = isOut
      ? s.destinationAddress || s.customerAddress || ''
      : s.originAddress || s.customerAddress || '';
    const partner = isOut ? s.returnCourierCompany || '' : s.courierCompany || '';
    const awb = isOut ? s.returnCourierTrackingNumber || '' : s.courierTrackingNumber || '';
    const status = resolveEffectiveCourierStatus(s, dir);
    const charge = isOut ? Number(s.courierOutCharge) || 0 : Number(s.courierInCharge) || 0;
    const payStatus = isOut
      ? s.courierOutPaymentStatus || 'UNPAID'
      : s.courierInPaymentStatus || 'UNPAID';
    const activityDateRaw = isOut
      ? s.returnCourierDispatchDate || s.createdAt
      : s.courierReceivedDate || s.courierDate || s.createdAt;
    const activityDate = activityDateRaw
      ? new Date(activityDateRaw).toISOString().slice(0, 10)
      : '';
    const notes = isOut ? s.returnCourierNotes || '' : s.courierNotes || '';
    const device = formatDeviceName(s.deviceBrand, s.deviceModel).fullName;

    return [
      csvSafeCell(s.repairNumber || ''),
      csvSafeCell(isOut ? 'OUTBOUND' : 'INBOUND'),
      csvSafeCell(s.customerName || ''),
      csvSafeCell(contactName),
      csvSafeCell(contactPhone),
      csvSafeCell(district),
      csvSafeCell(address),
      csvSafeCell(device),
      csvSafeCell(s.imeiNumber || ''),
      csvSafeCell(partner),
      csvSafeCell(awb),
      csvSafeCell(status),
      charge,
      csvSafeCell(payStatus),
      csvSafeCell(activityDate),
      csvSafeCell(notes),
    ].join(',');
  });

  // Prepend UTF-8 BOM so Microsoft Excel renders Nepali/Unicode cleanly
  return '\uFEFF' + [headers.map(csvSafeCell).join(','), ...lines].join('\r\n');
}
