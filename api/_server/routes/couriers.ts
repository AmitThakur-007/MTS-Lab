import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { logAuditFromRequest } from '../services/auditService';
import { broadcastServerChange } from '../services/realtimeSync';
import {
  COURIER_RECORD_COLUMNS,
  CourierTabFilter,
  buildCourierCsvExport,
  computeCourierStats,
  isCourierRecordArchived,
  isCourierRecordOutbound,
  matchesCourierFilters,
  normalizeCourierStatusValue,
  paginateCourierRecords,
  resolveEffectiveCourierStatus,
  sanitizeCourierSearchTerm,
  sortCourierRecords,
} from '../services/courierHelpers';
import { DEFAULT_DEVICE_BRAND, normalizeDeviceBrandOrDefault } from '../../../src/lib/deviceBrands';
import { sanitizePostgrestLikeTerm, sanitizePostgrestTerm } from '../utils/securityHelpers';

const router = Router();
router.use(authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']));

const COURIER_ARCHIVE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];

const ALLOWED_COURIER_MILESTONES = new Set([
  'COURIER_REQUESTED',
  'PICKUP_SCHEDULED',
  'PICKED_UP',
  'IN_TRANSIT',
  'RECEIVED_AT_LAB',
  'READY_FOR_DISPATCH',
  'COURIER_BOOKED',
  'DISPATCHED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RETURNED',
  'CANCELLED',
]);

function parseOptionalNumber(val: unknown): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error('Courier charge must be a valid non-negative number.');
  }
  return num;
}

function parseOptionalIsoDate(val: unknown): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const d = new Date(String(val));
  if (isNaN(d.getTime())) {
    throw new Error('Invalid date format provided.');
  }
  return d.toISOString();
}

// ==========================================
// 1. GET /api/couriers (Paginated List)
// ==========================================
router.get('/', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      type = 'ALL',
      status = 'ALL',
      courierCompany = 'ALL',
      district = 'ALL',
      paymentStatus = 'ALL',
      dateRange = 'ALL',
      startDate,
      endDate,
      search,
      archived = 'false',
      sortBy = 'latest',
      page = '1',
      limit = '30',
    } = req.query;

    const { data: records, error } = await supabaseAdmin
      .from('Repair')
      .select(COURIER_RECORD_COLUMNS)
      .or('isCourierIn.eq.true,isCourierOut.eq.true,isReturnCourierDispatched.eq.true')
      .order('updatedAt', { ascending: false })
      .limit(5000);

    if (error) {
      console.error('[COURIERS GET ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch courier shipments.' });
    }

    const tab: CourierTabFilter =
      type === 'INCOMING' ? 'INCOMING' : type === 'OUTGOING' ? 'OUTGOING' : 'ALL';

    const filtered = (records || []).filter((r: any) =>
      matchesCourierFilters(r, {
        type: String(type),
        status: String(status),
        courierCompany: String(courierCompany),
        district: String(district),
        paymentStatus: String(paymentStatus),
        dateRange: String(dateRange),
        startDate: startDate ? String(startDate) : undefined,
        endDate: endDate ? String(endDate) : undefined,
        search: search ? String(search) : undefined,
        archived: String(archived),
      })
    );

    const sorted = sortCourierRecords(filtered, String(sortBy || 'latest'), tab);
    const paginated = paginateCourierRecords(sorted, String(page), String(limit));

    res.setHeader('X-Total-Count', String(paginated.pagination.total));
    res.setHeader('X-Total-Pages', String(paginated.pagination.totalPages));

    return res.json({
      success: true,
      shipments: paginated.shipments,
      pagination: paginated.pagination,
    });
  } catch (err: any) {
    console.error('[COURIERS GET EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to retrieve courier records.' });
  }
});

// ==========================================
// 2. GET /api/couriers/stats
// ==========================================
router.get('/stats', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      type = 'ALL',
      courierCompany = 'ALL',
      district = 'ALL',
      paymentStatus = 'ALL',
      dateRange = 'ALL',
      startDate,
      endDate,
      search,
    } = req.query;

    const { data: records, error } = await supabaseAdmin
      .from('Repair')
      .select(COURIER_RECORD_COLUMNS)
      .or('isCourierIn.eq.true,isCourierOut.eq.true,isReturnCourierDispatched.eq.true')
      .limit(5000);

    if (error) {
      console.error('[COURIERS STATS ERROR]', error);
      return res.status(500).json({ error: 'Failed to load courier statistics.' });
    }

    const allRows = records || [];

    // Tab counts exclude archived records and respect non-tab filters (search/date/company/district/payment)
    const tabCohort = allRows.filter((r: any) =>
      matchesCourierFilters(r, {
        type: 'ALL',
        status: 'ALL',
        courierCompany: String(courierCompany),
        district: String(district),
        paymentStatus: String(paymentStatus),
        dateRange: String(dateRange),
        startDate: startDate ? String(startDate) : undefined,
        endDate: endDate ? String(endDate) : undefined,
        search: search ? String(search) : undefined,
        archived: 'false',
      })
    );

    const cohortStats = computeCourierStats(tabCohort);

    const scopedRows =
      type === 'ALL'
        ? tabCohort
        : tabCohort.filter((r: any) =>
            matchesCourierFilters(r, {
              type: String(type),
              status: 'ALL',
              courierCompany: String(courierCompany),
              district: String(district),
              paymentStatus: String(paymentStatus),
              dateRange: String(dateRange),
              startDate: startDate ? String(startDate) : undefined,
              endDate: endDate ? String(endDate) : undefined,
              search: search ? String(search) : undefined,
              archived: 'false',
            })
          );

    const scopedStats = computeCourierStats(scopedRows);
    const archivedCount = allRows.filter((r: any) => isCourierRecordArchived(r)).length;

    return res.json({
      ...scopedStats,
      allShipmentsCount: cohortStats.totalShipments,
      incomingTotal: cohortStats.incomingTotal,
      outgoingTotal: cohortStats.outgoingTotal,
      archivedCount,
    });
  } catch (err: any) {
    console.error('[COURIERS STATS EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to compute courier statistics.' });
  }
});

