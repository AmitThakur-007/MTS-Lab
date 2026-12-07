import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TechnicianDirectorySkeleton } from '../src/components/common/SkeletonLoaders';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

function extractColWidths(src: string): number[] {
  const colgroupMatch = src.match(/<colgroup>([\s\S]*?)<\/colgroup>/);
  assert.ok(colgroupMatch, 'Expected a <colgroup> block');
  const widths = Array.from(colgroupMatch[1].matchAll(/w-\[([\d.]+)%\]/g)).map((m) => Number(m[1]));
  return widths;
}

test('Technician Manager — Technician Staff Workload Directory Responsive & Skeleton Suite', async (t) => {
  await t.test('1. Desktop 10-column colgroup is proportionally balanced (100% total) and allocates 10% to Actions', () => {
    const overviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');
    const skeletonSrc = readSrc('src/components/common/SkeletonLoaders.tsx');

    const overviewWidths = extractColWidths(overviewSrc);
    assert.strictEqual(overviewWidths.length, 10, 'Overview table must define all 10 columns in <colgroup>');
    const overviewSum = overviewWidths.reduce((acc, w) => acc + w, 0);
    assert.strictEqual(overviewSum, 100, `Overview colgroup widths must sum to 100%, got ${overviewSum}%`);
    assert.ok(overviewWidths[9] >= 10, `Actions column must allocate >=10% width to prevent "View" clipping, got ${overviewWidths[9]}%`);
    assert.ok(overviewWidths[0] >= 19, `Technician column must allocate >=19% width, got ${overviewWidths[0]}%`);

    // Ensure skeleton desktop colgroup mirrors TechnicianOverviewTab 1:1
    const techSkelSection = skeletonSrc.slice(skeletonSrc.indexOf('export function TechnicianDirectorySkeleton'));
    const skeletonWidths = extractColWidths(techSkelSection);
    assert.deepStrictEqual(
      skeletonWidths,
      overviewWidths,
      'TechnicianDirectorySkeleton desktop colgroup widths must match TechnicianOverviewTab 1:1'
    );
  });

  await t.test('2. Eliminates horizontal scroll & left/right clipping ("ECHNICIAN" / "Vie")', () => {
    const overviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');

    assert.ok(
      overviewSrc.includes('overflow-x-visible!'),
      'Directory desktop table wrapper must override .mts-table-scroll overflow-x: auto with overflow-x-visible!'
    );
    assert.ok(
      overviewSrc.includes('<span>View</span>') && !overviewSrc.includes('hidden xl:inline'),
      'Actions column View button label must remain unconditionally visible and unclipped on desktop tables'
    );
    assert.ok(
      overviewSrc.includes('min-h-[32px]') && overviewSrc.includes('whitespace-nowrap'),
      'Actions View button must keep compact >=32px target and single-line label'
    );
    assert.ok(
      overviewSrc.includes('pl-3') && overviewSrc.includes('pr-3'),
      'Outer left (Technician) and right (Actions) cells must maintain positive horizontal inset padding'
    );
  });

  await t.test('3. Sidebar & containerWidth responsive switching works cleanly without breaking dual layout markers', () => {
    const overviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');
    const tmSrc = readSrc('src/pages/dashboard/TechnicianManager.tsx');

    assert.ok(
      overviewSrc.includes('containerWidth = 1200') && overviewSrc.includes('hasDesktopTableRoom = containerWidth >= 880'),
      'TechnicianOverviewTab must read containerWidth and switch to responsive cards when expanded sidebar narrows container < 880px'
    );
    assert.ok(
      overviewSrc.includes('isCompactDesktop = isCollapsed ? containerWidth < 1040 : containerWidth < 1160'),
      'TechnicianOverviewTab must tighten desktop edge padding based on isCollapsed and containerWidth'
    );
    assert.ok(
      overviewSrc.includes('block lg:hidden') && overviewSrc.includes('hidden lg:block'),
      'TechnicianOverviewTab must preserve lg responsive display toggles'
    );
    assert.ok(
      tmSrc.includes('setTimeout(measure, 320)'),
      'TechnicianManager must re-measure containerWidth after sidebar expand/collapse CSS transition'
    );
  });

  await t.test('4. Background/manual refreshes preserve loaded data instead of flashing skeletons or "..."', () => {
    const tmSrc = readSrc('src/pages/dashboard/TechnicianManager.tsx');
    const overviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');

    assert.ok(
      tmSrc.includes('hasLoadedRef') && tmSrc.includes('const isInitialLoad = !hasLoadedRef.current && !silent'),
      'TechnicianManager must only trigger full loading skeleton on initial load before data has hydrated'
    );
    assert.ok(
      tmSrc.includes('refreshing={refreshing}') && overviewSrc.includes('refreshing = false'),
      'TechnicianManager must pass refreshing state to TechnicianOverviewTab for subtle refresh feedback'
    );
    assert.ok(
      tmSrc.includes('break-words') && !tmSrc.includes('<span className="truncate">{error}</span>'),
      'TechnicianManager error alert must wrap cleanly instead of truncating messages'
    );
    assert.doesNotMatch(
      overviewSrc,
      /animate-pulse|animate-bounce/,
      'TechnicianOverviewTab must render TechnicianDirectorySkeleton without embedding animate-pulse directly'
    );
  });

  await t.test('5. TechnicianDirectorySkeleton SSR markup matches KPI cards, mobile/tablet cards, desktop table, and pagination', () => {
    const desktopHtml = renderToStaticMarkup(
      React.createElement(TechnicianDirectorySkeleton, {
        rows: 5,
        isCollapsed: false,
        hasDesktopTableRoom: true,
      })
    );

    assert.ok(desktopHtml.includes('data-testid="technician-directory-skeleton"'));
    assert.ok(desktopHtml.includes('grid-cols-2 md:grid-cols-3 lg:grid-cols-5'));
    assert.ok(desktopHtml.includes('block lg:hidden'));
    assert.ok(desktopHtml.includes('hidden lg:block'));
    assert.ok(desktopHtml.includes('table-fixed'));
    assert.ok(desktopHtml.includes('<colgroup>'));

    // Exactly 10 desktop columns in skeleton thead and 5 body rows
    const headerCols = (desktopHtml.match(/<th\b/g) || []).length;
    const bodyRows = (desktopHtml.match(/<tbody[\s\S]*?<\/tbody>/)?.[0].match(/<tr\b/g) || []).length;
    assert.strictEqual(headerCols, 10, `Expected 10 skeleton header columns, got ${headerCols}`);
    assert.strictEqual(bodyRows, 5, `Expected 5 skeleton desktop rows, got ${bodyRows}`);

    // Narrow expanded-sidebar / tablet mode forces card skeleton grid and hides desktop table
    const narrowHtml = renderToStaticMarkup(
      React.createElement(TechnicianDirectorySkeleton, {
        rows: 4,
        isCollapsed: false,
        hasDesktopTableRoom: false,
      })
    );
    assert.ok(narrowHtml.includes('data-desktop-table="false"'));
    assert.ok(!narrowHtml.includes('hidden lg:block'), 'Desktop table skeleton must stay hidden when hasDesktopTableRoom is false');
  });
});
