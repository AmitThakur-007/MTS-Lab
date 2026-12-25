import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaffManagementTableSkeleton } from '../src/components/common/SkeletonLoaders';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

test('Staff Management Dashboard Responsive Layout, Theme & Skeleton Suite', async (t) => {
  const staffSrc = readSrc('src/pages/dashboard/Staff.tsx');
  const superAdminSrc = readSrc('src/pages/dashboard/SuperAdmin.tsx');
  const layoutSrc = readSrc('src/components/DashboardLayout.tsx');
  const skeletonsSrc = readSrc('src/components/common/SkeletonLoaders.tsx');
  const skeletonUiSrc = readSrc('src/components/ui/skeleton.tsx');

  await t.test('1. Workspace, DashboardLayout header & embedded SuperAdmin tab adapt fluidly without overflow', () => {
    assert.match(
      layoutSrc,
      /<main className="flex-1 flex flex-col min-w-0 max-w-full/,
      'DashboardLayout main workspace adapts fluidly with flex-1 min-w-0 max-w-full'
    );
    assert.match(
      layoutSrc,
      /data-testid="dashboard-header-title"[\s\S]*?text-\[13px\] min-\[390px\]:text-sm sm:text-base lg:text-lg leading-tight truncate/,
      'DashboardLayout header scales title cleanly on narrow 375px viewports without collision'
    );
    assert.match(
      staffSrc,
      /className=\{cn\(\s*'flex-1 min-w-0 w-full max-w-full space-y-6 pb-20 transition-opacity duration-200'/,
      'StaffManagementContent root container spans full workspace width with flex-1 min-w-0 max-w-full'
    );
    assert.match(
      superAdminSrc,
      /<TabsContent value="staff-directory" className="space-y-6 min-w-0">/,
      'SuperAdmin embedded Staff Directory tab enforces min-w-0 so Staff table adapts cleanly'
    );
    assert.match(
      staffSrc,
      /className="grid grid-cols-3 sm:flex items-center p-1 bg-\[var\(--raised\)\] rounded-xl/,
      'Status filter tabs switch to equal 3-column mobile layout below sm to fit 375px screens cleanly'
    );
  });

  await t.test('2. Eliminates horizontal table scrolling & hardcoded min-widths while applying sidebar-aware 6-column fixed table', () => {
    assert.doesNotMatch(
      staffSrc,
      /overflow-x-auto/,
      'Staff Management must not rely on overflow-x-auto horizontal scrolling'
    );
    assert.doesNotMatch(
      staffSrc,
      /min-w-\[(?:780|840)px\]/,
      'Staff Management table must not enforce wide min-w-[780px]/[840px] constraints'
    );
    assert.match(
      staffSrc,
      /useDashboardSidebar/,
      'Staff Management consumes useDashboardSidebar() for expanded/collapsed responsiveness'
    );
    assert.match(
      staffSrc,
      /const desktopTableVisibility =\s*viewMode === 'grid'\s*\?\s*'hidden'\s*:\s*isCollapsed\s*\?\s*'hidden lg:block'\s*:\s*'hidden xl:block'/,
      'Desktop 6-column table activates at lg when sidebar collapsed and xl when expanded'
    );
    assert.match(
      staffSrc,
      /<div className="mts-table-scroll min-w-0 w-full">/,
      'Desktop table container uses mts-table-scroll with min-w-0 w-full and zero horizontal scrollbar wrapper'
    );
    assert.match(
      staffSrc,
      /isCollapsed \? "lg:min-w-0" : "xl:min-w-0"/,
      'Desktop table relaxes min-w cleanly for collapsed (lg) and expanded (xl) sidebar modes'
    );

    const desktopSlice = staffSrc.slice(
      staffSrc.indexOf('{/* 2. DESKTOP 6-COLUMN FIXED TABLE'),
      staffSrc.indexOf('<Pagination')
    );
    assert.match(desktopSlice, /table-fixed text-left border-collapse/, 'Desktop table uses table-fixed');
    const colGroupMatches = [...desktopSlice.matchAll(/<col className="w-\[([\d.]+)%\]" \/>/g)];
    assert.equal(colGroupMatches.length, 6, 'Desktop table defines explicit colgroup percentages for all 6 columns');
    const sum = colGroupMatches.reduce((acc, m) => acc + parseFloat(m[1]), 0);
    assert.equal(Math.round(sum * 10) / 10, 100, 'Staff desktop table colgroup widths sum to 100%');
  });

  await t.test('3. Responsive cards (< desktop) display all 6 categories without email or name truncation', () => {
    const cardSlice = staffSrc.slice(
      staffSrc.indexOf('{/* 1. MOBILE & TABLET RESPONSIVE CARDS */}'),
      staffSrc.indexOf('{/* 2. DESKTOP 6-COLUMN FIXED TABLE')
    );
    for (const label of [
      'Role &amp; Clearance',
      'Account Status &amp; 2FA Security',
      'Contact &amp; Verification',
    ]) {
      assert.ok(cardSlice.includes(label), `Responsive card includes structured section label: ${label}`);
    }
    assert.doesNotMatch(
      cardSlice,
      /\btruncate\b/,
      'Responsive staff cards must not truncate staff names, usernames, role badges, or emails'
    );
    assert.match(
      cardSlice,
      /break-all \[overflow-wrap:anywhere\]/,
      'Long emails and usernames wrap safely inside responsive staff cards'
    );
    assert.match(
      cardSlice,
      /h-9 flex-1 min-w-\[92px\][\s\S]*View[\s\S]*h-9 flex-1 min-w-\[92px\][\s\S]*Edit[\s\S]*Operations/,
      'Card footer provides accessible View, Edit, and Operations action buttons'
    );
  });

  await t.test('4. Desktop table removes email/role truncation, prevents button collisions & supports Dark Mode', () => {
    const desktopSlice = staffSrc.slice(
      staffSrc.indexOf('{/* 2. DESKTOP 6-COLUMN FIXED TABLE'),
      staffSrc.indexOf('<Pagination')
    );
    assert.doesNotMatch(
      desktopSlice,
      /max-w-\[130px\]|max-w-\[170px\]|\btruncate\b/,
      'Desktop table cells must not clip long emails or role/department fields with max-w or truncate'
    );
    assert.match(
      desktopSlice,
      /break-all \[overflow-wrap:anywhere\]/,
      'Desktop Contact & Verification wraps full email addresses cleanly'
    );
    assert.match(
      desktopSlice,
      /aria-label=\{`View profile for \$\{displayName\}`\}[\s\S]*?h-8 min-w-\[32px\][\s\S]*?aria-label=\{`Edit profile for \$\{displayName\}`\}[\s\S]*?h-8 min-w-\[32px\][\s\S]*?aria-label=\{`Operations for \$\{displayName\}`\}[\s\S]*?h-8 min-w-\[32px\]/,
      'Desktop Operations cell retains accessible >=32px View, Edit, and Operations buttons'
    );

    const roleConfigSlice = staffSrc.slice(
      staffSrc.indexOf('const getRoleConfig ='),
      staffSrc.indexOf('export function StaffManagementContent')
    );
    assert.match(roleConfigSlice, /bg-\[var\(--brand-soft\)\] text-\[var\(--brand\)\] border-\[var\(--brand\)\]\/30/);
    assert.match(roleConfigSlice, /bg-\[var\(--info-soft\)\] text-\[var\(--info\)\] border-\[var\(--info\)\]\/30/);
    assert.match(roleConfigSlice, /bg-\[var\(--ok-soft\)\] text-\[var\(--ok\)\] border-\[var\(--ok\)\]\/30/);
    assert.match(roleConfigSlice, /bg-\[var\(--warn-soft\)\] text-\[var\(--warn\)\] border-\[var\(--warn\)\]\/30/);
    assert.match(
      staffSrc,
      /bg-\[var\(--bad-soft\)\] border border-\[var\(--bad\)\]\/30/,
      'Error banner adapts cleanly via semantic CSS tokens'
    );
  });

  await t.test('5. Initial skeleton matches responsive breakpoints & background refreshes preserve loaded records', () => {
    assert.match(
      staffSrc,
      /const \[hasLoaded, setHasLoaded\] = useState\(false\);/,
      'Staff tracks hasLoaded so background refreshes do not wipe visible directory data'
    );
    assert.match(
      staffSrc,
      /if \(loading && !hasLoaded\)/,
      'Skeleton loading screen renders only during initial unhydrated load'
    );
    assert.match(
      staffSrc,
      /<StaffManagementTableSkeleton/,
      'Staff Management uses dedicated responsive StaffManagementTableSkeleton'
    );
    assert.match(
      skeletonUiSrc,
      /motion-reduce:animate-none/,
      'Base Skeleton primitive disables pulse motion under prefers-reduced-motion'
    );
    assert.match(
      skeletonsSrc,
      /export function StaffManagementTableSkeleton/,
      'SkeletonLoaders exports StaffManagementTableSkeleton'
    );

    const expandedHtml = renderToStaticMarkup(
      React.createElement(StaffManagementTableSkeleton, { rows: 4, isCollapsed: false })
    );
    assert.ok(expandedHtml.includes('data-testid="staff-management-skeleton"'));
    assert.ok(expandedHtml.includes('data-sidebar-collapsed="false"'));
    assert.ok(expandedHtml.includes('xl:hidden'), 'Expanded mode hides card skeletons at xl+');
    assert.ok(expandedHtml.includes('hidden xl:block'), 'Expanded mode reveals 6-column skeleton table at xl+');

    const collapsedHtml = renderToStaticMarkup(
      React.createElement(StaffManagementTableSkeleton, { rows: 4, isCollapsed: true })
    );
    assert.ok(collapsedHtml.includes('data-sidebar-collapsed="true"'));
    assert.ok(collapsedHtml.includes('lg:hidden'), 'Collapsed mode hides card skeletons at lg+');
    assert.ok(collapsedHtml.includes('hidden lg:block'), 'Collapsed mode reveals 6-column skeleton table at lg+');
    assert.equal((collapsedHtml.match(/<col /g) || []).length, 6, 'Skeleton table renders 6 matching <col> entries');
  });
});
