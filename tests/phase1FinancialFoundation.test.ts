import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  convertToMonthlyOverhead,
  summarizeMonthlyOverhead,
  UnitEconomicsLineInput,
  FixedOverheadInput,
} from '../src/lib/financialEngine';
import { formatNPR, formatPercent, roundFinancial } from '../src/lib/format';
import { createFinancialStorage } from '../api/_server/services/financialStorage';
import { extractPartsCost } from '../api/_server/routes/revenue';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-lab-phase1-'));

after(() => {
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup warnings
  }
  setTimeout(() => process.exit(0), 100);
});

test('Phase 1 Financial Foundation: NPR Formatting & Precision Standard', () => {
  assert.equal(formatNPR(2500), 'NPR 2,500.00');
  assert.equal(formatNPR(-10000), '-NPR 10,000.00');
  assert.equal(formatNPR(0), 'NPR 0.00');
  assert.equal(formatNPR(null), 'NPR 0.00');
  assert.equal(formatNPR(NaN), 'NPR 0.00');
  assert.equal(roundFinancial(0.1 + 0.2, 2), 0.3);
  assert.equal(formatPercent(33.33333, 2), '33.33%');
  assert.equal(formatPercent(-6.66667, 2), '-6.67%');
  assert.equal(formatPercent(null), 'N/A');
});

test('Phase 1 Financial Foundation: Exact Test Scenario Verification (C=1000, P=1500, Q=100, F=60000, 100%)', () => {
  const line: UnitEconomicsLineInput = {
    id: 'test-line-display',
    name: 'OLED Display Replacement',
    category: 'Display & Touch Replacement',
    directCostMode: 'CONSOLIDATED',
    directCostPerUnit: 1000,
    sellingPricePerUnit: 1500,
    monthlyVolume: 100,
    reportingMonth: '2026-12',
    volumeClassification: 'ACTUAL',
  };

  const result = allocateOverheadAndCalculate([line], 60000, {
    method: 'SINGLE_PRODUCT',
    targetUnitEconomicsId: line.id,
  });

  assert.equal(result.totalOverhead, 60000);
  assert.equal(result.allocatedOverhead, 60000);
  assert.equal(result.unallocatedOverhead, 0);
  assert.equal(result.isReconciled, true);
  assert.equal(result.lines.length, 1);

  const l = result.lines[0];
  assert.equal(l.contributionPerUnit, 500);
  assert.equal(formatNPR(l.contributionPerUnit), 'NPR 500.00');
  assert.equal(roundFinancial(l.grossMarginPct!, 2), 33.33);
  assert.equal(roundFinancial(l.markupPct!, 2), 50);
  assert.equal(l.allocatedOverheadPerUnit, 600);
  assert.equal(formatNPR(l.allocatedOverheadPerUnit!), 'NPR 600.00');
  assert.equal(l.allInCostPerUnit, 1600);
  assert.equal(formatNPR(l.allInCostPerUnit!), 'NPR 1,600.00');
  assert.equal(l.breakEvenUnits, 120);
  assert.equal(l.breakEvenReachable, true);
  assert.equal(l.monthlyRevenue, 150000);
  assert.equal(formatNPR(l.monthlyRevenue), 'NPR 150,000.00');
  assert.equal(l.monthlyDirectCosts, 100000);
  assert.equal(formatNPR(l.monthlyDirectCosts), 'NPR 100,000.00');
  assert.equal(l.monthlyContribution, 50000);
  assert.equal(formatNPR(l.monthlyContribution), 'NPR 50,000.00');
  assert.equal(l.allocatedNetProfit, -10000);
  assert.equal(formatNPR(l.allocatedNetProfit), '-NPR 10,000.00');
  assert.equal(roundFinancial(l.netProfitMarginPct!, 2), -6.67);

  const targetPrice20Pct = calculateTargetSellingPrice(
    l.directCostPerUnit,
    l.allocatedOverhead,
    l.monthlyVolume,
    0.2
  );
  assert.equal(roundFinancial(targetPrice20Pct!, 2), 2000);
  assert.equal(formatNPR(targetPrice20Pct!), 'NPR 2,000.00');
});

