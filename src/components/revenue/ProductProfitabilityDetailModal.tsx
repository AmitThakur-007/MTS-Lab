import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Info,
  Layers,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatNPR, formatPercent } from '@/lib/format';
import {
  DIRECT_COST_COMPONENT_FIELDS,
  ProductUnitEconomicsResult,
  calculateUnitCostProfitBreakdown,
} from '@/lib/financialEngine';
import { useTheme } from '@/context/ThemeContext';

interface ProductProfitabilityDetailModalProps {
  open: boolean;
  onClose: () => void;
  line: ProductUnitEconomicsResult | null;
  rawRecord?: any | null;
  allocationMethod?: string;
  canEdit?: boolean;
  onEditRequested?: (rawRecord: any) => void;
}

export const ProductProfitabilityDetailModal: React.FC<ProductProfitabilityDetailModalProps> = ({
  open,
  onClose,
  line,
  rawRecord,
  allocationMethod,
  canEdit = false,
  onEditRequested,
}) => {
  const { effectiveTheme } = useTheme();
  const isDark = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';

  const breakdown = useMemo(() => {
    if (!line) return null;
    const ohPerUnit = line.allocatedOverheadPerUnit ?? 0;
    return calculateUnitCostProfitBreakdown({
      sellingPrice: line.sellingPricePerUnit,
      directCostPerUnit: line.directCostPerUnit,
      allocatedOverheadPerUnit: ohPerUnit,
    });
  }, [line]);

  const itemizedComponents = useMemo(() => {
    if (!rawRecord || rawRecord.directCostMode !== 'ITEMIZED') return [];
    const base = DIRECT_COST_COMPONENT_FIELDS.map((field) => ({
      label: field.label,
      amount: Number(rawRecord[field.key] ?? 0),
    })).filter((c) => c.amount > 0);
    const extras = Array.isArray(rawRecord.extraCostComponents)
      ? rawRecord.extraCostComponents
          .filter((e: any) => Number(e?.amount || 0) > 0)
          .map((e: any) => ({ label: e.label || 'Additional Material', amount: Number(e.amount) }))
      : [];
    return [...base, ...extras];
  }, [rawRecord]);

  if (!line || !breakdown) return null;

  const hasVolume = line.monthlyVolume > 0;
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  const barChartData = hasVolume
    ? [
        {
          label: 'Selling Price',
          amount: line.sellingPricePerUnit,
          fill: isDark ? '#60a5fa' : '#0f172a',
        },
        {
          label: 'Direct Cost / Unit',
          amount: breakdown.directCostPerUnit,
          fill: '#f59e0b',
        },
        {
          label: 'Overhead / Unit',
          amount: breakdown.allocatedOverheadPerUnit,
          fill: '#6366f1',
        },
        {
          label: breakdown.isLoss ? 'Net Loss / Unit' : 'Net Profit / Unit',
          amount: breakdown.netProfitPerUnit,
          fill: breakdown.isLoss ? '#ef4444' : '#10b981',
        },
      ]
    : [];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="mts-modal-surface sm:max-w-[760px] max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="text-lg font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>{line.name}</span>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-extrabold ${
                    line.volumeClassification === 'ACTUAL'
                      ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {line.volumeClassification === 'ACTUAL' ? 'Actual Volume' : 'Projected Volume'}
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {line.category}
                {line.sku ? ` · SKU: ${line.sku}` : ''}
                {` · Period: ${line.reportingMonth}`}
                {allocationMethod ? ` · Allocation: ${allocationMethod.replace(/_/g, ' ')}` : ''}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5 pt-2">
          {/* Core Per-Unit Cost & Profit Identity */}
          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Per-Unit Cost &amp; Profit Decomposition</span>
              </div>
              {hasVolume ? (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold ${
                    breakdown.isLoss
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {breakdown.isLoss ? (
                    <>
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                      <span>All-In Cost Exceeds Price (Unit Loss)</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Selling Price = Direct Cost + Overhead/Unit + Net Profit</span>
                    </>
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Volume is 0 — Per-unit overhead allocation unavailable</span>
                </span>
              )}
            </div>

            {hasVolume ? (
              <>
                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Selling Price (P)
                    </span>
                    <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                      {formatNPR(breakdown.sellingPrice)}
                    </span>
                    <span className="block text-[10px] text-slate-500 font-mono">100.0%</span>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Direct Cost (C)
                    </span>
                    <span className="text-sm font-black font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatNPR(breakdown.directCostPerUnit)}
                    </span>
                    <span className="block text-[10px] text-slate-500 font-mono">
                      {formatPercent(breakdown.directCostPctOfPrice)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Overhead / Unit
                    </span>
                    <span className="text-sm font-black font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {formatNPR(breakdown.allocatedOverheadPerUnit)}
                    </span>
                    <span className="block text-[10px] text-slate-500 font-mono">
                      {formatPercent(breakdown.overheadPctOfPrice)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      {breakdown.isLoss ? 'Net Loss / Unit' : 'Net Profit / Unit'}
                    </span>
                    <span
                      className={`text-sm font-black font-mono tabular-nums ${
                        breakdown.isLoss
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatNPR(breakdown.netProfitPerUnit)}
                    </span>
                    <span className="block text-[10px] text-slate-500 font-mono">
                      {formatPercent(breakdown.netProfitPctOfPrice)}
                    </span>
                  </div>
                </div>

                {/* Proportional Visual Composition or Explicit Loss Callout */}
                {!breakdown.isLoss && breakdown.sellingPrice > 0 ? (
                  <div className="space-y-1.5">
                    <div className="h-4 w-full rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-700">
                      <div
                        style={{ width: `${Math.max(0, breakdown.directCostPctOfPrice || 0)}%` }}
                        className="bg-amber-500 h-full"
                        title={`Direct Cost: ${formatNPR(breakdown.directCostPerUnit)}`}
                      />
                      <div
                        style={{ width: `${Math.max(0, breakdown.overheadPctOfPrice || 0)}%` }}
                        className="bg-indigo-500 h-full"
                        title={`Allocated Overhead/Unit: ${formatNPR(breakdown.allocatedOverheadPerUnit)}`}
                      />
                      <div
                        style={{ width: `${Math.max(0, breakdown.netProfitPctOfPrice || 0)}%` }}
                        className="bg-emerald-500 h-full"
                        title={`Net Profit/Unit: ${formatNPR(breakdown.netProfitPerUnit)}`}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                        Direct Cost ({formatPercent(breakdown.directCostPctOfPrice)})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" />
                        Overhead / Unit ({formatPercent(breakdown.overheadPctOfPrice)})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                        Net Profit / Unit ({formatPercent(breakdown.netProfitPctOfPrice)})
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                    <div className="font-extrabold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Unprofitable Unit Economics: All-In Cost ({formatNPR(breakdown.allInCostPerUnit)}) exceeds Selling Price ({formatNPR(breakdown.sellingPrice)})
                      </span>
                    </div>
                    <p>
                      Each unit generates a net loss of <strong className="font-mono">{formatNPR(breakdown.netProfitPerUnit)}</strong>
                      {breakdown.sellingPrice > 0
                        ? ` (${(breakdown.lossOverCostPctOfPrice || 0).toFixed(1)}% above selling price)`
                        : ''}.
                    </p>
                  </div>
                )}

                {/* Recharts Bar Comparison (Handles negative Net Profit bars accurately) */}
                <div className="h-[220px] w-full pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barChartData} margin={{ top: 10, right: 16, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} />
                      <YAxis
                        tick={{ fontSize: 11, fill: tickColor }}
                        tickFormatter={(v) => `NPR ${Number(v).toLocaleString()}`}
                      />
                      <Tooltip
                        formatter={(val: any) => formatNPR(Number(val))}
                        contentStyle={{
                          backgroundColor: '#020617',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <ReferenceLine y={0} stroke={isDark ? '#64748b' : '#94a3b8'} strokeWidth={1.5} />
                      <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={56}>
                        {barChartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Monthly volume is 0 units, so Allocated Overhead per Unit and All-In Cost per Unit are undefined (N/A). Direct Cost per unit is {formatNPR(line.directCostPerUnit)} and Allocated Fixed Overhead pool is {formatNPR(line.allocatedOverhead)}.
                </span>
              </div>
            )}
          </div>

          {/* Monthly Portfolio Totals */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Monthly Revenue ({line.monthlyVolume} units)
              </span>
              <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {formatNPR(line.monthlyRevenue)}
              </span>
            </div>
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Total Direct Costs
              </span>
              <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {formatNPR(line.monthlyDirectCosts)}
              </span>
            </div>
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Gross Profit / Contribution
              </span>
              <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {formatNPR(line.monthlyContribution)} ({formatPercent(line.grossMarginPct)})
              </span>
            </div>
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Allocated Overhead ({line.allocationPercentage.toFixed(2)}%)
              </span>
              <span className="text-sm font-black font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                {formatNPR(line.allocatedOverhead)}
              </span>
            </div>
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Allocated Net Profit
              </span>
              <span
                className={`text-sm font-black font-mono tabular-nums inline-flex items-center gap-1 ${
                  line.allocatedNetProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {line.allocatedNetProfit >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                )}
                {formatNPR(line.allocatedNetProfit)} ({formatPercent(line.netProfitMarginPct)})
              </span>
            </div>
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Break-Even Volume
              </span>
              <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {line.breakEvenReachable && line.breakEvenUnits !== null
                  ? `${line.breakEvenUnits.toLocaleString()} units`
                  : 'Unreachable'}
              </span>
            </div>
          </div>

          {/* Itemized Direct Cost Breakdown (if configured) */}
          {itemizedComponents.length > 0 && (
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Itemized Direct Cost Components (Sum = {formatNPR(line.directCostPerUnit)})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {itemizedComponents.map((comp, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50"
                  >
                    <span className="text-slate-600 dark:text-slate-300 font-medium">{comp.label}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatNPR(comp.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-3 gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="rounded-xl text-xs font-bold h-9 cursor-pointer"
          >
            Close
          </Button>
          {canEdit && rawRecord && onEditRequested && (
            <Button
              type="button"
              onClick={() => {
                onClose();
                onEditRequested(rawRecord);
              }}
              className="rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold h-9 px-4 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 mr-1.5" />
              Edit Line Item
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProductProfitabilityDetailModal;
