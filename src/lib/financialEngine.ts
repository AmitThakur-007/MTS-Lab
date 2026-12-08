/**
 * MTS LAB — Centralized Financial Calculation Engine
 *
 * Pure, deterministic, independently testable management-accounting functions.
 * Maintains full floating-point precision internally; rounding occurs only
 * when explicitly requested for display or 2-decimal persistence.
 */

export type DirectCostMode = 'CONSOLIDATED' | 'ITEMIZED';
export type VolumeClassification = 'ACTUAL' | 'PROJECTED';
export type ExpenseFrequency = 'MONTHLY' | 'ANNUAL';
export type ExpenseType = 'ACTUAL' | 'BUDGETED';
export type OverheadStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type AllocationMethod =
  | 'SINGLE_PRODUCT'
  | 'CUSTOM_PERCENTAGE'
  | 'REVENUE_WEIGHTED'
  | 'VOLUME_WEIGHTED';

export const DEFAULT_OVERHEAD_CATEGORIES = [
  'Store Rent',
  'Staff Salaries',
  'Electricity and Utilities',
  'Internet and Software',
  'Maintenance',
  'Other Fixed Expenses',
] as const;

export const DIRECT_COST_COMPONENT_FIELDS = [
  { key: 'sparePartCost', label: 'Display / Spare-Part Purchase Cost' },
  { key: 'inboundTransportCost', label: 'Inbound Transportation' },
  { key: 'customsImportCost', label: 'Customs / Import-Related Expenses' },
  { key: 'packagingCost', label: 'Packaging' },
  { key: 'adhesiveOcaCost', label: 'Adhesive & OCA' },
  { key: 'consumablesCost', label: 'Consumables' },
  { key: 'otherDirectCost', label: 'Other Directly Attributable Materials' },
] as const;

export interface ExtraDirectCostItem {
  label: string;
  amount: number;
}

export interface DirectCostBreakdownInput {
  directCostMode?: DirectCostMode;
  directCostPerUnit?: number | null;
  sparePartCost?: number | null;
  inboundTransportCost?: number | null;
  customsImportCost?: number | null;
  packagingCost?: number | null;
  adhesiveOcaCost?: number | null;
  consumablesCost?: number | null;
  otherDirectCost?: number | null;
  extraCostComponents?: ExtraDirectCostItem[] | null;
}

export interface UnitEconomicsLineInput extends DirectCostBreakdownInput {
  id: string;
  name: string;
  sku?: string | null;
  category: string;
  sellingPricePerUnit: number;
  monthlyVolume: number;
  reportingMonth: string;
  volumeClassification: VolumeClassification;
  description?: string | null;
  sourceType?: 'REPAIR_SERVICE' | 'PRODUCT' | 'INVENTORY_ITEM' | 'CUSTOM' | null;
  sourceId?: string | null;
  isActive?: boolean;
}

export interface FixedOverheadInput {
  id: string;
  name: string;
  category: string;
  amount: number;
  frequency: ExpenseFrequency;
  expenseType: ExpenseType;
  accountingPeriod: string;
  effectiveDate: string;
  description?: string | null;
  status: OverheadStatus;
}

export interface OverheadSummary {
  totalMonthlyOverhead: number;
  actualMonthlyOverhead: number;
  budgetedMonthlyOverhead: number;
  activeCount: number;
  categoryTotals: Array<{
    category: string;
    monthlyTotal: number;
    actualMonthlyTotal: number;
    budgetedMonthlyTotal: number;
    itemCount: number;
  }>;
  items: Array<FixedOverheadInput & { monthlyEquivalent: number }>;
}

export interface AllocationConfigInput {
  method: AllocationMethod;
  targetUnitEconomicsId?: string | null;
  customPercentages?: Record<string, number>;
}