// ==========================================
// 3. GET /api/couriers/eligible-repairs
// ==========================================
router.get('/eligible-repairs', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rawSearchTerm = sanitizeCourierSearchTerm(
      req.query.search ? String(req.query.search) : undefined
    );
    const searchTerm = sanitizePostgrestLikeTerm(rawSearchTerm, 120);

    let query = supabaseAdmin
      .from('Repair')
      .select(
        'id, repairNumber, customerName, customerPhone, customerAddress, deviceBrand, deviceModel, status, totalPaid, estimatedCost, customer:customerId(name, phone, address, district)'
      )
      .order('createdAt', { ascending: false })
      .limit(150);

    if (searchTerm) {
      query = query.or(
        `repairNumber.ilike.%${searchTerm}%,customerName.ilike.%${searchTerm}%,customerPhone.ilike.%${searchTerm}%,deviceModel.ilike.%${searchTerm}%`
      );
    }

    const { data: repairs, error } = await query;

    if (error) {
      console.error('[ELIGIBLE REPAIRS ERROR]', error);
      return res.status(500).json({ error: 'Failed to load eligible repair jobs.' });
    }

    return res.json(repairs || []);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load eligible repairs.' });
  }
});

// ==========================================
// 4. GET /api/couriers/filters-metadata
// ==========================================
router.get('/filters-metadata', authenticate, async (_req: AuthRequest, res: Response) => {
  try {
    const { data: repairs } = await supabaseAdmin
      .from('Repair')
      .select(
        'courierCompany, returnCourierCompany, originDistrict, destinationDistrict, courierStatus, courierArchived, customer:customerId(district)'
      )
      .or('isCourierIn.eq.true,isCourierOut.eq.true,isReturnCourierDispatched.eq.true')
      .limit(5000);

    const companies = new Set<string>();
    const districts = new Set<string>();

    (repairs || []).forEach((r: any) => {
      if (isCourierRecordArchived(r)) return;
      if (r.courierCompany) companies.add(String(r.courierCompany).trim());
      if (r.returnCourierCompany) companies.add(String(r.returnCourierCompany).trim());
      if (r.originDistrict) districts.add(String(r.originDistrict).trim());
      if (r.destinationDistrict) districts.add(String(r.destinationDistrict).trim());
      if (r.customer?.district) districts.add(String(r.customer.district).trim());
    });

    return res.json({
      courierCompanies: Array.from(companies).filter(Boolean).sort((a, b) => a.localeCompare(b)),
      districts: Array.from(districts).filter(Boolean).sort((a, b) => a.localeCompare(b)),
    });
  } catch (err: any) {
    return res.json({ courierCompanies: [], districts: [] });
  }
});

// ==========================================
// 5. GET /api/couriers/search-customers
// ==========================================
router.get('/search-customers', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rawTerm = sanitizeCourierSearchTerm(
      req.query.query ? String(req.query.query) : undefined
    );
    const term = sanitizePostgrestLikeTerm(rawTerm, 120);
    if (!term) return res.json([]);

    const { data: customers } = await supabaseAdmin
      .from('Customer')
      .select('id, customerId, name, phone, alternativePhone, address, district, municipality')
      .or(`phone.ilike.%${term}%,name.ilike.%${term}%,alternativePhone.ilike.%${term}%`)
      .limit(10);

    return res.json(customers || []);
  } catch (err: any) {
    return res.json([]);
  }
});

