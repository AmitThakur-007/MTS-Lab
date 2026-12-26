import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { broadcastServerChange } from '../services/realtimeSync';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { createExcelBuffer, parseExcelBuffer } from '../services/excelService';
import { sendEmail } from '../services/emailService';
import { logAudit } from '../services/auditService';
import { escapeHtml } from '../utils/securityHelpers';
import {
  DEFAULT_DEVICE_BRAND,
  matchesBrandFilter,
  matchesDeviceSearchQuery,
  normalizeDeviceBrand,
  normalizeDeviceBrandOrDefault,
} from '../../../src/lib/deviceBrands';
import { formatDeviceName } from '../../../src/lib/device';
import { BATTERY_WARRANTIES_PER_PAGE } from '../../../src/lib/pagination';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const WARRANTY_VIEW_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'ACCOUNTANT',
];
const WARRANTY_OPS_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'];
const ALLOWED_WARRANTY_STATUSES = new Set(['ACTIVE', 'EXPIRED', 'CLAIMED', 'REPLACED', 'VOID']);

/**
 * Parses warranty period into months (6, 12, 24, etc.)
 */
export function parseWarrantyDurationMonths(periodStr: any): number {
  if (!periodStr) return 6;
  const str = String(periodStr).toUpperCase().trim();
  if (str.includes('24') || str.includes('2_YEAR') || str.includes('2 YEAR') || str.includes('2YEAR') || str.includes('2_Y') || str === '2Y' || str === '2 YEARS') {
    return 24;
  }
  if (str.includes('12') || str.includes('1_YEAR') || str.includes('1 YEAR') || str.includes('1YEAR') || str.includes('1_Y') || str === '1Y' || str === '1 YEAR') {
    return 12;
  }
  if (str.includes('3')) return 3;
  if (str.includes('6')) return 6;
  const num = parseInt(str, 10);
  return !isNaN(num) && num > 0 ? num : 6;
}

/**
 * Formats duration label cleanly
 */
export function formatWarrantyPeriodLabel(months: number): string {
  if (months === 24) return '2 Years';
  if (months === 12) return '1 Year';
  return `${months} Months`;
}

/**
 * Calculates authoritative Nepal (NPT / UTC+05:45) calendar dates & date ranges
 */
export function getAuthoritativeNepalDates() {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const todayStr = formatter.format(now); // "YYYY-MM-DD"
  const yesterdayDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayStr = formatter.format(yesterdayDate); // "YYYY-MM-DD"

  return { todayStr, yesterdayStr, now };
}

/**
 * Converts a Nepal date string (YYYY-MM-DD) or UTC timestamp to Nepal date string
 */
