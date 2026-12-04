import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calculateRepairMetrics } from '../src/lib/repairStatus.js';
import { formatDeviceName } from '../src/lib/device.js';
import { normalizeNepalDialPhone, buildCustomerContactLinks } from '../src/lib/nepalPhone.js';
import { formatNepalDate, formatNepalTime } from '../src/lib/nepalDate.js';
import { expandStatusFilterValues } from '../api/_server/routes/repairs.js';

test('1. calculateRepairMetrics enforces exact status partitioning, CANCELLED + CANNOT_REPAIR grouping, and null-safe financials', () => {
  const sampleRepairs = [
    { id: '1', status: 'PENDING', estimatedCost: 3000, totalPaid: 0 },
    { id: '2', status: 'RECEIVED', estimatedCost: null, totalPaid: null },
    { id: '3', status: 'IN_PROGRESS', estimatedCost: 5000, advancePaid: 1500 },
    { id: '4', status: 'REPAIRED', estimatedCost: 8000, totalPaid: 8000 },
    { id: '5', status: 'READY_FOR_PICKUP', estimatedCost: 4500, totalPaid: 2000 },
    { id: '6', status: 'REPROBLEM_FIXED', estimatedCost: 2000, totalPaid: 0 },
    { id: '7', status: 'DELIVERED', estimatedCost: 6000, totalPaid: 6000 },
    { id: '8', status: 'DISPATCHED_VIA_COURIER', estimatedCost: 3500, totalPaid: 3500 },
    { id: '9', status: 'RE_PROBLEM', estimatedCost: 1500, totalPaid: 0 },
    { id: '10', status: 'CANCELLED', estimatedCost: 9000, totalPaid: 0 },
    { id: '11', status: 'CANNOT_REPAIR', estimatedCost: 12000, totalPaid: 500 },
  ];

  const metrics = calculateRepairMetrics(sampleRepairs);

  assert.equal(metrics.total, 11);
  assert.equal(metrics.pending, 1);
  assert.equal(metrics.received, 1);
  assert.equal(metrics.inProgress, 1);
  assert.equal(metrics.repaired, 3); // REPAIRED + READY_FOR_PICKUP + REPROBLEM_FIXED
  assert.equal(metrics.delivered, 2); // DELIVERED + DISPATCHED_VIA_COURIER
  assert.equal(metrics.reProblem, 1);
  assert.equal(metrics.cancelledOnly, 1);
  assert.equal(metrics.cannotRepair, 1);
  assert.equal(metrics.cancelled, 2); // CANCELLED + CANNOT_REPAIR

  const tabSum =
    metrics.pending +
    metrics.received +
    metrics.inProgress +
    metrics.repaired +
    metrics.delivered +
    metrics.reProblem +
    metrics.cancelled;

  assert.equal(tabSum, metrics.total, 'All status tab counts must sum exactly to All Jobs total');

  // Cancelled jobs excluded from estimatedTotalSum and pendingReceivables
  // Non-cancelled estimated costs: 3000 + 0 + 5000 + 8000 + 4500 + 2000 + 6000 + 3500 + 1500 = 33500
  assert.equal(metrics.estimatedTotalSum, 33500);
  // Total paid across all rows (using null-safe totalPaid ?? advancePaid ?? 0): 0 + 0 + 1500 + 8000 + 2000 + 0 + 6000 + 3500 + 0 + 0 + 500 = 21500
  assert.equal(metrics.totalPaidSum, 21500);
  // Pending receivables on non-cancelled rows: 3000 + 0 + 3500 + 0 + 2500 + 2000 + 0 + 0 + 1500 = 12500
  assert.equal(metrics.pendingReceivables, 12500);
});

test('2. formatDeviceName standardizes shorthand lab inputs cleanly without mutating DB fields', () => {
  const rawRecord = Object.freeze({ deviceBrand: 'apple', deviceModel: 'Ip17pm' });
  const ip17pm = formatDeviceName(rawRecord.deviceBrand, rawRecord.deviceModel);
  assert.equal(ip17pm.fullName, 'Apple iPhone 17 Pro Max');
  assert.equal(rawRecord.deviceBrand, 'apple');
  assert.equal(rawRecord.deviceModel, 'Ip17pm');

  assert.equal(formatDeviceName('apple', 'Ip12pm').fullName, 'Apple iPhone 12 Pro Max');
  assert.equal(formatDeviceName('xiaomi', 'Redmi note 11').fullName, 'Xiaomi Redmi Note 11');
  assert.equal(formatDeviceName('xiaomi', 'Redmi 13c').fullName, 'Xiaomi Redmi 13C');
  assert.equal(formatDeviceName('realme', 'Real me c71').fullName, 'Realme C71');
  assert.equal(formatDeviceName('samsung', 'S9').fullName, 'Samsung S9');
});

