import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_COURIER_PAGE_SIZE,
  MAX_COURIER_PAGE_SIZE,
  sanitizeCourierSearchTerm,
  isCourierRecordArchived,
  isCourierRecordOutbound,
  resolveCourierDirection,
  resolveEffectiveCourierStatus,
  getNptBoundsForCourierDateRange,
  matchesCourierFilters,
  sortCourierRecords,
  paginateCourierRecords,
  computeCourierStats,
  buildCourierCsvExport,
} from '../api/_server/services/courierHelpers';
import { COURIERS_PER_PAGE } from '../src/lib/pagination';
import {
  POPULAR_COURIERS,
  QUICK_SELECT_COURIERS,
  getShipmentEffectiveStatus,
  getShipmentViewFields,
  buildWhatsAppTemplate,
} from '../src/lib/courierHelpers';

const projectRoot = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(projectRoot, relPath), 'utf8');

function makeShipment(overrides: Record<string, any> = {}) {
  return {
    id: overrides.id || 'rep-1',
    repairNumber: overrides.repairNumber || 'MTS-2026-1001',
    customerName: 'Aarav Sharma',
    customerPhone: '9841000001',
    deviceBrand: 'Apple',
    deviceModel: 'iPhone 14 Pro',
    imeiNumber: '356789012345678',
    status: 'DIAGNOSING',
    isCourierIn: true,
    courierInStatus: 'RECEIVED_AT_LAB',
    courierCompany: 'Nepal Can Move (NCM)',
    courierTrackingNumber: 'NCM-1001',
    originDistrict: 'Pokhara',
    originAddress: 'Lakeside',
    courierInCharge: 350,
    courierInPaymentStatus: 'UNPAID',
    isCourierOut: false,
    isReturnCourierDispatched: false,
    courierOutStatus: null,
    returnCourierCompany: null,
    returnCourierTrackingNumber: null,
    destinationDistrict: null,
    courierOutCharge: null,
    courierOutPaymentStatus: null,
    courierArchived: false,
    courierStatus: 'RECEIVED_AT_LAB',
    createdAt: '2026-12-03T06:00:00.000Z',
    updatedAt: '2026-12-03T06:00:00.000Z',
    ...overrides,
  };
}

// =========================================================================
// 1. Pagination Tests (30 records per page)
// =========================================================================
test('Courier Pagination: enforces 30 records per page and handles boundaries safely', () => {
  assert.equal(DEFAULT_COURIER_PAGE_SIZE, 30);
  assert.equal(COURIERS_PER_PAGE, 30);

  const dataset = Array.from({ length: 75 }, (_, i) =>
    makeShipment({ id: `rep-${i + 1}`, repairNumber: `MTS-2026-${1001 + i}` })
  );

  const page1 = paginateCourierRecords(dataset, 1, COURIERS_PER_PAGE);
  assert.equal(page1.shipments.length, 30);
  assert.equal(page1.pagination.page, 1);
  assert.equal(page1.pagination.limit, 30);
  assert.equal(page1.pagination.total, 75);
  assert.equal(page1.pagination.totalPages, 3);
  assert.equal(page1.pagination.startIndex, 1);
  assert.equal(page1.pagination.endIndex, 30);
  assert.equal(page1.pagination.hasPrev, false);
  assert.equal(page1.pagination.hasNext, true);

  const page2 = paginateCourierRecords(dataset, 2, COURIERS_PER_PAGE);
  assert.equal(page2.shipments.length, 30);
  assert.equal(page2.pagination.startIndex, 31);
  assert.equal(page2.pagination.endIndex, 60);
  assert.equal(page2.pagination.hasPrev, true);
  assert.equal(page2.pagination.hasNext, true);

  const page3 = paginateCourierRecords(dataset, 3, COURIERS_PER_PAGE);
  assert.equal(page3.shipments.length, 15);
  assert.equal(page3.pagination.startIndex, 61);
  assert.equal(page3.pagination.endIndex, 75);
  assert.equal(page3.pagination.hasPrev, true);
  assert.equal(page3.pagination.hasNext, false);

  // Out-of-range page clamps cleanly to last valid page
  const overflowPage = paginateCourierRecords(dataset, 99, COURIERS_PER_PAGE);
  assert.equal(overflowPage.pagination.page, 3);
  assert.equal(overflowPage.shipments.length, 15);

  // Empty dataset returns clean zero-state metadata
  const empty = paginateCourierRecords([], 2, COURIERS_PER_PAGE);
  assert.equal(empty.shipments.length, 0);
  assert.equal(empty.pagination.page, 1);
  assert.equal(empty.pagination.totalPages, 1);
  assert.equal(empty.pagination.startIndex, 0);
  assert.equal(empty.pagination.endIndex, 0);

  // Limit caps at MAX_COURIER_PAGE_SIZE
  const capped = paginateCourierRecords(dataset, 1, 999);
  assert.equal(capped.pagination.limit, MAX_COURIER_PAGE_SIZE);
});