export function toNepalDateString(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '';
  try {
    const d = new Date(isoOrDate);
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
 * Calculates expiry date based on registration date and duration in months
 */
export function calculateWarrantyExpiry(startDate: Date | string, months: number): Date {
  const d = new Date(startDate || Date.now());
  if (isNaN(d.getTime())) return new Date();
  if (months === 24) {
    d.setFullYear(d.getFullYear() + 2);
  } else if (months === 12) {
    d.setFullYear(d.getFullYear() + 1);
  } else {
    d.setMonth(d.getMonth() + months);
  }
  return d;
}

// Helper to generate next unique warranty number (BW-YYYY-XXXX)
async function generateWarrantyNumber(): Promise<string> {
  const currentYear = new Date().getFullYear();
  const { data: records } = await supabaseAdmin
    .from('BatteryWarranty')
    .select('warrantyNumber')
    .ilike('warrantyNumber', `BW-${currentYear}-%`)
    .order('warrantyNumber', { ascending: false })
    .limit(10);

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

  const nextNum = maxNum + 1;
  return `BW-${currentYear}-${nextNum.toString().padStart(4, '0')}`;
}

// Helper to generate claim number (BWC-YYYY-XXXX)
async function generateClaimNumber(): Promise<string> {
  const currentYear = new Date().getFullYear();
  const { data: records } = await supabaseAdmin
    .from('BatteryWarrantyClaim')
    .select('claimNumber')
    .ilike('claimNumber', `BWC-${currentYear}-%`)
    .order('claimNumber', { ascending: false })
    .limit(10);

  let maxNum = 0;
  if (records && records.length > 0) {
    for (const r of records) {
      if (!r.claimNumber) continue;
      const match = r.claimNumber.match(/(\d+)$/);
      if (match && match[1]) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    }
  }

  const nextNum = maxNum + 1;
  return `BWC-${currentYear}-${nextNum.toString().padStart(4, '0')}`;
}

// 1. GET /api/battery-warranties — List with date filters, search, metrics summary
router.get('/', authenticate, authorize(WARRANTY_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const {
      status,
      brand,
      period,
      search,
      dateFilter,
      datePreset,
      startDate,
      endDate,
      page,
      limit,
    } = req.query;

    const { todayStr, yesterdayStr } = getAuthoritativeNepalDates();
    const activeDateFilter = String(dateFilter || datePreset || 'ALL').toUpperCase();

    // 1-3. Fetch warranties, repair validation metadata, and claims in parallel
    const [
      { data: rawWarranties, error },
      { data: allRepairs },
      { data: allClaims },
    ] = await Promise.all([
      supabaseAdmin
        .from('BatteryWarranty')
        .select('*')
        .order('createdAt', { ascending: false })
        .order('id', { ascending: false }),
      supabaseAdmin
        .from('Repair')
        .select('id, repairNumber, customerId, customerName, customerPhone, customerAddress, customerEmail, status, hasBatteryWarranty, batteryWarrantyPeriod, batteryType, createdAt'),
      supabaseAdmin
        .from('BatteryWarrantyClaim')
        .select('*')
        .order('claimDate', { ascending: false }),
    ]);

    if (error) {
      console.error('[BATTERY WARRANTIES ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch battery warranties.' });
    }

    const repairMap = new Map<string, any>();
    const repairWarrantyMap = new Map<string, boolean>();
    (allRepairs || []).forEach((r: any) => {
      repairMap.set(r.id, r);
      repairWarrantyMap.set(r.id, r.hasBatteryWarranty === true || r.hasBatteryWarranty === 'true');
    });

    const claimsByWarrantyId = new Map<string, any[]>();
    (allClaims || []).forEach((c: any) => {
      const list = claimsByWarrantyId.get(c.warrantyId) || [];
      list.push(c);
      claimsByWarrantyId.set(c.warrantyId, list);
    });

    // 4. Filter only valid warranties (exclude any orphaned repair warranties where hasBatteryWarranty was turned off)
    const validWarranties = (rawWarranties || []).filter((w: any) => {
      if (w.repairId) {
        // If linked to a repair, check if repair hasBatteryWarranty is true
        return repairWarrantyMap.get(w.repairId) !== false;
      }
      return true;
    });

    // 5. Enrich warranty items
    const nowMs = Date.now();
    const enrichedList = validWarranties.map((w: any) => {
      const linkedRepair = w.repairId ? repairMap.get(w.repairId) : null;
      const claims = claimsByWarrantyId.get(w.id) || [];
      const expMs = w.expiryDate ? new Date(w.expiryDate).getTime() : 0;
      const daysRemaining = expMs ? Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24)) : 0;
      
      const months = parseWarrantyDurationMonths(w.warrantyPeriod);
      const periodLabel = formatWarrantyPeriodLabel(months);

      // Determine accurate real-time computed status
      let calculatedStatus = (w.status || 'ACTIVE').toUpperCase();
      if (calculatedStatus === 'ACTIVE') {
        if (daysRemaining < 0) {
          calculatedStatus = 'EXPIRED';
        } else if (daysRemaining <= 30) {
          calculatedStatus = 'EXPIRING_SOON';
        }
      }

      const nepalRegDate = toNepalDateString(w.registrationDate || w.createdAt);

      return {
        ...w,
        customerAddress: w.customerAddress || linkedRepair?.customerAddress || null,
        customerEmail: w.customerEmail || linkedRepair?.customerEmail || null,
        repairStatus: linkedRepair?.status || null,
        warrantyPeriodMonths: months,
        warrantyPeriodLabel: periodLabel,
        daysRemaining,
        calculatedStatus,
        nepalRegDate,
        claims,
        claimCount: claims.length || w.claimCount || 0,
      };
    });

    // 6. Compute Full Summary Metrics across ALL valid warranties
    const summary = {
      total: enrichedList.length,
      today: enrichedList.filter((w) => w.nepalRegDate === todayStr).length,
      yesterday: enrichedList.filter((w) => w.nepalRegDate === yesterdayStr).length,
      active: enrichedList.filter((w) => w.daysRemaining >= 0 && (w.status || '').toUpperCase() === 'ACTIVE').length,
      expiringSoon: enrichedList.filter((w) => w.daysRemaining >= 0 && w.daysRemaining <= 30 && (w.status || '').toUpperCase() === 'ACTIVE').length,
      expired: enrichedList.filter((w) => w.daysRemaining < 0 || (w.status || '').toUpperCase() === 'EXPIRED').length,
      claims: (allClaims || []).length,
      twoYears: enrichedList.filter((w) => w.warrantyPeriodMonths === 24).length,
      oneYear: enrichedList.filter((w) => w.warrantyPeriodMonths === 12).length,
      sixMonths: enrichedList.filter((w) => w.warrantyPeriodMonths === 6).length,
      todayNepalStr: todayStr,
      yesterdayNepalStr: yesterdayStr,
    };

    // 7. Apply Filters to dataset
    let filtered = [...enrichedList];

    // Date Filter (Today, Yesterday, Custom Range, All)
    if (activeDateFilter === 'TODAY') {
      filtered = filtered.filter((w) => w.nepalRegDate === todayStr);
    } else if (activeDateFilter === 'YESTERDAY') {
      filtered = filtered.filter((w) => w.nepalRegDate === yesterdayStr);
    } else if (activeDateFilter === 'CUSTOM' || (startDate && endDate)) {
      const sDateStr = startDate ? String(startDate).slice(0, 10) : '';
      const eDateStr = endDate ? String(endDate).slice(0, 10) : sDateStr;
      if (sDateStr) {
        filtered = filtered.filter((w) => {
          const itemDate = w.nepalRegDate;
          if (!itemDate) return false;
          if (eDateStr) {
            return itemDate >= sDateStr && itemDate <= eDateStr;
          }
          return itemDate >= sDateStr;
        });
      }
    }

    // Status filter
    if (status && status !== 'ALL') {
      const targetStatus = String(status).toUpperCase();
      if (targetStatus === 'ACTIVE') {
        filtered = filtered.filter((w) => w.daysRemaining >= 0 && (w.status || '').toUpperCase() === 'ACTIVE');
      } else if (targetStatus === 'EXPIRING_SOON') {
        filtered = filtered.filter((w) => w.daysRemaining >= 0 && w.daysRemaining <= 30 && (w.status || '').toUpperCase() === 'ACTIVE');
      } else if (targetStatus === 'EXPIRED') {
        filtered = filtered.filter((w) => w.daysRemaining < 0 || (w.status || '').toUpperCase() === 'EXPIRED');
      } else if (targetStatus === 'CLAIMED') {
        filtered = filtered.filter((w) => (w.claims && w.claims.length > 0) || w.claimCount > 0 || w.status === 'CLAIMED');
      } else if (targetStatus === 'REPLACED') {
        filtered = filtered.filter((w) => (w.status || '').toUpperCase() === 'REPLACED');
      } else {
        filtered = filtered.filter((w) => (w.status || '').toUpperCase() === targetStatus);
      }
    }

    // Duration / Period Filter
    if (period && period !== 'ALL') {
      const targetMonths = parseWarrantyDurationMonths(period);
      filtered = filtered.filter((w) => w.warrantyPeriodMonths === targetMonths);
    }

    // Device Brand filter
    if (brand && brand !== 'ALL') {
      filtered = filtered.filter((w) => matchesBrandFilter(w.deviceBrand, String(brand)));
    }

    // Search query across customer name, phone, address, device, repair number, warranty number, IMEI
    if (search) {
      const q = String(search).trim().toLowerCase();
      filtered = filtered.filter((w) => {
        const wNum = (w.warrantyNumber || '').toLowerCase();
        const rNum = (w.repairNumber || '').toLowerCase();
        const cName = (w.customerName || '').toLowerCase();
        const cPhone = (w.customerPhone || '').toLowerCase();
        const cAddr = (w.customerAddress || '').toLowerCase();
        const cEmail = (w.customerEmail || '').toLowerCase();
        const imei = (w.imeiNumber || '').toLowerCase();
        const bType = (w.batteryType || '').toLowerCase();

        return (
          wNum.includes(q) ||
          rNum.includes(q) ||
          cName.includes(q) ||
          cPhone.includes(q) ||
          cAddr.includes(q) ||
          cEmail.includes(q) ||
          matchesDeviceSearchQuery(w.deviceBrand, w.deviceModel, q) ||
          imei.includes(q) ||
          bType.includes(q)
        );
      });
    }

    // Enforce deterministic sort order across pages (primary: createdAt DESC, tie-breaker: id DESC)
    filtered.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      const idA = String(a.id || '');
      const idB = String(b.id || '');
      if (idA === idB) return 0;
      return idB > idA ? 1 : -1;
    });

    const hasPaginationParams = page !== undefined || limit !== undefined;

    if (hasPaginationParams) {
      const requestedPage = Number.parseInt(String(page ?? '1'), 10);
      const requestedLimit = Number.parseInt(
        String(limit ?? BATTERY_WARRANTIES_PER_PAGE),
        10
      );
      const safeLimit =
        Number.isFinite(requestedLimit) && requestedLimit > 0
          ? Math.min(requestedLimit, 100)
          : BATTERY_WARRANTIES_PER_PAGE;
      const totalFiltered = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalFiltered / safeLimit));
      const safePage =
        Number.isFinite(requestedPage) && requestedPage >= 1
          ? Math.min(requestedPage, totalPages)
          : 1;
      const startIndex = (safePage - 1) * safeLimit;
      const paginated = filtered.slice(startIndex, startIndex + safeLimit);

      return res.json({
        success: true,
        data: paginated,
        warranties: paginated,
        summary,
        total: enrichedList.length,
        filteredCount: totalFiltered,
        todayCount: summary.today,
        yesterdayCount: summary.yesterday,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total: totalFiltered,
          totalRecords: totalFiltered,
          totalPages,
        },
      });
    }

    // Return unified response (unpaginated callers)
    return res.json({
      success: true,
      data: filtered,
      warranties: filtered,
      summary,
      total: enrichedList.length,
      filteredCount: filtered.length,
      todayCount: summary.today,
      yesterdayCount: summary.yesterday,
    });
  } catch (err: any) {
    console.error('[BATTERY WARRANTIES EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to load warranties.' });
  }
});