export interface ProductUnitEconomicsResult {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  reportingMonth: string;
  volumeClassification: VolumeClassification;
  directCostPerUnit: number;
  sellingPricePerUnit: number;
  monthlyVolume: number;
  allocationShare: number; // 0..1
  allocationPercentage: number; // 0..100
  allocatedOverhead: number; // F_i
  contributionPerUnit: number; // P - C
  grossMarginPct: number | null; // ((P - C) / P) * 100
  markupPct: number | null; // ((P - C) / C) * 100
  allocatedOverheadPerUnit: number | null; // F_i / Q
  allInCostPerUnit: number | null; // C + (F_i / Q)
  breakEvenUnits: number | null; // CEILING(F_i / (P - C))
  breakEvenReachable: boolean;
  breakEvenNote: string | null;
  monthlyRevenue: number; // P * Q
  monthlyDirectCosts: number; // C * Q
  monthlyContribution: number; // (P - C) * Q
  allocatedNetProfit: number; // (P - C) * Q - F_i
  netProfitMarginPct: number | null; // (Net Profit / Revenue) * 100
  netProfitPerUnit: number | null; // P - C - (F_i / Q)
}

export interface AllocationReconciliationResult {
  method: AllocationMethod;
  totalOverhead: number;
  allocatedOverhead: number;
  unallocatedOverhead: number;
  reconciledTotal: number;
  isReconciled: boolean;
  totalPercentageAssigned: number;
  lines: ProductUnitEconomicsResult[];
  companySummary: {
    totalRevenue: number;
    totalDirectCosts: number;
    totalContribution: number;
    totalFixedOverhead: number;
    allocatedOverhead: number;
    unallocatedOverhead: number;
    companyOperatingProfit: number; // Total Contribution - Total Fixed Overhead
    companyOperatingMarginPct: number | null;
    totalUnits: number;
  };
}

const EPSILON = 1e-9;