test('Phase 1 Financial Foundation: Direct Cost Itemized vs Consolidated & Validation', () => {
  const itemizedCost = calculateDirectCostPerUnit({
    directCostMode: 'ITEMIZED',
    sparePartCost: 3200,
    inboundTransportCost: 120,
    customsImportCost: 280,
    packagingCost: 35,
    adhesiveOcaCost: 90,
    consumablesCost: 45,
    otherDirectCost: 30,
    extraCostComponents: [{ label: 'Waterproof Seal Gasket', amount: 100 }],
  });
  assert.equal(itemizedCost, 3900);

  const consolidatedCost = calculateDirectCostPerUnit({
    directCostMode: 'CONSOLIDATED',
    directCostPerUnit: 2450.75,
    sparePartCost: 9999, // ignored when mode is CONSOLIDATED
  });
  assert.equal(consolidatedCost, 2450.75);

  assert.throws(
    () =>
      calculateDirectCostPerUnit({
        directCostMode: 'ITEMIZED',
        sparePartCost: -50,
      }),
    /cannot be negative/
  );
});

test('Phase 1 Financial Foundation: Monthly & Annual Fixed Overhead Aggregation', () => {
  const expenses: FixedOverheadInput[] = [
    {
      id: 'oh-1',
      name: 'Main Workshop Rent',
      category: 'Store Rent',
      amount: 45000,
      frequency: 'MONTHLY',
      expenseType: 'ACTUAL',
      accountingPeriod: '2026-12',
      effectiveDate: '2026-12-01',
      status: 'ACTIVE',
    },
    {
      id: 'oh-2',
      name: 'Annual Software License',
      category: 'Internet and Software',
      amount: 24000,
      frequency: 'ANNUAL',
      expenseType: 'ACTUAL',
      accountingPeriod: '2026-12',
      effectiveDate: '2026-12-01',
      status: 'ACTIVE',
    },
    {
      id: 'oh-3',
      name: 'Planned Marketing Reserve',
      category: 'Other Fixed Expenses',
      amount: 13000,
      frequency: 'MONTHLY',
      expenseType: 'BUDGETED',
      accountingPeriod: '2026-12',
      effectiveDate: '2026-12-01',
      status: 'ACTIVE',
    },
    {
      id: 'oh-4',
      name: 'Old Suspended Expense',
      category: 'Maintenance',
      amount: 5000,
      frequency: 'MONTHLY',
      expenseType: 'ACTUAL',
      accountingPeriod: '2026-12',
      effectiveDate: '2026-12-01',
      status: 'INACTIVE',
    },
  ];

  assert.equal(convertToMonthlyOverhead(24000, 'ANNUAL'), 2000);
  const summary = summarizeMonthlyOverhead(expenses, { accountingPeriod: '2026-12' });
  assert.equal(summary.actualMonthlyOverhead, 47000);
  assert.equal(summary.budgetedMonthlyOverhead, 13000);
  assert.equal(summary.totalMonthlyOverhead, 60000);
  assert.equal(summary.activeCount, 3);
});