export interface BatteryWarrantiesExportParams {
  status?: string;
  period?: string;
  search?: string;
  dateFilter?: string;
  datePreset?: string;
  startDate?: string;
  endDate?: string;
}

export async function exportBatteryWarrantiesExcelBuffer(params: BatteryWarrantiesExportParams = {}) {
  const {
    status,
    period,
    search,
    dateFilter,
    datePreset,
    startDate,
    endDate,
  } = params;

  const { todayStr, yesterdayStr } = getAuthoritativeNepalDates();
  const activeDateFilter = String(dateFilter || datePreset || 'ALL').toUpperCase();

  const [{ data: rawWarranties, error: warrantErr }, { data: allRepairs }] = await Promise.all([
    supabaseAdmin
      .from('BatteryWarranty')
      .select('*')
      .order('createdAt', { ascending: false }),
    supabaseAdmin
      .from('Repair')
      .select('id, customerAddress, customerEmail, hasBatteryWarranty'),
  ]);

  if (warrantErr) {
    throw new Error(warrantErr.message || 'Failed to fetch battery warranties for export.');
  }

  const repairMap = new Map<string, any>();
  const repairWarrantyMap = new Map<string, boolean>();
  (allRepairs || []).forEach((r: any) => {
    repairMap.set(r.id, r);
    repairWarrantyMap.set(r.id, r.hasBatteryWarranty === true || r.hasBatteryWarranty === 'true');
  });

  const validWarranties = (rawWarranties || []).filter((w: any) => {
    if (w.repairId) {
      return repairWarrantyMap.get(w.repairId) !== false;
    }
    return true;
  });

  let filtered = validWarranties.map((w: any) => {
    const linked = w.repairId ? repairMap.get(w.repairId) : null;
    const months = parseWarrantyDurationMonths(w.warrantyPeriod);
    const nepalRegDate = toNepalDateString(w.registrationDate || w.createdAt);
    return {
      ...w,
      customerAddress: w.customerAddress || linked?.customerAddress || '',
      customerEmail: w.customerEmail || linked?.customerEmail || '',
      warrantyPeriodMonths: months,
      warrantyPeriodLabel: formatWarrantyPeriodLabel(months),
      nepalRegDate,
    };
  });

  if (activeDateFilter === 'TODAY') {
    filtered = filtered.filter((w) => w.nepalRegDate === todayStr);
  } else if (activeDateFilter === 'YESTERDAY') {
    filtered = filtered.filter((w) => w.nepalRegDate === yesterdayStr);
  } else if (activeDateFilter === 'CUSTOM' || (startDate && endDate)) {
    const sDateStr = startDate ? String(startDate).slice(0, 10) : '';
    const eDateStr = endDate ? String(endDate).slice(0, 10) : sDateStr;
    if (sDateStr) {
      filtered = filtered.filter((w) => {
        const itemDate = w.nepalRegDate;
        if (!itemDate) return false;
        if (eDateStr) return itemDate >= sDateStr && itemDate <= eDateStr;
        return itemDate >= sDateStr;
      });
    }
  }

  if (status && status !== 'ALL') {
    filtered = filtered.filter((w) => (w.status || '').toUpperCase() === String(status).toUpperCase());
  }

  if (period && period !== 'ALL') {
    const targetMonths = parseWarrantyDurationMonths(period);
    filtered = filtered.filter((w) => w.warrantyPeriodMonths === targetMonths);
  }

  if (search) {
    const q = String(search).trim().toLowerCase();
    filtered = filtered.filter((w) => {
      return (
        (w.warrantyNumber || '').toLowerCase().includes(q) ||
        (w.repairNumber || '').toLowerCase().includes(q) ||
        (w.customerName || '').toLowerCase().includes(q) ||
        (w.customerPhone || '').toLowerCase().includes(q) ||
        matchesDeviceSearchQuery(w.deviceBrand, w.deviceModel, q)
      );
    });
  }

  const rows = filtered.map((w: any) => ({
    'Warranty Number': w.warrantyNumber,
    'Repair Number': w.repairNumber || '—',
    'Customer Name': w.customerName,
    'Customer Phone': w.customerPhone,
    'Customer Address': w.customerAddress || '—',
    'Customer Email': w.customerEmail || '—',
    'Device Brand': normalizeDeviceBrand(w.deviceBrand) || w.deviceBrand,
    'Device Model': w.deviceModel,
    'IMEI Number': w.imeiNumber || '—',
    'Battery Type': w.batteryType || 'Original OEM',
    'Warranty Duration': w.warrantyPeriodLabel,
    'Registration Date': w.registrationDate ? new Date(w.registrationDate).toISOString().split('T')[0] : '',
    'Expiry Date': w.expiryDate ? new Date(w.expiryDate).toISOString().split('T')[0] : '',
    'Status': w.status,
    'Claims Count': w.claimCount || 0,
  }));

  const buffer = await createExcelBuffer('Battery Warranties', rows);
  const filename = `MTS_Battery_Warranties_${new Date().toISOString().split('T')[0]}.xlsx`;
  return {
    buffer,
    filename,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    rowCount: rows.length,
  };
}