// ==========================================
// 6. GET /api/couriers/export (Full Filtered CSV)
// ==========================================
router.get('/export', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      type = 'ALL',
      status = 'ALL',
      courierCompany = 'ALL',
      district = 'ALL',
      paymentStatus = 'ALL',
      dateRange = 'ALL',
      startDate,
      endDate,
      search,
      archived = 'false',
      sortBy = 'latest',
      ids,
    } = req.query;

    const { data: records, error } = await supabaseAdmin
      .from('Repair')
      .select(COURIER_RECORD_COLUMNS)
      .or('isCourierIn.eq.true,isCourierOut.eq.true,isReturnCourierDispatched.eq.true')
      .order('updatedAt', { ascending: false })
      .limit(5000);

    if (error) {
      console.error('[COURIERS EXPORT ERROR]', error);
      return res.status(500).json({ error: 'Failed to export courier records.' });
    }

    const tab: CourierTabFilter =
      type === 'INCOMING' ? 'INCOMING' : type === 'OUTGOING' ? 'OUTGOING' : 'ALL';

    const selectedIdSet = ids
      ? new Set(
          String(ids)
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
        )
      : null;

    const filtered = (records || []).filter((r: any) => {
      if (selectedIdSet && selectedIdSet.size > 0) {
        return selectedIdSet.has(r.id);
      }
      return matchesCourierFilters(r, {
        type: String(type),
        status: String(status),
        courierCompany: String(courierCompany),
        district: String(district),
        paymentStatus: String(paymentStatus),
        dateRange: String(dateRange),
        startDate: startDate ? String(startDate) : undefined,
        endDate: endDate ? String(endDate) : undefined,
        search: search ? String(search) : undefined,
        archived: String(archived),
      });
    });

    const sorted = sortCourierRecords(filtered, String(sortBy || 'latest'), tab);
    const csvContent = buildCourierCsvExport(sorted, tab);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const filename = `MTS_Courier_Shipments_${stamp}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(csvContent);
  } catch (err: any) {
    console.error('[COURIERS EXPORT EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to generate courier CSV export.' });
  }
});

// ==========================================
// 7. POST /api/couriers/check-duplicate-awb
// ==========================================
router.post('/check-duplicate-awb', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const awb = sanitizePostgrestTerm(sanitizeCourierSearchTerm(req.body?.trackingNumber), 80);
    const excludeId = req.body?.excludeId ? String(req.body.excludeId).trim() : null;
    if (!awb) return res.json({ exists: false });

    const { data: existing } = await supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, customerName, courierArchived, courierStatus')
      .or(`courierTrackingNumber.eq.${awb},returnCourierTrackingNumber.eq.${awb}`)
      .limit(5);

    const activeMatches = (existing || []).filter(
      (r: any) => (!excludeId || r.id !== excludeId) && !isCourierRecordArchived(r)
    );

    return res.json({
      exists: activeMatches.length > 0,
      duplicateRepair: activeMatches[0] || null,
    });
  } catch (err: any) {
    return res.json({ exists: false });
  }
});

// ==========================================
// 8. POST /api/couriers/incoming (Inbound Package)
// ==========================================
router.post('/incoming', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      existingRepairId,
      courierCompany,
      courierTrackingNumber,
      originDistrict = 'Kathmandu',
      originAddress,
      senderName,
      senderPhone,
      senderWhatsapp,
      courierInCharge,
      courierInPaymentStatus = 'UNPAID',
      courierDate,
      courierReceivedDate,
      courierNotes,
      customerName,
      customerPhone,
      customerWhatsapp,
      customerDistrict,
      customerMunicipality,
      customerAddress,
      deviceBrand,
      deviceModel,
      imeiNumber,
      deviceCondition,
      problemDescription,
      accessoriesReceived,
    } = req.body;

    if (!courierCompany || !String(courierCompany).trim() || !courierTrackingNumber || !String(courierTrackingNumber).trim()) {
      return res.status(400).json({ error: 'Courier partner and tracking number are required.' });
    }

    let parsedCharge: number | null | undefined;
    let parsedCourierDate: string | null | undefined;
    let parsedReceivedDate: string | null | undefined;
    try {
      parsedCharge = parseOptionalNumber(courierInCharge);
      parsedCourierDate = parseOptionalIsoDate(courierDate);
      parsedReceivedDate = parseOptionalIsoDate(courierReceivedDate);
    } catch (valErr: any) {
      return res.status(400).json({ error: valErr.message });
    }

    const userId = req.user?.id || 'system';
    const userName = req.user?.name || 'Staff';
    const now = new Date().toISOString();

    // SCENARIO 1: LINK TO EXISTING REPAIR WORKORDER
    if (existingRepairId) {
      const { data: existingRepair, error: fetchErr } = await supabaseAdmin
        .from('Repair')
        .select('*')
        .eq('id', existingRepairId)
        .single();

      if (fetchErr || !existingRepair) {
        return res.status(404).json({ error: 'Selected repair ticket was not found.' });
      }

      const updatePayload: any = {
        isCourierIn: true,
        courierArchived: false,
        courierCompany: String(courierCompany).trim(),
        courierTrackingNumber: String(courierTrackingNumber).trim(),
        courierInStatus: 'RECEIVED_AT_LAB',
        courierStatus: isCourierRecordOutbound(existingRepair)
          ? existingRepair.courierOutStatus || existingRepair.courierStatus || 'DISPATCHED'
          : 'RECEIVED_AT_LAB',
        originDistrict: originDistrict ? String(originDistrict).trim() : existingRepair.originDistrict || 'Kathmandu',
        originAddress: originAddress ? String(originAddress).trim() : existingRepair.originAddress || null,
        senderName: senderName ? String(senderName).trim() : existingRepair.customerName || 'Customer',
        senderPhone: senderPhone ? String(senderPhone).trim() : existingRepair.customerPhone || '',
        senderWhatsapp: senderWhatsapp ? String(senderWhatsapp).trim() : null,
        courierInPaymentStatus: courierInPaymentStatus || 'UNPAID',
        courierDate: parsedCourierDate || now,
        courierReceivedDate: parsedReceivedDate || now,
        courierNotes: courierNotes ? String(courierNotes).trim() : null,
        updatedAt: now,
      };

      if (parsedCharge !== undefined) {
        updatePayload.courierInCharge = parsedCharge;
      }

      const { data: updatedRepair, error: updateErr } = await supabaseAdmin
        .from('Repair')
        .update(updatePayload)
        .eq('id', existingRepairId)
        .select(COURIER_RECORD_COLUMNS)
        .single();

      if (updateErr || !updatedRepair) {
        console.error('[COURIER INCOMING UPDATE ERROR]', updateErr);
        return res.status(500).json({ error: updateErr?.message || 'Failed to update repair courier details.' });
      }
      const updatedRow = updatedRepair as Record<string, any>;

      try {
        await supabaseAdmin.from('RepairLog').insert([
          {
            id: uuidv4(),
            repairId: existingRepairId,
            status: updatedRow.status || 'RECEIVED',
            message: `Inbound courier shipment received via ${String(courierCompany).trim()} (AWB #${String(courierTrackingNumber).trim()}) by ${userName}.`,
            createdAt: now,
          },
        ]);
      } catch (logErr) {
        console.warn('[REPAIR LOG FAILED - NON FATAL]', logErr);
      }

      await logAuditFromRequest(req, {
        action: 'COURIER_INCOMING_LINK',
        resource: 'Repair',
        resourceId: existingRepairId,
        details: {
          repairNumber: existingRepair.repairNumber,
          courierCompany: updatePayload.courierCompany,
          courierTrackingNumber: updatePayload.courierTrackingNumber,
        },
      });

      await broadcastServerChange('Repair', 'UPDATE', existingRepairId, updatedRepair);

      return res.json({
        success: true,
        message: `Inbound shipment linked to Repair #${existingRepair.repairNumber} successfully.`,
        repair: updatedRepair,
      });
    }

    // SCENARIO 2: NEW INTAKE TICKET VIA COURIER
    if (!customerName || !String(customerName).trim() || !customerPhone || !String(customerPhone).trim() || !deviceModel || !String(deviceModel).trim()) {
      return res.status(400).json({ error: 'Customer Name, Phone, and Device Model are required for new intake.' });
    }

    let customerId = req.body.customerId;
    if (!customerId) {
      const { data: existingCust } = await supabaseAdmin
        .from('Customer')
        .select('id')
        .eq('phone', String(customerPhone).trim())
        .maybeSingle();

      if (existingCust) {
        customerId = existingCust.id;
      } else {
        const newCustomerId = uuidv4();
        const { data: newCust, error: custErr } = await supabaseAdmin
          .from('Customer')
          .insert([
            {
              id: newCustomerId,
              customerId: `CUS-${Date.now().toString().slice(-5)}`,
              name: String(customerName).trim(),
              phone: String(customerPhone).trim(),
              alternativePhone: customerWhatsapp ? String(customerWhatsapp).trim() : null,
              district: customerDistrict || originDistrict || 'Kathmandu',
              municipality: customerMunicipality ? String(customerMunicipality).trim() : null,
              address: customerAddress || originAddress || null,
              createdAt: now,
              updatedAt: now,
            },
          ])
          .select('id')
          .single();

        customerId = !custErr && newCust ? newCust.id : null;
        if (customerId) {
          await broadcastServerChange('Customer', 'CREATE', customerId);
        }
      }
    }

    const generatedRepairNumber = `MTS-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
    const newRepairId = uuidv4();

    const newRepairPayload: any = {
      id: newRepairId,
      repairNumber: generatedRepairNumber,
      customerId: customerId || null,
      customerName: String(customerName).trim(),
      customerPhone: String(customerPhone).trim(),
      deviceBrand: normalizeDeviceBrandOrDefault(typeof deviceBrand === 'string' ? deviceBrand : '', DEFAULT_DEVICE_BRAND),
      deviceModel: String(deviceModel).trim(),
      imeiNumber: imeiNumber ? String(imeiNumber).trim() : null,
      deviceCondition: deviceCondition || 'Good (Minor Wear)',
      problemDescription: problemDescription ? String(problemDescription).trim() : 'Courier Intake - Diagnostics & Repair',
      accessoriesReceived: accessoriesReceived ? String(accessoriesReceived).trim() : null,
      status: 'RECEIVED',
      priority: 'MEDIUM',
      paymentStatus: 'UNPAID',
      receivingMethod: 'COURIER',
      isCourierIn: true,
      courierArchived: false,
      courierCompany: String(courierCompany).trim(),
      courierTrackingNumber: String(courierTrackingNumber).trim(),
      courierInStatus: 'RECEIVED_AT_LAB',
      courierStatus: 'RECEIVED_AT_LAB',
      originDistrict: originDistrict || customerDistrict || 'Kathmandu',
      originAddress: originAddress || customerAddress || null,
      senderName: senderName ? String(senderName).trim() : String(customerName).trim(),
      senderPhone: senderPhone ? String(senderPhone).trim() : String(customerPhone).trim(),
      senderWhatsapp: senderWhatsapp ? String(senderWhatsapp).trim() : null,
      courierInPaymentStatus: courierInPaymentStatus || 'UNPAID',
      courierDate: parsedCourierDate || now,
      courierReceivedDate: parsedReceivedDate || now,
      courierNotes: courierNotes ? String(courierNotes).trim() : null,
      createdById: userId,
      createdAt: now,
      updatedAt: now,
    };

    if (parsedCharge !== undefined) {
      newRepairPayload.courierInCharge = parsedCharge;
    }

    const { data: rpcRows, error: createErr } = await supabaseAdmin.rpc('create_repair_with_payment', {
      p_repair: newRepairPayload,
      p_payment_id: null,
      p_payment_method: 'CASH',
      p_payment_reference: null,
      p_create_payment_row: false,
    });

    const rpcRow: any = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
    const rawCreatedRepair = rpcRow?.repair || null;

    if (createErr || !rawCreatedRepair) {
      console.error('[COURIER INCOMING CREATE ERROR]', createErr);
      return res.status(500).json({ error: createErr?.message || 'Failed to create repair from courier intake.' });
    }

    const createdRepair: Record<string, any> = {};
    for (const col of COURIER_RECORD_COLUMNS.split(',').map((c) => c.trim()).filter(Boolean)) {
      if (col in rawCreatedRepair) {
        createdRepair[col] = rawCreatedRepair[col];
      }
    }

    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: uuidv4(),
          repairId: newRepairId,
          status: 'RECEIVED',
          message: `Device intake registered via courier (${String(courierCompany).trim()}, AWB #${String(courierTrackingNumber).trim()}) by ${userName}.`,
          createdAt: now,
        },
      ]);
    } catch (logErr) {
      console.warn('[REPAIR LOG FAILED - NON FATAL]', logErr);
    }

    await logAuditFromRequest(req, {
      action: 'COURIER_INCOMING_CREATE',
      resource: 'Repair',
      resourceId: newRepairId,
      details: {
        repairNumber: generatedRepairNumber,
        courierCompany: newRepairPayload.courierCompany,
        courierTrackingNumber: newRepairPayload.courierTrackingNumber,
      },
    });

    await broadcastServerChange('Repair', 'CREATE', newRepairId, createdRepair);

    return res.status(201).json({
      success: true,
      message: `Inbound courier registered under Repair Job #${generatedRepairNumber}`,
      repair: createdRepair,
    });
  } catch (err: any) {
    console.error('[COURIER INCOMING EXCEPTION]', err);
    return res.status(500).json({ error: err?.message || 'Server error recording incoming courier parcel.' });
  }
});

