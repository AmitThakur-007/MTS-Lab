import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  RevenueOverviewSkeleton,
  RevenueLedgerTableSkeleton,
} from '../src/components/common/SkeletonLoaders';
import { RevenueSummaryCards } from '../src/components/revenue/RevenueSummaryCards';
import { formatNPR } from '../src/lib/format';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

test('Revenue Hub & Repair-Level Profitability Ledger Responsive Layout, Theme & Skeleton Suite', async (t) => {
  const revenueSrc = readSrc('src/pages/dashboard/Revenue.tsx');
  const ledgerSrc = readSrc('src/components/revenue/RepairProfitabilityTable.tsx');
  const summarySrc = readSrc('src/components/revenue/RevenueSummaryCards.tsx');
  const chartsSrc = readSrc('src/components/revenue/RevenueCharts.tsx');
  const journalSrc = readSrc('src/components/revenue/FinancialTransactionsJournal.tsx');
  const layoutSrc = readSrc('src/components/DashboardLayout.tsx');
  const skeletonsSrc = readSrc('src/components/common/SkeletonLoaders.tsx');
  const skeletonUiSrc = readSrc('src/components/ui/skeleton.tsx');

  await t.test('1. Workspace & DashboardLayout use sidebar-aware fluid sizing without oversized horizontal overflow', () => {
    assert.match(
      layoutSrc,
      /<main className="flex-1 flex flex-col min-w-0 max-w-full/,
      'DashboardLayout main column sets flex-1 min-w-0 max-w-full'
    );
    assert.match(
      revenueSrc,
      /className="flex-1 min-w-0 w-full max-w-full space-y-6 sm:space-y-8 pb-20 font-sans"/,
      'Revenue root container uses flex-1 min-w-0 w-full max-w-full'
    );
    assert.match(
      revenueSrc,
      /flex flex-col xl:flex-row xl:items-center justify-between gap-4 min-w-0/,
      'Revenue top header stacks below xl and lays out horizontally at xl+'
    );
    assert.doesNotMatch(
      revenueSrc,
      /flex flex-wrap items-center gap-2 sm:gap-2\.5 shrink-0/,
      'Revenue top control bar must not lock shrink-0 and clip on narrow widths'
    );
    assert.match(
      revenueSrc,
      /useParams<\{\s*section\?:\s*string\s*\}>/,
      'Revenue Hub drives active section from URL route param instead of internal horizontal tabs'
    );
    assert.match(
      revenueSrc,
      /data-testid="revenue-active-section-header"/,
      'Revenue Hub displays clean active section breadcrumb/header'
    );
    assert.match(
      layoutSrc,
      /id="revenue-hub-sidebar-submenu"/,
      'DashboardLayout renders nested Revenue Hub sidebar submenu in expanded/mobile mode'
    );
    assert.match(
      layoutSrc,
      /data-testid="collapsed-revenue-flyout"/,
      'DashboardLayout renders portaled flyout submenu for collapsed 72px rail'
    );
  });

  await t.test('2. Removes stray Card top/bottom padding & Badge vertical clipping across Revenue Hub', () => {
    for (const [label, src] of [
      ['RevenueSummaryCards', summarySrc],
      ['RevenueCharts', chartsSrc],
      ['RepairProfitabilityTable', ledgerSrc],
      ['FinancialTransactionsJournal', journalSrc],
    ] as const) {
      assert.match(src, /py-0 gap-0/, `${label} overrides Card default py-4 gap-4 with py-0 gap-0`);
    }
    assert.match(ledgerSrc, /h-auto min-h-5/, 'Ledger payment & margin badges override fixed h-5 height');
    assert.match(summarySrc, /h-auto min-h-5/, 'Summary card badges override fixed h-5 height');
    assert.match(revenueSrc, /h-auto min-h-5/, 'Revenue page NPT badge overrides fixed h-5 height');
  });

  await t.test('3. Wide Desktop (xl+) 10-column Repair-Level Profitability table fits without horizontal table scroll', () => {
    assert.match(
      ledgerSrc,
      /className="hidden xl:block mts-table-scroll min-w-0 w-full"/,
      '10-column table shows at xl+ inside mts-table-scroll'
    );
    assert.match(
      ledgerSrc,
      /className="w-full min-w-0 xl:min-w-0 xl:table-fixed text-left border-collapse"/,
      'Desktop table uses xl:table-fixed with zero hardcoded overflow min-width'
    );
    assert.doesNotMatch(
      ledgerSrc,
      /min-w-\[(?:8|9)\d{2}px\]|min-w-\[1\d{3}px\]/,
      'Ledger table must not hardcode wide min-w-[820px]/[880px] widths that force horizontal scrolling'
    );

    const colMatches = [...ledgerSrc.matchAll(/<col className="w-\[([\d.]+)%\]" \/>/g)];
    assert.equal(colMatches.length, 10, 'Table defines explicit colgroup for all 10 columns');
    const colSum = colMatches.reduce((sum, m) => sum + parseFloat(m[1]), 0);
    assert.equal(Math.round(colSum * 10) / 10, 100, '10-column widths sum to 100%');

    const expectedHeaders = [
      'Job / Date',
      'Customer &amp; Device',
      'Quoted Bill',
      'Collected',
      'Balance Due',
      'Parts Cost',
      'Gross Profit',
      'Margin',
      'Payment',
      'Action',
    ];
    for (const h of expectedHeaders) {
      assert.ok(ledgerSrc.includes(`>${h}<`), `Ledger table includes required header "${h}"`);
    }

    assert.match(ledgerSrc, /tabular-nums/, 'Financial numerals use tabular-nums');
    assert.match(ledgerSrc, /formatNPR\(0\)/, 'Zero balance due formats consistently as Rs. 0 rather than bare 0.00');
    assert.match(ledgerSrc, /TooltipTrigger[\s\S]*TooltipContent/, 'Desktop action buttons expose accessible tooltips via root TooltipProvider');
    assert.match(ledgerSrc, /isCollapsed \? 'px-2 2xl:px-3' : 'px-1\.5 2xl:px-2\.5'/, 'Cell padding adapts smoothly to sidebar collapse state');
  });

  await t.test('4. Tablet & Mobile (< xl) stacked cards expose all financial metrics, complete badges, and RBAC actions', () => {
    assert.match(
      ledgerSrc,
      /className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0"/,
      '< xl stacked cards render 1-col on phone and 2-col on tablet'
    );
    for (const label of [
      'Quoted Bill',
      'Collected',
      'Balance Due',
      'Parts Cost',
      'Gross Profit',
      'Margin',
    ]) {
      assert.ok(ledgerSrc.includes(label), `Mobile/tablet card displays "${label}" metric`);
    }
    assert.match(ledgerSrc, /PAYMENT_RECORD_ROLES[\s\S]*canRecordPayment/, 'Enforces RBAC guard for Record Payment action');
    assert.match(ledgerSrc, /limit:\s*15[\s\S]*pageSize=\{15\}/, 'Preserves 15-record pagination limit');
  });

  await t.test('5. Filter toolbar stacks cleanly without control collision and exports CSV/PDF safely', () => {
    assert.match(
      ledgerSrc,
      /flex flex-col 2xl:flex-row 2xl:items-center gap-2\.5 pt-4 min-w-0/,
      'Ledger filter toolbar stacks search over selects below 2xl to prevent cramped dropdowns'
    );
    assert.match(
      ledgerSrc,
      /grid grid-cols-1 min-\[420px\]:grid-cols-2 sm:grid-cols-4 2xl:flex 2xl:items-center gap-2 min-w-0/,
      '4 filter/sort selects arrange cleanly in 1 -> 2 -> 4 columns across breakpoints'
    );
    assert.match(ledgerSrc, /handleExportCSV[\s\S]*exportToCSV/, 'Preserves ledger CSV export');
    assert.match(ledgerSrc, /handleExportPDF[\s\S]*generateRepairProfitabilityReport/, 'Preserves ledger PDF export');
  });

  await t.test('6. Skeleton loading mirrors layout, retains loaded rows during refresh, and supports Dark/Light & reduced motion', () => {
    assert.match(revenueSrc, /loading && !overviewData \?\s*\(?\s*<RevenueOverviewSkeleton \/>/, 'Initial overview load renders RevenueOverviewSkeleton');
    assert.match(ledgerSrc, /const isInitialLoading = loading && !hasLoaded;/, 'Distinguishes initial loading from background refresh');
    assert.match(ledgerSrc, /isInitialLoading \?\s*\(?\s*<RevenueLedgerTableSkeleton rows=\{8\} isCollapsed=\{isCollapsed\} \/>/, 'Initial ledger load renders RevenueLedgerTableSkeleton');
    assert.match(ledgerSrc, /aria-busy=\{isBackgroundRefreshing\}/, 'Background refresh preserves table/cards with aria-busy indicator');
    assert.match(skeletonUiSrc, /motion-reduce:animate-none/, 'Base Skeleton respects prefers-reduced-motion');

    // Real React SSR markup check for skeletons & summary cards
    const ledgerSkeletonHtml = renderToStaticMarkup(
      React.createElement(RevenueLedgerTableSkeleton, { rows: 4, isCollapsed: true })
    );
    assert.match(ledgerSkeletonHtml, /role="status"/, 'RevenueLedgerTableSkeleton renders assistive status role');
    assert.match(ledgerSkeletonHtml, /data-sidebar-collapsed="true"/, 'Skeleton reflects sidebar collapse state');
    assert.match(ledgerSkeletonHtml, /xl:hidden grid grid-cols-1 md:grid-cols-2/, 'Skeleton renders stacked card placeholders below xl');
    assert.match(ledgerSkeletonHtml, /hidden xl:block mts-table-scroll/, 'Skeleton renders 10-column desktop table placeholder at xl+');
    assert.equal((ledgerSkeletonHtml.match(/<col /g) || []).length, 10, 'Desktop skeleton table renders all 10 col definitions');
    assert.match(ledgerSkeletonHtml, /bg-\[var\(--surface\)\]/, 'Ledger skeleton uses semantic surface token');

    const overviewSkeletonHtml = renderToStaticMarkup(
      React.createElement(RevenueOverviewSkeleton)
    );
    assert.match(overviewSkeletonHtml, /data-testid="revenue-overview-skeleton"/, 'Overview skeleton mounts with testid');
    assert.match(overviewSkeletonHtml, /2xl:grid-cols-6/, 'Overview skeleton mirrors 6-column 2xl KPI layout');
    assert.match(overviewSkeletonHtml, /bg-\[var\(--surface\)\]/, 'Overview skeleton uses semantic surface token');

    const summaryHtml = renderToStaticMarkup(
      React.createElement(RevenueSummaryCards, {
        timeframeLabel: 'This Month',
        summary: {
          grossRevenue: 0,
          estimatedBilled: 0,
          outstandingReceivables: 0,
          totalAdvanceCollected: 0,
          totalSettlementCollected: 0,
          totalPartsCost: 0,
          totalDamageLoss: 0,
          grossProfit: 0,
          netProfit: 0,
          profitMargin: 0,
          averageTicket: 0,
          totalRepairsCount: 0,
          completedRepairsCount: 0,
          paidRepairsCount: 0,
          partialRepairsCount: 0,
          unpaidRepairsCount: 0,
          courierInTotal: 0,
          courierOutTotal: 0,
        },
      })
    );
    assert.ok(summaryHtml.includes(formatNPR(0)), 'Summary cards render exact Rs. 0 formatting via formatNPR');
    assert.match(summaryHtml, /py-0 gap-0/, 'Rendered summary cards suppress default Card py-4 gap-4 spacing');
  });

  await t.test('7. FinancialTransactionsJournal applies explicit 6-column colgroup and sidebar-aware padding', () => {
    const journalCols = [...journalSrc.matchAll(/<col className="w-\[(\d+)%\]" \/>/g)];
    assert.equal(journalCols.length, 6, 'Transaction journal defines 6 explicit column widths');
    const journalSum = journalCols.reduce((sum, m) => sum + parseInt(m[1], 10), 0);
    assert.equal(journalSum, 100, 'Transaction journal column widths sum to 100%');
    assert.doesNotMatch(skeletonsSrc, /\bxs:/, 'SkeletonLoaders.tsx contains no invalid xs: classes');
  });
});