// 2. GET /api/battery-warranties/export — Export filtered warranty records to Excel
router.get('/export', authenticate, authorize(WARRANTY_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const result = await exportBatteryWarrantiesExcelBuffer({
      status: req.query.status as string | undefined,
      period: req.query.period as string | undefined,
      search: req.query.search as string | undefined,
      dateFilter: req.query.dateFilter as string | undefined,
      datePreset: req.query.datePreset as string | undefined,
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
    });
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.send(result.buffer);
  } catch (err: any) {
    console.error('[EXPORT BATTERY WARRANTIES ERROR]', err);
    return res.status(500).json({ error: 'Failed to export battery warranties.' });
  }
});

// 3. GET /api/battery-warranties/import/template — Download template with 6M, 1Y, 2Y samples
router.get('/import/template', authenticate, authorize(WARRANTY_OPS_ROLES), async (req: Request, res: Response) => {
  const sample = [
    {
      'Customer Name': 'Hari Sharma',
      'Customer Phone': '9801234567',
      'Customer Email': 'hari@example.com',
      'Customer Address': 'Patan, Lalitpur',
      'Device Brand': DEFAULT_DEVICE_BRAND,
      'Device Model': 'iPhone 13 Pro',
      'IMEI Number': '356891029384756',
      'Battery Type': 'Original High Capacity 3095mAh',
      'Warranty Duration': '2 Years',
    },
    {
      'Customer Name': 'Sita Shrestha',
      'Customer Phone': '9841234567',
      'Customer Email': 'sita@example.com',
      'Customer Address': 'New Road, Kathmandu',
      'Device Brand': 'Samsung',
      'Device Model': 'Galaxy S22 Ultra',
      'IMEI Number': '359812039485761',
      'Battery Type': 'Original 5000mAh Replacement Battery',
      'Warranty Duration': '1 Year',
    },
    {
      'Customer Name': 'Bikram Thapa',
      'Customer Phone': '9861928374',
      'Customer Email': '',
      'Customer Address': 'Pokhara, Kaski',
      'Device Brand': 'Xiaomi',
      'Device Model': 'Redmi Note 12',
      'IMEI Number': '',
      'Battery Type': 'Standard Replacement Battery',
      'Warranty Duration': '6 Months',
    },
  ];

  const buffer = await createExcelBuffer('Warranty Template', sample);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'attachment; filename="MTS_Lab_Battery_Warranty_Template.xlsx"');
  return res.send(buffer);
});

// 4. POST /api/battery-warranties/import/preview — Validate excel file rows
router.post('/import/preview', authenticate, authorize(WARRANTY_OPS_ROLES), upload.single('file') as any, async (req: Request, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No Excel file provided.' });
    const rows = await parseExcelBuffer(req.file.buffer);

    const parsed = rows.map((r, idx) => {
      const rawMonths = r['Warranty Duration'] || r['Warranty Months'] || r['warrantyPeriod'] || r['warrantyMonths'] || '6 Months';
      const months = parseWarrantyDurationMonths(rawMonths);
      const periodLabel = formatWarrantyPeriodLabel(months);

      const customerName = (r['Customer Name'] || r['customerName'] || '').trim();
      const customerPhone = (r['Customer Phone'] || r['customerPhone'] || '').toString().trim();
      const deviceModel = (r['Device Model'] || r['deviceModel'] || '').trim();

      const regDate = new Date();
      const expDate = calculateWarrantyExpiry(regDate, months);

      const isValid = Boolean(customerName && customerPhone && deviceModel);

      return {
        rowIndex: idx + 1,
        rowNumber: idx + 1,
        customerName,
        customerPhone,
        customerEmail: (r['Customer Email'] || r['customerEmail'] || '').trim(),
        customerAddress: (r['Customer Address'] || r['customerAddress'] || '').trim(),
        deviceBrand: normalizeDeviceBrandOrDefault(r['Device Brand'] || r['deviceBrand'], DEFAULT_DEVICE_BRAND),
        deviceModel,
        imeiNumber: (r['IMEI Number'] || r['imeiNumber'] || '').toString().trim(),
        batteryType: (r['Battery Type'] || r['batteryType'] || 'Original Replacement Battery').trim(),
        warrantyPeriod: periodLabel,
        warrantyPeriodMonths: months,
        registrationDate: regDate.toISOString(),
        expiryDate: expDate.toISOString(),
        status: isValid ? 'VALID' : 'INVALID',
        isValid,
        errors: !isValid ? ['Customer name, valid phone, and device model are mandatory.'] : [],
        warnings: [],
        data: {
          customerName,
          customerPhone,
          customerEmail: (r['Customer Email'] || r['customerEmail'] || '').trim(),
          customerAddress: (r['Customer Address'] || r['customerAddress'] || '').trim(),
          deviceBrand: normalizeDeviceBrandOrDefault(r['Device Brand'] || r['deviceBrand'], DEFAULT_DEVICE_BRAND),
          deviceModel,
          imeiNumber: (r['IMEI Number'] || r['imeiNumber'] || '').toString().trim(),
          batteryType: (r['Battery Type'] || r['batteryType'] || 'Original Replacement Battery').trim(),
          warrantyPeriod: periodLabel,
          registrationDate: regDate.toISOString(),
          expiryDate: expDate.toISOString(),
        },
      };
    });

    return res.json({
      totalRows: parsed.length,
      validRows: parsed.filter((p) => p.isValid).length,
      invalidRows: parsed.filter((p) => !p.isValid).length,
      duplicateRows: 0,
      preview: parsed,
      items: parsed,
    });
  } catch (err: any) {
    console.error('[IMPORT PREVIEW ERROR]', err);
    return res.status(400).json({ error: 'Failed to parse Excel file.' });
  }
});