// ==========================================
// 9. POST /api/couriers/outgoing (Outbound Dispatch)
// ==========================================
router.post('/outgoing', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      repairId,
      receiverName,
      receiverPhone,
      receiverWhatsapp,
      destinationDistrict,
      destinationAddress,
      returnCourierCompany,
      returnCourierTrackingNumber,
      returnCourierDispatchDate,
      courierOutCharge,
      courierOutPaymentStatus = 'UNPAID',
      returnCourierNotes,
      courierOutStatus = 'DISPATCHED',
    } = req.body;

    if (!repairId) {
      return res.status(400).json({ error: 'Repair ID is required for outgoing dispatch.' });
    }
    if (!returnCourierCompany || !String(returnCourierCompany).trim()) {
      return res.status(400).json({ error: 'Courier partner is required for outgoing dispatch.' });
    }
    if (!returnCourierTrackingNumber || !String(returnCourierTrackingNumber).trim()) {
      return res.status(400).json({ error: 'Tracking / AWB number is required for outgoing dispatch.' });
    }

    let parsedCharge: number | null | undefined;
    let parsedDispatchDate: string | null | undefined;
    try {
      parsedCharge = parseOptionalNumber(courierOutCharge);
      parsedDispatchDate = parseOptionalIsoDate(returnCourierDispatchDate);
    } catch (valErr: any) {
      return res.status(400).json({ error: valErr.message });
    }

    const { data: existingRepair, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('id, repairNumber')
      .eq('id', repairId)
      .maybeSingle();

    if (fetchErr || !existingRepair) {
      return res.status(404).json({ error: 'Selected repair ticket was not found.' });
    }

    const now = new Date().toISOString();
    const userId = req.user?.id || 'system';
    const userName = req.user?.name || 'Staff';
    const resolvedOutStatus = ALLOWED_COURIER_MILESTONES.has(normalizeCourierStatusValue(courierOutStatus))
      ? normalizeCourierStatusValue(courierOutStatus)
      : 'DISPATCHED';

    const updatePayload: any = {
      isCourierOut: true,
      courierArchived: false,
      receiverName: receiverName ? String(receiverName).trim() : null,
      receiverPhone: receiverPhone ? String(receiverPhone).trim() : null,
      receiverWhatsapp: receiverWhatsapp ? String(receiverWhatsapp).trim() : null,
      destinationDistrict: destinationDistrict ? String(destinationDistrict).trim() : null,
      destinationAddress: destinationAddress ? String(destinationAddress).trim() : null,
      returnCourierCompany: String(returnCourierCompany).trim(),
      returnCourierTrackingNumber: String(returnCourierTrackingNumber).trim(),
      returnCourierNotes: returnCourierNotes ? String(returnCourierNotes).trim() : null,
      returnCourierDispatchDate: parsedDispatchDate || now,
      isReturnCourierDispatched: true,
      returnCourierDispatchedAt: now,
      returnCourierDispatchedById: userId,
      returnCourierDispatchedByName: userName,
      courierOutPaymentStatus: courierOutPaymentStatus || 'UNPAID',
      courierOutStatus: resolvedOutStatus,
      courierStatus: resolvedOutStatus,
      status: resolvedOutStatus === 'DELIVERED' ? 'DELIVERED' : 'DISPATCHED_VIA_COURIER',
      updatedAt: now,
    };

    if (resolvedOutStatus === 'DELIVERED') {
      updatePayload.courierOutDeliveredDate = now;
    }

    if (parsedCharge !== undefined) {
      updatePayload.courierOutCharge = parsedCharge;
    }

    const { data: updated, error } = await supabaseAdmin
      .from('Repair')
      .update(updatePayload)
      .eq('id', repairId)
      .select(COURIER_RECORD_COLUMNS)
      .single();

    if (error || !updated) {
      console.error('[COURIER OUTGOING ERROR]', error);
      return res.status(500).json({ error: error?.message || 'Failed to dispatch courier.' });
    }
    const updatedRow = updated as Record<string, any>;

    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: uuidv4(),
          repairId,
          status: updatedRow.status || 'DISPATCHED_VIA_COURIER',
          message: `Device dispatched to customer via ${updatePayload.returnCourierCompany} (AWB #${updatePayload.returnCourierTrackingNumber}) by ${userName}.`,
          createdAt: now,
        },
      ]);
    } catch (logErr) {
      console.warn('[REPAIR LOG FAILED - NON FATAL]', logErr);
    }

    await logAuditFromRequest(req, {
      action: 'COURIER_OUTGOING_DISPATCH',
      resource: 'Repair',
      resourceId: repairId,
      details: {
        repairNumber: existingRepair.repairNumber,
        returnCourierCompany: updatePayload.returnCourierCompany,
        returnCourierTrackingNumber: updatePayload.returnCourierTrackingNumber,
      },
    });

    await broadcastServerChange('Repair', 'UPDATE', repairId, updated);

    return res.json({
      success: true,
      message: 'Shipment dispatched successfully.',
      repair: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to record outgoing dispatch.' });
  }
});