// =========================================================================
// 2. Legacy NULL Status Resolution & Stats Accuracy
// =========================================================================
test('Courier Status & Stats: handles legacy NULL courierStatus/courierInStatus rows and excludes archived rows', () => {
  const legacyInbound = makeShipment({
    id: 'legacy-1',
    isCourierIn: true,
    courierInStatus: null,
    courierStatus: null,
    status: 'REPAIRING',
    courierInCharge: 250,
    courierInPaymentStatus: 'UNPAID',
    createdAt: '2026-12-03T04:00:00.000Z',
  });

  const outboundDelivered = makeShipment({
    id: 'out-1',
    isCourierIn: true,
    courierInStatus: 'RECEIVED_AT_LAB',
    isCourierOut: true,
    isReturnCourierDispatched: true,
    courierOutStatus: 'DELIVERED',
    courierStatus: 'DELIVERED',
    courierInCharge: 200,
    courierInPaymentStatus: 'PAID',
    courierOutCharge: 300,
    courierOutPaymentStatus: 'UNPAID',
    returnCourierDispatchDate: '2026-12-03T08:00:00.000Z',
    createdAt: '2026-12-01T08:00:00.000Z',
  });

  const archivedRow = makeShipment({
    id: 'arch-1',
    courierArchived: true,
    courierStatus: 'ARCHIVED',
    courierInCharge: 999,
  });

  assert.equal(resolveEffectiveCourierStatus(legacyInbound, 'INCOMING'), 'RECEIVED_AT_LAB');
  assert.equal(resolveEffectiveCourierStatus(outboundDelivered, 'OUTGOING'), 'DELIVERED');
  assert.equal(isCourierRecordArchived(archivedRow), true);
  assert.equal(resolveEffectiveCourierStatus(archivedRow), 'ARCHIVED');

  // Frontend helper parity
  assert.equal(getShipmentEffectiveStatus(legacyInbound, 'ALL'), 'RECEIVED_AT_LAB');
  assert.equal(getShipmentEffectiveStatus(outboundDelivered, 'ALL'), 'DELIVERED');
  assert.equal(getShipmentViewFields(outboundDelivered, 'OUTGOING').isOutbound, true);

  // Ref date inside 2026-12-03 NPT
  const refDate = new Date('2026-12-03T10:00:00.000Z');
  const stats = computeCourierStats([legacyInbound, outboundDelivered, archivedRow], refDate);

  assert.equal(stats.totalShipments, 2, 'Archived record must be excluded from active stats');
  assert.equal(stats.incomingTotal, 2);
  assert.equal(stats.outgoingTotal, 1);
  assert.equal(stats.incomingToday, 1);
  assert.equal(stats.outgoingToday, 1);
  assert.equal(stats.receivedAtLab, 1);
  assert.equal(stats.delivered, 1);
  assert.equal(stats.totalCharges, 750);
  assert.equal(stats.unpaidCharges, 550);
});

