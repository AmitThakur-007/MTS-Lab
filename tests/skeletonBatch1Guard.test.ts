import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  SkeletonRegion,
  SkeletonHeader,
  SkeletonStatCards,
  SkeletonFilterBar,
  SkeletonMobileCards,
  SkeletonResponsiveTable,
  SkeletonForm,
  SkeletonChart,
  SkeletonList,
  SkeletonModal,
} from '../src/components/common/SkeletonShapes';
import { OverviewLoadingSkeleton } from '../src/components/dashboard/overview/OverviewLoadingSkeleton';
import {
  SlideshowCmsStatsSkeleton,
  SlideshowCmsFiltersSkeleton,
  SlideshowCmsListSkeleton,
  SlideshowCmsSkeleton,
} from '../src/components/slideshow/SlideshowCmsSkeleton';
import {
  TechnicianOverviewSkeleton,
  TechnicianRepairsSkeleton,
  TechnicianTransfersSkeleton,
  TechnicianTableSkeleton,
} from '../src/pages/technician/TechnicianSkeletons';
import { CourierMetricsSkeleton, CourierRecordsSkeleton } from '../src/components/courier/CourierSkeletons';
import {
  StatCardSkeleton,
  TableSkeleton,
  ChartSkeleton,
  RepairsDashboardSkeleton,
  CommunicationNotesSkeleton,
  RepairDetailsSkeleton,
  SmsNotificationModalSkeleton,
  RepairPricesDashboardSkeleton,
  ManagerWorkloadTrackerSkeleton,
  CustomerProfileRepairListSkeleton,
  CustomerProfileSkeleton,
  BatteryWarrantyMetricSkeleton,
  BatteryWarrantyRecordsSkeleton,
  CustomerHubRecordsSkeleton,
  TechnicianDirectorySkeleton,
  TechnicianManagerTransfersSkeleton,
  TechnicianManagerWorkloadSkeleton,
  TechnicianManagerAssignmentsSkeleton,
  TechnicianManagerPrioritiesSkeleton,
} from '../src/components/common/SkeletonLoaders';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf8');

const BATCH1_SKELETON_FILES = [
  'src/components/ui/skeleton.tsx',
  'src/components/common/SkeletonShapes.tsx',
  'src/components/dashboard/overview/OverviewLoadingSkeleton.tsx',
  'src/pages/technician/TechnicianSkeletons.tsx',
  'src/components/courier/CourierSkeletons.tsx',
  'src/components/slideshow/SlideshowCmsSkeleton.tsx',
];

const BATCH1_SHELL_FILES = [
  'src/App.tsx',
  'src/pages/Dashboard.tsx',
  'src/components/DashboardLayout.tsx',
];

const HARDCODED_COLOR_RE =
  /(?<!print:)\b(?:bg-white(?!\/(?:[1-4]\d|5)\b)|bg-(?:slate|gray|zinc|neutral|stone)-\d{2,3}|text-(?:slate|gray|zinc|neutral|stone)-\d{2,3}|border-(?:slate|gray|zinc|neutral|stone)-\d{2,3}|divide-(?:slate|gray|zinc|neutral|stone)-\d{2,3}|dark:(?:bg|text|border|divide)-(?:white|black|(?:slate|gray|zinc|neutral|stone)-\d{2,3}))\b/g;

const HEX_OR_RGB_RE = /(?:#[0-9a-fA-F]{3,8}\b|\brgba?\s*\()/g;

test('Batch 1 Guard: Every theme and variant defines translucent --skeleton-bg with non-zero contrast', () => {
  const css = read('src/index.css');

  const themeAnchors = [
    ':root,\n[data-theme="light"]',
    '.dark,\n[data-theme="dark"] {',
    '[data-theme="night"],\n.theme-night {',
    '.theme-festival-dashain {',
    '.theme-festival-tihar {',
    '.theme-festival-holi {',
    '.theme-festival-nepali-new-year {',
    '.theme-festival-christmas {',
    '.theme-festival-christmas.dark,\n.theme-festival-christmas[data-theme="dark"] {',
    '.theme-festival-christmas[data-theme="night"],\n.theme-festival-christmas.theme-night {',
    '.theme-festival-international-new-year {',
    '.theme-festival-international-new-year.dark,\n.theme-festival-international-new-year[data-theme="dark"] {',
    '.theme-festival-international-new-year[data-theme="night"],\n.theme-festival-international-new-year.theme-night {',
  ];

  for (const anchor of themeAnchors) {
    const start = css.indexOf(anchor);
    assert.notEqual(start, -1, `Missing theme block anchor: ${anchor}`);
    const end = css.indexOf('}', start);
    assert.notEqual(end, -1, `Unclosed CSS block for: ${anchor}`);
    const block = css.slice(start, end + 1);
    const match = block.match(/--skeleton-bg:\s*([^;]+);/);
    assert.ok(match, `Missing --skeleton-bg inside block: ${anchor}`);
    const val = match[1].trim();
    assert.notEqual(val, 'var(--raised)', `--skeleton-bg must not equal var(--raised) inside ${anchor}`);
    assert.match(
      val,
      /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0\.\d+\s*\)$/,
      `--skeleton-bg must use soft translucent rgba() for contrast on page, card, raised, and modal backgrounds (${anchor} -> ${val})`
    );
  }
});