// ==========================================
// 10. POST /api/couriers/bulk-status
// ==========================================
router.post('/bulk-status', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { repairIds, ids, status, courierType = 'AUTO', notes } = req.body;
    const targetIds: string[] = Array.isArray(repairIds || ids) ? (repairIds || ids).map(String) : [];

    if (targetIds.length === 0) {
      return res.status(400).json({ error: 'No shipment IDs provided.' });
    }

    const normalizedStatus = normalizeCourierStatusValue(status);
    if (!status || !ALLOWED_COURIER_MILESTONES.has(normalizedStatus)) {
      return res.status(400).json({ error: 'Valid courier milestone status is required.' });
    }

    const { data: existingRows, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('id, status, isCourierIn, isCourierOut, isReturnCourierDispatched, courierOutStatus')
      .in('id', targetIds);

    if (fetchErr) {
      return res.status(500).json({ error: 'Failed to inspect target shipments.' });
    }

    if (!existingRows || existingRows.length === 0) {
      return res.status(404).json({ error: 'No matching shipment records were found.' });
    }

    const inboundIds: string[] = [];
    const outboundIds: string[] = [];

    for (const row of existingRows) {
      if (courierType === 'INCOMING') {
        inboundIds.push(row.id);
      } else if (courierType === 'OUTGOING') {
        outboundIds.push(row.id);
      } else if (isCourierRecordOutbound(row)) {
        outboundIds.push(row.id);
      } else {
        inboundIds.push(row.id);
      }
    }

    const now = new Date().toISOString();

    if (inboundIds.length > 0) {
      const inPayload: any = {
        courierStatus: normalizedStatus,
        courierInStatus: normalizedStatus,
        updatedAt: now,
      };
      if (normalizedStatus === 'DELIVERED') {
        inPayload.status = 'DELIVERED';
      }
      const { error: inErr } = await supabaseAdmin
        .from('Repair')
        .update(inPayload)
        .in('id', inboundIds);
      if (inErr) return res.status(500).json({ error: 'Failed to update inbound shipments.' });
    }

    if (outboundIds.length > 0) {
      const outPayload: any = {
        courierStatus: normalizedStatus,
        courierOutStatus: normalizedStatus,
        updatedAt: now,
      };
      if (normalizedStatus === 'DELIVERED') {
        outPayload.status = 'DELIVERED';
        outPayload.courierOutDeliveredDate = now;
      }
      const { error: outErr } = await supabaseAdmin
        .from('Repair')
        .update(outPayload)
        .in('id', outboundIds);
      if (outErr) return res.status(500).json({ error: 'Failed to update outbound shipments.' });
    }

    const userName = req.user?.name || 'Staff';
    try {
      const logEntries = existingRows.map((row) => ({
        id: uuidv4(),
        repairId: row.id,
        status: normalizedStatus === 'DELIVERED' ? 'DELIVERED' : row.status || 'IN_TRANSIT',
        message: `Bulk courier milestone updated to ${normalizedStatus}${notes ? `: ${String(notes).trim()}` : ''} by ${userName}.`,
        createdAt: now,
      }));
      await supabaseAdmin.from('RepairLog').insert(logEntries);
    } catch (logErr) {
      console.warn('[REPAIR LOG BULK FAILED - NON FATAL]', logErr);
    }

    await logAuditFromRequest(req, {
      action: 'COURIER_BULK_STATUS',
      resource: 'Repair',
      details: {
        count: existingRows.length,
        status: normalizedStatus,
        courierType,
        inboundUpdated: inboundIds.length,
        outboundUpdated: outboundIds.length,
      },
    });

    await Promise.allSettled(
      existingRows.map((row) => broadcastServerChange('Repair', 'UPDATE', row.id))
    );

    return res.json({
      success: true,
      message: `Updated ${existingRows.length} shipment${existingRows.length === 1 ? '' : 's'} to ${normalizedStatus.replace(/_/g, ' ')}.`,
      updatedCount: existingRows.length,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to perform bulk status update.' });
  }
});

// ==========================================
// 11. POST /api/couriers/bulk-archive
// ==========================================
router.post('/bulk-archive', authenticate, authorize(COURIER_ARCHIVE_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { repairIds, ids } = req.body;
    const targetIds: string[] = Array.isArray(repairIds || ids) ? (repairIds || ids).map(String) : [];

    if (targetIds.length === 0) {
      return res.status(400).json({ error: 'No shipment IDs provided.' });
    }

    const now = new Date().toISOString();
    const { data: updatedRows, error } = await supabaseAdmin
      .from('Repair')
      .update({
        courierArchived: true,
        courierStatus: 'ARCHIVED',
        updatedAt: now,
      })
      .in('id', targetIds)
      .select('id, status');

    if (error) return res.status(500).json({ error: 'Failed to archive shipments.' });

    const count = updatedRows?.length || 0;
    if (count === 0) {
      return res.status(404).json({ error: 'No matching shipment records were found.' });
    }

    const userName = req.user?.name || 'Staff';
    try {
      await supabaseAdmin.from('RepairLog').insert(
        (updatedRows || []).map((row) => ({
          id: uuidv4(),
          repairId: row.id,
          status: row.status || 'RECEIVED',
          message: `Courier shipment record archived by ${userName} (repair history preserved).`,
          createdAt: now,
        }))
      );
    } catch (logErr) {
      console.warn('[REPAIR LOG BULK ARCHIVE NON FATAL]', logErr);
    }

    await logAuditFromRequest(req, {
      action: 'COURIER_BULK_ARCHIVE',
      resource: 'Repair',
      details: { count, targetIds },
    });

    await Promise.allSettled(
      (updatedRows || []).map((row) => broadcastServerChange('Repair', 'UPDATE', row.id))
    );

    return res.json({
      success: true,
      message: `Archived ${count} courier record${count === 1 ? '' : 's'}.`,
      archivedCount: count,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to archive shipments.' });
  }
});

// ==========================================
// 12. GET /api/couriers/:id (Full Detail + Logs + Warranty)
// ==========================================
router.get('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const { data: shipment, error } = await supabaseAdmin
      .from('Repair')
      .select(COURIER_RECORD_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('[COURIER DETAIL ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch shipment details.' });
    }

    if (!shipment) {
      return res.status(404).json({ error: 'Shipment record not found.' });
    }

    const [{ data: logs }, { data: warrantyRows }] = await Promise.all([
      supabaseAdmin
        .from('RepairLog')
        .select('id, repairId, status, message, createdAt')
        .eq('repairId', id)
        .order('createdAt', { ascending: false })
        .limit(50),
      supabaseAdmin
        .from('BatteryWarranty')
        .select('id, warrantyNumber, status, warrantyPeriod, registrationDate, expiryDate, claimCount')
        .eq('repairId', id)
        .neq('status', 'CANCELLED')
        .order('createdAt', { ascending: false })
        .limit(1),
    ]);

    const shipmentRow = shipment as Record<string, any>;

    return res.json({
      success: true,
      shipment: {
        ...shipmentRow,
        logs: logs || [],
        batteryWarranty: warrantyRows?.[0] || null,
        effectiveStatus: resolveEffectiveCourierStatus(shipmentRow),
      },
    });
  } catch (err: any) {
    console.error('[COURIER DETAIL EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to retrieve shipment details.' });
  }
});