// 5. POST /api/battery-warranties/import/confirm — Batch commit imported warranties
router.post('/import/confirm', authenticate, authorize(WARRANTY_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { items } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No items to import.' });
    }

    const imported = [];
    for (const rawItem of items) {
      const item = rawItem.data || rawItem;
      if (!item.customerName || !item.customerPhone || !item.deviceModel) continue;

      const months = parseWarrantyDurationMonths(item.warrantyPeriod || item.warrantyPeriodMonths);
      const periodLabel = formatWarrantyPeriodLabel(months);

      const warrantyNumber = await generateWarrantyNumber();
      const regDate = new Date();
      const expDate = calculateWarrantyExpiry(regDate, months);

      const newWarranty = {
        id: uuidv4(),
        warrantyNumber,
        customerName: item.customerName.trim(),
        customerPhone: item.customerPhone.trim(),
        customerEmail: item.customerEmail ? item.customerEmail.trim() : null,
        customerAddress: item.customerAddress ? item.customerAddress.trim() : null,
        deviceBrand: normalizeDeviceBrandOrDefault(item.deviceBrand, DEFAULT_DEVICE_BRAND),
        deviceModel: item.deviceModel.trim(),
        imeiNumber: item.imeiNumber ? String(item.imeiNumber).trim() : null,
        batteryType: item.batteryType || 'Original Replacement Battery',
        warrantyPeriod: periodLabel,
        registrationDate: regDate.toISOString(),
        expiryDate: expDate.toISOString(),
        status: 'ACTIVE',
        claimCount: 0,
        createdById: req.user!.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const { data: created, error } = await supabaseAdmin.from('BatteryWarranty').insert([newWarranty]).select('*').single();
      if (created && !error) {
        imported.push(created);
        await broadcastServerChange('BatteryWarranty', 'CREATE', created.id, created);
      }
    }

    return res.json({ success: true, count: imported.length, message: `Successfully imported ${imported.length} warranties.` });
  } catch (err: any) {
    console.error('[IMPORT CONFIRM EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to commit warranty import.' });
  }
});

// 6. GET /api/battery-warranties/:id — Fetch single warranty with claims & linked repair
router.get('/:id', authenticate, authorize(WARRANTY_VIEW_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: warranty, error } = await supabaseAdmin
      .from('BatteryWarranty')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !warranty) {
      return res.status(404).json({ error: 'Battery warranty not found.' });
    }

    const [{ data: claims }, linkedRepairRes] = await Promise.all([
      supabaseAdmin
        .from('BatteryWarrantyClaim')
        .select('*')
        .eq('warrantyId', id)
        .order('claimDate', { ascending: false }),
      warranty.repairId
        ? supabaseAdmin.from('Repair').select('*').eq('id', warranty.repairId).single()
        : Promise.resolve({ data: null }),
    ]);

    const linkedRepair = linkedRepairRes?.data ?? null;

    const months = parseWarrantyDurationMonths(warranty.warrantyPeriod);

    return res.json({
      ...warranty,
      warrantyPeriodMonths: months,
      warrantyPeriodLabel: formatWarrantyPeriodLabel(months),
      customerAddress: warranty.customerAddress || linkedRepair?.customerAddress || null,
      customerEmail: warranty.customerEmail || linkedRepair?.customerEmail || null,
      repair: linkedRepair,
      claims: claims || [],
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch warranty record.' });
  }
});

// 7. POST /api/battery-warranties — Create standalone / attach warranty
router.post('/', authenticate, authorize(WARRANTY_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const {
      repairId,
      repairNumber,
      customerId,
      customerName,
      customerPhone,
      customerEmail,
      customerAddress,
      deviceBrand,
      deviceModel,
      imeiNumber,
      batteryType = 'Original Replacement Battery',
      warrantyPeriod,
      warrantyMonths = 6,
      terms,
    } = req.body;

    if (!customerName || !customerPhone || !deviceModel) {
      return res.status(400).json({ error: 'Customer name, phone, and device model are required.' });
    }

    const months = parseWarrantyDurationMonths(warrantyPeriod || warrantyMonths);
    const periodLabel = formatWarrantyPeriodLabel(months);

    const warrantyNumber = await generateWarrantyNumber();
    const regDate = new Date();
    const expDate = calculateWarrantyExpiry(regDate, months);

    const newWarranty = {
      id: uuidv4(),
      warrantyNumber,
      repairId: repairId || null,
      repairNumber: repairNumber || null,
      customerId: customerId || null,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail ? customerEmail.trim() : null,
      customerAddress: customerAddress ? customerAddress.trim() : null,
      deviceBrand: normalizeDeviceBrandOrDefault(deviceBrand, DEFAULT_DEVICE_BRAND),
      deviceModel: deviceModel.trim(),
      imeiNumber: imeiNumber ? String(imeiNumber).trim() : null,
      batteryType,
      warrantyPeriod: periodLabel,
      registrationDate: regDate.toISOString(),
      expiryDate: expDate.toISOString(),
      status: 'ACTIVE',
      claimCount: 0,
      terms: terms || null,
      createdById: req.user!.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { data: created, error } = await supabaseAdmin.from('BatteryWarranty').insert([newWarranty]).select('*').single();

    if (error) {
      console.error('[CREATE WARRANTY ERROR]', error);
      return res.status(500).json({ error: 'Failed to issue warranty.' });
    }

    // If linked to repair, update repair record to reflect hasBatteryWarranty = true
    if (repairId) {
      await supabaseAdmin
        .from('Repair')
        .update({
          hasBatteryWarranty: true,
          batteryWarrantyPeriod: periodLabel,
          batteryType,
          updatedAt: new Date().toISOString(),
        })
        .eq('id', repairId);
      await broadcastServerChange('Repair', 'UPDATE', repairId);
    }

    await broadcastServerChange('BatteryWarranty', 'CREATE', created.id, created);

    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to register battery warranty.' });
  }
});

