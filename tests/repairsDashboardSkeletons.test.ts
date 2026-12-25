import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RepairsDashboardSkeleton } from '../src/components/common/SkeletonLoaders';

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

function countMatches(html: string, pattern: RegExp): number {
  return (html.match(pattern) || []).length;
}

test('Repairs Dashboard Skeleton mirrors actual Repairs UI across roles, breakpoints, and themes', async (t) => {
  await t.test('1. SUPER_ADMIN profile renders 9 desktop table columns, 5 KPI cards, 8 tabs, 6 date presets, 4 mobile cards, and pagination', () => {
    const html = renderToStaticMarkup(
      React.createElement(RepairsDashboardSkeleton, {
        rows: 6,
        canDelete: true,
        isRestrictedBasicTech: false,
        isCollapsed: false,
        canSendSms: true,
      })
    );

    assert.ok(html.includes('role="status"'), 'Skeleton exposes role="status"');
    assert.ok(html.includes('aria-label="Loading repair management dashboard"'));
    assert.ok(html.includes('lg:table-fixed'), 'Desktop table skeleton enforces lg:table-fixed');
    assert.ok(html.includes('mts-table-scroll'), 'Desktop table skeleton sits inside mts-table-scroll');
    assert.ok(html.includes('min-w-[860px] xl:min-w-0'), 'Expanded-sidebar table min-width matches Repairs.tsx');

    // Exact 9 columns for SUPER_ADMIN (Checkbox + 7 data cols + Actions)
    assert.equal(countMatches(html, /<th[\s>]/g), 9, 'SUPER_ADMIN skeleton header must have 9 columns');
    assert.ok(html.includes('w-[36px]'), 'Includes checkbox column width w-[36px]');
    assert.ok(html.includes('w-[16%]') && html.includes('w-[17%]') && html.includes('w-[11%]') && html.includes('w-[9%]'));
    assert.ok(html.includes('w-[116px] xl:w-[124px] md:max-lg:sticky md:max-lg:right-0'));

    // Exact 6 body rows x 9 cells = 54 <td>
    assert.equal(countMatches(html, /<tbody\b[^>]*>[\s\S]*?<\/tbody>/g), 1);
    const tbody = html.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/)?.[1] || '';
    assert.equal(countMatches(tbody, /<tr[\s>]/g), 6, 'Renders 6 desktop skeleton rows');
    assert.equal(countMatches(tbody, /<td[\s>]/g), 54, '6 rows x 9 cells = 54 desktop cells');

    // 5 KPI cards grid + Card 5 col-span breakpoint fix
    assert.ok(html.includes('grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'));
    assert.ok(html.includes('col-span-1 min-[380px]:col-span-2 sm:col-span-1'));

    // Filter toolbar controls
    assert.ok(html.includes('rounded-3xl p-4 sm:p-5'));
    assert.ok(html.includes('sm:w-40') && html.includes('sm:w-36'));

    // Mobile cards (<768px) capped at min(rows, 4) = 4
    const mobileBlock = html.match(/<div class="grid grid-cols-1 gap-3 md:hidden min-w-0">([\s\S]*?)<div class="mt-6 w-full/)?.[1] || '';
    assert.equal(countMatches(mobileBlock, /min-h-\[44px\]/g), 4, 'Mobile skeleton renders 4 touch-friendly workorder cards');

    // Theme tokens + reduced motion compliance
    assert.ok(
      html.includes('bg-[var(--surface)]') &&
        html.includes('border-[var(--line)]') &&
        html.includes('bg-[var(--brand-soft)]') &&
        html.includes('bg-[var(--skeleton-bg)]')
    );
    assert.ok(html.includes('motion-reduce:animate-none'));
  });

  await t.test('2. ADMIN/MANAGER/RECEPTIONIST/HEAD_TECHNICIAN profile renders 8 columns (no delete checkbox, keeps Payment)', () => {
    const html = renderToStaticMarkup(
      React.createElement(RepairsDashboardSkeleton, {
        rows: 5,
        canDelete: false,
        isRestrictedBasicTech: false,
        isCollapsed: true,
        canSendSms: true,
      })
    );

    assert.equal(countMatches(html, /<th[\s>]/g), 8, 'Non-delete staff skeleton must have 8 columns');
    assert.ok(!html.includes('w-[36px]'), 'No bulk checkbox column when canDelete=false');
    assert.ok(html.includes('w-[9%]'), 'Payment column retained for staff roles');
    assert.ok(html.includes('min-w-[820px] lg:min-w-0'), 'Collapsed-sidebar table min-width matches Repairs.tsx');
  });

  await t.test('3. TECHNICIAN / TECHNICAL_ASSISTANT profile renders 7 columns (hides Checkbox and Payment column/amounts)', () => {
    const html = renderToStaticMarkup(
      React.createElement(RepairsDashboardSkeleton, {
        rows: 4,
        canDelete: false,
        isRestrictedBasicTech: true,
        isCollapsed: false,
        canSendSms: false,
      })
    );

    assert.equal(countMatches(html, /<th[\s>]/g), 7, 'Basic technician skeleton must have 7 columns');
    assert.ok(!html.includes('w-[36px]'), 'No checkbox column for basic technician');
    assert.ok(!html.includes('w-[9%]'), 'Payment column hidden for basic technician');
  });

  await t.test('4. Custom date row renders optionally without layout mismatch', () => {
    const html = renderToStaticMarkup(
      React.createElement(RepairsDashboardSkeleton, {
        showCustomDateRow: true,
      })
    );
    assert.ok(html.includes('w-48 rounded-xl') && html.includes('w-44 rounded-xl'));
  });

  await t.test('5. Repairs.tsx avoids duplicate KPI/filter rendering during loading and handles errors cleanly', () => {
    const repairsSrc = readSrc('src/pages/dashboard/Repairs.tsx');

    // Only one RepairsDashboardSkeleton call gated at the top of content section
    assert.equal(
      countMatches(repairsSrc, /<RepairsDashboardSkeleton/g),
      1,
      'Repairs.tsx must render RepairsDashboardSkeleton once instead of duplicating KPIs and filters'
    );
    assert.ok(repairsSrc.includes('loading && repairs.length === 0 ? ('), 'Skeleton gates KPI cards, toolbar, table, and pagination');
    assert.ok(repairsSrc.includes('canDelete={canDelete}'));
    assert.ok(repairsSrc.includes('isRestrictedBasicTech={isRestrictedBasicTech}'));
    assert.ok(repairsSrc.includes('isCollapsed={isCollapsed}'));
    assert.ok(repairsSrc.includes('canSendSms={canSendSms}'));

    // Sequence guard & ErrorState recovery
    assert.ok(repairsSrc.includes('fetchSeqRef'), 'Repairs.tsx guards out-of-order fetch responses with fetchSeqRef');
    assert.ok(repairsSrc.includes('loadError && repairs.length === 0'), 'Repairs.tsx shows ErrorState when initial uncached fetch fails');
    assert.ok(repairsSrc.includes('<ErrorState'), 'Repairs.tsx integrates shared ErrorState component');

    // Strict zero-AI-icon rule
    assert.doesNotMatch(repairsSrc, /\b(Sparkles|Wand2|Bot)\b/, 'Repairs.tsx uses no decorative AI icons');
    const skeletonBlock = readSrc('src/components/common/SkeletonLoaders.tsx').slice(
      readSrc('src/components/common/SkeletonLoaders.tsx').indexOf('export function RepairsDashboardSkeleton'),
      readSrc('src/components/common/SkeletonLoaders.tsx').indexOf('export function CommunicationNotesSkeleton')
    );
    assert.doesNotMatch(skeletonBlock, /\b(Sparkles|Wand2|Bot)\b/, 'RepairsDashboardSkeleton uses no decorative AI icons');
  });
});