test('Batch 1 Guard: Migrated skeleton & shell files ban hardcoded colors, ad-hoc animate-pulse, and animate-ping', () => {
  for (const file of BATCH1_SKELETON_FILES) {
    const src = read(file);
    const colorMatches = src.match(HARDCODED_COLOR_RE);
    assert.equal(colorMatches, null, `${file} contains forbidden neutral/light/dark color classes: ${colorMatches?.join(', ')}`);

    const literalMatches = src.match(HEX_OR_RGB_RE);
    assert.equal(literalMatches, null, `${file} must not contain inline hex or rgb/rgba color literals: ${literalMatches?.join(', ')}`);

    if (file !== 'src/components/ui/skeleton.tsx') {
      assert.doesNotMatch(
        src,
        /\banimate-pulse\b/,
        `${file} must use <Skeleton /> rather than ad-hoc animate-pulse markup`
      );
    }

    // Ensure standalone `border` class is always paired with a border color token on that element
    for (const line of src.split('\n')) {
      if (/['"`][^'"`]*(?<!-)\bborder\b(?!-)[^'"`]*['"`]/.test(line)) {
        assert.match(
          line,
          /border-\[var\(--|border-0|border-transparent/,
          `${file} has standalone border without a semantic border token: ${line.trim()}`
        );
      }
    }
  }

  for (const file of BATCH1_SHELL_FILES) {
    const src = read(file);
    const colorMatches = src.match(HARDCODED_COLOR_RE);
    assert.equal(colorMatches, null, `${file} contains forbidden neutral/light/dark color classes: ${colorMatches?.join(', ')}`);
    assert.doesNotMatch(src, /\banimate-pulse\b/, `${file} must not introduce ad-hoc animate-pulse markup`);
  }

  // App.tsx SessionRestoringLoader uses calm Skeleton instead of animate-ping
  const appSrc = read('src/App.tsx');
  assert.doesNotMatch(appSrc, /\banimate-ping\b/, 'App.tsx SessionRestoringLoader must not use animate-ping');
  assert.ok(appSrc.includes('Restoring secure session...'), 'App.tsx must preserve session restore copy');

  // Batch 1 constraint check: SkeletonLoaders.tsx remains unsplit in Batch 1
  assert.ok(fs.existsSync(path.join(root, 'src/components/common/SkeletonLoaders.tsx')));
});

test('Batch 1 Guard: Reusable SkeletonShapes render with semantic tokens, accessibility labels, and reduced-motion guards', () => {
  const regionHtml = renderToStaticMarkup(
    React.createElement(
      SkeletonRegion,
      { label: 'Loading sample section...' },
      React.createElement(SkeletonHeader),
      React.createElement(SkeletonStatCards, { count: 4 }),
      React.createElement(SkeletonFilterBar, { filterCount: 2, hasAction: true }),
      React.createElement(SkeletonMobileCards, { cards: 2 }),
      React.createElement(SkeletonResponsiveTable, { rows: 3, columns: 4 }),
      React.createElement(SkeletonForm, { fields: 4 }),
      React.createElement(SkeletonChart),
      React.createElement(SkeletonList, { rows: 3 }),
      React.createElement(SkeletonModal, { rows: 2 })
    )
  );

  assert.equal((regionHtml.match(/role="status"/g) || []).length, 1, 'Expected exactly one role="status" wrapper from SkeletonRegion');
  assert.equal((regionHtml.match(/aria-busy="true"/g) || []).length, 1, 'Expected exactly one aria-busy="true" attribute from SkeletonRegion');
  assert.equal((regionHtml.match(/class="sr-only"/g) || []).length, 1, 'Expected a single screen-reader label inside SkeletonRegion');
  assert.ok(regionHtml.includes('aria-hidden="true"'), 'Visual skeleton shapes must be hidden from screen readers');
  assert.ok(regionHtml.includes('bg-[var(--skeleton-bg)]'), 'Shapes must use --skeleton-bg token');
  assert.ok(regionHtml.includes('bg-[var(--surface)]'), 'Card shapes must use --surface token');
  assert.ok(regionHtml.includes('bg-[var(--raised)]'), 'Raised table/list rows must use --raised token');
  assert.ok(regionHtml.includes('bg-[var(--modal-surface)]'), 'SkeletonModal must use --modal-surface token');
  assert.ok(regionHtml.includes('motion-reduce:animate-none'), 'Shapes must include motion-reduce:animate-none');
});

test('Batch 1 Guard: OverviewLoadingSkeleton renders accurate KPI counts per role including CUSTOMER and USER', () => {
  const roleExpectations: Array<{
    role: string;
    expectedSkeletonCountHint: { minStatCards: number };
    expectCharts: boolean;
  }> = [
    { role: 'SUPER_ADMIN', expectedSkeletonCountHint: { minStatCards: 8 }, expectCharts: true },
    { role: 'ADMIN', expectedSkeletonCountHint: { minStatCards: 8 }, expectCharts: true },
    { role: 'MANAGER', expectedSkeletonCountHint: { minStatCards: 4 }, expectCharts: true },
    { role: 'HEAD_TECHNICIAN', expectedSkeletonCountHint: { minStatCards: 4 }, expectCharts: true },
    { role: 'LEAD_TECHNICIAN', expectedSkeletonCountHint: { minStatCards: 4 }, expectCharts: true },
    { role: 'TECHNICIAN', expectedSkeletonCountHint: { minStatCards: 4 }, expectCharts: false },
    { role: 'TECHNICAL_ASSISTANT', expectedSkeletonCountHint: { minStatCards: 4 }, expectCharts: false },
    { role: 'RECEPTIONIST', expectedSkeletonCountHint: { minStatCards: 7 }, expectCharts: true },
    { role: 'ACCOUNTANT', expectedSkeletonCountHint: { minStatCards: 7 }, expectCharts: true },
    { role: 'INVENTORY_MANAGER', expectedSkeletonCountHint: { minStatCards: 4 }, expectCharts: false },
    { role: 'CUSTOMER', expectedSkeletonCountHint: { minStatCards: 3 }, expectCharts: false },
    { role: 'USER', expectedSkeletonCountHint: { minStatCards: 3 }, expectCharts: false },
  ];

  for (const { role, expectCharts } of roleExpectations) {
    const html = renderToStaticMarkup(React.createElement(OverviewLoadingSkeleton, { role }));
    assert.ok(html.includes('role="status"'));
    assert.ok(html.includes('aria-busy="true"'));
    assert.ok(html.includes('motion-reduce:animate-none'));
    assert.equal((html.match(/class="sr-only"/g) || []).length, 1, `Expected single sr-only label for ${role}`);
    const hasChartBarStyle = html.includes('style="height:');
    assert.equal(hasChartBarStyle, expectCharts, `Chart presence mismatch for ${role}`);
  }

  // CUSTOMER / USER must use 3-column KPI grid and render 3 KPI tiles (6x rounded-xl/2xl etc. -> 3 cards)
  for (const customerRole of ['CUSTOMER', 'USER']) {
    const html = renderToStaticMarkup(React.createElement(OverviewLoadingSkeleton, { role: customerRole }));
    assert.ok(
      html.includes('sm:grid-cols-3'),
      `${customerRole} overview skeleton must use 3-column KPI grid matching CustomerOverview`
    );
    // Extract the KPI row HTML chunk: 3 stat cards have 3 icon squares of class "h-7 w-7 sm:h-8 sm:w-8 rounded-xl"
    const kpiIcons = html.match(/h-7 w-7 sm:h-8 sm:w-8 rounded-xl/g) || [];
    assert.equal(kpiIcons.length, 3, `${customerRole} must render exactly 3 KPI skeleton cards (got ${kpiIcons.length})`);
  }

  // RECEPTIONIST & ACCOUNTANT have 7 KPI cards (4 + 3)
  for (const role7 of ['RECEPTIONIST', 'ACCOUNTANT']) {
    const html = renderToStaticMarkup(React.createElement(OverviewLoadingSkeleton, { role: role7 }));
    const kpiIcons = html.match(/h-7 w-7 sm:h-8 sm:w-8 rounded-xl/g) || [];
    assert.equal(kpiIcons.length, 7, `${role7} must render exactly 7 KPI skeleton cards`);
  }

  // SUPER_ADMIN & ADMIN have 8 KPI cards (4 + 4)
  for (const role8 of ['SUPER_ADMIN', 'ADMIN']) {
    const html = renderToStaticMarkup(React.createElement(OverviewLoadingSkeleton, { role: role8 }));
    const kpiIcons = html.match(/h-7 w-7 sm:h-8 sm:w-8 rounded-xl/g) || [];
    assert.equal(kpiIcons.length, 8, `${role8} must render exactly 8 KPI skeleton cards`);
  }
});

test('Batch 1 Guard: SlideshowCms, Technician, Courier, and DashboardLayout Bell skeletons maintain ARIA, tokens, and exports', () => {
  const cmsListHtml = renderToStaticMarkup(React.createElement(SlideshowCmsListSkeleton, { rows: 3 }));
  assert.ok(cmsListHtml.includes('role="status"'));
  assert.ok(cmsListHtml.includes('aria-busy="true"'));
  assert.ok(cmsListHtml.includes('motion-reduce:animate-none'));
  assert.ok(cmsListHtml.includes('class="sr-only"'));

  const cmsFullHtml = renderToStaticMarkup(React.createElement(SlideshowCmsSkeleton, { rows: 3 }));
  assert.ok(cmsFullHtml.includes('role="status"'));
  assert.ok(cmsFullHtml.includes('aria-busy="true"'));
  assert.ok(cmsFullHtml.includes('motion-reduce:animate-none'));

  const cmsStatsHtml = renderToStaticMarkup(React.createElement(SlideshowCmsStatsSkeleton));
  assert.ok(cmsStatsHtml.includes('aria-hidden="true"'));
  assert.ok(cmsStatsHtml.includes('bg-[var(--surface)]'));

  const cmsFiltersHtml = renderToStaticMarkup(React.createElement(SlideshowCmsFiltersSkeleton));
  assert.ok(cmsFiltersHtml.includes('aria-hidden="true"'));
  assert.ok(cmsFiltersHtml.includes('bg-[var(--surface)]'));

  for (const el of [
    React.createElement(TechnicianOverviewSkeleton),
    React.createElement(TechnicianRepairsSkeleton),
    React.createElement(TechnicianTransfersSkeleton),
    React.createElement(TechnicianTableSkeleton),
    React.createElement(CourierMetricsSkeleton),
    React.createElement(CourierRecordsSkeleton, { rows: 3 }),
  ]) {
    const html = renderToStaticMarkup(el);
    assert.ok(html.includes('role="status"'));
    assert.ok(html.includes('aria-busy="true"'));
    assert.ok(html.includes('motion-reduce:animate-none'));
    assert.ok(html.includes('aria-hidden="true"'));
    assert.ok(html.includes('bg-[var(--skeleton-bg)]'));
  }

  // DashboardLayout Notification Bell uses badgeStatus === 'loading' + SkeletonRegion + SkeletonList
  const layoutSrc = read('src/components/DashboardLayout.tsx');
  assert.ok(layoutSrc.includes('status: badgeStatus'), 'DashboardLayout must read status from useNavigationBadges');
  assert.ok(
    layoutSrc.includes("badgeStatus === 'loading'") && layoutSrc.includes('<SkeletonList'),
    'DashboardLayout Notification Bell must render SkeletonList when badgeStatus === loading'
  );
  assert.ok(
    layoutSrc.includes('All caught up!'),
    'DashboardLayout must keep existing empty-notifications fallback unchanged'
  );
});

const BATCH2_APP_FILES = [
  'src/pages/dashboard/Overview.tsx',
  'src/components/dashboard/overview/OverviewStatCard.tsx',
  'src/components/dashboard/overview/OverviewHeader.tsx',
  'src/components/dashboard/overview/AdminOverview.tsx',
  'src/components/dashboard/overview/SuperAdminOverview.tsx',
  'src/components/dashboard/overview/ManagerOverview.tsx',
  'src/components/dashboard/overview/HeadTechnicianOverview.tsx',
  'src/components/dashboard/overview/ReceptionistOverview.tsx',
  'src/components/dashboard/overview/AccountantOverview.tsx',
  'src/components/dashboard/overview/TechnicianOverview.tsx',
  'src/components/dashboard/overview/InventoryManagerOverview.tsx',
  'src/components/dashboard/overview/CustomerOverview.tsx',
  'src/pages/dashboard/Repairs.tsx',
  'src/pages/dashboard/ManagerDashboard.tsx',
  'src/pages/dashboard/RepairDetails.tsx',
  'src/pages/dashboard/NewRepair.tsx',
  'src/pages/dashboard/RepairPrices.tsx',
  'src/components/repair/SendSmsModal.tsx',
  'src/components/repair/RepairRecordDetail.tsx',
  'src/components/repair/RepairPrintReportModal.tsx',
  'src/components/repair/SearchableCatalogCombobox.tsx',
  'src/components/repair/ServiceSlipModal.tsx',
  'src/components/repair/EditRepairModal.tsx',
  'src/components/repair/UpdateCourierModal.tsx',
  'src/components/repair/WorkorderDrawer.tsx',
  'src/components/repair-prices/RepairPricesExportModal.tsx',
  'src/components/repair-prices/RepairPricesImportModal.tsx',
];

function extractExportBlock(src: string, exportName: string): string {
  const marker = `export function ${exportName}(`;
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, `Missing export ${exportName} in SkeletonLoaders.tsx`);
  const nextExport = src.indexOf('\nexport ', start + marker.length);
  return nextExport === -1 ? src.slice(start) : src.slice(start, nextExport);
}

test('Batch 2 Guard: Batch 2 SkeletonLoaders exports use tokens, zero hardcoded colors, and proper ARIA/motion guards', () => {
  const loadersSrc = read('src/components/common/SkeletonLoaders.tsx');
  const batch2ExportNames = [
    'StatCardSkeleton',
    'TableSkeleton',
    'ChartSkeleton',
    'RepairsDashboardSkeleton',
    'CommunicationNotesSkeleton',
    'RepairDetailsSkeleton',
    'SmsNotificationModalSkeleton',
    'RepairPricesDashboardSkeleton',
    'ManagerWorkloadTrackerSkeleton',
  ];

  for (const name of batch2ExportNames) {
    const fnSrc = extractExportBlock(loadersSrc, name);
    const colorMatches = fnSrc.match(HARDCODED_COLOR_RE);
    assert.equal(colorMatches, null, `${name} contains forbidden color classes: ${colorMatches?.join(', ')}`);

    const literalMatches = fnSrc.match(HEX_OR_RGB_RE);
    assert.equal(literalMatches, null, `${name} must not contain inline hex or rgb/rgba color literals: ${literalMatches?.join(', ')}`);

    assert.doesNotMatch(fnSrc, /\banimate-pulse\b/, `${name} must use <Skeleton /> rather than ad-hoc animate-pulse`);

    const fnLines = fnSrc.split('\n');
    for (let idx = 0; idx < fnLines.length; idx++) {
      const line = fnLines[idx];
      if (/['"`][^'"`]*(?<!-)\bborder\b(?!-)[^'"`]*['"`]/.test(line)) {
        const windowBlock = fnLines.slice(idx, idx + 5).join(' ');
        assert.match(
          windowBlock,
          /border-\[var\(--|border-0|border-transparent/,
          `${name} has standalone border without a semantic border token: ${line.trim()}`
        );
      }
    }
  }

  // StatCardSkeleton SSR check
  const statHtml = renderToStaticMarkup(React.createElement(StatCardSkeleton));
  assert.equal(statHtml.match(HARDCODED_COLOR_RE), null);
  assert.ok(statHtml.includes('aria-hidden="true"'));
  assert.ok(statHtml.includes('bg-[var(--surface)]'));
  assert.ok(statHtml.includes('bg-[var(--skeleton-bg)]'));
  assert.ok(statHtml.includes('motion-reduce:animate-none'));

  // Status-bearing Batch 2 skeleton exports SSR check
  const statusElements: Array<{ name: string; element: React.ReactElement }> = [
    { name: 'TableSkeleton', element: React.createElement(TableSkeleton, { rows: 4, columns: 5 }) },
    { name: 'ChartSkeleton', element: React.createElement(ChartSkeleton) },
    {
      name: 'RepairsDashboardSkeleton (SUPER_ADMIN)',
      element: React.createElement(RepairsDashboardSkeleton, {
        rows: 5,
        canDelete: true,
        isRestrictedBasicTech: false,
        canSendSms: true,
      }),
    },
    {
      name: 'RepairsDashboardSkeleton (TECHNICIAN)',
      element: React.createElement(RepairsDashboardSkeleton, {
        rows: 4,
        canDelete: false,
        isRestrictedBasicTech: true,
        isCollapsed: true,
      }),
    },
    { name: 'CommunicationNotesSkeleton (full)', element: React.createElement(CommunicationNotesSkeleton) },
    {
      name: 'CommunicationNotesSkeleton (compact)',
      element: React.createElement(CommunicationNotesSkeleton, { compact: true, entries: 3 }),
    },
    { name: 'RepairDetailsSkeleton', element: React.createElement(RepairDetailsSkeleton) },
    { name: 'SmsNotificationModalSkeleton', element: React.createElement(SmsNotificationModalSkeleton) },
    {
      name: 'RepairPricesDashboardSkeleton (grid)',
      element: React.createElement(RepairPricesDashboardSkeleton, { viewMode: 'grid' }),
    },
    {
      name: 'RepairPricesDashboardSkeleton (list)',
      element: React.createElement(RepairPricesDashboardSkeleton, { viewMode: 'list' }),
    },
    { name: 'ManagerWorkloadTrackerSkeleton', element: React.createElement(ManagerWorkloadTrackerSkeleton) },
  ];

  for (const { name, element } of statusElements) {
    const html = renderToStaticMarkup(element);
    assert.equal(html.match(HARDCODED_COLOR_RE), null, `${name} rendered forbidden color classes`);
    assert.equal(html.match(HEX_OR_RGB_RE), null, `${name} rendered inline hex/rgb literals`);
    assert.equal((html.match(/role="status"/g) || []).length, 1, `${name} must expose exactly one role="status"`);
    assert.equal((html.match(/aria-busy="true"/g) || []).length, 1, `${name} must expose exactly one aria-busy="true"`);
    assert.equal((html.match(/class="sr-only"/g) || []).length, 1, `${name} must expose a single sr-only label`);
    assert.ok(html.includes('aria-hidden="true"'), `${name} visual skeleton elements must be hidden from screen readers`);
    assert.ok(html.includes('bg-[var(--skeleton-bg)]'), `${name} must use --skeleton-bg token`);
    assert.ok(html.includes('motion-reduce:animate-none'), `${name} must include motion-reduce:animate-none`);
  }
});

test('Batch 2 Guard: Batch 2 pages and components use reusable skeletons cleanly without ad-hoc skeleton markup', () => {
  for (const file of BATCH2_APP_FILES) {
    const src = read(file);
    const lines = src.split('\n');
    let printSheetIndent: number | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (printSheetIndent === null && /mts-a4-print-target|mts-thermal-receipt-sheet/.test(line)) {
        // Walk backward a couple of lines to find opening `<div` indentation
        let openIdx = i;
        while (openIdx > 0 && !/^\s*<div\b/.test(lines[openIdx])) openIdx--;
        printSheetIndent = lines[openIdx].search(/\S/);
        continue;
      }
      if (printSheetIndent !== null) {
        const closeMatch = line.match(/^(\s*)<\/div>/);
        if (closeMatch && closeMatch[1].length <= printSheetIndent) {
          printSheetIndent = null;
        }
        continue;
      }
      if (/keep-white|service-slip-root/.test(line)) continue;
      if (/^\s*(\/\/|\*|\{\/\*)/.test(line)) continue;

      // Allow deliberate loaded-state URGENT indicators (non-skeleton); ban any other animate-pulse
      if (/\banimate-pulse\b/.test(line)) {
        assert.match(
          line,
          /bg-rose-600|<Flame\b/,
          `${file}:${i + 1} uses ad-hoc animate-pulse outside loaded URGENT badge: ${line.trim()}`
        );
      }

      const colorMatches = line.match(HARDCODED_COLOR_RE);
      assert.equal(
        colorMatches,
        null,
        `${file}:${i + 1} contains forbidden neutral/light/dark color classes: ${colorMatches?.join(', ')}`
      );
    }
  }

  // OverviewStatCard uses shared <Skeleton /> inside an accessible status wrapper
  const statCardSrc = read('src/components/dashboard/overview/OverviewStatCard.tsx');
  assert.ok(statCardSrc.includes("from '@/components/ui/skeleton'"));
  assert.ok(statCardSrc.includes('<Skeleton '));
  assert.ok(statCardSrc.includes('role="status"') && statCardSrc.includes('aria-busy="true"'));
  assert.ok(statCardSrc.includes('motion-reduce:animate-none'));

  // OverviewHeader respects reduced motion on refresh spinner
  const headerSrc = read('src/components/dashboard/overview/OverviewHeader.tsx');
  assert.ok(headerSrc.includes('motion-reduce:animate-none'));

  // SearchableCatalogCombobox uses SkeletonRegion + Skeleton instead of Loader2
  const comboboxSrc = read('src/components/repair/SearchableCatalogCombobox.tsx');
  assert.ok(comboboxSrc.includes('<SkeletonRegion') && comboboxSrc.includes('<Skeleton'));
  assert.doesNotMatch(comboboxSrc, /\bLoader2\b/);

  // RepairPrintReportModal uses SkeletonRegion + SkeletonResponsiveTable instead of Loader2
  const printModalSrc = read('src/components/repair/RepairPrintReportModal.tsx');
  assert.ok(printModalSrc.includes('<SkeletonRegion') && printModalSrc.includes('<SkeletonResponsiveTable'));
  assert.doesNotMatch(printModalSrc, /\bLoader2\b/);

  // ManagerDashboard uses SkeletonRegion + SkeletonResponsiveTable with lg breakpoint (mobile cards < lg, table >= lg)
  const managerSrc = read('src/pages/dashboard/ManagerDashboard.tsx');
  assert.ok(managerSrc.includes('<SkeletonRegion') && managerSrc.includes('<SkeletonResponsiveTable'));
  assert.ok(managerSrc.includes('breakpoint="lg"'));
  assert.doesNotMatch(managerSrc, /<TableSkeleton\b/);

  // NewRepair inline phone lookup icon preserves aria-hidden & reduced motion
  const newRepairSrc = read('src/pages/dashboard/NewRepair.tsx');
  assert.match(newRepairSrc, /<Loader2[\s\S]{0,160}aria-hidden="true"[\s\S]{0,160}motion-reduce:animate-none/);
});

const BATCH3_APP_FILES = [
  'src/pages/technician/TechnicianOverview.tsx',
  'src/pages/technician/TechnicianRepairs.tsx',
  'src/pages/technician/TechnicianTransfers.tsx',
  'src/pages/technician/TechnicianHeader.tsx',
  'src/pages/dashboard/TechnicianDashboard.tsx',
  'src/pages/dashboard/TechnicianManager.tsx',
  'src/components/technician-manager/TechnicianOverviewTab.tsx',
  'src/components/technician-manager/TechnicianWorkloadTab.tsx',
  'src/components/technician-manager/RepairAssignmentsTab.tsx',
  'src/components/technician-manager/TransferRequestsTab.tsx',
  'src/components/technician-manager/PriorityManagementTab.tsx',
  'src/pages/dashboard/CustomerHub.tsx',
  'src/pages/dashboard/CustomerProfile.tsx',
  'src/pages/dashboard/CourierManagement.tsx',
  'src/components/courier/CourierDetailModal.tsx',
  'src/components/courier/CourierEditModal.tsx',
  'src/pages/dashboard/BatteryWarrantyManagement.tsx',
];

test('Batch 3 Guard: Batch 3 SkeletonLoaders exports use tokens, zero hardcoded colors, and proper ARIA/motion guards', () => {
  const loadersSrc = read('src/components/common/SkeletonLoaders.tsx');
  const batch3ExportNames = [
    'CustomerProfileRepairListSkeleton',
    'CustomerProfileSkeleton',
    'BatteryWarrantyMetricSkeleton',
    'BatteryWarrantyRecordsSkeleton',
    'CustomerHubRecordsSkeleton',
    'TechnicianDirectorySkeleton',
    'TechnicianManagerTransfersSkeleton',
    'TechnicianManagerWorkloadSkeleton',
    'TechnicianManagerAssignmentsSkeleton',
    'TechnicianManagerPrioritiesSkeleton',
  ];

  for (const name of batch3ExportNames) {
    const fnSrc = extractExportBlock(loadersSrc, name);
    const colorMatches = fnSrc.match(HARDCODED_COLOR_RE);
    assert.equal(colorMatches, null, `${name} contains forbidden color classes: ${colorMatches?.join(', ')}`);

    const literalMatches = fnSrc.match(HEX_OR_RGB_RE);
    assert.equal(literalMatches, null, `${name} must not contain inline hex or rgb/rgba color literals: ${literalMatches?.join(', ')}`);

    assert.doesNotMatch(fnSrc, /\banimate-pulse\b/, `${name} must use <Skeleton /> rather than ad-hoc animate-pulse`);

    const fnLines = fnSrc.split('\n');
    for (let idx = 0; idx < fnLines.length; idx++) {
      const line = fnLines[idx];
      if (/['"`][^'"`]*(?<!-)\bborder\b(?!-)[^'"`]*['"`]/.test(line)) {
        const windowBlock = fnLines.slice(idx, idx + 5).join(' ');
        assert.match(
          windowBlock,
          /border-\[var\(--|border-0|border-transparent/,
          `${name} has standalone border without a semantic border token: ${line.trim()}`
        );
      }
    }
  }

  // Decorative nested CustomerProfileRepairListSkeleton skips redundant role="status"
  const decorativeListHtml = renderToStaticMarkup(
    React.createElement(CustomerProfileRepairListSkeleton, { count: 2, decorativeOnly: true })
  );
  assert.equal((decorativeListHtml.match(/role="status"/g) || []).length, 0);
  assert.ok(decorativeListHtml.includes('aria-hidden="true"'));
  assert.ok(decorativeListHtml.includes('bg-[var(--skeleton-bg)]'));

  // Status-bearing Batch 3 skeleton exports SSR check
  const statusElements: Array<{ name: string; element: React.ReactElement }> = [
    {
      name: 'CustomerProfileRepairListSkeleton (standalone)',
      element: React.createElement(CustomerProfileRepairListSkeleton, { count: 3 }),
    },
    { name: 'CustomerProfileSkeleton', element: React.createElement(CustomerProfileSkeleton) },
    { name: 'BatteryWarrantyMetricSkeleton', element: React.createElement(BatteryWarrantyMetricSkeleton) },
    {
      name: 'BatteryWarrantyRecordsSkeleton (admin)',
      element: React.createElement(BatteryWarrantyRecordsSkeleton, { rows: 4, isSuperAdmin: false }),
    },
    {
      name: 'BatteryWarrantyRecordsSkeleton (super admin)',
      element: React.createElement(BatteryWarrantyRecordsSkeleton, { rows: 4, isSuperAdmin: true }),
    },
    {
      name: 'CustomerHubRecordsSkeleton (table)',
      element: React.createElement(CustomerHubRecordsSkeleton, { viewMode: 'table', rows: 4 }),
    },
    {
      name: 'CustomerHubRecordsSkeleton (cards)',
      element: React.createElement(CustomerHubRecordsSkeleton, { viewMode: 'cards', rows: 4 }),
    },
    {
      name: 'TechnicianDirectorySkeleton (desktop)',
      element: React.createElement(TechnicianDirectorySkeleton, { rows: 4, isCollapsed: false, hasDesktopTableRoom: true }),
    },
    {
      name: 'TechnicianDirectorySkeleton (narrow)',
      element: React.createElement(TechnicianDirectorySkeleton, { rows: 4, isCollapsed: true, hasDesktopTableRoom: false }),
    },
    {
      name: 'TechnicianManagerTransfersSkeleton',
      element: React.createElement(TechnicianManagerTransfersSkeleton, { rows: 4, isCollapsed: false }),
    },
    {
      name: 'TechnicianManagerWorkloadSkeleton (wide)',
      element: React.createElement(TechnicianManagerWorkloadSkeleton, { cards: 4, containerWidth: 960 }),
    },
    {
      name: 'TechnicianManagerWorkloadSkeleton (narrow)',
      element: React.createElement(TechnicianManagerWorkloadSkeleton, { cards: 4, containerWidth: 520 }),
    },
    {
      name: 'TechnicianManagerAssignmentsSkeleton',
      element: React.createElement(TechnicianManagerAssignmentsSkeleton, { rows: 4, isCollapsed: false }),
    },
    {
      name: 'TechnicianManagerPrioritiesSkeleton',
      element: React.createElement(TechnicianManagerPrioritiesSkeleton, { rows: 4, isCollapsed: false }),
    },
  ];

  for (const { name, element } of statusElements) {
    const html = renderToStaticMarkup(element);
    assert.equal(html.match(HARDCODED_COLOR_RE), null, `${name} rendered forbidden color classes`);
    assert.equal(html.match(HEX_OR_RGB_RE), null, `${name} rendered inline hex/rgb literals`);
    assert.equal((html.match(/role="status"/g) || []).length, 1, `${name} must expose exactly one role="status"`);
    assert.equal((html.match(/aria-busy="true"/g) || []).length, 1, `${name} must expose exactly one aria-busy="true"`);
    assert.equal((html.match(/class="sr-only"/g) || []).length, 1, `${name} must expose a single sr-only label`);
    assert.ok(html.includes('aria-hidden="true"'), `${name} visual skeleton elements must be hidden from screen readers`);
    assert.ok(html.includes('bg-[var(--skeleton-bg)]'), `${name} must use --skeleton-bg token`);
    assert.ok(html.includes('motion-reduce:animate-none'), `${name} must include motion-reduce:animate-none`);
  }
});

test('Batch 3 Guard: Batch 3 pages and components use reusable skeletons cleanly without ad-hoc skeleton markup', () => {
  for (const file of BATCH3_APP_FILES) {
    const src = read(file);
    const lines = src.split('\n');
    let printSheetIndent: number | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (
        printSheetIndent === null &&
        /mts-a4-print-target|mts-thermal-receipt-sheet|id="printable-waybill"/.test(line)
      ) {
        let openIdx = i;
        while (openIdx > 0 && !/^\s*<div\b/.test(lines[openIdx])) openIdx--;
        printSheetIndent = lines[openIdx].search(/\S/);
        continue;
      }
      if (printSheetIndent !== null) {
        const closeMatch = line.match(/^(\s*)<\/div>/);
        if (closeMatch && closeMatch[1].length <= printSheetIndent) {
          printSheetIndent = null;
        }
        continue;
      }
      if (/keep-white|service-slip-root/.test(line)) continue;
      if (/^\s*(\/\/|\*|\{\/\*)/.test(line)) continue;

      // Allow deliberate loaded-state live/urgent indicators (non-skeleton); ban any ad-hoc skeleton animate-pulse
      if (/\banimate-pulse\b/.test(line)) {
        assert.match(
          line,
          /bg-rose-600|w-2 h-2 rounded-full bg-\[var\(--ok\)\]|border-\[var\(--warn\)\]\/30/,
          `${file}:${i + 1} uses ad-hoc animate-pulse outside loaded status indicator: ${line.trim()}`
        );
      }

      const colorMatches = line.match(HARDCODED_COLOR_RE);
      assert.equal(
        colorMatches,
        null,
        `${file}:${i + 1} contains forbidden neutral/light/dark color classes: ${colorMatches?.join(', ')}`
      );
    }
  }

  // TechnicianOverview attendance overview skeleton wraps shapes cleanly in SkeletonRegion
  const techOverviewSrc = read('src/pages/technician/TechnicianOverview.tsx');
  assert.ok(techOverviewSrc.includes('<SkeletonRegion') && techOverviewSrc.includes('Loading attendance overview...'));

  // TechnicianRepairs remarks modal uses SkeletonList inside SkeletonRegion instead of Loader2 spinner
  const techRepairsSrc = read('src/pages/technician/TechnicianRepairs.tsx');
  assert.ok(techRepairsSrc.includes('<SkeletonRegion') && techRepairsSrc.includes('<SkeletonList'));
  assert.doesNotMatch(techRepairsSrc, /Loading remarks\.\.\./);

  // PriorityManagementTab KPI skeleton uses SkeletonRegion + semantic card tokens
  const priorityTabSrc = read('src/components/technician-manager/PriorityManagementTab.tsx');
  assert.ok(priorityTabSrc.includes('<SkeletonRegion') && priorityTabSrc.includes('Loading priority summary cards...'));
  assert.doesNotMatch(priorityTabSrc, /mts-surface-card border-border/);

  // CustomerHub KPI inline Skeleton metrics have accessible status wrappers
  const customerHubSrc = read('src/pages/dashboard/CustomerHub.tsx');
  assert.equal((customerHubSrc.match(/aria-label="Loading (?:total customers|added today|added this month|customers with repairs) count"/g) || []).length, 4);

  // CourierDetailModal activity timeline uses SkeletonRegion and standard --skeleton-bg contrast tokens
  const courierDetailSrc = read('src/components/courier/CourierDetailModal.tsx');
  assert.ok(courierDetailSrc.includes('<SkeletonRegion') && courierDetailSrc.includes('Loading shipment activity timeline...'));
  assert.doesNotMatch(courierDetailSrc, /<Skeleton[^>]*bg-\[var\(--line\)\]/);
});