test('Phase 1 Financial Foundation: Multi-Product Allocation Methods, Reconciliation & Edge Cases', () => {
  const lines: UnitEconomicsLineInput[] = [
    {
      id: 'p1',
      name: 'Display Repair',
      category: 'Display & Touch Replacement',
      directCostMode: 'CONSOLIDATED',
      directCostPerUnit: 1000,
      sellingPricePerUnit: 2000,
      monthlyVolume: 60, // Rev 120,000 (75% rev, 60% vol)
      reportingMonth: '2026-12',
      volumeClassification: 'ACTUAL',
    },
    {
      id: 'p2',
      name: 'Battery Replacement',
      category: 'Battery Replacement',
      directCostMode: 'CONSOLIDATED',
      directCostPerUnit: 500,
      sellingPricePerUnit: 1000,
      monthlyVolume: 40, // Rev 40,000 (25% rev, 40% vol)
      reportingMonth: '2026-12',
      volumeClassification: 'ACTUAL',
    },
  ];

  // 1. Revenue-weighted
  const revWeighted = allocateOverheadAndCalculate(lines, 100000, { method: 'REVENUE_WEIGHTED' });
  assert.equal(revWeighted.isReconciled, true);
  assert.equal(revWeighted.allocatedOverhead, 100000);
  assert.equal(revWeighted.unallocatedOverhead, 0);
  assert.equal(revWeighted.lines[0].allocatedOverhead, 75000);
  assert.equal(revWeighted.lines[1].allocatedOverhead, 25000);
  // Company Operating Profit = (60*1000 + 40*500) - 100000 = 80000 - 100000 = -20000 (overhead subtracted ONCE)
  assert.equal(revWeighted.companySummary.companyOperatingProfit, -20000);

  // 2. Volume-weighted
  const volWeighted = allocateOverheadAndCalculate(lines, 100000, { method: 'VOLUME_WEIGHTED' });
  assert.equal(volWeighted.lines[0].allocatedOverhead, 60000);
  assert.equal(volWeighted.lines[1].allocatedOverhead, 40000);

  // 3. Custom percentage with unallocated pool (30% + 50% = 80% allocated, 20% unallocated)
  const customPartial = allocateOverheadAndCalculate(lines, 100000, {
    method: 'CUSTOM_PERCENTAGE',
    customPercentages: { p1: 30, p2: 50 },
  });
  assert.equal(customPartial.allocatedOverhead, 80000);
  assert.equal(customPartial.unallocatedOverhead, 20000);
  assert.equal(customPartial.reconciledTotal, 100000);
  assert.equal(customPartial.isReconciled, true);
  // Company operating profit still subtracts FULL total fixed overhead (100,000), not just allocated (80,000)
  assert.equal(customPartial.companySummary.companyOperatingProfit, -20000);

  // 4. Reject >100% custom allocation
  assert.throws(
    () =>
      allocateOverheadAndCalculate(lines, 100000, {
        method: 'CUSTOM_PERCENTAGE',
        customPercentages: { p1: 70, p2: 40 },
      }),
    /cannot exceed 100%/
  );

  // 5. Reject negative or >100 individual percentage
  assert.throws(
    () =>
      allocateOverheadAndCalculate(lines, 100000, {
        method: 'CUSTOM_PERCENTAGE',
        customPercentages: { p1: -5, p2: 50 },
      }),
    /between 0% and 100%/
  );

  // 6. Edge cases: zero selling price, zero direct cost, zero volume, unreachable break-even, invalid target margin
  assert.equal(calculateGrossMarginPct(0, 100), null);
  assert.equal(calculateMarkupPct(500, 0), null);
  assert.equal(calculateAllocatedOverheadPerUnit(10000, 0), null);
  assert.equal(calculateAllInCostPerUnit(1000, 10000, 0), null);
  assert.equal(calculateTargetSellingPrice(1000, 10000, 0, 0.2), null);
  assert.deepEqual(calculateBreakEvenUnits(50000, 1000, 1000), {
    units: null,
    reachable: false,
    note: 'Break-even is unreachable when selling price is less than or equal to direct cost per unit.',
  });
  assert.deepEqual(calculateBreakEvenUnits(0, 1500, 1000), {
    units: 0,
    reachable: true,
    note: null,
  });
  assert.equal(calculateContributionPerUnit(1000, 1200), -200);
  assert.throws(() => calculateTargetSellingPrice(1000, 5000, 50, 1), /strictly below 100%/);
  assert.throws(() => calculateTargetSellingPrice(1000, 5000, 50, -0.1), /at least 0%/);
});