// ==========================================
// 13. PATCH /api/couriers/:id (Edit Shipment Details)
// ==========================================
router.patch('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return res.status(500).json({ error: 'Failed to load shipment record for editing.' });
    }
    if (!existing) {
      return res.status(404).json({ error: 'Shipment record not found.' });
    }

    const body = req.body || {};
    let parsedInCharge: number | null | undefined;
    let parsedOutCharge: number | null | undefined;
    let parsedCourierDate: string | null | undefined;
    let parsedReceivedDate: string | null | undefined;
    let parsedDispatchDate: string | null | undefined;

    try {
      parsedInCharge = parseOptionalNumber(body.courierInCharge);
      parsedOutCharge = parseOptionalNumber(body.courierOutCharge);
      parsedCourierDate = parseOptionalIsoDate(body.courierDate);
      parsedReceivedDate = parseOptionalIsoDate(body.courierReceivedDate);
      parsedDispatchDate = parseOptionalIsoDate(body.returnCourierDispatchDate);
    } catch (valErr: any) {
      return res.status(400).json({ error: valErr.message });
    }

    const now = new Date().toISOString();
    const updatePayload: Record<string, any> = {
      updatedAt: now,
    };

    const assignTrimmed = (field: string, val: unknown, allowEmptyNull = true) => {
      if (val === undefined) return;
      if (val === null || String(val).trim() === '') {
        if (allowEmptyNull) updatePayload[field] = null;
        return;
      }
      updatePayload[field] = String(val).trim();
    };

    assignTrimmed('courierCompany', body.courierCompany);
    assignTrimmed('courierTrackingNumber', body.courierTrackingNumber);
    assignTrimmed('senderName', body.senderName);
    assignTrimmed('senderPhone', body.senderPhone);
    assignTrimmed('senderWhatsapp', body.senderWhatsapp);
    assignTrimmed('originDistrict', body.originDistrict);
    assignTrimmed('originAddress', body.originAddress);
    assignTrimmed('courierInPaymentStatus', body.courierInPaymentStatus);
    assignTrimmed('courierNotes', body.courierNotes);

    assignTrimmed('returnCourierCompany', body.returnCourierCompany);
    assignTrimmed('returnCourierTrackingNumber', body.returnCourierTrackingNumber);
    assignTrimmed('receiverName', body.receiverName);
    assignTrimmed('receiverPhone', body.receiverPhone);
    assignTrimmed('receiverWhatsapp', body.receiverWhatsapp);
    assignTrimmed('destinationDistrict', body.destinationDistrict);
    assignTrimmed('destinationAddress', body.destinationAddress);
    assignTrimmed('courierOutPaymentStatus', body.courierOutPaymentStatus);
    assignTrimmed('returnCourierNotes', body.returnCourierNotes);

    if (body.deviceBrand !== undefined && body.deviceBrand !== null && String(body.deviceBrand).trim() !== '') {
      updatePayload.deviceBrand = normalizeDeviceBrandOrDefault(String(body.deviceBrand), DEFAULT_DEVICE_BRAND);
    }
    assignTrimmed('deviceModel', body.deviceModel, false);
    assignTrimmed('imeiNumber', body.imeiNumber);
    assignTrimmed('deviceCondition', body.deviceCondition);
    assignTrimmed('problemDescription', body.problemDescription);
    assignTrimmed('accessoriesReceived', body.accessoriesReceived);

    if (parsedInCharge !== undefined) updatePayload.courierInCharge = parsedInCharge;
    if (parsedOutCharge !== undefined) updatePayload.courierOutCharge = parsedOutCharge;
    if (parsedCourierDate !== undefined) updatePayload.courierDate = parsedCourierDate;
    if (parsedReceivedDate !== undefined) updatePayload.courierReceivedDate = parsedReceivedDate;
    if (parsedDispatchDate !== undefined) updatePayload.returnCourierDispatchDate = parsedDispatchDate;

    if (body.courierInStatus) {
      const normalized = normalizeCourierStatusValue(body.courierInStatus);
      if (!ALLOWED_COURIER_MILESTONES.has(normalized)) {
        return res.status(400).json({ error: 'Invalid inbound courier status.' });
      }
      updatePayload.courierInStatus = normalized;
      if (!isCourierRecordOutbound(existing)) {
        updatePayload.courierStatus = normalized;
      }
    }

    if (body.courierOutStatus) {
      const normalized = normalizeCourierStatusValue(body.courierOutStatus);
      if (!ALLOWED_COURIER_MILESTONES.has(normalized)) {
        return res.status(400).json({ error: 'Invalid outbound courier status.' });
      }
      updatePayload.courierOutStatus = normalized;
      updatePayload.courierStatus = normalized;
      updatePayload.isCourierOut = true;
      if (normalized === 'DELIVERED') {
        updatePayload.status = 'DELIVERED';
        updatePayload.courierOutDeliveredDate = existing.courierOutDeliveredDate || now;
      }
    }

    if (body.returnCourierTrackingNumber || body.returnCourierCompany) {
      updatePayload.isCourierOut = true;
    }

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('Repair')
      .update(updatePayload)
      .eq('id', id)
      .select(COURIER_RECORD_COLUMNS)
      .single();

    if (updErr || !updated) {
      console.error('[COURIER EDIT ERROR]', updErr);
      return res.status(500).json({ error: updErr?.message || 'Failed to update courier shipment.' });
    }
    const updatedRow = updated as Record<string, any>;

    const userName = req.user?.name || 'Staff';
    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: uuidv4(),
          repairId: id,
          status: updatedRow.status || existing.status || 'RECEIVED',
          message: `Courier shipment details updated by ${userName}.`,
          createdAt: now,
        },
      ]);
    } catch (logErr) {
      console.warn('[REPAIR LOG EDIT NON FATAL]', logErr);
    }

    await logAuditFromRequest(req, {
      action: 'COURIER_UPDATE',
      resource: 'Repair',
      resourceId: id,
      details: { repairNumber: existing.repairNumber, updatedFields: Object.keys(updatePayload) },
    });

    await broadcastServerChange('Repair', 'UPDATE', id, updated);

    return res.json({
      success: true,
      message: `Shipment #${existing.repairNumber} updated successfully.`,
      repair: updated,
    });
  } catch (err: any) {
    console.error('[COURIER EDIT EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to update courier shipment.' });
  }
});

