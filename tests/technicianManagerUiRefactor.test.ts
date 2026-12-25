import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Pagination } from '../src/components/common/Pagination';
import { paginateArray, clampPage } from '../src/lib/pagination';
import { getWorkloadMeta, WORKLOAD_FILTER_CHIPS } from '../src/components/technician-manager/workloadUtils';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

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

test('Technician Manager Dashboard UI Refactor & Responsive Optimization Suite', async (t) => {
  await t.test('1. Zero AI/sparkle/star icons and zero emoji circles across Technician Manager module', () => {
    const files = [
      'src/pages/dashboard/TechnicianManager.tsx',
      'src/components/technician-manager/workloadUtils.ts',
      'src/components/technician-manager/TechnicianOverviewTab.tsx',
      'src/components/technician-manager/TechnicianWorkloadTab.tsx',
      'src/components/technician-manager/TransferRequestsTab.tsx',
      'src/components/technician-manager/RepairAssignmentsTab.tsx',
      'src/components/technician-manager/PriorityManagementTab.tsx',
    ];

    for (const relPath of files) {
      const src = readSrc(relPath);
      assert.doesNotMatch(
        src,
        /\b(?:Sparkle|Sparkles|Wand|Wand2|Bot|Brain|Cpu|Magic|Stars?)\b/,
        `${relPath} must not contain AI, sparkle, or decorative star icons`
      );
      assert.doesNotMatch(
        src,
        /[🟢🔵🟠🔴⚪]/,
        `${relPath} must use Lucide icons instead of emoji circle dots`
      );
      assert.doesNotMatch(
        src,
        /animate-pulse|animate-bounce/,
        `${relPath} must avoid distracting AI/pulse/bounce animations on icons or badges`
      );
    }
  });

  await t.test('2. Navigation tabs wrap cleanly on tablet/desktop and render full-width mobile selector (<640px)', () => {
    const tmSrc = readSrc('src/pages/dashboard/TechnicianManager.tsx');

    // All 5 tabs + recommended Lucide icons
    for (const expectedLabel of [
      'Technician Overview',
      'Transfer Requests',
      'Technician Workload',
      'Repair Assignments',
      'Priority Management',
    ]) {
      assert.ok(tmSrc.includes(expectedLabel), `TechnicianManager.tsx must include "${expectedLabel}" tab`);
    }

    for (const expectedIcon of ['Users', 'ArrowLeftRight', 'Gauge', 'Wrench', 'Flame']) {
      assert.match(
        tmSrc,
        new RegExp(`\\b${expectedIcon}\\b`),
        `TechnicianManager.tsx must import/use Lucide icon ${expectedIcon}`
      );
    }

    assert.ok(tmSrc.includes('sm:hidden'), 'TechnicianManager.tsx must render mobile <Select> below 640px');
    assert.ok(
      tmSrc.includes('hidden sm:flex flex-wrap'),
      'TechnicianManager.tsx must wrap desktop/tablet navigation tabs cleanly so Priority Management never clips'
    );
    assert.ok(
      tmSrc.includes('max-w-full') && tmSrc.includes('1800px') && tmSrc.includes('overflow-x-clip'),
      'TechnicianManager.tsx must constrain large 4K displays (1800px) with max-w-full and overflow-x-clip'
    );
  });

  await t.test('3. KPI Grid, 9-column desktop table-fixed zero-scroll directory, Email Tooltip & Mobile Cards', () => {
    const overviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');

    // KPI grid: 2 cols mobile, 3 cols tablet, 5 cols desktop
    assert.ok(
      overviewSrc.includes('grid-cols-2 md:grid-cols-3 lg:grid-cols-5'),
      'KPI grid must be 2 columns mobile, 3 columns tablet, 5 columns desktop'
    );

    // Zero horizontal scroll table layout
    assert.ok(
      overviewSrc.includes('table-fixed') && overviewSrc.includes('<colgroup>'),
      'Directory desktop table must use table-fixed with explicit <colgroup> column proportions'
    );
    assert.ok(
      overviewSrc.includes('w-full min-w-0 lg:min-w-0'),
      'Directory desktop table must remove rigid overflow min-width constraints'
    );

    // All 9 required workload directory columns + Actions
    const requiredHeaders = [
      'Technician',
      'Role',
      'Workload Status',
      'Active Jobs',
      'Pending / Diag',
      'In Progress',
      'REPAIR_STATUS_LABELS.WAITING_FOR_PARTS',
      'Completed',
      'Urgent / High',
      'Actions',
    ];
    for (const header of requiredHeaders) {
      assert.ok(overviewSrc.includes(header), `Directory header "${header}" must be present`);
    }

    // Email truncation + accessible Tooltip
    assert.ok(
      overviewSrc.includes('TooltipTrigger') && overviewSrc.includes('TooltipContent'),
      'TechnicianOverviewTab must render Base UI Tooltip on truncated technician emails via root TooltipProvider'
    );

    // Mobile cards (<1024px) include progress bar + 3x2 stats + View Workload Queue button
    assert.ok(
      overviewSrc.includes('block lg:hidden') && overviewSrc.includes('grid-cols-3'),
      'Mobile/Tablet technician cards must render compact card view with 3x2 stat grid'
    );
    assert.ok(
      overviewSrc.includes('View Workload Queue'),
      'Mobile technician cards must include View Workload Queue button'
    );

    // Invalid dark mode class check
    assert.doesNotMatch(
      overviewSrc,
      /dark:bg-slate-850/,
      'TechnicianOverviewTab must use valid Tailwind slate dark background classes'
    );
    assert.doesNotMatch(
      readSrc('src/components/technician-manager/TechnicianWorkloadTab.tsx'),
      /dark:bg-slate-850/,
      'TechnicianWorkloadTab must use valid Tailwind slate dark background classes'
    );
  });

  await t.test('4. Meaningful Lucide Workload Icons & Semantic Threshold Mapping (No Plain Dots)', () => {
    const overviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');
    const workloadSrc = readSrc('src/components/technician-manager/TechnicianWorkloadTab.tsx');
    const assignSrc = readSrc('src/components/technician-manager/RepairAssignmentsTab.tsx');

    assert.doesNotMatch(
      overviewSrc,
      /workloadDotColor/,
      'TechnicianOverviewTab must use Lucide workload icons instead of plain dot colors'
    );
    assert.doesNotMatch(
      workloadSrc,
      /workloadDotColor/,
      'TechnicianWorkloadTab must use Lucide workload icons instead of plain dot colors'
    );
    assert.doesNotMatch(
      assignSrc,
      /workloadDotColor/,
      'RepairAssignmentsTab must use Lucide workload icons instead of plain dot colors'
    );

    assert.strictEqual(WORKLOAD_FILTER_CHIPS.length, 5);
    assert.deepStrictEqual(
      WORKLOAD_FILTER_CHIPS.map((c) => c.key),
      ['ALL', 'AVAILABLE', 'NORMAL', 'HEAVY', 'OVERLOADED']
    );

    const available = getWorkloadMeta('AVAILABLE');
    const normal = getWorkloadMeta('NORMAL');
    const heavy = getWorkloadMeta('HEAVY');
    const overloaded = getWorkloadMeta('OVERLOADED');

    assert.ok(available.badgeClass.includes('--ok') && available.barColor.includes('--ok'));
    assert.ok(normal.badgeClass.includes('--info') && normal.barColor.includes('--info'));
    assert.ok(heavy.badgeClass.includes('--warn') && heavy.barColor.includes('--warn'));
    assert.ok(overloaded.badgeClass.includes('--bad') && overloaded.barColor.includes('--bad'));
    assert.notStrictEqual(available.icon, normal.icon);
    assert.notStrictEqual(normal.icon, heavy.icon);
    assert.notStrictEqual(heavy.icon, overloaded.icon);
  });

  await t.test('5. Directory Anchored Pagination renders Rows selector (10/20/50/All), Showing X to Y of Z, empty state & mobile 44px targets', () => {
    const overviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');
    assert.ok(
      overviewSrc.includes('[10, 20, 50, \'ALL\']') &&
        overviewSrc.includes('useState<number | \'ALL\'>(10)') &&
        overviewSrc.includes('rangeFormat="to"') &&
        overviewSrc.includes('showWhenEmpty'),
      'TechnicianOverviewTab directory pagination must default to 10 with [10, 20, 50, ALL], "to" range format, and empty state counter'
    );

    // Render with 24 technicians, page 1, pageSize=10
    const p1Html = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 24,
        pageSize: 10,
        onPageChange: () => {},
        itemLabel: 'technician',
        itemsLabel: 'technicians',
        pageSizeOptions: [10, 20, 50, 'ALL'],
        selectedPageSize: 10,
        onPageSizeChange: () => {},
        rangeFormat: 'to',
        showWhenEmpty: true,
      })
    );
    const p1Text = stripHtmlText(p1Html);
    assert.ok(p1Text.includes('Showing 1 to 10 of 24 technicians'), `Unexpected counter text: ${p1Text}`);
    assert.ok(p1Text.includes('Page 1 of 3'), `Expected Page 1 of 3 in: ${p1Text}`);
    assert.ok(p1Html.includes('id="pagination-rows-select"'), 'Rows per page selector must be rendered');
    assert.ok(p1Html.includes('>10</option>') && p1Html.includes('>20</option>') && p1Html.includes('>50</option>') && p1Html.includes('>All</option>'));
    assert.ok(p1Html.includes('min-h-[44px]'), 'Mobile pagination buttons must preserve >=44px touch targets');
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p1Html, 'Go to previous page')), true);
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p1Html, 'Go to next page')), false);

    // Render with 0 items + showWhenEmpty
    const emptyHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 0,
        pageSize: 10,
        onPageChange: () => {},
        itemLabel: 'technician',
        itemsLabel: 'technicians',
        pageSizeOptions: [10, 20, 50, 'ALL'],
        selectedPageSize: 10,
        onPageSizeChange: () => {},
        rangeFormat: 'to',
        showWhenEmpty: true,
      })
    );
    const emptyText = stripHtmlText(emptyHtml);
    assert.ok(emptyText.includes('Showing 0 of 0 technicians'), `Expected empty state text, got: ${emptyText}`);
    assert.strictEqual(getButtonTagByAriaLabel(emptyHtml, 'Go to next page'), null);

    // Render with ALL mode across 24 technicians -> 1 to 24 on Page 1 of 1
    const allHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 24,
        pageSize: 24,
        onPageChange: () => {},
        itemLabel: 'technician',
        itemsLabel: 'technicians',
        pageSizeOptions: [10, 20, 50, 'ALL'],
        selectedPageSize: 'ALL',
        onPageSizeChange: () => {},
        rangeFormat: 'to',
        showWhenEmpty: true,
      })
    );
    const allText = stripHtmlText(allHtml);
    assert.ok(allText.includes('Showing 1 to 24 of 24 technicians') && allText.includes('Page 1 of 1'));

    // Render 95 technicians with pageSize=10 on page 5 -> ellipsis buttons rendered
    const ellipsisHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 5,
        totalItems: 95,
        pageSize: 10,
        onPageChange: () => {},
        itemLabel: 'technician',
        itemsLabel: 'technicians',
        pageSizeOptions: [10, 20, 50, 'ALL'],
        selectedPageSize: 10,
        onPageSizeChange: () => {},
        rangeFormat: 'to',
        showWhenEmpty: true,
      })
    );
    assert.ok(ellipsisHtml.includes('…'), 'Pagination must render ellipsis for >7 pages');
  });

  await t.test('6. Client-side filtering, pagination slicing, and page clamping transitions work deterministically', () => {
    const mockTechnicians = Array.from({ length: 24 }, (_, idx) => ({
      id: `tech-${idx + 1}`,
      name: `Technician ${idx + 1}`,
      workloadStatus: idx < 8 ? 'AVAILABLE' : idx < 18 ? 'NORMAL' : idx < 22 ? 'HEAVY' : 'OVERLOADED',
    }));

    // 10 per page across 24 items -> 10, 10, 4
    const p1 = paginateArray(mockTechnicians, 1, 10);
    const p2 = paginateArray(mockTechnicians, 2, 10);
    const p3 = paginateArray(mockTechnicians, 3, 10);
    assert.strictEqual(p1.data.length, 10);
    assert.strictEqual(p2.data.length, 10);
    assert.strictEqual(p3.data.length, 4);
    assert.strictEqual(p3.meta.totalPages, 3);

    // Filter down to 2 OVERLOADED items while user was on page 3 -> clampPage returns 1
    const overloadedOnly = mockTechnicians.filter((t) => t.workloadStatus === 'OVERLOADED');
    assert.strictEqual(overloadedOnly.length, 2);
    assert.strictEqual(clampPage(3, overloadedOnly.length, 10), 1);

    // Switch to 20 per page -> 20, 4
    const size20p1 = paginateArray(mockTechnicians, 1, 20);
    const size20p2 = paginateArray(mockTechnicians, 2, 20);
    assert.strictEqual(size20p1.data.length, 20);
    assert.strictEqual(size20p2.data.length, 4);

    // Switch to ALL (effectivePageSize = 24) -> all 24 on page 1
    const sizeAll = paginateArray(mockTechnicians, 1, Math.max(1, mockTechnicians.length));
    assert.strictEqual(sizeAll.data.length, 24);
    assert.strictEqual(sizeAll.meta.totalPages, 1);
  });
});