// 8. PUT / PATCH /api/battery-warranties/:id (Edit Warranty — strict field allowlist)
const handleWarrantyUpdate = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: existing } = await supabaseAdmin.from('BatteryWarranty').select('*').eq('id', id).single();
    if (!existing) return res.status(404).json({ error: 'Battery warranty not found.' });

    const rawBody = req.body || {};
    const updateData: Record<string, any> = {};

    const editableTextFields = [
      'customerName',
      'customerPhone',
      'customerEmail',
      'customerAddress',
      'deviceModel',
      'imeiNumber',
      'batteryType',
      'terms',
      'notes',
    ] as const;

    for (const field of editableTextFields) {
      if (rawBody[field] !== undefined) {
        updateData[field] =
          typeof rawBody[field] === 'string'
            ? rawBody[field].trim() || null
            : rawBody[field];
      }
    }

    if (rawBody.deviceBrand !== undefined) {
      updateData.deviceBrand = normalizeDeviceBrandOrDefault(rawBody.deviceBrand, DEFAULT_DEVICE_BRAND);
    }

    if (rawBody.status !== undefined) {
      const normalizedStatus = String(rawBody.status).toUpperCase().trim();
      if (!ALLOWED_WARRANTY_STATUSES.has(normalizedStatus)) {
        return res.status(400).json({ error: 'Invalid warranty status value.' });
      }
      updateData.status = normalizedStatus;
    }

    // Recalculate expiry date if period changed
    if (rawBody.warrantyPeriod || rawBody.warrantyMonths) {
      const months = parseWarrantyDurationMonths(rawBody.warrantyPeriod || rawBody.warrantyMonths);
      updateData.warrantyPeriod = formatWarrantyPeriodLabel(months);
      const regDate = new Date(existing.registrationDate || existing.createdAt || Date.now());
      updateData.expiryDate = calculateWarrantyExpiry(regDate, months).toISOString();
    }

    updateData.updatedAt = new Date().toISOString();

    const { data: updated, error } = await supabaseAdmin
      .from('BatteryWarranty')
      .update(updateData)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      console.error('[BATTERY WARRANTY UPDATE ERROR]', error);
      return res.status(500).json({ error: 'Failed to update battery warranty.' });
    }

    // Also update linked repair if duration or spec changed
    if (existing.repairId && (updateData.warrantyPeriod || updateData.batteryType)) {
      await supabaseAdmin
        .from('Repair')
        .update({
          batteryWarrantyPeriod: updateData.warrantyPeriod || existing.warrantyPeriod,
          batteryType: updateData.batteryType || existing.batteryType,
          updatedAt: new Date().toISOString(),
        })
        .eq('id', existing.repairId);
      await broadcastServerChange('Repair', 'UPDATE', existing.repairId);
    }

    await broadcastServerChange('BatteryWarranty', 'UPDATE', id, updated);

    return res.json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update warranty.' });
  }
};

router.put('/:id', authenticate, authorize(WARRANTY_OPS_ROLES), handleWarrantyUpdate);
router.patch('/:id', authenticate, authorize(WARRANTY_OPS_ROLES), handleWarrantyUpdate);
router.all('/:id/edit', authenticate, authorize(WARRANTY_OPS_ROLES), handleWarrantyUpdate);