test('Phase 1 Financial Foundation: Isolated Storage Persistence, Duplicate Prevention, Snapshots & Audits', async () => {
  const testStoreFile = path.join(tempDir, 'finance_foundation_test.json');
  const storage = createFinancialStorage({ filePath: testStoreFile, disableSupabase: true });
  const actor = { id: 'admin-1', name: 'Amit Sharma', role: 'SUPER_ADMIN' };

  const ue = await storage.createUnitEconomics(
    {
      name: 'OLED Display Replacement',
      category: 'Display & Touch Replacement',
      directCostMode: 'ITEMIZED',
      sparePartCost: 900,
      adhesiveOcaCost: 60,
      consumablesCost: 40,
      sellingPricePerUnit: 1500,
      monthlyVolume: 100,
      reportingMonth: '2026-11',
      volumeClassification: 'ACTUAL',
    },
    actor
  );
  assert.equal(ue.directCostPerUnit, 1000);

  const oh1 = await storage.createFixedOverhead(
    {
      name: 'Store Rent',
      category: 'Store Rent',
      amount: 60000,
      frequency: 'MONTHLY',
      expenseType: 'ACTUAL',
      accountingPeriod: '2026-11',
      effectiveDate: '2026-11-01',
    },
    actor
  );
  assert.equal(oh1.monthlyEquivalent, 60000);

  // Duplicate active overhead in same period + category + type should be rejected
  await assert.rejects(
    () =>
      storage.createFixedOverhead(
        {
          name: 'store rent',
          category: 'Store Rent',
          amount: 60000,
          frequency: 'MONTHLY',
          expenseType: 'ACTUAL',
          accountingPeriod: '2026-11',
          effectiveDate: '2026-11-01',
        },
        actor
      ),
    /Duplicate active overhead/
  );

  // Save allocation config & capture historical snapshot
  const saved = await storage.saveAllocationConfig(
    {
      reportingMonth: '2026-11',
      method: 'SINGLE_PRODUCT',
      targetUnitEconomicsId: ue.id,
    },
    actor
  );
  assert.equal(saved.calculation.lines[0].breakEvenUnits, 120);

  const snapshot = await storage.createFinancialSnapshot(
    { reportingMonth: '2026-11', label: 'November 2026 Baseline' },
    actor
  );
  assert.equal(snapshot.companyOperatingProfit, -10000);

  // Mutating unit economics after snapshot must preserve snapshot's historical values
  await storage.updateUnitEconomics(ue.id, { sellingPricePerUnit: 2200 }, actor);
  const snapshots = await storage.listSnapshots('2026-11');
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].companyOperatingProfit, -10000);
  assert.equal(snapshots[0].assumptionsJson.unitEconomicsLines[0].sellingPricePerUnit, 1500);

  const audits = await storage.listFinancialAuditEvents(20);
  assert.ok(audits.some((a) => a.entityType === 'SNAPSHOT' && a.action === 'SNAPSHOT_CREATED'));
  assert.ok(audits.some((a) => a.entityType === 'ALLOCATION_CONFIG' && a.action === 'ALLOCATION_SAVED'));
});

test('Phase 1 Financial Foundation: Repaired Parts Cost Extraction & Route RBAC Hardening', () => {
  const inventoryMap = new Map<string, { purchasePrice: number }>([
    ['inv-oled-1', { purchasePrice: 3450.5 }],
  ]);

  // Inventory lookup fallback when inline purchasePrice omitted
  const extracted = extractPartsCost(
    JSON.stringify([{ inventoryItemId: 'inv-oled-1', name: 'OLED Panel', quantity: 2 }]),
    0,
    inventoryMap
  );
  assert.equal(extracted.partsCost, 6901);
  assert.equal(extracted.partsSummary, 'OLED Panel');

  // RBAC check on api/_server/routes/revenue.ts
  const routeSrc = fs.readFileSync(path.resolve(process.cwd(), 'api/_server/routes/revenue.ts'), 'utf8');
  assert.match(routeSrc, /router\.get\('\/unit-economics',\s*authenticate,\s*authorize\(REVENUE_ANALYTICS_ROLES\)/);
  assert.match(routeSrc, /router\.post\('\/overhead',\s*authenticate,\s*authorize\(REVENUE_ANALYTICS_ROLES\)/);
  assert.match(routeSrc, /router\.put\('\/allocation',\s*authenticate,\s*authorize\(REVENUE_ANALYTICS_ROLES\)/);
  assert.match(routeSrc, /router\.post\('\/snapshots',\s*authenticate,\s*authorize\(REVENUE_ANALYTICS_ROLES\)/);
  assert.doesNotMatch(routeSrc, /REVENUE_VIEW_ROLES = \[.*'TECHNICIAN'/);
  assert.doesNotMatch(routeSrc, /REVENUE_VIEW_ROLES = \[.*'RECEPTIONIST'/);
});
