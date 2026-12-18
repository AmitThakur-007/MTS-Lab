import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

test('System-Wide Dashboard Responsive Layout, Icon, Dark Mode & Pagination Audit Suite', async (t) => {
  await t.test('1. Revenue Hub replaces Sparkles with PieChart on Loss & Margin Intelligence tab', () => {
    const revenue = readSrc('src/pages/dashboard/Revenue.tsx');
    assert.doesNotMatch(revenue, /\bSparkles\b/, 'Revenue.tsx must not use Sparkles icon');
    assert.match(revenue, /PieChart/, 'Revenue.tsx imports and renders PieChart');
    assert.match(
      revenue,
      /<PieChart[^>]*\/>\s*(?:<span>)?Loss &(?:amp;)? Margin Intelligence/,
      'Loss & Margin Intelligence tab uses PieChart icon'
    );
  });

  await t.test('2. Invalid Tailwind xs: breakpoints are removed across all dashboard & shared controls', () => {
    const cleanFiles = [
      'src/components/common/Pagination.tsx',
      'src/components/repair/RepairPagination.tsx',
      'src/pages/dashboard/CourierManagement.tsx',
      'src/pages/dashboard/SmsReports.tsx',
      'src/pages/dashboard/CustomerProfile.tsx',
      'src/components/common/CommandPalette.tsx',
      'src/components/repair/ServiceSlipModal.tsx',
    ];

    for (const relPath of cleanFiles) {
      const src = readSrc(relPath);
      assert.doesNotMatch(src, /\bxs:/, `${relPath} must not contain undefined Tailwind xs: class prefixes`);
    }
  });

  await t.test('3. Sidebar-aware fluid desktop table layouts & mts-table-scroll wrappers cover all priority hubs', () => {
    const sidebarAwareFiles = [
      'src/pages/dashboard/CourierManagement.tsx',
      'src/pages/dashboard/BatteryWarrantyManagement.tsx',
      'src/pages/dashboard/CustomerHub.tsx',
      'src/pages/dashboard/SmsCenter.tsx',
      'src/pages/dashboard/SmsReports.tsx',
      'src/pages/dashboard/ManagerDashboard.tsx',
      'src/pages/dashboard/Staff.tsx',
      'src/pages/dashboard/Products.tsx',
      'src/pages/dashboard/Inventory.tsx',
      'src/pages/dashboard/RepairPrices.tsx',
      'src/pages/dashboard/SuperAdmin.tsx',
      'src/pages/dashboard/TechnicianDashboard.tsx',
      'src/pages/technician/TechnicianRepairs.tsx',
      'src/components/admin/PermanentDeletionHub.tsx',
      'src/components/repair-damage/DamageTableView.tsx',
      'src/components/revenue/RepairProfitabilityTable.tsx',
      'src/components/revenue/FinancialTransactionsJournal.tsx',
      'src/components/attendance/TodayRosterView.tsx',
      'src/components/attendance/AttendanceHistoryView.tsx',
      'src/components/technician-manager/TechnicianOverviewTab.tsx',
      'src/components/technician-manager/RepairAssignmentsTab.tsx',
      'src/components/technician-manager/PriorityManagementTab.tsx',
      'src/components/technician-manager/TransferRequestsTab.tsx',
      'src/components/security/ActivityTimelineSurveillance.tsx',
      'src/components/security/ActiveStaffSurveillance.tsx',
      'src/components/security/DeviceControlRegistry.tsx',
      'src/components/security/AccessRequestsManager.tsx',
    ];

    for (const relPath of sidebarAwareFiles) {
      const src = readSrc(relPath);
      assert.match(src, /useDashboardSidebar/, `${relPath} must consume useDashboardSidebar() for sidebar-aware table sizing`);
      assert.match(
        src,
        /(?:lg:min-w-0|xl:min-w-0)/,
        `${relPath} must relax desktop min-w constraint when sidebar allows fit-to-container width`
      );
      assert.match(src, /mts-table-scroll/, `${relPath} must wrap tables inside .mts-table-scroll`);
    }
  });

  await t.test('4. Unified Dark Mode classes and TableSkeleton loaders cover audited modules', () => {
    const darkModeAndSkeletonTargets = [
      'src/components/revenue/RepairProfitabilityTable.tsx',
      'src/components/revenue/FinancialTransactionsJournal.tsx',
      'src/components/attendance/TodayRosterView.tsx',
      'src/components/attendance/MonthlyMatrixView.tsx',
      'src/components/attendance/AttendanceHistoryView.tsx',
      'src/pages/dashboard/SuperAdmin.tsx',
      'src/components/security/ActivityTimelineSurveillance.tsx',
      'src/components/security/ActiveStaffSurveillance.tsx',
      'src/components/security/DeviceControlRegistry.tsx',
      'src/components/security/AccessRequestsManager.tsx',
    ];

    for (const relPath of darkModeAndSkeletonTargets) {
      const src = readSrc(relPath);
      assert.match(src, /bg-\[var\(--surface\)\]/, `${relPath} must use semantic surface CSS token`);
      assert.match(src, /TableSkeleton|FinancialTransactionsJournalSkeleton/, `${relPath} must render unified TableSkeleton while loading`);
    }

    const summaryCards = readSrc('src/components/revenue/RevenueSummaryCards.tsx');
    assert.match(summaryCards, /lg:grid-cols-3 2xl:grid-cols-6/, 'RevenueSummaryCards uses responsive 6-card grid');
    assert.match(summaryCards, /bg-\[var\(--surface\)\]/, 'RevenueSummaryCards KPI cards use semantic surface token');
  });

  await t.test('5. Newly paginated Attendance Personal History & Revenue Technician Leaderboard enforce 35/page while preserving existing configured sizes', () => {
    const personalAttendance = readSrc('src/components/attendance/PersonalAttendanceView.tsx');
    assert.match(personalAttendance, /DEFAULT_DASHBOARD_PAGE_SIZE/, 'PersonalAttendanceView enforces 35-record page size');
    assert.match(personalAttendance, /paginateArray/, 'PersonalAttendanceView uses paginateArray');
    assert.match(personalAttendance, /<Pagination[\s\S]*hideNavigationOnSinglePage/, 'PersonalAttendanceView renders Pagination');

    const revenueCharts = readSrc('src/components/revenue/RevenueCharts.tsx');
    assert.match(revenueCharts, /DEFAULT_DASHBOARD_PAGE_SIZE/, 'RevenueCharts Technician leaderboard enforces 35-record page size');
    assert.match(revenueCharts, /paginateArray/, 'RevenueCharts Technician leaderboard uses paginateArray');
    assert.match(revenueCharts, /<Pagination[\s\S]*hideNavigationOnSinglePage/, 'RevenueCharts renders Pagination');

    // Preserved legacy custom limits
    assert.match(readSrc('src/pages/dashboard/CourierManagement.tsx'), /COURIERS_PER_PAGE/, 'CourierManagement preserves COURIERS_PER_PAGE (30)');
    assert.match(readSrc('src/pages/dashboard/BatteryWarrantyManagement.tsx'), /BATTERY_WARRANTIES_PER_PAGE/, 'BatteryWarrantyManagement enforces BATTERY_WARRANTIES_PER_PAGE (35)');
    assert.match(readSrc('src/pages/dashboard/SmsReports.tsx'), /SMS_REPORT_PAGE_SIZE\s*=\s*20/, 'SmsReports preserves 20-record page size');
    assert.match(readSrc('src/components/revenue/RepairProfitabilityTable.tsx'), /limit:\s*15[\s\S]*pageSize=\{15\}/, 'RepairProfitabilityTable preserves 15-record page size');
  });
});