// 9. POST /api/battery-warranties/:id/claim — File warranty service claim
router.post('/:id/claim', authenticate, authorize(WARRANTY_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { issueDescription, actionTaken = 'FREE_REPLACEMENT', notes } = req.body;

    const { data: warranty } = await supabaseAdmin.from('BatteryWarranty').select('*').eq('id', id).single();
    if (!warranty) return res.status(404).json({ error: 'Warranty not found.' });

    const claimNumber = await generateClaimNumber();
    const newClaim = {
      id: uuidv4(),
      claimNumber,
      warrantyId: id,
      repairNumber: warranty.repairNumber || null,
      customerName: warranty.customerName,
      customerPhone: warranty.customerPhone,
      deviceBrand: warranty.deviceBrand,
      deviceModel: warranty.deviceModel,
      claimDate: new Date().toISOString(),
      issueDescription: issueDescription || 'Battery degraded / health dropped below 80%',
      status: 'APPROVED',
      actionTaken,
      notes: notes || null,
      processedById: req.user!.id,
      processedByName: req.user!.name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { data: createdClaim, error: claimErr } = await supabaseAdmin
      .from('BatteryWarrantyClaim')
      .insert([newClaim])
      .select('*')
      .single();

    if (claimErr) return res.status(500).json({ error: 'Failed to register warranty claim.' });

    const updatedClaimCount = (warranty.claimCount || 0) + 1;
    await supabaseAdmin
      .from('BatteryWarranty')
      .update({
        claimCount: updatedClaimCount,
        lastClaimDate: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id);

    await broadcastServerChange('BatteryWarrantyClaim', 'CREATE', createdClaim.id, createdClaim);
    await broadcastServerChange('BatteryWarranty', 'UPDATE', id);

    return res.status(201).json({ success: true, message: 'Warranty claim processed successfully.', claim: createdClaim });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to record warranty claim.' });
  }
});

// 10. POST /api/battery-warranties/:id/send-email — Email warranty certificate
router.post('/:id/send-email', authenticate, authorize(WARRANTY_OPS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { email } = req.body || {};

    const { data: warranty } = await supabaseAdmin.from('BatteryWarranty').select('*').eq('id', id).single();
    if (!warranty) return res.status(404).json({ error: 'Warranty not found.' });

    const targetEmail = String(email || warranty.customerEmail || '').trim();
    if (!targetEmail) return res.status(400).json({ error: 'No email address available for customer.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail) || targetEmail.length > 254) {
      return res.status(400).json({ error: 'Invalid recipient email address.' });
    }

    const safeCustomerName = escapeHtml(warranty.customerName);
    const safeWarrantyNum = escapeHtml(warranty.warrantyNumber);
    const safeRepairNum = warranty.repairNumber ? escapeHtml(warranty.repairNumber) : '';
    const safeDeviceName = escapeHtml(formatDeviceName(warranty.deviceBrand, warranty.deviceModel).fullName);
    const safeBatteryType = escapeHtml(warranty.batteryType || 'Original Replacement Battery');
    const safeWarrantyPeriod = escapeHtml(warranty.warrantyPeriod);
    const safeValidUntil = escapeHtml(new Date(warranty.expiryDate).toLocaleDateString('en-GB'));

    await sendEmail({
      to: targetEmail,
      subject: `MTS Lab — Battery Warranty Certificate (${warranty.warrantyNumber})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0f172a; margin-top: 0;">MTS LAB — Official Battery Warranty Certificate</h2>
          <p>Dear <strong>${safeCustomerName}</strong>,</p>
          <p>Thank you for choosing MTS Lab. Your battery replacement warranty has been successfully registered.</p>
          <div style="background-color: #f8fafc; padding: 16px; border-radius: 8px; margin: 20px 0; border: 1px solid #cbd5e1;">
            <p style="margin: 4px 0;"><strong>Warranty ID:</strong> ${safeWarrantyNum}</p>
            ${safeRepairNum ? `<p style="margin: 4px 0;"><strong>Repair Job:</strong> #${safeRepairNum}</p>` : ''}
            <p style="margin: 4px 0;"><strong>Device:</strong> ${safeDeviceName}</p>
            <p style="margin: 4px 0;"><strong>Battery Spec:</strong> ${safeBatteryType}</p>
            <p style="margin: 4px 0;"><strong>Warranty Duration:</strong> ${safeWarrantyPeriod}</p>
            <p style="margin: 4px 0;"><strong>Valid Until:</strong> ${safeValidUntil}</p>
          </div>
          <p style="color: #64748b; font-size: 13px;">Please present this warranty certificate or ID whenever requesting warranty diagnostics or replacement at MTS Lab.</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          <p style="font-size: 12px; color: #94a3b8; margin: 0;">MTS Lab • New Road, Kathmandu, Nepal • Phone: 986927668, 015364307</p>
        </div>
      `,
    });

    await logAudit({
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'WARRANTY_EMAIL_SENT',
      resource: 'BatteryWarranty',
      resourceId: id,
      status: 'SUCCESS',
      details: { recipient: targetEmail, warrantyNumber: warranty.warrantyNumber },
    }).catch(() => {});

    return res.json({ success: true, message: 'Warranty certificate email sent successfully.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to send warranty email.' });
  }
});

// 11. POST /api/battery-warranties/delete-2fa/request — Database-backed 2FA code generation
router.post('/delete-2fa/request', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    // Only SUPER_ADMIN is authorized to request 2FA for permanent warranty deletion
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Access denied: Only Super Admin can request 2FA for permanent battery warranty deletion.'
      });
    }

    const userId = req.user.id;
    const userEmail = req.user.email;

    if (!userEmail) {
      return res.status(400).json({ error: 'No registered email found for Super Admin account.' });
    }

    // Rate limiting: 60-second cooldown between OTP requests for this user & purpose
    const { data: recentOtps } = await supabaseAdmin
      .from('OTPVerification')
      .select('createdAt')
      .eq('userId', userId)
      .eq('purpose', 'WARRANTY_DELETION_2FA')
      .order('createdAt', { ascending: false })
      .limit(1);

    if (recentOtps && recentOtps.length > 0) {
      const elapsedMs = Date.now() - new Date(recentOtps[0].createdAt).getTime();
      if (elapsedMs < 60 * 1000) {
        const remainingSec = Math.ceil((60 * 1000 - elapsedMs) / 1000);
        return res.status(429).json({
          error: `Please wait ${remainingSec} second(s) before requesting a new 2FA code.`,
          cooldownRemaining: remainingSec,
        });
      }
    }

    // Invalidate previous unused OTPs for this user and purpose
    await supabaseAdmin
      .from('OTPVerification')
      .update({ isUsed: true })
      .eq('userId', userId)
      .eq('purpose', 'WARRANTY_DELETION_2FA')
      .eq('isUsed', false);

    // Generate cryptographically strong 6-digit random code
    const generatedCode = crypto.randomInt(100000, 999999).toString();
    const codeHash = crypto.createHash('sha256').update(generatedCode).digest('hex');
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 minutes validity
    const otpId = uuidv4();

    // Store in database OTPVerification table
    const { error: insertErr } = await supabaseAdmin
      .from('OTPVerification')
      .insert([{
        id: otpId,
        userId,
        email: userEmail.toLowerCase().trim(),
        purpose: 'WARRANTY_DELETION_2FA',
        codeHash,
        attempts: 0,
        maxAttempts: 5,
        expiresAt,
        isUsed: false,
        createdAt: new Date().toISOString(),
      }]);

    if (insertErr) {
      console.error('[2FA OTP DB INSERT ERROR]', insertErr);
      return res.status(500).json({ error: 'Failed to generate 2FA verification session.' });
    }

    // OTP plaintext is never logged to console.

    // Mask email for display in UI (e.g. m***b@gmail.com)
    let masked = userEmail;
    if (userEmail.includes('@')) {
      const [name, domain] = userEmail.split('@');
      masked = `${name.slice(0, 2)}***${name.slice(-1)}@${domain}`;
    }

    // Send the OTP email to registered Super Admin address
    try {
      await sendEmail({
        to: userEmail,
        subject: 'MTS Lab — Super Admin 2FA Deletion Code',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto; padding: 24px; border: 1px solid #fee2e2; border-radius: 12px; background-color: #fff;">
            <div style="text-align: center; margin-bottom: 20px;">
              <span style="font-size: 24px; font-weight: bold; color: #dc2626;">MTS Lab Security Alert</span>
            </div>
            <p style="color: #374151; font-size: 14px;">A request was made to permanently delete battery warranty records from the Battery Warranty Hub.</p>
            <p style="color: #374151; font-size: 14px;">Your 6-digit 2FA verification code is:</p>
            <div style="background-color: #fef2f2; border: 2px dashed #f87171; border-radius: 8px; text-align: center; padding: 16px; margin: 20px 0;">
              <span style="font-size: 32px; font-weight: 900; letter-spacing: 6px; color: #991b1b; font-family: monospace;">${generatedCode}</span>
            </div>
            <p style="color: #6b7280; font-size: 12px; text-align: center;">This code will expire in 5 minutes. If you did not initiate this deletion, please secure your account immediately.</p>
          </div>
        `,
      });
    } catch (emailErr) {
      console.error('[2FA EMAIL SEND WARNING]', emailErr);
    }

    await logAudit({
      userId,
      userEmail,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'WARRANTY_DELETION_2FA_REQUESTED',
      resource: 'BatteryWarranty',
      resourceId: otpId,
      status: 'SUCCESS',
      ipAddress: req.ip || (req.headers['x-forwarded-for'] as string) || null,
      userAgent: req.headers['user-agent'] || null,
      details: { emailMasked: masked, expiresAt },
    });

    return res.json({
      success: true,
      ticket: otpId,
      message: '2FA verification code sent to your registered email.',
      emailMasked: masked,
    });
  } catch (err: any) {
    console.error('[2FA REQUEST ERROR]', err);
    return res.status(500).json({ error: 'Failed to process 2FA request.' });
  }
});

