import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SMS_REPORT_PAGE_SIZE,
  MAX_SMS_REPORT_PAGE_SIZE,
  SmsNotificationRecord,
  __setSmsCacheRecordsForTest,
  buildPaginationMeta,
  getAllSmsNotifications,
  getSmsStatistics,
} from '../api/_server/services/smsStorage';
import { hasAnyRole, normalizeRole } from '../src/lib/roles';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

function buildSyntheticRecords(count: number, tag = 'PAGTEST'): SmsNotificationRecord[] {
  const baseDayUtc = new Date('2025-02-01T06:00:00.000Z').getTime(); // 11:45 NPT
  const records: SmsNotificationRecord[] = [];
  for (let i = 0; i < count; i++) {
    const dayIndex = i % Math.max(1, Math.min(count, 25));
    const staffIndex = i % Math.max(1, Math.min(count, 25));
    const ts = new Date(baseDayUtc + dayIndex * 24 * 60 * 60 * 1000 + i * 1000).toISOString();
    const isWa = i % 3 === 0;
    const status = i % 7 === 0 ? 'FAILED' : 'STAFF_CONFIRMED_SENT';

    records.push({
      id: `${tag}-id-${String(i).padStart(3, '0')}`,
      repairId: `${tag}-rep-${i}`,
      repairNumber: `${tag}-${String(i).padStart(3, '0')}`,
      customerId: `${tag}-cust-${i}`,
      customerName: `${tag} Customer ${i}`,
      customerPhoneRaw: `98410${String(10000 + i).slice(-5)}`,
      customerPhoneNormalized: `98410${String(10000 + i).slice(-5)}`,
      customerPhoneInternational: `+97798410${String(10000 + i).slice(-5)}`,
      deviceModel: 'Test Phone',
      messageType: isWa ? 'REPAIR_COMPLETED_WHATSAPP' : 'REPAIR_COMPLETED_SMS',
      messageContent: `Message ${i}`,
      characterCount: 10,
      encodingType: 'GSM_7',
      segmentCount: 1,
      status,
      channel: isWa ? 'WHATSAPP' : 'SMS_PROTOCOL',
      senderStaffId: `${tag}-staff-${String(staffIndex).padStart(2, '0')}`,
      senderStaffName: `${tag} Staff ${String(staffIndex).padStart(2, '0')}`,
      senderStaffRole: staffIndex % 2 === 0 ? 'RECEPTIONIST' : 'ADMIN',
      initiatedAt: ts,
      sentAt: status === 'STAFF_CONFIRMED_SENT' ? ts : null,
      confirmedAt: status === 'STAFF_CONFIRMED_SENT' ? ts : null,
      failedAt: status === 'FAILED' ? ts : null,
      createdAt: ts,
      updatedAt: ts,
    });
  }
  return records;
}