// =========================================================================
// 3. Filtering, Search Sanitization, Date Presets, and Sorting
// =========================================================================
test('Courier Filters & Sorting: filters type, status, district, courier, payment, archive, and sorts accurately', () => {
  const s1 = makeShipment({
    id: 's1',
    repairNumber: 'MTS-2026-0001',
    customerName: 'Bikash Thapa',
    courierCompany: 'Nepal Can Move (NCM)',
    originDistrict: 'Kaski',
    courierInStatus: 'IN_TRANSIT',
    courierStatus: 'IN_TRANSIT',
    courierInPaymentStatus: 'PAID',
    createdAt: '2026-12-02T05:00:00.000Z',
    updatedAt: '2026-12-02T05:00:00.000Z',
  });
  const s2 = makeShipment({
    id: 's2',
    repairNumber: 'MTS-2026-0002',
    customerName: 'Anita Gurung',
    isCourierIn: false,
    isCourierOut: true,
    isReturnCourierDispatched: true,
    courierCompany: null,
    returnCourierCompany: 'Pathao Parcel',
    returnCourierTrackingNumber: 'SB-9002',
    destinationDistrict: 'Chitwan',
    courierOutStatus: 'DISPATCHED',
    courierStatus: 'COURIER_DISPATCHED',
    courierOutPaymentStatus: 'UNPAID',
    returnCourierDispatchDate: '2026-12-03T06:00:00.000Z',
    createdAt: '2026-12-03T06:00:00.000Z',
    updatedAt: '2026-12-03T06:00:00.000Z',
  });
  const s3Archived = makeShipment({
    id: 's3',
    repairNumber: 'MTS-2026-0003',
    courierArchived: true,
    courierStatus: 'ARCHIVED',
  });

  const all = [s1, s2, s3Archived];

  // Default excludes archived
  assert.deepEqual(
    all.filter((r) => matchesCourierFilters(r, {})).map((r) => r.id),
    ['s1', 's2']
  );

  // Archived only
  assert.deepEqual(
    all.filter((r) => matchesCourierFilters(r, { archived: 'only' })).map((r) => r.id),
    ['s3']
  );

  // Outbound + normalized status COURIER_DISPATCHED -> DISPATCHED
  assert.deepEqual(
    all
      .filter((r) => matchesCourierFilters(r, { type: 'OUTGOING', status: 'DISPATCHED' }))
      .map((r) => r.id),
    ['s2']
  );

  // District + payment status
  assert.deepEqual(
    all
      .filter((r) => matchesCourierFilters(r, { district: 'Kaski', paymentStatus: 'PAID' }))
      .map((r) => r.id),
    ['s1']
  );

  // Search sanitization removes PostgREST operator delimiters cleanly
  assert.equal(sanitizeCourierSearchTerm('NCM-1001, (test)*'), 'NCM-1001 test');
  assert.deepEqual(
    all.filter((r) => matchesCourierFilters(r, { search: 'SB-9002' })).map((r) => r.id),
    ['s2']
  );

  // NPT date range bounds produce valid UTC bounds
  const todayBounds = getNptBoundsForCourierDateRange('TODAY', undefined, undefined, new Date('2026-12-03T12:00:00.000Z'));
  assert.ok(todayBounds.startIso && todayBounds.endIso);
  assert.ok(new Date(todayBounds.endIso).getTime() > new Date(todayBounds.startIso).getTime());

  // Sorting
  assert.deepEqual(
    sortCourierRecords([s1, s2], 'customer').map((r) => r.id),
    ['s2', 's1']
  );
  assert.deepEqual(
    sortCourierRecords([s1, s2], 'district').map((r) => r.id),
    ['s2', 's1']
  );
  assert.deepEqual(
    sortCourierRecords([s1, s2], 'oldest').map((r) => r.id),
    ['s1', 's2']
  );
});