// ==========================================
// 14. PATCH /api/couriers/:id/status
// ==========================================
router.patch('/:id/status', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status, courierType, notes } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'Status is required.' });
    }

    const normalizedStatus = normalizeCourierStatusValue(status);
    if (!ALLOWED_COURIER_MILESTONES.has(normalizedStatus)) {
      return res.status(400).json({ error: 'Invalid courier status milestone.' });
    }

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, status, isCourierIn, isCourierOut, isReturnCourierDispatched, courierOutStatus, courierReceivedDate')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Shipment record not found.' });
    }

    const resolvedDirection =
      courierType === 'INCOMING' || courierType === 'OUTGOING'
        ? courierType
        : isCourierRecordOutbound(existing)
        ? 'OUTGOING'
        : 'INCOMING';

    const now = new Date().toISOString();
    const updatePayload: any = {
      courierStatus: normalizedStatus,
      updatedAt: now,
    };

    if (resolvedDirection === 'INCOMING') {
      updatePayload.courierInStatus = normalizedStatus;
      if (normalizedStatus === 'RECEIVED_AT_LAB' && !existing.courierReceivedDate) {
        updatePayload.courierReceivedDate = now;
      }
      if (normalizedStatus === 'DELIVERED') {
        updatePayload.status = 'DELIVERED';
      }
    } else {
      updatePayload.courierOutStatus = normalizedStatus;
      updatePayload.isCourierOut = true;
      if (normalizedStatus === 'DELIVERED') {
        updatePayload.status = 'DELIVERED';
        updatePayload.courierOutDeliveredDate = now;
      } else if (normalizedStatus === 'DISPATCHED' && existing.status !== 'DELIVERED') {
        updatePayload.status = 'DISPATCHED_VIA_COURIER';
      }
    }

    const { data: updated, error } = await supabaseAdmin
      .from('Repair')
      .update(updatePayload)
      .eq('id', id)
      .select(COURIER_RECORD_COLUMNS)
      .single();

    if (error || !updated) return res.status(500).json({ error: 'Failed to update status.' });
    const updatedRow = updated as Record<string, any>;

    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: uuidv4(),
          repairId: id,
          status: updatedRow.status || 'IN_TRANSIT',
          message: `Logistics status updated to ${normalizedStatus}${notes ? `: ${String(notes).trim()}` : ''} by ${req.user?.name || 'Staff'}.`,
          createdAt: now,
        },
      ]);
    } catch (logErr) {
      console.warn('[REPAIR LOG FAILED - NON FATAL]', logErr);
    }

    await logAuditFromRequest(req, {
      action: 'COURIER_STATUS_UPDATE',
      resource: 'Repair',
      resourceId: id,
      details: {
        repairNumber: existing.repairNumber,
        direction: resolvedDirection,
        status: normalizedStatus,
      },
    });

    await broadcastServerChange('Repair', 'UPDATE', id, updated);

    return res.json({
      success: true,
      message: 'Courier status updated.',
      repair: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update courier status.' });
  }
});