test('SMS Reports Pagination & Multi-Container Suite', async (t) => {
  await t.test('1. buildPaginationMeta enforces max 20 records/page and safe clamping across edge cases', () => {
    assert.strictEqual(DEFAULT_SMS_REPORT_PAGE_SIZE, 20);
    assert.strictEqual(MAX_SMS_REPORT_PAGE_SIZE, 20);

    const zero = buildPaginationMeta(0, 3, 20);
    assert.deepStrictEqual(zero, {
      page: 1,
      pageSize: 20,
      totalRecords: 0,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    });

    const one = buildPaginationMeta(1, 1, 20);
    assert.strictEqual(one.totalPages, 1);
    assert.strictEqual(one.hasPreviousPage, false);
    assert.strictEqual(one.hasNextPage, false);

    const twenty = buildPaginationMeta(20, 1, 20);
    assert.strictEqual(twenty.totalPages, 1);
    assert.strictEqual(twenty.hasNextPage, false);

    const twentyOneP1 = buildPaginationMeta(21, 1, 20);
    assert.strictEqual(twentyOneP1.totalPages, 2);
    assert.strictEqual(twentyOneP1.hasPreviousPage, false);
    assert.strictEqual(twentyOneP1.hasNextPage, true);

    const twentyOneP2 = buildPaginationMeta(21, 2, 20);
    assert.strictEqual(twentyOneP2.page, 2);
    assert.strictEqual(twentyOneP2.hasPreviousPage, true);
    assert.strictEqual(twentyOneP2.hasNextPage, false);

    const forty = buildPaginationMeta(40, 2, 20);
    assert.strictEqual(forty.totalPages, 2);
    assert.strictEqual(forty.hasNextPage, false);

    const eightyFive = buildPaginationMeta(85, 99, 100);
    assert.strictEqual(eightyFive.pageSize, 20, 'Page size must be capped at 20');
    assert.strictEqual(eightyFive.totalPages, 5);
    assert.strictEqual(eightyFive.page, 5, 'Out-of-range page clamps to totalPages');
    assert.strictEqual(eightyFive.hasPreviousPage, true);
    assert.strictEqual(eightyFive.hasNextPage, false);
  });

  await t.test('2. Boundary record counts (0, 1, 20, 21, 40, 85) enforce max 20/page & zero missing/duplicate items', () => {
    const counts = [0, 1, 20, 21, 40, 85];
    for (const count of counts) {
      const restore = __setSmsCacheRecordsForTest(buildSyntheticRecords(count, `CNT${count}`));
      try {
        const expectedPages = Math.max(1, Math.ceil(count / 20));
        const seenIds = new Set<string>();
        for (let p = 1; p <= expectedPages; p++) {
          const res = getAllSmsNotifications({ page: p, pageSize: 20 });
          assert.strictEqual(res.totalRecords, count);
          assert.strictEqual(res.totalPages, expectedPages);
          assert.ok(res.items.length <= 20, `Page ${p} for count=${count} must not exceed 20 items`);
          for (const item of res.items) {
            assert.ok(!seenIds.has(item.id), `Duplicate item ${item.id} on page ${p}`);
            seenIds.add(item.id);
          }
        }
        assert.strictEqual(seenIds.size, count, `All ${count} items must be covered exactly once across pages`);
      } finally {
        restore();
      }
    }
  });

  await t.test('3. Independent 3-container pagination, full-dataset KPIs, filtering, and Asia/Kathmandu boundaries', () => {
    const restore = __setSmsCacheRecordsForTest(buildSyntheticRecords(85, 'IND'));
    try {
      // Request Staff page 1 and Daily page 1 with oversized pageSize=50 -> capped at 20
      const statsP1 = getSmsStatistics({
        staffPage: 1,
        staffPageSize: 50,
        dailyPage: 1,
        dailyPageSize: 50,
      });

      assert.strictEqual(statsP1.staffActivity.length, 20);
      assert.strictEqual(statsP1.staffPagination.totalRecords, 25);
      assert.strictEqual(statsP1.staffPagination.totalPages, 2);
      assert.strictEqual(statsP1.staffPagination.pageSize, 20);
      assert.strictEqual(statsP1.dailyStats.length, 20);
      assert.strictEqual(statsP1.dailyPagination.totalRecords, 25);
      assert.strictEqual(statsP1.dailyPagination.totalPages, 2);

      // Switch ONLY staffPage to 2 -> dailyStats stays on page 1, KPI totals & summaries remain full-dataset
      const statsStaffP2 = getSmsStatistics({
        staffPage: 2,
        staffPageSize: 20,
        dailyPage: 1,
        dailyPageSize: 20,
      });

      assert.strictEqual(statsStaffP2.staffPagination.page, 2);
      assert.strictEqual(statsStaffP2.staffActivity.length, 5);
      assert.strictEqual(statsStaffP2.dailyPagination.page, 1);
      assert.strictEqual(statsStaffP2.dailyStats.length, 20);
      assert.strictEqual(statsStaffP2.totalNotifications, 85);
      assert.strictEqual(statsStaffP2.staffSummary.totalActions, 85);
      assert.strictEqual(statsStaffP2.dailySummary.totalSent, statsP1.dailySummary.totalSent);

      // Verify zero duplicate staff across pages 1 and 2
      const staffIds = new Set([
        ...statsP1.staffActivity.map((s) => s.staffId),
        ...statsStaffP2.staffActivity.map((s) => s.staffId),
      ]);
      assert.strictEqual(staffIds.size, 25);

      // Verify zero duplicate days across daily pages 1 and 2
      const statsDailyP2 = getSmsStatistics({
        staffPage: 1,
        staffPageSize: 20,
        dailyPage: 2,
        dailyPageSize: 20,
      });
      assert.strictEqual(statsDailyP2.dailyPagination.page, 2);
      assert.strictEqual(statsDailyP2.staffPagination.page, 1);
      assert.strictEqual(statsDailyP2.dailyStats.length, 5);
      const dayKeys = new Set([
        ...statsP1.dailyStats.map((d) => d.date),
        ...statsDailyP2.dailyStats.map((d) => d.date),
      ]);
      assert.strictEqual(dayKeys.size, 25);

      // Verify filter changes clamp invalid page back to valid page
      const filtered = getAllSmsNotifications({
        status: 'FAILED',
        page: 10,
        pageSize: 20,
      });
      assert.ok(filtered.totalRecords > 0 && filtered.totalRecords < 20);
      assert.strictEqual(filtered.page, 1);
      assert.strictEqual(filtered.totalPages, 1);
    } finally {
      restore();
    }
  });

  await t.test('4. Asia/Kathmandu (UTC+05:45) midnight boundary bucketing consistency', () => {
    // 2025-02-10 18:14:59.000Z = 2025-02-10 23:59:59 NPT -> 2025-02-10
    // 2025-02-10 18:15:00.000Z = 2025-02-11 00:00:00 NPT -> 2025-02-11
    const base = buildSyntheticRecords(2, 'NPT');
    base[0].createdAt = '2025-02-10T18:14:59.000Z';
    base[0].sentAt = '2025-02-10T18:14:59.000Z';
    base[0].confirmedAt = '2025-02-10T18:14:59.000Z';
    base[0].status = 'STAFF_CONFIRMED_SENT';

    base[1].createdAt = '2025-02-10T18:15:00.000Z';
    base[1].sentAt = '2025-02-10T18:15:00.000Z';
    base[1].confirmedAt = '2025-02-10T18:15:00.000Z';
    base[1].status = 'STAFF_CONFIRMED_SENT';

    const restore = __setSmsCacheRecordsForTest(base);
    try {
      const stats = getSmsStatistics({ dailyOrder: 'asc' });
      assert.strictEqual(stats.dailyStats.length, 2);
      assert.strictEqual(stats.dailyStats[0].date, '2025-02-10');
      assert.strictEqual(stats.dailyStats[1].date, '2025-02-11');
    } finally {
      restore();
    }
  });

  await t.test('5. Role authorization matrix permits all 4 target roles and blocks others', () => {
    const allowed = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'];
    assert.strictEqual(hasAnyRole('SUPER_ADMIN', allowed), true);
    assert.strictEqual(hasAnyRole('Super Admin', allowed), true);
    assert.strictEqual(hasAnyRole('ADMIN', allowed), true);
    assert.strictEqual(hasAnyRole('MANAGER', allowed), true);
    assert.strictEqual(hasAnyRole('RECEPTIONIST', allowed), true);

    assert.strictEqual(hasAnyRole('TECHNICIAN', allowed), false);
    assert.strictEqual(hasAnyRole('CUSTOMER', allowed), false);
    assert.strictEqual(hasAnyRole('ACCOUNTANT', allowed), false);
    assert.strictEqual(normalizeRole('super admin'), 'SUPER_ADMIN');
  });

  await t.test('6. SmsReports UI includes independent pagination, skeletons, error/retry, responsive cards, and dark mode', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/dashboard/SmsReports.tsx'), 'utf8');

    assert.ok(src.includes('SMS_REPORT_PAGE_SIZE = 20'), 'Page size constant must be 20');
    assert.ok(src.includes('staff-activity-section'), 'Staff-Wise Notification Activity section must exist');
    assert.ok(src.includes('daily-volume-section'), 'Daily Notification Volume section must exist');
    assert.ok(src.includes('audit-log-section'), 'Full Notification Audit Log section must exist');

    assert.strictEqual((src.match(/<Pagination\b/g) || []).length, 3, 'All 3 containers must render Pagination');
    assert.strictEqual((src.match(/<SmsReportContainerSkeleton\b/g) || []).length, 3, 'All 3 containers must have dedicated skeletons');
    assert.ok(src.includes('Retry'), 'Error state Retry buttons must exist');
    assert.ok(src.includes('No daily notification volume recorded'), 'Daily Volume must have explicit empty state');
    assert.ok(src.includes('text-[var(--brand)]') && src.includes('text-[var(--ok)]') && src.includes('text-[var(--bad)]'), 'Semantic status color tokens must be applied');
    assert.ok(src.includes('md:hidden') && src.includes('hidden md:block'), 'Mobile stacked cards and desktop tables must both exist');
  });

  await t.test('7. Shared Card, Pagination, Skeletons, and SmsReports enforce visible Light and Dark Mode borders', () => {
    const cardSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ui/card.tsx'), 'utf8');
    const smsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/dashboard/SmsReports.tsx'), 'utf8');
    const paginationSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/Pagination.tsx'), 'utf8');
    const skeletonSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/SkeletonLoaders.tsx'), 'utf8');

    assert.ok(
      (cardSrc.includes('border border-[var(--line)]') || cardSrc.includes('border border-border')) && !cardSrc.includes('ring-1 ring-foreground/10'),
      'Card base primitive must use explicit border tokens instead of ring-1 so border utilities render visibly'
    );
    assert.ok(smsSrc.includes('activeKpiKey') && smsSrc.includes('aria-pressed={activeKpiKey ==='), 'Clickable metric cards must expose active selected state and aria-pressed');
    assert.ok(smsSrc.includes('border-[var(--line)]'), 'Report containers and cards must use semantic --line borders');
    assert.ok(smsSrc.includes('border-[var(--line)]') && smsSrc.includes('bg-[var(--surface)]'), 'Buttons, search input, and select filters must use semantic surface and border tokens');
    assert.ok(paginationSrc.includes('border-[var(--line)]') && paginationSrc.includes('bg-[var(--brand-fill)]'), 'Pagination buttons must keep visible borders and brand active state');
    assert.ok(skeletonSrc.includes('border-[var(--line)]'), 'Skeleton containers must mirror loaded container borders');
  });

  await t.test('8. SmsReports Audit Log uses sidebar-aware Desktop 8-col, Tablet 4-col, Mobile cards, zero horizontal overflow, and matched skeletons', () => {
    const smsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/dashboard/SmsReports.tsx'), 'utf8');
    const skeletonSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/SkeletonLoaders.tsx'), 'utf8');

    // Zero hardcoded horizontal min-widths that cause tablet/laptop sliding
    assert.ok(!smsSrc.includes('min-w-[840px]'), 'Audit log table must not force 840px horizontal overflow');
    assert.ok(!smsSrc.includes('min-w-[780px]'), 'Audit log table must not force 780px horizontal overflow');
    assert.ok(!smsSrc.includes('min-w-[680px]'), 'Staff activity table must not force 680px horizontal overflow');
    assert.ok(!smsSrc.includes('min-w-[580px]'), 'Daily volume table must not force 580px horizontal overflow');

    // Sidebar-aware breakpoints + table-fixed
    assert.ok(
      smsSrc.includes("isCollapsed ? 'lg:hidden' : 'xl:hidden'") &&
        smsSrc.includes("isCollapsed ? 'lg:block' : 'xl:block'") &&
        smsSrc.includes('table-fixed'),
      'Audit log and staff tables must adapt to sidebar collapse state and use table-fixed'
    );

    // Concise audit status/channel helpers, full message modal, and smooth background refresh
    assert.ok(smsSrc.includes('formatAuditStatus') && smsSrc.includes('formatAuditChannel'), 'Concise status/channel formatters must exist');
    assert.ok(smsSrc.includes('selectedAuditLog') && smsSrc.includes('Full Message Content'), 'Full notification message modal must be available');
    assert.ok(smsSrc.includes('historyRefreshing'), 'Background refresh must avoid blanking existing records');

    // Layout-matched skeletons
    assert.ok(
      smsSrc.includes('variant="staff-activity"') &&
        smsSrc.includes('variant="daily-volume"') &&
        smsSrc.includes('variant="audit-log"') &&
        smsSrc.includes('isCollapsed={isCollapsed}'),
      'All 3 report containers must pass variant and sidebar state to SmsReportContainerSkeleton'
    );
    assert.ok(
      skeletonSrc.includes('sms-report-skeleton-${resolvedVariant}') &&
        skeletonSrc.includes("grid-cols-1 min-[380px]:grid-cols-2"),
      'SmsReportContainerSkeleton and SmsKpiCardsSkeleton must match exact responsive breakpoints'
    );
  });
});