// =========================================================================
// 4. CSV Export & WhatsApp Template Generation
// =========================================================================
test('Courier CSV Export & WhatsApp Templates: generates Excel-safe UTF-8 CSV and dynamic messages', () => {
  const row = makeShipment({
    repairNumber: 'MTS-2026-7777',
    customerName: '=CMD("calc")',
    courierNotes: 'Handle "carefully", fragile screen',
    courierInCharge: 450,
  });

  const csv = buildCourierCsvExport([row], 'ALL');
  assert.ok(csv.startsWith('\uFEFF'), 'CSV starts with UTF-8 BOM for Microsoft Excel');
  assert.ok(csv.includes('"\'=CMD(""calc"")"'), 'CSV neutralizes formula injection and escapes quotes');
  assert.ok(csv.includes('"Handle ""carefully"", fragile screen"'), 'CSV escapes commas and quotes');

  const ncmDispatchMsg = buildWhatsAppTemplate(
    makeShipment({
      isCourierOut: true,
      returnCourierCompany: 'Nepal Can Move (NCM)',
      returnCourierTrackingNumber: 'NCM-55511',
    }),
    'DISPATCH'
  );
  assert.ok(ncmDispatchMsg.includes('portal.nepalcanmove.com/track/'));
  assert.ok(ncmDispatchMsg.includes('NCM-55511'));
});

// =========================================================================
// 5. Backend Routes, RBAC, Cache Invalidation, and Responsive UI Contracts
// =========================================================================
test('Courier Hub Architecture: preserves RBAC, fixes eligible-repairs relation, wires cache, and uses 30-per-page UI', () => {
  const routesSrc = read('api/_server/routes/couriers.ts');
  const pageSrc = read('src/pages/dashboard/CourierManagement.tsx');
  const detailSrc = read('src/components/courier/CourierDetailModal.tsx');
  const editSrc = read('src/components/courier/CourierEditModal.tsx');
  const apiSrc = read('src/services/api.ts');
  const rtSrc = read('src/services/realtime.ts');

  // RBAC & route safety
  assert.match(
    routesSrc,
    /router\.use\(authenticate, authorize\(\['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'\]\)\)/,
    'Preserves base courier RBAC authorization'
  );
  assert.ok(routesSrc.includes("COURIER_ARCHIVE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER']"), 'Restricts archive/delete/restore to management roles');
  assert.doesNotMatch(routesSrc, /customer:CustomerId/, 'Broken CustomerId relation casing must stay fixed');
  assert.ok(routesSrc.includes('customer:customerId('), 'Uses valid lowercase customerId relation');
  assert.ok(routesSrc.includes("router.get('/:id'") && routesSrc.includes("router.patch('/:id'"), 'Provides single shipment detail & PATCH edit routes');
  assert.ok(routesSrc.includes("router.get('/export'") && routesSrc.includes("router.post('/:id/restore'"), 'Provides CSV export and archive restore endpoints');

  // Cache invalidation & realtime
  assert.ok(apiSrc.includes("lower.includes('/couriers')"), 'API mutation invalidation handles /couriers mutations');
  assert.ok(apiSrc.includes("invalidateMatchingCache('/couriers')"), 'Repair & courier mutations invalidate /couriers cache');
  assert.ok(rtSrc.includes("incomingNormalized.startsWith('courier')"), 'Realtime handler handles courier events');

  // Responsive Frontend UI & Skeletons
  assert.ok(pageSrc.includes('<Pagination') && pageSrc.includes('COURIERS_PER_PAGE'), 'CourierManagement renders shared Pagination with 30 records/page');
  assert.ok(pageSrc.includes('CourierMetricsSkeleton') && pageSrc.includes('CourierRecordsSkeleton'), 'CourierManagement renders geometry-matched loading skeletons');
  assert.ok(pageSrc.includes('CourierDetailModal') && pageSrc.includes('CourierEditModal'), 'CourierManagement wires Detail and Edit modals');
  assert.ok(pageSrc.includes('mts-table-scroll'), 'Desktop table uses horizontal scroll wrapper');
  assert.ok(pageSrc.includes('bg-[var(--surface)]') && detailSrc.includes('bg-[var(--surface)]') && editSrc.includes('bg-[var(--surface)]'), 'Courier views & modals use semantic surface tokens');
});

