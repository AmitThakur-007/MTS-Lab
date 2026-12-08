import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  allocateOverheadAndCalculate,
  calculateBreakEvenSensitivitySeries,
  calculateUnitCostProfitBreakdown,
  calculateVolumePointMetrics,
  summarizePortfolioKPIs,
  UnitEconomicsLineInput,
} from '../src/lib/financialEngine';
import { roundFinancial } from '../src/lib/format';
import { getNepalDateRange } from '../api/_server/routes/revenue';
import { RevenueSummaryCards } from '../src/components/revenue/RevenueSummaryCards';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

test('Phase 2 Engine: Volume Point Metrics & Sensitivity Series', () => {
  const pt0 = calculateVolumePointMetrics(1500, 1000, 60000, 0);
  assert.equal(pt0.revenue, 0);
  assert.equal(pt0.totalCost, 60000);
  assert.equal(pt0.profit, -60000);
  assert.equal(pt0.breakEvenUnits, 120);
  assert.equal(pt0.unitsFromBreakEven, -120);

  const pt120 = calculateVolumePointMetrics(1500, 1000, 60000, 120);
  assert.equal(pt120.revenue, 180000);
  assert.equal(pt120.totalCost, 180000);
  assert.equal(pt120.profit, 0);
  assert.equal(pt120.unitsFromBreakEven, 0);

  const series = calculateBreakEvenSensitivitySeries({
    sellingPrice: 1500,
    directCostPerUnit: 1000,
    fixedOverhead: 60000,
    expectedVolume: 100,
    customVolume: 140,
  });

  assert.equal(series.breakEvenUnits, 120);
  assert.equal(series.breakEvenReachable, true);
  assert.ok(series.maxChartVolume >= 180);
  assert.ok(series.points.some((p) => p.volume === 0));
  assert.ok(series.points.some((p) => p.volume === 120 && p.profit === 0));
  assert.ok(series.points.some((p) => p.volume === 140 && p.profit === 10000));

  // Unreachable break-even when P <= C
  const unreachable = calculateBreakEvenSensitivitySeries({
    sellingPrice: 1000,
    directCostPerUnit: 1200,
    fixedOverhead: 10000,
    expectedVolume: 20,
  });
  assert.equal(unreachable.breakEvenUnits, null);
  assert.equal(unreachable.breakEvenReachable, false);
  assert.ok(unreachable.breakEvenNote && unreachable.breakEvenNote.length > 0);
});

test('Phase 2 Engine: Unit Cost & Profit Breakdown (Profitable & Loss Cases)', () => {
  // Profitable unit
  const profitCase = calculateUnitCostProfitBreakdown({
    sellingPrice: 3000,
    directCostPerUnit: 1500,
    allocatedOverheadPerUnit: 500,
  });
  assert.equal(profitCase.isLoss, false);
  assert.equal(profitCase.allInCostPerUnit, 2000);
  assert.equal(profitCase.netProfitPerUnit, 1000);
  assert.equal(profitCase.isReconciled, true);
  assert.equal(roundFinancial(profitCase.directCostPctOfPrice!, 2), 50);
  assert.equal(roundFinancial(profitCase.overheadPctOfPrice!, 2), 16.67);
  assert.equal(roundFinancial(profitCase.netProfitPctOfPrice!, 2), 33.33);

  // Unprofitable (Loss) unit: C=1000, OH/unit=600, P=1500 => Loss = -100/unit
  const lossCase = calculateUnitCostProfitBreakdown({
    sellingPrice: 1500,
    directCostPerUnit: 1000,
    allocatedOverheadPerUnit: 600,
  });
  assert.equal(lossCase.isLoss, true);
  assert.equal(lossCase.allInCostPerUnit, 1600);
  assert.equal(lossCase.netProfitPerUnit, -100);
  assert.equal(lossCase.isReconciled, true);
  assert.ok((lossCase.lossOverCostPctOfPrice || 0) > 0);
});

test('Phase 2 Engine: Portfolio KPI Summary Aggregates Without Double-Counting Overhead', () => {
  const lines: UnitEconomicsLineInput[] = [
    {
      id: 'p1',
      name: 'Display Replacement',
      category: 'Display & Touch Replacement',
      directCostMode: 'CONSOLIDATED',
      directCostPerUnit: 1000,
      sellingPricePerUnit: 2000,
      monthlyVolume: 50,
      reportingMonth: '2026-12',
      volumeClassification: 'ACTUAL',
    },
    {
      id: 'p2',
      name: 'Battery Replacement',
      category: 'Battery Replacement',
      directCostMode: 'CONSOLIDATED',
      directCostPerUnit: 600,
      sellingPricePerUnit: 1200,
      monthlyVolume: 50,
      reportingMonth: '2026-12',
      volumeClassification: 'PROJECTED',
    },
  ];

  const alloc = allocateOverheadAndCalculate(lines, 40000, {
    method: 'REVENUE_WEIGHTED',
  });
  const kpis = summarizePortfolioKPIs(alloc);

  assert.equal(kpis.lineCount, 2);
  assert.equal(kpis.actualLineCount, 1);
  assert.equal(kpis.projectedLineCount, 1);
  assert.equal(kpis.totalUnits, 100);
  assert.equal(kpis.totalRevenue, 160000);
  assert.equal(kpis.totalDirectCosts, 80000);
  assert.equal(kpis.totalContribution, 80000);
  assert.equal(kpis.totalFixedOverhead, 40000);
  assert.equal(kpis.companyOperatingProfit, 40000);
  assert.equal(kpis.averageSellingPrice, 1600);
  assert.equal(kpis.allInCostPerUnit, 1200);
  assert.equal(kpis.portfolioBreakEvenUnits, 50);
  assert.equal(kpis.portfolioBreakEvenReachable, true);
});