// Helper for 2FA verification and deletion execution
async function verifyAndExecuteWarrantyDeletion(
  req: AuthRequest,
  res: Response,
  ids: string[],
  code: string,
  ticket?: string
) {
  // Enforce SUPER_ADMIN role strictly
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied: Only Super Admin can permanently delete records from the Battery Warranty Hub.'
    });
  }

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'No warranty IDs provided for deletion.' });
  }

  const trimmedCode = String(code || '').trim();
  if (!trimmedCode || trimmedCode.length !== 6) {
    return res.status(400).json({ error: 'Please enter a valid 6-digit 2FA verification code.' });
  }

  const userId = req.user.id;

  // Look up active OTPVerification session for this user
  let query = supabaseAdmin
    .from('OTPVerification')
    .select('*')
    .eq('userId', userId)
    .eq('purpose', 'WARRANTY_DELETION_2FA')
    .eq('isUsed', false)
    .order('createdAt', { ascending: false });

  if (ticket) {
    query = query.eq('id', ticket);
  }

  const { data: otps, error: otpErr } = await query.limit(1);

  if (otpErr || !otps || otps.length === 0) {
    return res.status(401).json({
      error: 'Invalid or expired 2FA verification session. Please request a new 2FA code.'
    });
  }

  const otp = otps[0];

  // Expiration check
  if (new Date(otp.expiresAt) < new Date()) {
    await logAudit({
      userId,
      userEmail: req.user.email,
      action: 'WARRANTY_DELETION_2FA_FAILED',
      resource: 'BatteryWarranty',
      resourceId: otp.id,
      status: 'FAILED',
      details: { reason: '2FA code expired', warrantyIds: ids },
    });
    return res.status(401).json({
      error: 'Verification code has expired. Please request a new code.'
    });
  }

  // Attempt limit check
  if ((otp.attempts || 0) >= (otp.maxAttempts || 5)) {
    await supabaseAdmin.from('OTPVerification').update({ isUsed: true }).eq('id', otp.id);
    await logAudit({
      userId,
      userEmail: req.user.email,
      action: 'WARRANTY_DELETION_2FA_LOCKED',
      resource: 'BatteryWarranty',
      resourceId: otp.id,
      status: 'BLOCKED',
      details: { reason: 'Exceeded maximum verification attempts', attempts: otp.attempts },
    });
    return res.status(429).json({
      error: 'Maximum verification attempts exceeded. Please request a fresh 2FA code.'
    });
  }

  // Verify hash
  const inputHash = crypto.createHash('sha256').update(trimmedCode).digest('hex');

  if (otp.codeHash !== inputHash) {
    const attempts = (otp.attempts || 0) + 1;
    await supabaseAdmin.from('OTPVerification').update({ attempts }).eq('id', otp.id);

    await logAudit({
      userId,
      userEmail: req.user.email,
      action: 'WARRANTY_DELETION_2FA_FAILED',
      resource: 'BatteryWarranty',
      resourceId: otp.id,
      status: 'FAILED',
      details: { attemptNumber: attempts, reason: 'Incorrect verification code', warrantyIds: ids },
    });

    const remaining = (otp.maxAttempts || 5) - attempts;
    return res.status(400).json({
      error: `Incorrect 2FA verification code. ${remaining} attempt(s) remaining.`
    });
  }

  // Code matches! Invalidate OTP immediately to prevent reuse
  await supabaseAdmin.from('OTPVerification').update({ isUsed: true }).eq('id', otp.id);

  // Fetch warranty records before deletion to record forensic snapshot in audit logs
  const { data: targetWarranties } = await supabaseAdmin
    .from('BatteryWarranty')
    .select('id, warrantyNumber, repairNumber, customerName, customerPhone, deviceBrand, deviceModel')
    .in('id', ids);

  // Atomically delete associated claims first
  await supabaseAdmin.from('BatteryWarrantyClaim').delete().in('warrantyId', ids);

  // Atomically delete warranty records
  const { error: delErr } = await supabaseAdmin.from('BatteryWarranty').delete().in('id', ids);

  if (delErr) {
    console.error('[WARRANTY DELETE ERROR]', delErr);
    return res.status(500).json({ error: 'Database error occurred during warranty deletion.' });
  }

  // Broadcast realtime updates for each deleted warranty
  for (const delId of ids) {
    await broadcastServerChange('BatteryWarranty', 'DELETE', delId);
  }

  // Write immutable audit log
  await logAudit({
    userId,
    userEmail: req.user.email,
    userName: req.user.name,
    userRole: req.user.role,
    action: 'WARRANTY_PERMANENTLY_DELETED',
    resource: 'BatteryWarranty',
    status: 'SUCCESS',
    ipAddress: req.ip || (req.headers['x-forwarded-for'] as string) || null,
    userAgent: req.headers['user-agent'] || null,
    details: {
      count: ids.length,
      warrantyIds: ids,
      warranties: targetWarranties || [],
      twoFactorVerified: true,
      verifiedAt: new Date().toISOString()
    },
  });

  return res.json({
    success: true,
    deletedCount: ids.length,
    message: `Successfully and permanently deleted ${ids.length} battery warranty record(s).`,
  });
}

// 12. POST /api/battery-warranties/bulk-delete — 2FA protected bulk permanent deletion
router.post('/bulk-delete', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { ids, code, ticket } = req.body;
    return await verifyAndExecuteWarrantyDeletion(req, res, ids, code, ticket);
  } catch (err: any) {
    console.error('[BULK DELETE EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to execute bulk warranty deletion.' });
  }
});

// 12.5 POST /api/battery-warranties/delete-2fa/verify — Dedicated 2FA verify & delete endpoint
router.post('/delete-2fa/verify', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { ids, warrantyIds, code, ticket } = req.body;
    const targetIds = ids || warrantyIds || [];
    return await verifyAndExecuteWarrantyDeletion(req, res, targetIds, code, ticket);
  } catch (err: any) {
    console.error('[2FA VERIFY DELETE EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to execute 2FA warranty deletion.' });
  }
});

// 13. DELETE /api/battery-warranties/:id — 2FA protected single warranty deletion
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const code = (req.body?.code || req.query?.code || '') as string;
    const ticket = (req.body?.ticket || req.query?.ticket || '') as string;

    if (!code) {
      return res.status(401).json({
        error: '2FA verification code is mandatory for permanent deletion of warranty records. Please request a 2FA code first.'
      });
    }

    return await verifyAndExecuteWarrantyDeletion(req, res, [id], code, ticket);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete warranty.' });
  }
});

export default router;
