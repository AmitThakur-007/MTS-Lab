import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SuperAdminAuditTableSkeleton } from '../src/components/common/SkeletonLoaders';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

test('Super Admin Dashboard & Audit Table Responsive Layout, Theme & Skeleton Suite', async (t) => {
  const superAdminSrc = readSrc('src/pages/dashboard/SuperAdmin.tsx');
  const layoutSrc = readSrc('src/components/DashboardLayout.tsx');
  const skeletonsSrc = readSrc('src/components/common/SkeletonLoaders.tsx');
  const skeletonUiSrc = readSrc('src/components/ui/skeleton.tsx');

  await t.test('1. Workspace, DashboardLayout header & dropdowns prevent overflow on 375px-1920px+ viewports', () => {
    assert.match(
      layoutSrc,
      /<main className="flex-1 flex flex-col min-w-0 max-w-full/,
      'DashboardLayout main workspace adapts fluidly with flex-1 min-w-0 max-w-full'
    );
    assert.match(
      layoutSrc,
      /className="hidden sm:flex items-center justify-center[\s\S]*?aria-label="Workspace Help and Shortcuts"/,
      'Header Help button moves inside Account Menu below sm so 375px-430px titles keep clear space'
    );
    assert.match(
      layoutSrc,
      /w-56 max-w-\[calc\(100vw-24px\)\]/,
      'Theme selector dropdown width is bounded to viewport'
    );
    assert.match(
      layoutSrc,
      /w-64 max-w-\[calc\(100vw-24px\)\]/,
      'User account dropdown width is bounded to viewport'
    );
    assert.match(
      superAdminSrc,
      /className="flex-1 min-w-0 w-full max-w-full space-y-6 sm:space-y-8 pb-20"/,
      'SuperAdmin root container spans full workspace width with zero redundant mobile px padding'
    );
    assert.match(
      superAdminSrc,
      /className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4/,
      'SuperAdmin header banner stacks below lg and wraps cleanly'
    );
  });

  await t.test('2. Eliminates horizontal table scrolling & hardcoded min-widths while preserving sidebar-aware adaptation', () => {
    assert.doesNotMatch(
      superAdminSrc,
      /min-w-\[(?:780|840)px\]/,
      'SuperAdmin table must not enforce wide min-w-[780px]/[840px] widths'
    );
    assert.match(
      superAdminSrc,
      /className="hidden xl:block mts-table-scroll min-w-0 w-full"/,
      'Full 7-column desktop table is active at xl+ inside mts-table-scroll'
    );
    assert.match(
      superAdminSrc,
      /className="w-full min-w-0 xl:min-w-0 table-fixed text-left text-xs border-collapse"/,
      'Desktop table uses table-fixed with zero overflow min-width'
    );
    assert.match(
      superAdminSrc,
      /useDashboardSidebar/,
      'SuperAdmin consumes useDashboardSidebar() for expanded/collapsed spacing'
    );
    assert.match(
      superAdminSrc,
      /const desktopEdgePad = isCollapsed \? 'px-2\.5 2xl:px-3\.5' : 'px-2 xl:px-2\.5 2xl:px-3'/,
      'Desktop table adjusts horizontal cell padding dynamically when sidebar collapses/expands'
    );

    const desktopTableSlice = superAdminSrc.slice(
      superAdminSrc.indexOf('<table className="w-full min-w-0 xl:min-w-0 table-fixed'),
      superAdminSrc.indexOf('</table>')
    );
    const colGroupMatches = [...desktopTableSlice.matchAll(/<col className="w-\[([\d.]+)%\]" \/>/g)];
    // Two colgroup branches: 8 cols (isSuperAdmin checkbox + 7 fields) + 7 cols (non-SuperAdmin) = 15 <col> tags
    assert.equal(colGroupMatches.length, 15, 'Desktop table defines explicit colgroup percentages for both Super Admin and standard branches');
    const superAdminSum = colGroupMatches.slice(0, 8).reduce((s, m) => s + parseFloat(m[1]), 0);
    const standardSum = colGroupMatches.slice(8, 15).reduce((s, m) => s + parseFloat(m[1]), 0);
    assert.equal(Math.round(superAdminSum * 10) / 10, 100, 'Super Admin colgroup widths sum to 100%');
    assert.equal(Math.round(standardSum * 10) / 10, 100, 'Standard colgroup widths sum to 100%');
  });

  await t.test('3. Mobile & Tablet (<1280px) card grid presents all 7 fields with clean wrapping & accessible actions', () => {
    assert.match(
      superAdminSrc,
      /className="xl:hidden"/,
      'SuperAdmin renders dedicated responsive card grid below xl (<1280px)'
    );
    assert.match(
      superAdminSrc,
      /className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0"/,
      'Card grid uses 1 column on mobile phones and 2 columns on tablets'
    );

    const cardSlice = superAdminSrc.slice(
      superAdminSrc.indexOf('/* Mobile & Tablet (< 1280px / xl)'),
      superAdminSrc.indexOf('/* Laptop & Desktop (>= 1280px / xl)')
    );
    for (const label of ['Action', 'Timestamp', 'Actor / Role', 'Resource', 'Details', 'IP / Device', 'Actions']) {
      assert.ok(cardSlice.includes(label), `Mobile/tablet card view explicitly labels field: ${label}`);
    }
    assert.match(cardSlice, /break-all \[overflow-wrap:anywhere\]/, 'Long emails & resource IDs wrap cleanly in cards');
    assert.match(cardSlice, /h-9 w-9 p-0 rounded-xl/, 'Card View/Delete buttons meet >=32px accessible touch target');
  });

  await t.test('4. Desktop table fixes cell truncation, JSON details formatting, role badge stacking & Dark Mode', () => {
    const desktopSlice = superAdminSrc.slice(
      superAdminSrc.indexOf('/* Laptop & Desktop (>= 1280px / xl)'),
      superAdminSrc.indexOf('Pagination footer')
    );

    assert.doesNotMatch(
      desktopSlice,
      /max-w-\[(?:90|120|140|260)px\]/,
      'Desktop table removes narrow fixed-pixel max-w truncation caps'
    );
    assert.doesNotMatch(
      desktopSlice,
      /<th[^>]*whitespace-nowrap/,
      'Desktop table headers do not force whitespace-nowrap'
    );
    assert.match(
      desktopSlice,
      /break-all \[overflow-wrap:anywhere\]/,
      'Actor email and resource ID wrap cleanly without overflowing table cells'
    );
    assert.match(
      desktopSlice,
      /formatAuditDetails/,
      'Details column formats JSON payloads into readable key/value pairs'
    );
    assert.match(
      desktopSlice,
      /line-clamp-3/,
      'Details cell applies controlled 3-line clamp while Eye modal preserves full payload inspection'
    );
    assert.match(
      desktopSlice,
      /h-8 w-8 p-0 rounded-lg/,
      'Desktop action buttons preserve >=32px x 32px target dimensions'
    );

    // Semantic action badges & Purge Audit Log
    assert.match(superAdminSrc, /bg-\[var\(--ok-soft\)\]/, 'Action success badge uses semantic ok-soft token');
    assert.match(superAdminSrc, /bg-\[var\(--bad-soft\)\]/, 'Action failure badge uses semantic bad-soft token');
    assert.match(superAdminSrc, /bg-\[var\(--warn-soft\)\]/, 'Action warning/OTP badge uses semantic warn-soft token');
    assert.match(superAdminSrc, /py-0 gap-0 rounded-3xl sm:rounded-\[32px\]/, 'Cards strip stray default py-4 gap-4 spacing');
    assert.match(superAdminSrc, /grid grid-cols-1 min-\[420px\]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6/, 'Search filter bar adapts cleanly across phone, tablet, and desktop');
    assert.match(superAdminSrc, /whitespace-pre-wrap break-words \[overflow-wrap:anywhere\]/, 'Log inspection modal wraps long JSON blocks without overflow');
  });

  await t.test('5. Preserves Super Admin RBAC, deletion dialogs, 15/page audit pagination & DEFAULT_DASHBOARD_PAGE_SIZE tabs', () => {
    assert.ok(superAdminSrc.includes("const isSuperAdmin = user?.role === 'SUPER_ADMIN'"));
    assert.ok(superAdminSrc.includes('{isSuperAdmin && ('));
    assert.ok(superAdminSrc.includes('isSingleDeleteOpen'));
    assert.ok(superAdminSrc.includes('isBulkDeleteOpen'));
    assert.ok(superAdminSrc.includes('isClearLogsOpen'));
    assert.ok(superAdminSrc.includes('PERMANENTLY_DELETE'));
    assert.ok(superAdminSrc.includes('useState(15)') && superAdminSrc.includes('auditLimit'));
    assert.ok(superAdminSrc.includes('DEFAULT_DASHBOARD_PAGE_SIZE') && superAdminSrc.includes('<Pagination'));
  });

  await t.test('6. SuperAdminAuditTableSkeleton matches responsive views, preserves loaded rows on refresh & renders cleanly in SSR', () => {
    assert.match(superAdminSrc, /hasAuditLoaded/, 'SuperAdmin tracks initial load completion');
    assert.match(superAdminSrc, /const showAuditSkeleton = auditLoading && !hasAuditLoaded;/);
    assert.match(superAdminSrc, /const isAuditRefreshing = auditLoading && hasAuditLoaded;/);
    assert.match(superAdminSrc, /<SuperAdminAuditTableSkeleton[\s\S]*isSuperAdmin=\{isSuperAdmin\}[\s\S]*isCollapsed=\{isCollapsed\}/);

    assert.match(skeletonUiSrc, /motion-reduce:animate-none/, 'Base Skeleton honors prefers-reduced-motion');
    assert.match(skeletonsSrc, /export function SuperAdminAuditTableSkeleton/, 'SkeletonLoaders exports SuperAdminAuditTableSkeleton');

    const superAdminMarkup = renderToStaticMarkup(
      React.createElement(SuperAdminAuditTableSkeleton, {
        rows: 4,
        isSuperAdmin: true,
        isCollapsed: false,
      })
    );
    assert.ok(superAdminMarkup.includes('role="status"'), 'Skeleton exposes accessible status role');
    assert.ok(superAdminMarkup.includes('xl:hidden grid grid-cols-1 md:grid-cols-2'), 'Skeleton renders 1-col/2-col card grid below xl');
    assert.ok(superAdminMarkup.includes('hidden xl:block'), 'Skeleton renders fixed desktop table at xl+');
    assert.ok(superAdminMarkup.includes('data-sidebar-collapsed="false"'));
    assert.ok(superAdminMarkup.includes('data-super-admin="true"'));
    assert.ok(superAdminMarkup.includes('<colgroup>'), 'Skeleton mirrors desktop colgroup proportions');

    const collapsedNonAdminMarkup = renderToStaticMarkup(
      React.createElement(SuperAdminAuditTableSkeleton, {
        rows: 4,
        isSuperAdmin: false,
        isCollapsed: true,
      })
    );
    assert.ok(collapsedNonAdminMarkup.includes('data-sidebar-collapsed="true"'));
    assert.ok(collapsedNonAdminMarkup.includes('data-super-admin="false"'));
    assert.ok(collapsedNonAdminMarkup.includes('w-[23%]'), 'Non-SuperAdmin skeleton colgroup removes checkbox column');
  });
});