test('Phase 2 Backend: Asia/Kathmandu SELECTED_MONTH & Previous-Period Ranges + RBAC Reports Endpoint', () => {
  const jan = getNepalDateRange('SELECTED_MONTH', undefined, undefined, '2026-01');
  assert.equal(jan.startDate, '2026-01-01');
  assert.equal(jan.endDate, '2026-01-31');
  assert.equal(jan.previousStartDate, '2025-12-01');
  assert.equal(jan.previousEndDate, '2025-12-31');

  const feb = getNepalDateRange('SELECTED_MONTH', undefined, undefined, '2024-02');
  assert.equal(feb.startDate, '2024-02-01');
  assert.equal(feb.endDate, '2024-02-29'); // Leap year check
  assert.equal(feb.previousStartDate, '2024-01-01');
  assert.equal(feb.previousEndDate, '2024-01-31');

  const routeSrc = readSrc('api/_server/routes/revenue.ts');
  assert.match(
    routeSrc,
    /router\.get\('\/reports',\s*authenticate,\s*authorize\(REVENUE_ANALYTICS_ROLES\)/,
    '/reports endpoint is protected by authenticate and REVENUE_ANALYTICS_ROLES'
  );
  assert.match(routeSrc, /revenueReport:/);
  assert.match(routeSrc, /directCostReport:/);
  assert.match(routeSrc, /fixedOverheadReport:/);
  assert.match(routeSrc, /allocationReport,/);
  assert.match(routeSrc, /profitabilityReport,/);
});

test('Phase 2 UI Contracts: 10 KPI Cards SSR, Negative Profit Visuals, Calculator & Reports Hub', () => {
  const html = renderToStaticMarkup(
    React.createElement(RevenueSummaryCards, {
      summary: {
        grossRevenue: 150000,
        estimatedBilled: 175000,
        outstandingReceivables: 25000,
        totalAdvanceCollected: 50000,
        totalSettlementCollected: 100000,
        totalPartsCost: 70000,
        totalDamageLoss: 5000,
        totalDirectCosts: 75000,
        operatingExpenses: 40000,
        grossProfit: 75000,
        grossMarginPct: 50,
        netProfit: 35000,
        profitMargin: 23.3,
        netMarginPct: 23.33,
        averageTicket: 3000,
        isMonthlyOrLongerScope: true,
        totalRepairsCount: 50,
        completedRepairsCount: 45,
        paidRepairsCount: 40,
        partialRepairsCount: 5,
        unpaidRepairsCount: 5,
        courierInTotal: 0,
        courierOutTotal: 0,
        fixedOverheadReference: {
          accountingPeriod: '2026-12',
          actualMonthlyOverhead: 40000,
          budgetedMonthlyOverhead: 10000,
          totalMonthlyOverhead: 50000,
        },
        portfolioSummary: {
          lineCount: 2,
          actualLineCount: 2,
          projectedLineCount: 0,
          totalUnits: 100,
          averageSellingPrice: 1500,
          allInCostPerUnit: 1150,
          portfolioBreakEvenUnits: 80,
          portfolioBreakEvenReachable: true,
        },
      },
      comparison: {
        available: true,
        previousLabel: 'Previous Month (2026-11)',
        revenuePctChange: 12.5,
        directCostPctChange: 4.0,
        grossProfitPctChange: 15.0,
        netProfitPctChange: 20.0,
      },
      timeframeLabel: 'Month: 2026-12',
    })
  );

  for (const label of [
    '1. Total Revenue',
    '2. Total Direct Costs',
    '3. Gross Profit / Contrib.',
    '4. Gross Margin',
    '5. Total Fixed Overhead',
    '6. Net Operating Profit',
    '7. Net Profit Margin',
    '8. Break-Even Units',
    '9. Average Selling Price',
    '10. All-In Cost / Unit',
  ]) {
    assert.ok(html.includes(label), `Missing KPI card: ${label}`);
  }
  assert.ok(html.includes('NPR 150,000.00'));
  assert.ok(html.includes('80 units'));
  assert.ok(html.includes('+12.5% vs Previous Month (2026-11)'));

  const detailModalSrc = readSrc('src/components/revenue/ProductProfitabilityDetailModal.tsx');
  assert.match(detailModalSrc, /calculateUnitCostProfitBreakdown/);
  assert.match(detailModalSrc, /Unprofitable Unit Economics/);

  const calcSrc = readSrc('src/components/revenue/UnitEconomicsCalculator.tsx');
  assert.match(calcSrc, /Unsaved Scenario/);
  assert.match(calcSrc, /Matches Saved Record/);

  const breakEvenSrc = readSrc('src/components/revenue/BreakEvenForecastingStudio.tsx');
  assert.match(breakEvenSrc, /Sales Volume Sensitivity Analysis/);
  assert.match(breakEvenSrc, /Target Selling Price Calculator/);
  assert.match(breakEvenSrc, /Planning reference only/);

  const reportsSrc = readSrc('src/components/revenue/FinancialReportsHub.tsx');
  assert.match(reportsSrc, /1\. Revenue Report/);
  assert.match(reportsSrc, /2\. Direct Cost Report/);
  assert.match(reportsSrc, /3\. Fixed Overhead Report/);
  assert.match(reportsSrc, /4\. Allocation Report/);
  assert.match(reportsSrc, /5\. Profitability Report/);

  const revenuePageSrc = readSrc('src/pages/dashboard/Revenue.tsx');
  assert.match(revenuePageSrc, /SELECTED_MONTH/);
  assert.doesNotMatch(revenuePageSrc, /\bSparkles\b/);
});
