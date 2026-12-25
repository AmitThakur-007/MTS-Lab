import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  allocateOverheadAndCalculate,
  calculateAllInCostPerUnit,
  calculateAllocatedOverheadPerUnit,
  calculateBreakEvenUnits,
  calculateContributionPerUnit,
  calculateDirectCostPerUnit,
  calculateGrossMarginPct,
  calculateMarkupPct,
  calculateTargetSellingPrice,
  summarizePortfolioKPIs,
  UnitEconomicsLineInput,
} from '../src/lib/financialEngine';
import { createFinancialStorage } from '../api/_server/services/financialStorage';
import { getNepalDateRange } from '../api/_server/routes/revenue';
import {
  RevenueOverviewSkeleton,
  RevenueLedgerTableSkeleton,
  UnitEconomicsSectionSkeleton,
  UnitEconomicsCalculatorSkeleton,
  FixedOverheadSectionSkeleton,
  ProductProfitabilitySkeleton,
  BreakEvenStudioSkeleton,
  OverheadAllocationSkeleton,
  FinancialReportsSkeleton,
  FinancialTransactionsJournalSkeleton,
  LossMarginIntelligenceSkeleton,
} from '../src/components/common/SkeletonLoaders';
import { RevenueSummaryCards } from '../src/components/revenue/RevenueSummaryCards';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-lab-phase3-'));