test('3. normalizeNepalDialPhone & buildCustomerContactLinks handle mobiles, +977 prefixes, landlines, and prefilled WhatsApp messages', () => {
  const mobile = normalizeNepalDialPhone('9843938135');
  assert.equal(mobile.isCallable, true);
  assert.equal(mobile.hasWhatsApp, true);
  assert.equal(mobile.telHref, 'tel:+9779843938135');
  assert.equal(mobile.whatsappDigits, '9779843938135');

  // Must not duplicate +977 when already prefixed
  const prefixed = normalizeNepalDialPhone('+9779843938135');
  assert.equal(prefixed.isCallable, true);
  assert.equal(prefixed.hasWhatsApp, true);
  assert.equal(prefixed.telHref, 'tel:+9779843938135');
  assert.equal(prefixed.whatsappDigits, '9779843938135');

  // Nepal landline -> callable, no WhatsApp
  const landline = normalizeNepalDialPhone('01-5364307');
  assert.equal(landline.isCallable, true);
  assert.equal(landline.hasWhatsApp, false);
  assert.equal(landline.telHref, 'tel:+97715364307');
  assert.equal(landline.whatsappDigits, '');

  const contact = buildCustomerContactLinks({
    phone: '9843938135',
    customerName: 'Sushan Malakar',
    deviceName: 'Xiaomi Redmi Note 11',
    repairNumber: 'MTS-2026-4301',
  });
  assert.equal(contact.telHref, 'tel:+9779843938135');
  const expectedText =
    'Namaste Sushan Malakar, regarding your Xiaomi Redmi Note 11 repair (#MTS-2026-4301), this is MTS LAB. Please contact us for further information.';
  assert.equal(contact.whatsappHref, `https://wa.me/9779843938135?text=${encodeURIComponent(expectedText)}`);
});

test('4. expandStatusFilterValues expands canonical tabs identically to dashboard metrics', () => {
  const cancelledExpanded = expandStatusFilterValues('CANCELLED');
  assert.ok(cancelledExpanded.includes('CANCELLED'));
  assert.ok(cancelledExpanded.includes('CANNOT_REPAIR'));

  const repairedExpanded = expandStatusFilterValues('REPAIRED');
  assert.ok(repairedExpanded.includes('REPAIRED'));
  assert.ok(repairedExpanded.includes('REPROBLEM_FIXED'));
  assert.ok(repairedExpanded.includes('WARRANTY_FIXED'));
  assert.ok(repairedExpanded.includes('READY_FOR_PICKUP'));

  const deliveredExpanded = expandStatusFilterValues('DELIVERED');
  assert.ok(deliveredExpanded.includes('DELIVERED'));
  assert.ok(deliveredExpanded.includes('DISPATCHED_VIA_COURIER'));
  assert.ok(deliveredExpanded.includes('COURIER_DISPATCHED'));
});

test('5. formatNepalDate & formatNepalTime convert UTC timestamps accurately to Asia/Kathmandu (+05:45)', () => {
  const iso = '2026-12-04T07:40:00.000Z'; // 13:25 NPT (01:25 PM)
  assert.equal(formatNepalDate(iso), 'Dec 04, 2026');
  assert.equal(formatNepalTime(iso), '01:25 PM');
});

test('6. Repairs UI, WorkorderDrawer, PrintReportModal, and Sidebar follow responsive & no-popup architecture', () => {
  const repairsPage = fs.readFileSync(path.join(process.cwd(), 'src/pages/dashboard/Repairs.tsx'), 'utf8');
  const drawer = fs.readFileSync(path.join(process.cwd(), 'src/components/repair/WorkorderDrawer.tsx'), 'utf8');
  const printModal = fs.readFileSync(path.join(process.cwd(), 'src/components/repair/RepairPrintReportModal.tsx'), 'utf8');
  const sidebarCtx = fs.readFileSync(path.join(process.cwd(), 'src/context/SidebarContext.tsx'), 'utf8');

  assert.ok(!repairsPage.includes('window.open(') && !repairsPage.includes('window.alert('), 'Repairs.tsx must avoid window.open and window.alert');
  assert.ok(!drawer.includes('window.open(') && !drawer.includes('window.alert('), 'WorkorderDrawer must avoid window.open and window.alert');
  assert.ok(!printModal.includes('window.open(') && !printModal.includes('window.alert('), 'RepairPrintReportModal must avoid window.open and window.alert');

  assert.ok(repairsPage.includes('hidden md:block') && repairsPage.includes('md:hidden'), 'Repairs.tsx must isolate mobile cards (<768px) and table (>=768px)');
  assert.ok(repairsPage.includes('lg:table-fixed'), 'Desktop table must enforce lg:table-fixed for zero horizontal scroll');
  assert.ok(repairsPage.includes('RepairsDashboardSkeleton'), 'Repairs.tsx must use dual-theme RepairsDashboardSkeleton');
  assert.ok(drawer.includes('mts-thermal-receipt-sheet'), 'WorkorderDrawer must embed 80mm thermal receipt sheet');
  assert.ok(printModal.includes('mts-a4-print-target'), 'RepairPrintReportModal must embed A4 print target');
  assert.ok(sidebarCtx.includes('window.innerWidth >= 768 && window.innerWidth < 1024'), 'SidebarContext must auto-compact on tablet widths');
});