// ==========================================
// 15. POST /api/couriers/:id/restore
// ==========================================
router.post('/:id/restore', authenticate, authorize(COURIER_ARCHIVE_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, status, isCourierOut, isReturnCourierDispatched, courierInStatus, courierOutStatus')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Shipment record not found.' });
    }

    const restoredStatus = isCourierRecordOutbound(existing)
      ? existing.courierOutStatus || 'DISPATCHED'
      : existing.courierInStatus || 'RECEIVED_AT_LAB';
    const now = new Date().toISOString();

    const { data: updated, error } = await supabaseAdmin
      .from('Repair')
      .update({
        courierArchived: false,
        courierStatus: restoredStatus,
        updatedAt: now,
      })
      .eq('id', id)
      .select(COURIER_RECORD_COLUMNS)
      .single();

    if (error) return res.status(500).json({ error: 'Failed to restore courier record.' });

    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: uuidv4(),
          repairId: id,
          status: existing.status || 'RECEIVED',
          message: `Courier shipment record restored from archive by ${req.user?.name || 'Staff'}.`,
          createdAt: now,
        },
      ]);
    } catch (_) {}

    await logAuditFromRequest(req, {
      action: 'COURIER_RESTORE',
      resource: 'Repair',
      resourceId: id,
      details: { repairNumber: existing.repairNumber },
    });

    await broadcastServerChange('Repair', 'UPDATE', id, updated);

    return res.json({
      success: true,
      message: `Courier record #${existing.repairNumber} restored.`,
      repair: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to restore shipment.' });
  }
});

// ==========================================
// 16. DELETE /api/couriers/:id (Soft Archive)
// ==========================================
router.delete('/:id', authenticate, authorize(COURIER_ARCHIVE_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('Repair')
      .select('id, repairNumber, status')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Shipment record not found.' });
    }

    const now = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from('Repair')
      .update({
        courierArchived: true,
        courierStatus: 'ARCHIVED',
        updatedAt: now,
      })
      .eq('id', id);

    if (error) return res.status(500).json({ error: 'Failed to archive courier shipment.' });

    try {
      await supabaseAdmin.from('RepairLog').insert([
        {
          id: uuidv4(),
          repairId: id,
          status: existing.status || 'RECEIVED',
          message: `Courier shipment record archived by ${req.user?.name || 'Staff'} (core repair preserved).`,
          createdAt: now,
        },
      ]);
    } catch (_) {}

    await logAuditFromRequest(req, {
      action: 'COURIER_ARCHIVE',
      resource: 'Repair',
      resourceId: id,
      details: { repairNumber: existing.repairNumber },
    });

    await broadcastServerChange('Repair', 'UPDATE', id);

    return res.json({ success: true, message: 'Courier record archived successfully.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete shipment.' });
  }
});

export default router;