test('Courier Hub Responsive Refactor: enforces 9-col fit at 1280px+, 768-1279px compact rail, and mobile cards', () => {
  const pageSrc = read('src/pages/dashboard/CourierManagement.tsx');
  const skeletonSrc = read('src/components/courier/CourierSkeletons.tsx');
  const sidebarSrc = read('src/context/SidebarContext.tsx');
  const layoutSrc = read('src/components/DashboardLayout.tsx');

  // 1. Sidebar automatically compacts between 768px and 1279px while persisting >= 1280px
  assert.ok(sidebarSrc.includes('window.innerWidth >= 768 && window.innerWidth < 1024'));
  assert.ok(sidebarSrc.includes('window.innerWidth >= 1024 && window.innerWidth < 1280'));
  assert.ok(sidebarSrc.includes('window.innerWidth >= 1280'));

  // 2. DashboardLayout semantic workspace canvas + ultrawide 1920px+ max-w-[1800px]
  assert.ok(layoutSrc.includes('bg-[var(--workspace-background)]'));
  assert.ok(layoutSrc.includes('min-[1920px]:max-w-[1800px]'));

  // 3. KPI grid 2 / 3 / 6 columns (and matched skeleton)
  assert.ok(pageSrc.includes('grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6'));
  assert.ok(skeletonSrc.includes('grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6'));

  // 4. Two-row toolbar below 2xl (1536px) merging to single row at 2xl+
  assert.ok(pageSrc.includes('flex flex-col 2xl:flex-row 2xl:items-center justify-between'));

  // 5. Desktop 9-column table (lg:table-fixed + xl:min-w-0 -> zero horizontal scroll on 1280px+)
  assert.ok(pageSrc.includes('hidden lg:block'));
  assert.ok(pageSrc.includes('lg:table-fixed'));
  assert.ok(pageSrc.includes('xl:min-w-0'));
  for (const colHeader of [
    'Leg',
    'Repair & Device',
    'Customer & Contact',
    'District',
    'Partner & AWB',
    'Milestone',
    'Charge',
    'Actions',
  ]) {
    assert.ok(pageSrc.includes(`>${colHeader}<`), `Missing table column header: ${colHeader}`);
  }

  // 6. Mobile & Tablet 3-section cards (< lg) and matched skeleton
  assert.ok(pageSrc.includes('lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3'));
  assert.ok(skeletonSrc.includes('lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3'));
  assert.ok(pageSrc.includes('Copy Repair ID') && pageSrc.includes('Copy AWB Number'));
  assert.ok(pageSrc.includes('renderShipmentActionsMenuContent'));
  assert.doesNotMatch(pageSrc, /\bxs:/, 'Must not rely on undefined xs: Tailwind prefix');
});

test('Shared POPULAR_COURIERS ordering excludes deprecated partners and preserves legacy display', () => {
  assert.equal(POPULAR_COURIERS[0], 'Nepal Can Move (NCM)');
  assert.equal(POPULAR_COURIERS[1], 'Pathao Parcel');
  assert.equal(POPULAR_COURIERS[2], 'Yango Delivery (Valley only)');
  assert.equal(POPULAR_COURIERS[POPULAR_COURIERS.length - 1], 'Other Courier');

  for (const deprecated of [
    'Sundar Courier',
    'Sundarban Courier',
    'Nepal Post (EMS)',
    'Nepal Post / GPO',
    'Pathao Logistics',
  ]) {
    assert.ok(
      !(POPULAR_COURIERS as readonly string[]).includes(deprecated),
      `POPULAR_COURIERS must not include ${deprecated}`
    );
    assert.ok(
      !(QUICK_SELECT_COURIERS as readonly string[]).includes(deprecated),
      `QUICK_SELECT_COURIERS must not include ${deprecated}`
    );
  }

  // Legacy stored records still display their exact stored courier name
  const legacyShipment = makeShipment({
    isCourierIn: false,
    isCourierOut: true,
    isReturnCourierDispatched: true,
    courierCompany: 'Pathao Logistics',
    returnCourierCompany: 'Pathao Logistics',
  });
  assert.equal(getShipmentViewFields(legacyShipment, 'OUTGOING').courierName, 'Pathao Logistics');
});

