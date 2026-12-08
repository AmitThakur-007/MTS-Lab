import React from 'react';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Layers,
  Percent,
  AlertTriangle,
  Building2,
  Target,
  Tag,
  Scale,
  Info,
  CheckCircle2,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatNPR, formatPercent } from '@/lib/format';
import { Tooltip } from '@/components/ui/tooltip';

interface ComparisonData {
  available?: boolean;
  previousLabel?: string | null;
  revenuePctChange?: number | null;
  directCostPctChange?: number | null;
  grossProfitPctChange?: number | null;
  netProfitPctChange?: number | null;
  previousRevenue?: number;
  previousDirectCosts?: number;
  previousGrossProfit?: number;
  previousNetProfit?: number;
}

interface PortfolioSummaryData {
  lineCount?: number;
  actualLineCount?: number;
  projectedLineCount?: number;
  totalUnits?: number;
  totalRevenue?: number;
  totalDirectCosts?: number;
  totalContribution?: number;
  totalFixedOverhead?: number;
  allocatedOverhead?: number;
  unallocatedOverhead?: number;
  companyOperatingProfit?: number;
  grossMarginPct?: number | null;
  netOperatingMarginPct?: number | null;
  averageSellingPrice?: number | null;
  allInCostPerUnit?: number | null;
  portfolioBreakEvenUnits?: number | null;
  portfolioBreakEvenReachable?: boolean;
  portfolioBreakEvenNote?: string | null;
  allocationMethod?: string;
}

interface RevenueSummaryCardsProps {
  summary: {
    grossRevenue: number;
    estimatedBilled: number;
    outstandingReceivables: number;
    totalAdvanceCollected: number;
    totalSettlementCollected: number;
    totalPartsCost: number;
    totalDamageLoss: number;
    totalDirectCosts?: number;
    operatingExpenses?: number;
    grossProfit: number;
    grossMarginPct?: number | null;
    netProfit: number;
    profitMargin: number;
    netMarginPct?: number | null;
    averageTicket: number;
    isMonthlyOrLongerScope?: boolean;
    totalRepairsCount: number;
    completedRepairsCount: number;
    paidRepairsCount: number;
    partialRepairsCount: number;
    unpaidRepairsCount: number;
    courierInTotal: number;
    courierOutTotal: number;
    isOverheadRestricted?: boolean;
    fixedOverheadReference?: {
      accountingPeriod?: string;
      actualMonthlyOverhead?: number;
      budgetedMonthlyOverhead?: number;
      totalMonthlyOverhead?: number;
    };
    portfolioSummary?: PortfolioSummaryData;
  };
  comparison?: ComparisonData;
  timeframeLabel: string;
}

type SemanticTone = 'positive' | 'negative' | 'warning' | 'neutral';

function StatusLabel({
  tone,
  text,
}: {
  tone: SemanticTone;
  text: string;
}) {
  const styles: Record<SemanticTone, string> = {
    positive: 'text-emerald-700 dark:text-emerald-400',
    negative: 'text-rose-600 dark:text-rose-400',
    warning: 'text-amber-700 dark:text-amber-400',
    neutral: 'text-slate-600 dark:text-slate-300',
  };

  const Icon =
    tone === 'positive'
      ? CheckCircle2
      : tone === 'negative'
      ? TrendingDown
      : tone === 'warning'
      ? AlertTriangle
      : Info;

  return (
    <span className={`inline-flex items-start gap-1 text-[11px] font-bold min-w-0 max-w-full leading-tight ${styles[tone]}`}>
      <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      <span className="break-words">{text}</span>
    </span>
  );
}

function formatComparisonText(
  comparison: ComparisonData | undefined,
  pctChange: number | null | undefined
): string {
  if (!comparison?.available || pctChange === null || pctChange === undefined) {
    return comparison?.previousLabel
      ? `No baseline in ${comparison.previousLabel}`
      : 'Single-period view';
  }
  const sign = pctChange > 0 ? '+' : '';
  return `${sign}${pctChange.toFixed(1)}% vs ${comparison.previousLabel}`;
}

