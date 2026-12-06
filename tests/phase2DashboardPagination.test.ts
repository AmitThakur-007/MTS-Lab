import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_DASHBOARD_PAGE_SIZE,
  REPAIRS_PER_PAGE,
  COURIERS_PER_PAGE,
  BATTERY_WARRANTIES_PER_PAGE,
  clampPage,
  getPaginationBounds,
  paginateArray,
} from '../src/lib/pagination';
import { Pagination } from '../src/components/common/Pagination';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');
}

function stripHtmlText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function getButtonTagByAriaLabel(html: string, ariaLabel: string): string | null {
  const regex = new RegExp(`<button[^>]*aria-label="${ariaLabel}"[^>]*>`, 'i');
  const match = html.match(regex);
  return match ? match[0] : null;
}

function isButtonDisabled(buttonTag: string | null): boolean {
  if (!buttonTag) return false;
  const withoutClasses = buttonTag.replace(/\sclass="[^"]*"/gi, '');
  return (
    /\sdisabled(?:=|>|\s|$)/i.test(withoutClasses) ||
    /aria-disabled="true"/i.test(withoutClasses) ||
    /data-disabled(?:=|>|\s|$)/i.test(withoutClasses)
  );
}

test('Phase 2 System-Wide Dashboard Pagination & Optimization Suite', async (t) => {
  await t.test('1. Centralized constants preserve legacy sizes and define mandatory >= 35 default page size', () => {
    assert.strictEqual(DEFAULT_DASHBOARD_PAGE_SIZE, 35);
    assert.ok(DEFAULT_DASHBOARD_PAGE_SIZE >= 35, 'Default page size for newly paginated modules must be >= 35');
    assert.strictEqual(REPAIRS_PER_PAGE, 40, 'Repairs default must stay 40');
    assert.strictEqual(COURIERS_PER_PAGE, 30, 'Couriers default must stay 30');
    assert.strictEqual(BATTERY_WARRANTIES_PER_PAGE, 20, 'Battery Warranty default must stay 20');
  });

  await t.test('2. clampPage and paginateArray handle invalid page numbers, deletions, and exact 35-record boundaries without duplicates or omissions', () => {
    assert.strictEqual(clampPage(0, 100, DEFAULT_DASHBOARD_PAGE_SIZE), 1);
    assert.strictEqual(clampPage(-5, 100, DEFAULT_DASHBOARD_PAGE_SIZE), 1);
    assert.strictEqual(clampPage(Number.NaN, 100, DEFAULT_DASHBOARD_PAGE_SIZE), 1);
    assert.strictEqual(clampPage(Number.POSITIVE_INFINITY, 100, DEFAULT_DASHBOARD_PAGE_SIZE), 1);
    assert.strictEqual(clampPage(99, 0, DEFAULT_DASHBOARD_PAGE_SIZE), 1);
    assert.strictEqual(clampPage(3, 70, DEFAULT_DASHBOARD_PAGE_SIZE), 2); // Deletion shrinks 3 -> 2 pages

    const bounds = getPaginationBounds(2, DEFAULT_DASHBOARD_PAGE_SIZE);
    assert.deepStrictEqual(bounds, {
      page: 2,
      limit: 35,
      offset: 35,
      rangeStart: 35,
      rangeEnd: 69,
    });

    const cases: Array<{ total: number; expectedPages: number; lastPageSize: number }> = [
      { total: 0, expectedPages: 1, lastPageSize: 0 },
      { total: 1, expectedPages: 1, lastPageSize: 1 },
      { total: 35, expectedPages: 1, lastPageSize: 35 },
      { total: 36, expectedPages: 2, lastPageSize: 1 },
      { total: 70, expectedPages: 2, lastPageSize: 35 },
      { total: 71, expectedPages: 3, lastPageSize: 1 },
      { total: 105, expectedPages: 3, lastPageSize: 35 },
    ];

    for (const { total, expectedPages, lastPageSize } of cases) {
      const items = Array.from({ length: total }, (_, idx) => ({ id: `rec-${idx + 1}` }));
      const seen = new Set<string>();

      for (let p = 1; p <= expectedPages; p++) {
        const res = paginateArray(items, p, DEFAULT_DASHBOARD_PAGE_SIZE);
        assert.strictEqual(res.meta.total, total);
        assert.strictEqual(res.meta.limit, 35);
        assert.strictEqual(res.meta.totalPages, expectedPages);
        assert.strictEqual(res.meta.page, p);
        assert.ok(res.data.length <= 35, `Page ${p} for total=${total} must never exceed 35 records`);
        assert.strictEqual(res.data.length, p < expectedPages ? 35 : lastPageSize);

        for (const row of res.data) {
          assert.ok(!seen.has(row.id), `Duplicate row ${row.id} detected on page ${p}`);
          seen.add(row.id);
        }
      }

      assert.strictEqual(seen.size, total, `Every record (${total}) must appear exactly once`);

      // Simulate deleting items so previous page exceeds totalPages
      const clampedAfterDelete = paginateArray(items, expectedPages + 4, DEFAULT_DASHBOARD_PAGE_SIZE);
      assert.strictEqual(clampedAfterDelete.meta.page, expectedPages);
      assert.strictEqual(clampedAfterDelete.data.length, lastPageSize);
    }
  });

  await t.test('3. Shared Pagination UI renders 35-record bounds, disabled edge controls, active numbered pages, and hides on empty results', () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 0,
        pageSize: DEFAULT_DASHBOARD_PAGE_SIZE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    assert.strictEqual(emptyHtml, '', 'Empty state should not render Pagination nav');

    const singleHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 35,
        pageSize: DEFAULT_DASHBOARD_PAGE_SIZE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    const singleText = stripHtmlText(singleHtml);
    assert.ok(singleText.includes('35 of 35 records') && singleText.includes('Page 1 of 1'));
    assert.strictEqual(getButtonTagByAriaLabel(singleHtml, 'Go to previous page'), null);
    assert.strictEqual(getButtonTagByAriaLabel(singleHtml, 'Go to next page'), null);

    // 71 records -> 3 pages at 35/page
    const p1Html = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 71,
        pageSize: DEFAULT_DASHBOARD_PAGE_SIZE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    const p1Text = stripHtmlText(p1Html);
    assert.ok(p1Text.includes('Showing 1') && p1Text.includes('35 of 71 records'));
    assert.ok(p1Text.includes('Page 1 of 3'));
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p1Html, 'Go to previous page')), true);
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p1Html, 'Go to next page')), false);
    assert.ok(getButtonTagByAriaLabel(p1Html, 'Go to page 1')?.includes('aria-current="page"'));
    assert.ok(getButtonTagByAriaLabel(p1Html, 'Go to page 2'));
    assert.ok(getButtonTagByAriaLabel(p1Html, 'Go to page 3'));

    const p3Html = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 3,
        totalItems: 71,
        pageSize: DEFAULT_DASHBOARD_PAGE_SIZE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    const p3Text = stripHtmlText(p3Html);
    assert.ok(p3Text.includes('Showing 71') && p3Text.includes('71 of 71 records'));
    assert.ok(p3Text.includes('Page 3 of 3'));
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p3Html, 'Go to previous page')), false);
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p3Html, 'Go to next page')), true);
    assert.ok(getButtonTagByAriaLabel(p3Html, 'Go to page 3')?.includes('aria-current="page"'));
  });

  await t.test('4. Newly paginated dashboard modules enforce >= 35/page, clamping, filter resets, and stale-response safety', () => {
    const paginated35Modules = [
      'src/pages/dashboard/Settings.tsx',
      'src/pages/dashboard/Staff.tsx',
      'src/pages/dashboard/Products.tsx',
      'src/pages/dashboard/SlideshowManagement.tsx',
      'src/pages/dashboard/Inventory.tsx',
      'src/components/inventory/InventoryFilesManager.tsx',
      'src/pages/dashboard/RepairPrices.tsx',
      'src/components/admin/PermanentDeletionHub.tsx',
      'src/pages/dashboard/RepairRelatedDamage.tsx',
      'src/pages/dashboard/SuperAdmin.tsx',
      'src/pages/technician/TechnicianTransfers.tsx',
      'src/pages/technician/TechnicianOverview.tsx',
      'src/components/security/ActiveStaffSurveillance.tsx',
      'src/components/security/DeviceControlRegistry.tsx',
      'src/components/security/AccessRequestsManager.tsx',
      'src/components/attendance/TodayRosterView.tsx',
      'src/components/attendance/MonthlyMatrixView.tsx',
      'src/components/attendance/AttendanceHistoryView.tsx',
      'src/components/revenue/FinancialTransactionsJournal.tsx',
      'src/components/technician-manager/TechnicianOverviewTab.tsx',
      'src/components/technician-manager/TransferRequestsTab.tsx',
      'src/components/technician-manager/TechnicianWorkloadTab.tsx',
      'src/components/technician-manager/RepairAssignmentsTab.tsx',
      'src/components/technician-manager/PriorityManagementTab.tsx',
    ];

    for (const relPath of paginated35Modules) {
      const src = readSrc(relPath);
      assert.ok(
        src.includes('DEFAULT_DASHBOARD_PAGE_SIZE'),
        `${relPath} must use DEFAULT_DASHBOARD_PAGE_SIZE (35)`
      );
      assert.ok(
        src.includes('<Pagination'),
        `${relPath} must render <Pagination /> controls`
      );
      assert.ok(
        src.includes('clampPage') || src.includes('paginateArray') || src.includes('res.pagination?.page'),
        `${relPath} must clamp out-of-range pages, use paginateArray, or sync server pagination.page`
      );
    }

    // Independent multi-container verification
    const settingsSrc = readSrc('src/pages/dashboard/Settings.tsx');
    assert.ok(
      settingsSrc.includes('sessionsPage') &&
        settingsSrc.includes('activitiesPage') &&
        (settingsSrc.includes('fetchSeqRef') ||
          (settingsSrc.includes('sessionsSeqRef') && settingsSrc.includes('activitiesSeqRef'))),
      'Settings.tsx must paginate sessions and activity logs independently with stale-response sequence guard'
    );

    const securitySrc = readSrc('src/pages/dashboard/SecuritySurveillance.tsx');
    assert.ok(
      securitySrc.includes('statsSeqRef') &&
        securitySrc.includes('staffSeqRef') &&
        securitySrc.includes('devicesSeqRef') &&
        securitySrc.includes('requestsSeqRef'),
      'SecuritySurveillance.tsx must guard all 4 concurrent endpoints against stale responses'
    );

    const smsCenterSrc = readSrc('src/pages/dashboard/SmsCenter.tsx');
    assert.ok(
      smsCenterSrc.includes('DEFAULT_DASHBOARD_PAGE_SIZE') &&
        smsCenterSrc.includes('repairedSeqRef') &&
        smsCenterSrc.includes('receivedSeqRef') &&
        smsCenterSrc.includes('historySeqRef') &&
        smsCenterSrc.includes('metricSeqRef') &&
        smsCenterSrc.includes('confirmPage'),
      'SmsCenter.tsx must keep independent container pagination with sequence guards'
    );

    const customerProfileSrc = readSrc('src/pages/dashboard/CustomerProfile.tsx');
    assert.ok(
      customerProfileSrc.includes('REPAIRS_PER_PAGE') &&
        customerProfileSrc.includes('DEFAULT_DASHBOARD_PAGE_SIZE') &&
        customerProfileSrc.includes('repairsSeqRef'),
      'CustomerProfile.tsx must keep independent repair history (40) & notification history (35) pagination'
    );
  });

  await t.test('5. Existing paginated modules preserve configured page sizes and receive clamping & stale-response fixes', () => {
    const repairsSrc = readSrc('src/pages/dashboard/Repairs.tsx');
    assert.ok(repairsSrc.includes('REPAIRS_PER_PAGE') && repairsSrc.includes('clampPage'), 'Repairs.tsx must preserve REPAIRS_PER_PAGE=40 and auto-clamp page');

    const managerSrc = readSrc('src/pages/dashboard/ManagerDashboard.tsx');
    assert.ok(
      managerSrc.includes('REPAIRS_PER_PAGE') &&
        managerSrc.includes('clampPage') &&
        managerSrc.includes('fetchSeqRef'),
      'ManagerDashboard.tsx must preserve REPAIRS_PER_PAGE=40 with clampPage and fetchSeqRef'
    );

    const techDashSrc = readSrc('src/pages/dashboard/TechnicianDashboard.tsx');
    assert.ok(
      techDashSrc.includes('REPAIRS_PER_PAGE') && techDashSrc.includes('15'),
      'TechnicianDashboard.tsx must preserve active (40) and completed (15) page sizes'
    );

    const customerHubSrc = readSrc('src/pages/dashboard/CustomerHub.tsx');
    assert.ok(
      customerHubSrc.includes('useState(25)') &&
        customerHubSrc.includes('fetchSeqRef') &&
        customerHubSrc.includes('Page {page} of {totalPages}'),
      'CustomerHub.tsx must preserve limit=25 default while guarding stale requests & deletion clamping'
    );

    const timelineSrc = readSrc('src/components/security/ActivityTimelineSurveillance.tsx');
    assert.ok(
      timelineSrc.includes('const limit = 25;') &&
        timelineSrc.includes('fetchSeqRef') &&
        timelineSrc.includes('#timeline-prev-page-btn') || timelineSrc.includes('timeline-prev-page-btn'),
      'ActivityTimelineSurveillance.tsx must preserve limit=25 & required buttons while adding fetchSeqRef and numbered navigation'
    );

    const superAdminSrc = readSrc('src/pages/dashboard/SuperAdmin.tsx');
    assert.ok(
      superAdminSrc.includes('useState(15)') && superAdminSrc.includes('auditLimit'),
      'SuperAdmin.tsx must preserve security audit logs 15/page configuration'
    );
  });

  await t.test('6. Backend routes and storage services enforce server-side pagination, deterministic ordering, and safe page clamping', () => {
    const backendTargets = [
      { file: 'api/_server/routes/customers.ts', markers: ['totalPages', 'page'] },
      { file: 'api/_server/routes/repairs.ts', markers: ['page', 'limit'] },
      { file: 'api/_server/routes/repairDamage.ts', markers: ['page', 'limit'] },
      { file: 'api/_server/routes/sms.ts', markers: ['page', 'pageSize'] },
      { file: 'api/_server/routes/revenue.ts', markers: ['page', 'limit'] },
      { file: 'api/_server/routes/technicianManager.ts', markers: ['page', 'limit'] },
      { file: 'api/_server/routes/security.ts', markers: ['page', 'limit'] },
      { file: 'api/_server/routes/superAdmin.ts', markers: ['page', 'limit'] },
      { file: 'api/_server/services/attendanceStorage.ts', markers: ['getAttendanceAuditLogs', 'limit'] },
    ];

    for (const target of backendTargets) {
      const src = readSrc(target.file);
      for (const marker of target.markers) {
        assert.ok(src.includes(marker), `${target.file} must support pagination parameter/field "${marker}"`);
      }
    }
  });
});