export function assertFiniteNonNegative(value: unknown, fieldName: string): number {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldName} must be a finite number.`);
  }
  if (num < 0) {
    throw new Error(`${fieldName} cannot be negative.`);
  }
  return num;
}

export function assertFiniteNonNegativeInt(value: unknown, fieldName: string): number {
  const num = assertFiniteNonNegative(value, fieldName);
  if (!Number.isInteger(num)) {
    throw new Error(`${fieldName} must be a whole integer.`);
  }
  return num;
}

export function isValidReportingMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test((month || '').trim());
}

/**
 * 1. Direct Cost Aggregation
 * Formula: C = Sum of Direct Cost Components (or consolidated C if mode is CONSOLIDATED)
 */
export function calculateDirectCostPerUnit(input: DirectCostBreakdownInput): number {
  const mode: DirectCostMode = input.directCostMode === 'ITEMIZED' ? 'ITEMIZED' : 'CONSOLIDATED';

  if (mode === 'CONSOLIDATED') {
    return assertFiniteNonNegative(input.directCostPerUnit ?? 0, 'Direct cost per unit');
  }

  const baseComponents = [
    assertFiniteNonNegative(input.sparePartCost ?? 0, 'Spare part cost'),
    assertFiniteNonNegative(input.inboundTransportCost ?? 0, 'Inbound transport cost'),
    assertFiniteNonNegative(input.customsImportCost ?? 0, 'Customs/import cost'),
    assertFiniteNonNegative(input.packagingCost ?? 0, 'Packaging cost'),
    assertFiniteNonNegative(input.adhesiveOcaCost ?? 0, 'Adhesive and OCA cost'),
    assertFiniteNonNegative(input.consumablesCost ?? 0, 'Consumables cost'),
    assertFiniteNonNegative(input.otherDirectCost ?? 0, 'Other direct cost'),
  ];

  let total = baseComponents.reduce((sum, val) => sum + val, 0);

  if (Array.isArray(input.extraCostComponents)) {
    for (const item of input.extraCostComponents) {
      if (!item) continue;
      total += assertFiniteNonNegative(item.amount ?? 0, `Direct cost component "${item.label || 'extra'}"`);
    }
  }

  return total;
}

/**
 * 2. Monthly Fixed Overhead Calculation & Annual Conversion
 * Converts ANNUAL expenses via amount / 12.
 * Formula: F = Total Monthly Fixed Overhead (ACTIVE records only)
 */
export function convertToMonthlyOverhead(amount: number, frequency: ExpenseFrequency): number {
  const validAmount = assertFiniteNonNegative(amount, 'Overhead expense amount');
  if (frequency === 'ANNUAL') {
    return validAmount / 12;
  }
  if (frequency === 'MONTHLY') {
    return validAmount;
  }
  throw new Error(`Unsupported expense frequency: ${String(frequency)}`);
}

export function summarizeMonthlyOverhead(
  expenses: FixedOverheadInput[],
  options: {
    accountingPeriod?: string;
    expenseTypeFilter?: 'ALL' | ExpenseType;
    includeInactive?: boolean;
  } = {}
): OverheadSummary {
  const { accountingPeriod, expenseTypeFilter = 'ALL', includeInactive = false } = options;

  const filtered = expenses.filter((exp) => {
    if (!includeInactive && exp.status !== 'ACTIVE') return false;
    if (accountingPeriod && exp.accountingPeriod !== accountingPeriod) return false;
    if (expenseTypeFilter !== 'ALL' && exp.expenseType !== expenseTypeFilter) return false;
    return true;
  });

  let totalMonthlyOverhead = 0;
  let actualMonthlyOverhead = 0;
  let budgetedMonthlyOverhead = 0;
  const catMap = new Map<
    string,
    { category: string; monthlyTotal: number; actualMonthlyTotal: number; budgetedMonthlyTotal: number; itemCount: number }
  >();

  const enrichedItems = filtered.map((exp) => {
    const monthlyEquivalent = convertToMonthlyOverhead(exp.amount, exp.frequency);
    if (exp.status === 'ACTIVE') {
      totalMonthlyOverhead += monthlyEquivalent;
      if (exp.expenseType === 'ACTUAL') {
        actualMonthlyOverhead += monthlyEquivalent;
      } else {
        budgetedMonthlyOverhead += monthlyEquivalent;
      }

      const category = (exp.category || 'Other Fixed Expenses').trim() || 'Other Fixed Expenses';
      const existing = catMap.get(category) || {
        category,
        monthlyTotal: 0,
        actualMonthlyTotal: 0,
        budgetedMonthlyTotal: 0,
        itemCount: 0,
      };
      existing.monthlyTotal += monthlyEquivalent;
      if (exp.expenseType === 'ACTUAL') {
        existing.actualMonthlyTotal += monthlyEquivalent;
      } else {
        existing.budgetedMonthlyTotal += monthlyEquivalent;
      }
      existing.itemCount += 1;
      catMap.set(category, existing);
    }

    return {
      ...exp,
      monthlyEquivalent,
    };
  });

  return {
    totalMonthlyOverhead,
    actualMonthlyOverhead,
    budgetedMonthlyOverhead,
    activeCount: filtered.filter((e) => e.status === 'ACTIVE').length,
    categoryTotals: Array.from(catMap.values()).sort((a, b) => b.monthlyTotal - a.monthlyTotal),
    items: enrichedItems,
  };
}

/**
 * 3. Core Unit Economics & Profitability Formulas
 */
export function calculateContributionPerUnit(sellingPrice: number, directCost: number): number {
  const p = assertFiniteNonNegative(sellingPrice, 'Selling price');
  const c = assertFiniteNonNegative(directCost, 'Direct cost');
  return p - c;
}

export function calculateGrossMarginPct(sellingPrice: number, directCost: number): number | null {
  const p = assertFiniteNonNegative(sellingPrice, 'Selling price');
  const c = assertFiniteNonNegative(directCost, 'Direct cost');
  if (p <= 0) return null;
  return ((p - c) / p) * 100;
}

export function calculateMarkupPct(sellingPrice: number, directCost: number): number | null {
  const p = assertFiniteNonNegative(sellingPrice, 'Selling price');
  const c = assertFiniteNonNegative(directCost, 'Direct cost');
  if (c <= 0) return null;
  return ((p - c) / c) * 100;
}

export function calculateAllocatedOverheadPerUnit(allocatedOverhead: number, quantity: number): number | null {
  const f = assertFiniteNonNegative(allocatedOverhead, 'Allocated overhead');
  const q = assertFiniteNonNegative(quantity, 'Sales volume');
  if (q <= 0) return null;
  return f / q;
}

export function calculateAllInCostPerUnit(
  directCost: number,
  allocatedOverhead: number,
  quantity: number
): number | null {
  const c = assertFiniteNonNegative(directCost, 'Direct cost');
  const overheadPerUnit = calculateAllocatedOverheadPerUnit(allocatedOverhead, quantity);
  if (overheadPerUnit === null) return null;
  return c + overheadPerUnit;
}

export function calculateBreakEvenUnits(
  allocatedOverhead: number,
  sellingPrice: number,
  directCost: number
): { units: number | null; reachable: boolean; note: string | null } {
  const f = assertFiniteNonNegative(allocatedOverhead, 'Allocated overhead');
  const p = assertFiniteNonNegative(sellingPrice, 'Selling price');
  const c = assertFiniteNonNegative(directCost, 'Direct cost');
  const contribution = p - c;

  if (contribution <= 0) {
    return {
      units: null,
      reachable: false,
      note: 'Break-even is unreachable when selling price is less than or equal to direct cost per unit.',
    };
  }

  if (f === 0) {
    return {
      units: 0,
      reachable: true,
      note: null,
    };
  }

  const raw = f / contribution;
  // Avoid floating point overshoot like 120.00000000000001 -> 121
  const nearestInt = Math.round(raw);
  const units = Math.abs(raw - nearestInt) < 1e-11 ? nearestInt : Math.ceil(raw);

  return {
    units,
    reachable: true,
    note: null,
  };
}

export function calculateTargetSellingPrice(
  directCost: number,
  allocatedOverhead: number,
  quantity: number,
  targetMarginFraction: number
): number | null {
  const c = assertFiniteNonNegative(directCost, 'Direct cost');
  const f = assertFiniteNonNegative(allocatedOverhead, 'Allocated overhead');
  const q = assertFiniteNonNegative(quantity, 'Sales volume');

  if (!Number.isFinite(targetMarginFraction) || targetMarginFraction < 0 || targetMarginFraction >= 1) {
    throw new Error('Target net margin must be at least 0% (0) and strictly below 100% (1).');
  }

  if (q <= 0) {
    return null;
  }

  const allInCost = c + f / q;
  return allInCost / (1 - targetMarginFraction);
}

export function calculateProductUnitEconomics(params: {
  id: string;
  name: string;
  sku?: string | null;
  category: string;
  reportingMonth: string;
  volumeClassification: VolumeClassification;
  directCostPerUnit: number;
  sellingPricePerUnit: number;
  monthlyVolume: number;
  allocationShare: number;
  allocatedOverhead: number;
}): ProductUnitEconomicsResult {
  const c = assertFiniteNonNegative(params.directCostPerUnit, 'Direct cost per unit');
  const p = assertFiniteNonNegative(params.sellingPricePerUnit, 'Selling price per unit');
  const q = assertFiniteNonNegative(params.monthlyVolume, 'Monthly volume');
  const f_i = assertFiniteNonNegative(params.allocatedOverhead, 'Allocated overhead');
  const share = assertFiniteNonNegative(params.allocationShare, 'Allocation share');

  const contributionPerUnit = calculateContributionPerUnit(p, c);
  const grossMarginPct = calculateGrossMarginPct(p, c);
  const markupPct = calculateMarkupPct(p, c);
  const allocatedOverheadPerUnit = calculateAllocatedOverheadPerUnit(f_i, q);
  const allInCostPerUnit = calculateAllInCostPerUnit(c, f_i, q);
  const breakEven = calculateBreakEvenUnits(f_i, p, c);

  const monthlyRevenue = p * q;
  const monthlyDirectCosts = c * q;
  const monthlyContribution = contributionPerUnit * q;
  const allocatedNetProfit = monthlyContribution - f_i;
  const netProfitMarginPct = monthlyRevenue > 0 ? (allocatedNetProfit / monthlyRevenue) * 100 : null;
  const netProfitPerUnit = q > 0 ? contributionPerUnit - f_i / q : null;

  return {
    id: params.id,
    name: params.name,
    sku: params.sku ?? null,
    category: params.category,
    reportingMonth: params.reportingMonth,
    volumeClassification: params.volumeClassification,
    directCostPerUnit: c,
    sellingPricePerUnit: p,
    monthlyVolume: q,
    allocationShare: share,
    allocationPercentage: share * 100,
    allocatedOverhead: f_i,
    contributionPerUnit,
    grossMarginPct,
    markupPct,
    allocatedOverheadPerUnit,
    allInCostPerUnit,
    breakEvenUnits: breakEven.units,
    breakEvenReachable: breakEven.reachable,
    breakEvenNote: breakEven.note,
    monthlyRevenue,
    monthlyDirectCosts,
    monthlyContribution,
    allocatedNetProfit,
    netProfitMarginPct,
    netProfitPerUnit,
  };
}

/**
 * 4. Multi-Product Overhead Allocation Engine
 * Supports SINGLE_PRODUCT, CUSTOM_PERCENTAGE, REVENUE_WEIGHTED, VOLUME_WEIGHTED.
 * Reconciles allocated + unallocated overhead against total overhead.
 * Never silently assigns 100% overhead to every product.
 */
export function allocateOverheadAndCalculate(
  lines: UnitEconomicsLineInput[],
  totalOverheadInput: number,
  config: AllocationConfigInput
): AllocationReconciliationResult {
  const totalOverhead = assertFiniteNonNegative(totalOverheadInput, 'Total monthly fixed overhead');
  const method = config.method;

  const activeLines = lines.filter((l) => l.isActive !== false);

  const prepared = activeLines.map((line) => {
    const c = calculateDirectCostPerUnit(line);
    const p = assertFiniteNonNegative(line.sellingPricePerUnit, `Selling price for "${line.name}"`);
    const q = assertFiniteNonNegative(line.monthlyVolume, `Monthly volume for "${line.name}"`);
    return {
      line,
      c,
      p,
      q,
      revenue: p * q,
    };
  });

  const shares = new Map<string, number>();

  if (prepared.length === 0) {
    return {
      method,
      totalOverhead,
      allocatedOverhead: 0,
      unallocatedOverhead: totalOverhead,
      reconciledTotal: totalOverhead,
      isReconciled: true,
      totalPercentageAssigned: 0,
      lines: [],
      companySummary: {
        totalRevenue: 0,
        totalDirectCosts: 0,
        totalContribution: 0,
        totalFixedOverhead: totalOverhead,
        allocatedOverhead: 0,
        unallocatedOverhead: totalOverhead,
        companyOperatingProfit: -totalOverhead,
        companyOperatingMarginPct: null,
        totalUnits: 0,
      },
    };
  }

  if (method === 'SINGLE_PRODUCT') {
    const targetId = config.targetUnitEconomicsId;
    if (!targetId) {
      throw new Error('Single-product allocation requires selecting a target product or service line.');
    }
    const targetExists = prepared.some((item) => item.line.id === targetId);
    if (!targetExists) {
      throw new Error('Selected target product or service line was not found among active lines.');
    }
    for (const item of prepared) {
      shares.set(item.line.id, item.line.id === targetId ? 1 : 0);
    }
  } else if (method === 'CUSTOM_PERCENTAGE') {
    const pctMap = config.customPercentages || {};
    let totalPct = 0;

    for (const item of prepared) {
      const rawPct = pctMap[item.line.id] ?? 0;
      const pct = Number(rawPct);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new Error(`Allocation percentage for "${item.line.name}" must be between 0% and 100%.`);
      }
      totalPct += pct;
      shares.set(item.line.id, pct / 100);
    }

    if (totalPct > 100 + EPSILON) {
      throw new Error(
        `Total custom allocation percentage (${totalPct.toFixed(2)}%) cannot exceed 100%.`
      );
    }
  } else if (method === 'REVENUE_WEIGHTED') {
    const totalRevenue = prepared.reduce((sum, item) => sum + item.revenue, 0);
    for (const item of prepared) {
      const share = totalRevenue > 0 ? item.revenue / totalRevenue : 0;
      shares.set(item.line.id, share);
    }
  } else if (method === 'VOLUME_WEIGHTED') {
    const totalUnits = prepared.reduce((sum, item) => sum + item.q, 0);
    for (const item of prepared) {
      const share = totalUnits > 0 ? item.q / totalUnits : 0;
      shares.set(item.line.id, share);
    }
  } else {
    throw new Error(`Unsupported allocation method: ${String(method)}`);
  }

  let allocatedOverhead = 0;
  let totalShare = 0;

  const computedLines: ProductUnitEconomicsResult[] = prepared.map((item) => {
    const share = shares.get(item.line.id) ?? 0;
    totalShare += share;
    const f_i = totalOverhead * share;
    allocatedOverhead += f_i;

    return calculateProductUnitEconomics({
      id: item.line.id,
      name: item.line.name,
      sku: item.line.sku ?? null,
      category: item.line.category,
      reportingMonth: item.line.reportingMonth,
      volumeClassification: item.line.volumeClassification,
      directCostPerUnit: item.c,
      sellingPricePerUnit: item.p,
      monthlyVolume: item.q,
      allocationShare: share,
      allocatedOverhead: f_i,
    });
  });

  // Clamp tiny floating-point overshoot so unallocatedOverhead never renders -0.00
  let unallocatedOverhead = totalOverhead - allocatedOverhead;
  if (Math.abs(unallocatedOverhead) < EPSILON) {
    unallocatedOverhead = 0;
  } else if (unallocatedOverhead < 0) {
    unallocatedOverhead = 0;
  }

  const reconciledTotal = allocatedOverhead + unallocatedOverhead;
  const isReconciled = Math.abs(reconciledTotal - totalOverhead) <= 1e-6;

  const totalRevenue = computedLines.reduce((sum, l) => sum + l.monthlyRevenue, 0);
  const totalDirectCosts = computedLines.reduce((sum, l) => sum + l.monthlyDirectCosts, 0);
  const totalContribution = computedLines.reduce((sum, l) => sum + l.monthlyContribution, 0);
  const totalUnits = computedLines.reduce((sum, l) => sum + l.monthlyVolume, 0);

  // Company operating profit subtracts total fixed overhead ONCE (never double-counted!)
  const companyOperatingProfit = totalContribution - totalOverhead;
  const companyOperatingMarginPct =
    totalRevenue > 0 ? (companyOperatingProfit / totalRevenue) * 100 : null;

  return {
    method,
    totalOverhead,
    allocatedOverhead,
    unallocatedOverhead,
    reconciledTotal,
    isReconciled,
    totalPercentageAssigned: totalShare * 100,
    lines: computedLines,
    companySummary: {
      totalRevenue,
      totalDirectCosts,
      totalContribution,
      totalFixedOverhead: totalOverhead,
      allocatedOverhead,
      unallocatedOverhead,
      companyOperatingProfit,
      companyOperatingMarginPct,
      totalUnits,
    },
  };
}

/**
 * 5. Phase 2: Volume Sensitivity & Break-Even Forecasting Helpers
 */
export interface VolumePointMetrics {
  volume: number;
  revenue: number;
  directCosts: number;
  fixedOverhead: number;
  totalCost: number;
  profit: number;
  breakEvenUnits: number | null;
  breakEvenReachable: boolean;
  unitsFromBreakEven: number | null;
}

export function calculateVolumePointMetrics(
  sellingPrice: number,
  directCostPerUnit: number,
  fixedOverhead: number,
  volume: number
): VolumePointMetrics {
  const p = assertFiniteNonNegative(sellingPrice, 'Selling price');
  const c = assertFiniteNonNegative(directCostPerUnit, 'Direct cost per unit');
  const f = assertFiniteNonNegative(fixedOverhead, 'Fixed overhead');
  const q = assertFiniteNonNegativeInt(volume, 'Sales volume');

  const revenue = p * q;
  const directCosts = c * q;
  const totalCost = f + directCosts;
  const profit = revenue - totalCost;
  const breakEven = calculateBreakEvenUnits(f, p, c);
  const unitsFromBreakEven =
    breakEven.reachable && breakEven.units !== null ? q - breakEven.units : null;

  return {
    volume: q,
    revenue,
    directCosts,
    fixedOverhead: f,
    totalCost,
    profit,
    breakEvenUnits: breakEven.units,
    breakEvenReachable: breakEven.reachable,
    unitsFromBreakEven,
  };
}

export function calculateBreakEvenSensitivitySeries(params: {
  sellingPrice: number;
  directCostPerUnit: number;
  fixedOverhead: number;
  expectedVolume: number;
  customVolume?: number | null;
}): {
  breakEvenUnits: number | null;
  breakEvenReachable: boolean;
  breakEvenNote: string | null;
  maxChartVolume: number;
  points: VolumePointMetrics[];
} {
  const p = assertFiniteNonNegative(params.sellingPrice, 'Selling price');
  const c = assertFiniteNonNegative(params.directCostPerUnit, 'Direct cost per unit');
  const f = assertFiniteNonNegative(params.fixedOverhead, 'Fixed overhead');
  const expected = assertFiniteNonNegativeInt(params.expectedVolume, 'Expected sales volume');
  const custom =
    params.customVolume !== undefined && params.customVolume !== null
      ? assertFiniteNonNegativeInt(params.customVolume, 'Custom volume')
      : null;

  const breakEven = calculateBreakEvenUnits(f, p, c);

  // Determine a sensible chart upper bound based on expected volume, break-even volume, and standard steps
  const baselineMax = Math.max(
    50,
    Math.ceil(expected * 1.5),
    breakEven.reachable && breakEven.units !== null ? Math.ceil(breakEven.units * 1.5) : 0,
    custom !== null ? Math.ceil(custom * 1.25) : 0
  );

  // Round maxChartVolume cleanly to a human-readable step
  const stepUnit = baselineMax <= 60 ? 10 : baselineMax <= 200 ? 25 : baselineMax <= 600 ? 50 : 100;
  const maxChartVolume = Math.max(50, Math.ceil(baselineMax / stepUnit) * stepUnit);

  const volumeSet = new Set<number>([0, 5, 10, 20, 30, 50, expected, maxChartVolume]);
  if (breakEven.reachable && breakEven.units !== null) {
    volumeSet.add(breakEven.units);
  }
  if (custom !== null) {
    volumeSet.add(custom);
  }

  // Add evenly spaced grid ticks for smooth Revenue / Total Cost / Profit lines
  const gridSteps = 8;
  for (let i = 1; i < gridSteps; i += 1) {
    volumeSet.add(Math.round((maxChartVolume * i) / gridSteps));
  }

  const sortedVolumes = Array.from(volumeSet)
    .filter((q) => Number.isFinite(q) && q >= 0)
    .sort((a, b) => a - b);

  const points = sortedVolumes.map((q) => calculateVolumePointMetrics(p, c, f, q));

  return {
    breakEvenUnits: breakEven.units,
    breakEvenReachable: breakEven.reachable,
    breakEvenNote: breakEven.note,
    maxChartVolume,
    points,
  };
}

/**
 * 6. Phase 2: Per-Unit Selling Price = Direct Cost + Allocated Overhead/Unit + Net Profit/Unit
 * Accurately separates negative-profit (loss) cases rather than flattening into positive stacks.
 */
export interface UnitCostProfitBreakdown {
  sellingPrice: number;
  directCostPerUnit: number;
  allocatedOverheadPerUnit: number;
  allInCostPerUnit: number;
  netProfitPerUnit: number;
  isLoss: boolean;
  reconciledSellingPrice: number;
  isReconciled: boolean;
  directCostPctOfPrice: number | null;
  overheadPctOfPrice: number | null;
  netProfitPctOfPrice: number | null;
  lossOverCostPctOfPrice: number | null;
}

export function calculateUnitCostProfitBreakdown(params: {
  sellingPrice: number;
  directCostPerUnit: number;
  allocatedOverheadPerUnit: number;
}): UnitCostProfitBreakdown {
  const p = assertFiniteNonNegative(params.sellingPrice, 'Selling price');
  const c = assertFiniteNonNegative(params.directCostPerUnit, 'Direct cost per unit');
  const oh = assertFiniteNonNegative(params.allocatedOverheadPerUnit, 'Allocated overhead per unit');

  const allInCostPerUnit = c + oh;
  const netProfitPerUnit = p - allInCostPerUnit;
  const isLoss = netProfitPerUnit < -EPSILON;
  const reconciledSellingPrice = c + oh + netProfitPerUnit;
  const isReconciled = Math.abs(reconciledSellingPrice - p) <= 1e-6;

  return {
    sellingPrice: p,
    directCostPerUnit: c,
    allocatedOverheadPerUnit: oh,
    allInCostPerUnit,
    netProfitPerUnit,
    isLoss,
    reconciledSellingPrice,
    isReconciled,
    directCostPctOfPrice: p > 0 ? (c / p) * 100 : null,
    overheadPctOfPrice: p > 0 ? (oh / p) * 100 : null,
    netProfitPctOfPrice: p > 0 ? (netProfitPerUnit / p) * 100 : null,
    lossOverCostPctOfPrice: p > 0 && isLoss ? (Math.abs(netProfitPerUnit) / p) * 100 : 0,
  };
}

/**
 * 7. Phase 2: Portfolio-Level Summary KPIs derived from Phase 1 Allocation Result
 */
export interface PortfolioKPIsSummary {
  lineCount: number;
  actualLineCount: number;
  projectedLineCount: number;
  totalUnits: number;
  totalRevenue: number;
  totalDirectCosts: number;
  totalContribution: number;
  totalFixedOverhead: number;
  allocatedOverhead: number;
  unallocatedOverhead: number;
  companyOperatingProfit: number;
  grossMarginPct: number | null;
  netOperatingMarginPct: number | null;
  averageSellingPrice: number | null;
  weightedDirectCostPerUnit: number | null;
  allInCostPerUnit: number | null;
  portfolioBreakEvenUnits: number | null;
  portfolioBreakEvenReachable: boolean;
  portfolioBreakEvenNote: string | null;
}

export function summarizePortfolioKPIs(allocation: AllocationReconciliationResult): PortfolioKPIsSummary {
  const { lines, companySummary } = allocation;
  const totalUnits = companySummary.totalUnits;
  const totalRevenue = companySummary.totalRevenue;
  const totalDirectCosts = companySummary.totalDirectCosts;
  const totalContribution = companySummary.totalContribution;
  const totalFixedOverhead = companySummary.totalFixedOverhead;
  const companyOperatingProfit = companySummary.companyOperatingProfit;

  const actualLineCount = lines.filter((l) => l.volumeClassification === 'ACTUAL').length;
  const projectedLineCount = lines.filter((l) => l.volumeClassification === 'PROJECTED').length;

  const averageSellingPrice = totalUnits > 0 ? totalRevenue / totalUnits : null;
  const weightedDirectCostPerUnit = totalUnits > 0 ? totalDirectCosts / totalUnits : null;
  const allInCostPerUnit =
    totalUnits > 0 ? (totalDirectCosts + totalFixedOverhead) / totalUnits : null;
  const grossMarginPct = totalRevenue > 0 ? (totalContribution / totalRevenue) * 100 : null;
  const netOperatingMarginPct =
    totalRevenue > 0 ? (companyOperatingProfit / totalRevenue) * 100 : null;

  let portfolioBreakEvenUnits: number | null = null;
  let portfolioBreakEvenReachable = false;
  let portfolioBreakEvenNote: string | null = null;

  if (lines.length === 0) {
    portfolioBreakEvenNote = 'Configure at least one active product/service unit economics line.';
  } else if (totalUnits <= 0 || averageSellingPrice === null || weightedDirectCostPerUnit === null) {
    portfolioBreakEvenNote = 'Sales volume must be greater than 0 to compute portfolio weighted price and break-even units.';
  } else {
    const be = calculateBreakEvenUnits(
      totalFixedOverhead,
      averageSellingPrice,
      weightedDirectCostPerUnit
    );
    portfolioBreakEvenUnits = be.units;
    portfolioBreakEvenReachable = be.reachable;
    portfolioBreakEvenNote = be.note;
  }

  return {
    lineCount: lines.length,
    actualLineCount,
    projectedLineCount,
    totalUnits,
    totalRevenue,
    totalDirectCosts,
    totalContribution,
    totalFixedOverhead,
    allocatedOverhead: allocation.allocatedOverhead,
    unallocatedOverhead: allocation.unallocatedOverhead,
    companyOperatingProfit,
    grossMarginPct,
    netOperatingMarginPct,
    averageSellingPrice,
    weightedDirectCostPerUnit,
    allInCostPerUnit,
    portfolioBreakEvenUnits,
    portfolioBreakEvenReachable,
    portfolioBreakEvenNote,
  };
}