after(() => {
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup issues
  }
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

test('Phase 3 Financial Engine: Baseline, Multi-Method Allocation, Edge Cases & Actual vs Projected Separation', () => {
  const actualLine: UnitEconomicsLineInput = {
    id: 'ue-oled',
    name: 'OLED Screen Replacement',
    category: 'Display & Touch Replacement',
    directCostMode: 'ITEMIZED',
    sparePartCost: 850,
    inboundTransportCost: 50,
    adhesiveOcaCost: 40,
    consumablesCost: 20,
    extraCostComponents: [{ label: 'Frame Sealant', amount: 40 }], // total = 1000
    sellingPricePerUnit: 1500,
    monthlyVolume: 100,
    reportingMonth: '2026-12',
    volumeClassification: 'ACTUAL',
  };

  assert.equal(calculateDirectCostPerUnit(actualLine), 1000);

  // Exact single-product baseline: C=1000, P=1500, Q=100, F=60000
  const single = allocateOverheadAndCalculate([actualLine], 60000, {
    method: 'SINGLE_PRODUCT',
    targetUnitEconomicsId: actualLine.id,
  });
  assert.equal(single.isReconciled, true);
  assert.equal(single.allocatedOverhead + single.unallocatedOverhead, single.totalOverhead);
  assert.equal(single.lines[0].breakEvenUnits, 120);
  assert.equal(single.lines[0].allocatedNetProfit, -10000);
  assert.equal(single.companySummary.companyOperatingProfit, -10000);

  const target20 = calculateTargetSellingPrice(1000, 60000, 100, 0.2);
  assert.ok(target20 !== null && Math.abs(target20 - 2000) < 1e-6);

  // Multi-product pool combining ACTUAL and PROJECTED
  const projectedLine: UnitEconomicsLineInput = {
    id: 'ue-battery',
    name: 'Battery Replacement Forecast',
    category: 'Battery Replacement',
    directCostMode: 'CONSOLIDATED',
    directCostPerUnit: 500,
    sparePartCost: 9999, // ignored in CONSOLIDATED mode
    sellingPricePerUnit: 1000,
    monthlyVolume: 50,
    reportingMonth: '2026-12',
    volumeClassification: 'PROJECTED',
  };

  for (const method of [
    'SINGLE_PRODUCT',
    'CUSTOM_PERCENTAGE',
    'REVENUE_WEIGHTED',
    'VOLUME_WEIGHTED',
  ] as const) {
    const res = allocateOverheadAndCalculate([actualLine, projectedLine], 60000, {
      method,
      targetUnitEconomicsId: actualLine.id,
      customPercentages: method === 'CUSTOM_PERCENTAGE' ? { 'ue-oled': 40, 'ue-battery': 35 } : undefined,
    });

    assert.equal(res.isReconciled, true, `${method} reconciles overhead`);
    assert.ok(
      Math.abs(res.allocatedOverhead + res.unallocatedOverhead - res.totalOverhead) < 1e-6,
      `${method}: allocated + unallocated === totalOverhead`
    );
    // Overhead must only be subtracted once from total contribution
    const expectedOperatingProfit = 100 * 500 + 50 * 500 - 60000;
    assert.equal(res.companySummary.companyOperatingProfit, expectedOperatingProfit);
    assert.ok(Number.isFinite(res.companySummary.companyOperatingProfit));

    const kpis = summarizePortfolioKPIs(res);
    assert.equal(kpis.actualLineCount, 1);
    assert.equal(kpis.projectedLineCount, 1);
    assert.equal(kpis.totalUnits, 150);
  }

  // Boundary / division-by-zero safety
  assert.equal(calculateGrossMarginPct(0, 500), null);
  assert.equal(calculateMarkupPct(500, 0), null);
  assert.equal(calculateAllocatedOverheadPerUnit(20000, 0), null);
  assert.equal(calculateAllInCostPerUnit(500, 20000, 0), null);
  assert.equal(calculateTargetSellingPrice(500, 20000, 0, 0.25), null);
  assert.equal(calculateContributionPerUnit(800, 1000), -200);
  assert.equal(calculateBreakEvenUnits(20000, 1000, 1000).reachable, false);
  assert.equal(calculateBreakEvenUnits(0, 1500, 1000).units, 0);
  assert.throws(() => calculateTargetSellingPrice(500, 20000, 50, 1.0), /strictly below 100%/);
});

test('Phase 3 Storage & Backend Security: Strict Validation, Audit Trail, RBAC & Duplicate Protection', async () => {
  const storePath = path.join(tempDir, 'phase3_finance_store.json');
  const storage = createFinancialStorage({ filePath: storePath, disableSupabase: true });
  const actor = { id: 'finance-1', name: 'Finance Admin', role: 'ACCOUNTANT' };

  // Reject null, empty string, NaN, and negative numbers
  for (const badVal of [null, '', 'abc', NaN, Infinity, -10]) {
    await assert.rejects(
      () =>
        storage.createUnitEconomics(
          {
            name: 'Invalid Line',
            category: 'Other Repair Service',
            directCostMode: 'CONSOLIDATED',
            directCostPerUnit: 500,
            sellingPricePerUnit: badVal as unknown as number,
            monthlyVolume: 10,
            reportingMonth: '2026-12',
            volumeClassification: 'ACTUAL',
          },
          actor
        ),
      /valid non-negative|negative|finite/i
    );
  }

  for (const badAmount of [null, '', NaN, -500]) {
    await assert.rejects(
      () =>
        storage.createFixedOverhead(
          {
            name: 'Bad Expense',
            category: 'Store Rent',
            amount: badAmount as unknown as number,
            frequency: 'MONTHLY',
            expenseType: 'ACTUAL',
            accountingPeriod: '2026-12',
            effectiveDate: '2026-12-01',
          },
          actor
        ),
      /valid non-negative|negative|finite/i
    );
  }

  // Reject negative overhead update
  const validOh = await storage.createFixedOverhead(
    {
      name: 'Workshop Rent',
      category: 'Store Rent',
      amount: 50000,
      frequency: 'MONTHLY',
      expenseType: 'ACTUAL',
      accountingPeriod: '2026-12',
      effectiveDate: '2026-12-01',
    },
    actor
  );
  await assert.rejects(() => storage.updateFixedOverhead(validOh.id, { amount: -100 }, actor), /negative/i);

  // Payment audit recording
  await storage.recordPaymentAudit(
    {
      id: 'pay-1',
      repairId: '11111111-1111-4111-8111-111111111111',
      jobId: 'MTS-9001',
      amount: 2500,
      method: 'ESEWA',
      type: 'SETTLEMENT',
      customerName: 'Sita Rai',
      notes: 'Counter QR',
    },
    actor
  );
  const audits = await storage.listFinancialAuditEvents(20);
  assert.ok(audits.some((a) => a.entityType === 'PAYMENT' && a.action === 'PAYMENT_RECORDED'));

  // Prior-year comparison for THIS_YEAR
  const yearRange = getNepalDateRange('THIS_YEAR');
  assert.ok(yearRange.previousStartDate && yearRange.previousEndDate);

  // RBAC & Security assertions on revenue route
  const routeSrc = readSrc('api/_server/routes/revenue.ts');
  assert.match(routeSrc, /isOverheadRestricted:\s*!canViewCompanyOverhead/);
  assert.match(routeSrc, /\.\.\.\(canViewCompanyOverhead[\s\S]*fixedOverheadReference:/);
  assert.match(routeSrc, /const allocationWorkspace = canViewCompanyOverhead[\s\S]*:\s*null;/);
  assert.match(routeSrc, /const REVENUE_ANALYTICS_ROLES = \['SUPER_ADMIN', 'ADMIN'\];/);
  assert.match(routeSrc, /const REVENUE_VIEW_ROLES = \['SUPER_ADMIN', 'ADMIN'\];/);
  assert.match(routeSrc, /router\.post\('\/payments',\s*authenticate,\s*authorize\(REVENUE_ANALYTICS_ROLES\)/);
  assert.match(routeSrc, /res\.status\(409\)\.json/);
  assert.match(routeSrc, /financialStorage\.recordPaymentAudit/);
  assert.match(routeSrc, /router\.get\('\/reports',\s*authenticate,\s*authorize\(REVENUE_ANALYTICS_ROLES\)/);
  assert.match(
    readSrc('src/components/revenue/RepairProfitabilityTable.tsx'),
    /const PAYMENT_RECORD_ROLES = new Set\(\[\s*'SUPER_ADMIN',\s*'ADMIN',\s*\]\);/,
    'RepairProfitabilityTable locks payment recording strictly to SUPER_ADMIN and ADMIN'
  );

  // Lead Technician view restriction check on Summary Cards SSR
  const restrictedHtml = renderToStaticMarkup(
    React.createElement(RevenueSummaryCards, {
      timeframeLabel: 'This Month',
      summary: {
        grossRevenue: 100000,
        estimatedBilled: 120000,
        outstandingReceivables: 20000,
        totalAdvanceCollected: 40000,
        totalSettlementCollected: 60000,
        totalPartsCost: 50000,
        totalDamageLoss: 0,
        totalDirectCosts: 50000,
        operatingExpenses: 0,
        grossProfit: 50000,
        netProfit: 50000,
        profitMargin: 50,
        averageTicket: 2500,
        totalRepairsCount: 40,
        completedRepairsCount: 38,
        paidRepairsCount: 35,
        partialRepairsCount: 3,
        unpaidRepairsCount: 2,
        courierInTotal: 0,
        courierOutTotal: 0,
        isOverheadRestricted: true,
        fixedOverheadReference: null,
        portfolioSummary: null,
      },
    })
  );
  assert.ok(restrictedHtml.includes('Restricted to Finance'));
});

test('Phase 3 Skeletons, Themes & Responsive Component Contracts', () => {
  const skeletonEntries: Array<{
    name: string;
    element: React.ReactElement;
    checkCollapsed?: boolean;
  }> = [
    { name: 'RevenueOverviewSkeleton', element: React.createElement(RevenueOverviewSkeleton) },
    {
      name: 'RevenueLedgerTableSkeleton(collapsed)',
      element: React.createElement(RevenueLedgerTableSkeleton, { rows: 4, isCollapsed: true }),
      checkCollapsed: true,
    },
    {
      name: 'UnitEconomicsSectionSkeleton(expanded)',
      element: React.createElement(UnitEconomicsSectionSkeleton, { isCollapsed: false }),
    },
    {
      name: 'UnitEconomicsCalculatorSkeleton',
      element: React.createElement(UnitEconomicsCalculatorSkeleton),
    },
    {
      name: 'FixedOverheadSectionSkeleton(collapsed)',
      element: React.createElement(FixedOverheadSectionSkeleton, { isCollapsed: true }),
      checkCollapsed: true,
    },
    {
      name: 'ProductProfitabilitySkeleton(collapsed)',
      element: React.createElement(ProductProfitabilitySkeleton, { isCollapsed: true }),
      checkCollapsed: true,
    },
    {
      name: 'BreakEvenStudioSkeleton',
      element: React.createElement(BreakEvenStudioSkeleton),
    },
    {
      name: 'OverheadAllocationSkeleton(collapsed)',
      element: React.createElement(OverheadAllocationSkeleton, { isCollapsed: true }),
      checkCollapsed: true,
    },
    {
      name: 'FinancialReportsSkeleton',
      element: React.createElement(FinancialReportsSkeleton),
    },
    {
      name: 'FinancialTransactionsJournalSkeleton(collapsed)',
      element: React.createElement(FinancialTransactionsJournalSkeleton, { rows: 4, isCollapsed: true }),
      checkCollapsed: true,
    },
    {
      name: 'LossMarginIntelligenceSkeleton',
      element: React.createElement(LossMarginIntelligenceSkeleton),
    },
  ];

  for (const item of skeletonEntries) {
    const html = renderToStaticMarkup(item.element);
    assert.match(html, /role="status"/, `${item.name} must expose role="status"`);
    assert.match(html, /bg-\[var\(--surface\)\]|bg-\[var\(--raised\)\]/, `${item.name} must use semantic theme surface tokens`);
    assert.doesNotMatch(html, /\bNPR\b|\bRs\./, `${item.name} must never render fake currency values`);
    if (item.checkCollapsed) {
      assert.match(html, /data-sidebar-collapsed="true"/, `${item.name} tracks sidebar collapsed state`);
    }
  }

  // Zero invalid xs: breakpoints across skeletons & all Revenue Hub files
  const revenueFiles = [
    'src/components/common/SkeletonLoaders.tsx',
    'src/pages/dashboard/Revenue.tsx',
    'src/components/revenue/RevenueSummaryCards.tsx',
    'src/components/revenue/RevenueCharts.tsx',
    'src/components/revenue/RepairProfitabilityTable.tsx',
    'src/components/revenue/FinancialTransactionsJournal.tsx',
    'src/components/revenue/UnitEconomicsManager.tsx',
    'src/components/revenue/UnitEconomicsCalculator.tsx',
    'src/components/revenue/FixedOverheadManager.tsx',
    'src/components/revenue/ProductProfitabilityTable.tsx',
    'src/components/revenue/BreakEvenForecastingStudio.tsx',
    'src/components/revenue/OverheadAllocationStudio.tsx',
    'src/components/revenue/FinancialReportsHub.tsx',
    'src/components/revenue/RecordPaymentModal.tsx',
    'src/components/revenue/ProductProfitabilityDetailModal.tsx',
  ];

  for (const file of revenueFiles) {
    const content = readSrc(file);
    assert.doesNotMatch(content, /\bxs:/, `${file} must not contain invalid xs: Tailwind prefixes`);
  }

  // Verify section-specific skeletons, ITEMIZED safety, Nepal timezone & dark-mode calendar fixes
  assert.match(readSrc('src/components/revenue/ProductProfitabilityTable.tsx'), /ProductProfitabilitySkeleton/);
  assert.match(
    readSrc('src/components/revenue/ProductProfitabilityTable.tsx'),
    /Itemized cost preserved — edit components in Unit Economics tab\./,
    'Quick edit protects itemized direct costs from silent consolidated overwrite'
  );
  assert.match(readSrc('src/components/revenue/UnitEconomicsManager.tsx'), /UnitEconomicsSectionSkeleton/);
  assert.match(readSrc('src/components/revenue/UnitEconomicsCalculator.tsx'), /UnitEconomicsCalculatorSkeleton/);
  assert.match(readSrc('src/components/revenue/FixedOverheadManager.tsx'), /FixedOverheadSectionSkeleton/);
  assert.match(readSrc('src/components/revenue/OverheadAllocationStudio.tsx'), /OverheadAllocationSkeleton/);
  assert.match(readSrc('src/components/revenue/BreakEvenForecastingStudio.tsx'), /BreakEvenStudioSkeleton/);
  assert.match(readSrc('src/components/revenue/FinancialReportsHub.tsx'), /FinancialReportsSkeleton/);
  assert.match(readSrc('src/components/revenue/FinancialTransactionsJournal.tsx'), /FinancialTransactionsJournalSkeleton/);
  assert.match(readSrc('src/pages/dashboard/Revenue.tsx'), /LossMarginIntelligenceSkeleton/);
  assert.match(readSrc('src/services/reportService.ts'), /formatNepalDateTime/);
  assert.doesNotMatch(
    readSrc('src/pages/dashboard/Revenue.tsx'),
    /FixedOverheadManager[\s\S]*onDataChanged=\{\(\) => fetchOverview/,
    'Avoid duplicate fetchOverview inside FixedOverheadManager.onDataChanged'
  );

  // Verify heavy Revenue multi-column tables use xl:table-fixed + explicit <colgroup> + mobile/tablet xl:hidden cards
  for (const tableFile of [
    'src/components/revenue/ProductProfitabilityTable.tsx',
    'src/components/revenue/UnitEconomicsManager.tsx',
    'src/components/revenue/FixedOverheadManager.tsx',
    'src/components/revenue/OverheadAllocationStudio.tsx',
    'src/components/revenue/BreakEvenForecastingStudio.tsx',
    'src/components/revenue/FinancialReportsHub.tsx',
  ]) {
    const src = readSrc(tableFile);
    assert.match(src, /xl:table-fixed/, `${tableFile} uses xl:table-fixed for stable desktop column widths`);
    assert.match(src, /<colgroup>/, `${tableFile} defines explicit <colgroup> widths`);
    assert.match(src, /xl:hidden/, `${tableFile} switches to stacked cards below xl`);
  }
});