export const RevenueSummaryCards: React.FC<RevenueSummaryCardsProps> = ({
  summary,
  comparison,
  timeframeLabel,
}) => {
  const grossRev = summary?.grossRevenue || 0;
  const billed = summary?.estimatedBilled || 0;
  const grossProfit = summary?.grossProfit ?? 0;
  const netProf = summary?.netProfit || 0;
  const partsCost = summary?.totalPartsCost || 0;
  const damageLoss = summary?.totalDamageLoss || 0;
  const totalDirectCosts = summary?.totalDirectCosts ?? partsCost + damageLoss;
  const operatingExpenses = summary?.operatingExpenses || 0;
  const receivables = summary?.outstandingReceivables || 0;
  const avgTicket = summary?.averageTicket || 0;
  const isMonthlyOrLongerScope = summary?.isMonthlyOrLongerScope ?? true;

  const grossMarginPct =
    summary?.grossMarginPct !== undefined
      ? summary.grossMarginPct
      : grossRev > 0
      ? (grossProfit / grossRev) * 100
      : null;

  const netMarginPct =
    summary?.netMarginPct !== undefined
      ? summary.netMarginPct
      : grossRev > 0
      ? (netProf / grossRev) * 100
      : null;

  const overheadRef = summary?.fixedOverheadReference;
  const portfolio = summary?.portfolioSummary;
  const hasPortfolioLines = (portfolio?.lineCount || 0) > 0;
  const hasProjectedMix = (portfolio?.projectedLineCount || 0) > 0;

  // Break-Even, Avg Selling Price, All-In Cost per Unit: prefer active configured SKU/service portfolio; fallback transparently for Avg Price
  const breakEvenReachable = Boolean(portfolio?.portfolioBreakEvenReachable);
  const breakEvenUnits = portfolio?.portfolioBreakEvenUnits ?? null;
  const avgSellingPrice =
    portfolio?.averageSellingPrice !== null && portfolio?.averageSellingPrice !== undefined
      ? portfolio.averageSellingPrice
      : avgTicket > 0
      ? avgTicket
      : null;
  const avgPriceIsPortfolio =
    portfolio?.averageSellingPrice !== null && portfolio?.averageSellingPrice !== undefined;
  const allInCostPerUnit = portfolio?.allInCostPerUnit ?? null;

  const collectionRate = billed > 0 ? Math.round((grossRev / billed) * 100) : grossRev > 0 ? 100 : 0;
  const directCostRatio = grossRev > 0 ? (totalDirectCosts / grossRev) * 100 : null;

  const grossTone: SemanticTone =
    grossRev === 0 && totalDirectCosts === 0
      ? 'warning'
      : grossProfit > 0
      ? 'positive'
      : grossProfit < 0
      ? 'negative'
      : 'neutral';

  const grossMarginTone: SemanticTone =
    grossMarginPct === null
      ? 'warning'
      : grossMarginPct >= 30
      ? 'positive'
      : grossMarginPct < 0
      ? 'negative'
      : 'warning';

  const netTone: SemanticTone =
    !isMonthlyOrLongerScope && (overheadRef?.actualMonthlyOverhead || 0) > 0
      ? 'warning'
      : grossRev === 0 && operatingExpenses === 0
      ? 'warning'
      : netProf > 0
      ? 'positive'
      : netProf < 0
      ? 'negative'
      : 'neutral';

  const netMarginTone: SemanticTone =
    netMarginPct === null
      ? 'warning'
      : netMarginPct > 0
      ? 'positive'
      : netMarginPct < 0
      ? 'negative'
      : 'neutral';

  return (
    <div className="space-y-4 min-w-0">
      {/* Row 1: Core Financial P&L KPIs (1–6) */}
      <div className="grid gap-3.5 sm:gap-4 grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 min-w-0">
        {/* 1. Total Revenue */}
        <Card className="min-w-0 py-0 gap-0 rounded-2xl border-slate-800 dark:border-slate-700/90 shadow-xs bg-slate-950 text-white relative overflow-hidden flex flex-col justify-between">
          <div className="absolute top-0 right-0 p-4 opacity-10 pointer-events-none">
            <DollarSign className="w-16 h-16 text-white" />
          </div>
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 leading-snug break-words min-w-0">
                  1. Total Revenue
                </span>
                <Badge className="h-auto min-h-5 bg-emerald-500/20 text-emerald-300 border-none text-[10px] font-black px-2 py-0.5 shrink-0 whitespace-nowrap">
                  {collectionRate}% of Quote
                </Badge>
              </div>
              <div className="mt-2.5 min-w-0">
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-white tabular-nums break-words">
                  {formatNPR(grossRev)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 font-medium">
                  <span>{timeframeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatComparisonText(comparison, comparison?.revenuePctChange)}</span>
                </div>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-300 min-w-0">
              <Tooltip content={`Advances collected: ${formatNPR(summary?.totalAdvanceCollected || 0)}`} side="top">
                <span className="truncate font-mono tabular-nums">
                  Due: {formatNPR(receivables)}
                </span>
              </Tooltip>
              <span className="font-bold text-emerald-400 shrink-0 whitespace-nowrap">
                {summary?.paidRepairsCount || 0} Paid
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 2. Total Direct Costs */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  2. Total Direct Costs
                </span>
                <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
                  {formatNPR(totalDirectCosts)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  <span>{timeframeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatComparisonText(comparison, comparison?.directCostPctChange)}</span>
                </div>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] min-w-0">
              <StatusLabel
                tone={directCostRatio !== null && directCostRatio > 60 ? 'warning' : 'neutral'}
                text={directCostRatio !== null ? `${directCostRatio.toFixed(1)}% of Rev` : 'Parts & Damage'}
              />
              <span className="font-mono font-bold text-slate-700 dark:text-slate-300 shrink-0 tabular-nums">
                {summary?.totalRepairsCount || 0} Tickets
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 3. Gross Profit / Contribution */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  3. Gross Profit / Contrib.
                </span>
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div
                  className={`text-xl sm:text-2xl font-black font-mono tracking-tight tabular-nums break-words ${
                    grossProfit > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : grossProfit < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {formatNPR(grossProfit)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  <span>{timeframeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatComparisonText(comparison, comparison?.grossProfitPctChange)}</span>
                </div>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
              <StatusLabel
                tone={grossTone}
                text={
                  grossTone === 'positive'
                    ? 'Positive Contribution'
                    : grossTone === 'negative'
                    ? 'Negative Contribution'
                    : 'No Recorded Activity'
                }
              />
            </div>
          </CardContent>
        </Card>

        {/* 4. Gross Margin */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  4. Gross Margin
                </span>
                <Percent className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div
                  className={`text-xl sm:text-2xl font-black font-mono tracking-tight tabular-nums break-words ${
                    grossMarginPct === null
                      ? 'text-amber-600 dark:text-amber-400'
                      : grossMarginPct >= 30
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : grossMarginPct < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {formatPercent(grossMarginPct)}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                  {timeframeLabel} · (Revenue - Direct Costs) / Revenue
                </p>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
              <StatusLabel
                tone={grossMarginTone}
                text={
                  grossMarginPct === null
                    ? 'Incomplete (No Revenue)'
                    : grossMarginPct >= 30
                    ? 'Healthy Margin'
                    : grossMarginPct < 0
                    ? 'Margin Loss'
                    : 'Tight Margin'
                }
              />
            </div>
          </CardContent>
        </Card>

        {/* 5. Total Fixed Overhead */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  5. Total Fixed Overhead
                </span>
                <Building2 className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
                  {formatNPR(isMonthlyOrLongerScope ? operatingExpenses : overheadRef?.actualMonthlyOverhead || 0)}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                  {overheadRef?.accountingPeriod ? `Period ${overheadRef.accountingPeriod} Actual` : timeframeLabel}
                </p>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] min-w-0">
              <StatusLabel
                tone={
                  summary?.isOverheadRestricted
                    ? 'neutral'
                    : (overheadRef?.actualMonthlyOverhead || 0) === 0 && operatingExpenses === 0
                    ? 'warning'
                    : 'neutral'
                }
                text={
                  summary?.isOverheadRestricted
                    ? 'Restricted to Finance'
                    : (overheadRef?.actualMonthlyOverhead || 0) === 0 && operatingExpenses === 0
                    ? 'No Overhead Logged'
                    : !isMonthlyOrLongerScope
                    ? 'Monthly Reference'
                    : 'Deducted Once'
                }
              />
              {(overheadRef?.budgetedMonthlyOverhead || 0) > 0 && (
                <span className="font-mono text-slate-500 dark:text-slate-400 break-words max-w-full">
                  Budget: {formatNPR(overheadRef?.budgetedMonthlyOverhead || 0)}
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 6. Net Operating Profit/Loss */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  6. Net Operating Profit
                </span>
                {netProf >= 0 ? (
                  <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
              </div>
              <div className="mt-2.5 min-w-0">
                <div
                  className={`text-xl sm:text-2xl font-black font-mono tracking-tight tabular-nums break-words ${
                    netProf > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : netProf < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {formatNPR(netProf)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  <span>{timeframeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatComparisonText(comparison, comparison?.netProfitPctChange)}</span>
                </div>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] min-w-0">
              <StatusLabel
                tone={netTone}
                text={
                  summary?.isOverheadRestricted
                    ? 'Excl. Company Overhead'
                    : !isMonthlyOrLongerScope && (overheadRef?.actualMonthlyOverhead || 0) > 0
                    ? 'Intraday Excl. Monthly OH'
                    : netProf > 0
                    ? 'Operating Profit'
                    : netProf < 0
                    ? 'Operating Loss'
                    : 'Break-Even'
                }
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Margin, Break-Even & Unit Economics KPIs (7–10) */}
      <div className="grid gap-3.5 sm:gap-4 grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 min-w-0">
        {/* 7. Net Profit Margin */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  7. Net Profit Margin
                </span>
                <Percent className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div
                  className={`text-xl sm:text-2xl font-black font-mono tracking-tight tabular-nums break-words ${
                    netMarginPct === null
                      ? 'text-amber-600 dark:text-amber-400'
                      : netMarginPct > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : netMarginPct < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {formatPercent(netMarginPct)}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">
                  {timeframeLabel} · Net Operating Profit / Revenue
                </p>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
              <StatusLabel
                tone={netMarginTone}
                text={
                  netMarginPct === null
                    ? 'Incomplete (No Revenue)'
                    : netMarginPct > 0
                    ? 'Net Positive'
                    : netMarginPct < 0
                    ? 'Net Loss Margin'
                    : 'Zero Margin'
                }
              />
            </div>
          </CardContent>
        </Card>

        {/* 8. Break-Even Units */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  8. Break-Even Units
                </span>
                <Target className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
                  {breakEvenReachable && breakEvenUnits !== null
                    ? `${breakEvenUnits.toLocaleString()} units`
                    : 'N/A'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                  {hasPortfolioLines
                    ? `Portfolio (${overheadRef?.accountingPeriod || timeframeLabel}) · ${
                        portfolio?.totalUnits?.toLocaleString() || 0
                      } planned/sold`
                    : 'Configure Unit Economics lines to compute'}
                </p>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] min-w-0">
              {breakEvenReachable && breakEvenUnits !== null ? (
                <StatusLabel
                  tone={(portfolio?.totalUnits || 0) >= breakEvenUnits ? 'positive' : 'warning'}
                  text={
                    (portfolio?.totalUnits || 0) >= breakEvenUnits
                      ? `Above Break-Even (+${(portfolio?.totalUnits || 0) - breakEvenUnits})`
                      : `${breakEvenUnits - (portfolio?.totalUnits || 0)} units to Break-Even`
                  }
                />
              ) : (
                <StatusLabel
                  tone={summary?.isOverheadRestricted ? 'neutral' : hasPortfolioLines ? 'negative' : 'warning'}
                  text={
                    summary?.isOverheadRestricted
                      ? 'Restricted to Finance'
                      : hasPortfolioLines
                      ? 'Unreachable Break-Even'
                      : 'Awaiting Unit Lines'
                  }
                />
              )}
              {hasProjectedMix && (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">
                  Actual+Proj
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 9. Average Selling Price */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  9. Average Selling Price
                </span>
                <Tag className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
                  {avgSellingPrice !== null ? formatNPR(avgSellingPrice) : 'N/A'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                  {avgPriceIsPortfolio
                    ? `Weighted SKU/Service Price · ${overheadRef?.accountingPeriod || timeframeLabel}`
                    : avgTicket > 0
                    ? `Repair Avg Ticket (${timeframeLabel})`
                    : 'No priced units recorded yet'}
                </p>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
              <StatusLabel
                tone={avgSellingPrice !== null ? 'neutral' : 'warning'}
                text={avgPriceIsPortfolio ? (hasProjectedMix ? 'Actual & Projected Mix' : 'Actual Portfolio') : avgTicket > 0 ? 'Repair Actuals' : 'Incomplete Data'}
              />
            </div>
          </CardContent>
        </Card>

        {/* 10. All-In Cost per Unit */}
        <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
          <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words min-w-0">
                  10. All-In Cost / Unit
                </span>
                <Scale className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 min-w-0">
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
                  {allInCostPerUnit !== null ? formatNPR(allInCostPerUnit) : 'N/A'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                  {allInCostPerUnit !== null
                    ? `Direct Cost + Overhead/Unit (${overheadRef?.accountingPeriod || timeframeLabel})`
                    : 'Requires Unit Economics lines with volume > 0'}
                </p>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
              <StatusLabel
                tone={
                  allInCostPerUnit === null || avgSellingPrice === null
                    ? 'warning'
                    : avgSellingPrice >= allInCostPerUnit
                    ? 'positive'
                    : 'negative'
                }
                text={
                  allInCostPerUnit === null || avgSellingPrice === null
                    ? 'Incomplete Unit Data'
                    : avgSellingPrice >= allInCostPerUnit
                    ? 'Price Covers All-In Cost'
                    : 'All-In Cost Exceeds Price'
                }
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default RevenueSummaryCards;
