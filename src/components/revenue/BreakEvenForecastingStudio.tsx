import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  Target,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Info,
  Sliders,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/services/api';
import { formatNPR } from '@/lib/format';
import {
  AllocationReconciliationResult,
  calculateBreakEvenSensitivitySeries,
  calculateBreakEvenUnits,
  calculateContributionPerUnit,
  calculateTargetSellingPrice,
  calculateVolumePointMetrics,
} from '@/lib/financialEngine';
import { useTheme } from '@/context/ThemeContext';
import { BreakEvenStudioSkeleton } from '@/components/common/SkeletonLoaders';
import { toast } from 'sonner';

interface BreakEvenForecastingStudioProps {
  reportingMonth: string;
  onReportingMonthChange: (month: string) => void;
  refreshSignal?: number;
}

const PRESET_SCENARIO_VOLUMES = [0, 5, 10, 20, 30, 50] as const;

export const BreakEvenForecastingStudio: React.FC<BreakEvenForecastingStudioProps> = ({
  reportingMonth,
  onReportingMonthChange,
  refreshSignal = 0,
}) => {
  const { effectiveTheme } = useTheme();
  const isDark = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';

  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);
  const [allocation, setAllocation] = useState<AllocationReconciliationResult | null>(null);
  const [selectedLineId, setSelectedLineId] = useState<string>('__CUSTOM__');

  // Planning Parameters (explicitly non-mutating scenario state)
  const [sellingPrice, setSellingPrice] = useState<string>('2500');
  const [directCost, setDirectCost] = useState<string>('1400');
  const [allocatedOverhead, setAllocatedOverhead] = useState<string>('22000');
  const [expectedVolume, setExpectedVolume] = useState<string>('30');
  const [targetMarginPct, setTargetMarginPct] = useState<string>('20');
  const [selectedScenarioQ, setSelectedScenarioQ] = useState<number>(20);
  const [customScenarioInput, setCustomScenarioInput] = useState<string>('25');

  const fetchAllocation = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const res: any = await api.get('/revenue/allocation', {
        params: { reportingMonth },
      });
      if (seq !== fetchSeqRef.current) return;
      if (res?.success && res.calculation) {
        const calc: AllocationReconciliationResult = res.calculation;
        setAllocation(calc);
        setHasLoaded(true);

        const matchedCurrent =
          selectedLineId !== '__CUSTOM__'
            ? calc.lines.find((l) => l.id === selectedLineId)
            : null;
        const target = matchedCurrent || (calc.lines.length > 0 ? calc.lines[0] : null);

        if (target && (selectedLineId === '__CUSTOM__' || matchedCurrent || !calc.lines.some((l) => l.id === selectedLineId))) {
          setSelectedLineId(target.id);
          setSellingPrice(String(target.sellingPricePerUnit));
          setDirectCost(String(target.directCostPerUnit));
          setAllocatedOverhead(String(Math.round(target.allocatedOverhead * 100) / 100));
          setExpectedVolume(String(target.monthlyVolume));
          setSelectedScenarioQ(target.monthlyVolume > 0 ? target.monthlyVolume : 20);
        } else if (calc.lines.length === 0) {
          setSelectedLineId('__CUSTOM__');
          if (res.overheadSummary?.totalMonthlyOverhead !== undefined) {
            setAllocatedOverhead(String(res.overheadSummary.totalMonthlyOverhead));
          }
        }
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err?.response?.data?.error || 'Failed to load break-even workspace';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchAllocation();
  }, [reportingMonth, refreshSignal]);

  const handleLineSelection = (id: string) => {
    setSelectedLineId(id);
    if (id === '__CUSTOM__' || !allocation) return;
    const found = allocation.lines.find((l) => l.id === id);
    if (found) {
      setSellingPrice(String(found.sellingPricePerUnit));
      setDirectCost(String(found.directCostPerUnit));
      setAllocatedOverhead(String(Math.round(found.allocatedOverhead * 100) / 100));
      setExpectedVolume(String(found.monthlyVolume));
      setSelectedScenarioQ(found.monthlyVolume > 0 ? found.monthlyVolume : 20);
    }
  };

  const validation = useMemo(() => {
    const errors: string[] = [];
    const p = Number(sellingPrice);
    const c = Number(directCost);
    const f = Number(allocatedOverhead);
    const q = Number(expectedVolume);
    const margin = Number(targetMarginPct);
    const customQ = Number(customScenarioInput);

    if (sellingPrice.trim() === '' || !Number.isFinite(p) || p < 0) {
      errors.push('Selling price (P) must be a valid non-negative number.');
    }
    if (directCost.trim() === '' || !Number.isFinite(c) || c < 0) {
      errors.push('Direct cost per unit (C) must be a valid non-negative number.');
    }
    if (allocatedOverhead.trim() === '' || !Number.isFinite(f) || f < 0) {
      errors.push('Allocated fixed overhead (F_i) must be a valid non-negative number.');
    }
    if (expectedVolume.trim() === '' || !Number.isFinite(q) || q < 0 || !Number.isInteger(q)) {
      errors.push('Expected monthly sales volume (Q) must be a whole non-negative integer.');
    }
    if (!Number.isFinite(margin) || margin < 0 || margin >= 100) {
      errors.push('Target Net Margin (%) must be at least 0% and strictly below 100%.');
    }

    const safeCustomQ =
      Number.isFinite(customQ) && customQ >= 0 && Number.isInteger(customQ) ? customQ : null;

    return {
      valid: errors.length === 0,
      errors,
      p: Number.isFinite(p) ? p : 0,
      c: Number.isFinite(c) ? c : 0,
      f: Number.isFinite(f) ? f : 0,
      q: Number.isFinite(q) && Number.isInteger(q) ? q : 0,
      marginFraction: Number.isFinite(margin) && margin >= 0 && margin < 100 ? margin / 100 : null,
      marginPct: margin,
      customQ: safeCustomQ,
    };
  }, [sellingPrice, directCost, allocatedOverhead, expectedVolume, targetMarginPct, customScenarioInput]);

  const analysis = useMemo(() => {
    if (!validation.valid) return null;
    const { p, c, f, q, marginFraction, customQ } = validation;

    const contributionPerUnit = calculateContributionPerUnit(p, c);
    const breakEven = calculateBreakEvenUnits(f, p, c);
    const expectedMetrics = calculateVolumePointMetrics(p, c, f, q);
    const sensitivity = calculateBreakEvenSensitivitySeries({
      sellingPrice: p,
      directCostPerUnit: c,
      fixedOverhead: f,
      expectedVolume: q,
      customVolume: customQ,
    });
    const activeScenarioMetrics = calculateVolumePointMetrics(p, c, f, selectedScenarioQ);

    const targetSellingPrice =
      marginFraction !== null ? calculateTargetSellingPrice(c, f, q, marginFraction) : null;
    const priceDeltaNPR = targetSellingPrice !== null ? targetSellingPrice - p : null;
    const priceDeltaPct =
      targetSellingPrice !== null && p > 0 ? ((targetSellingPrice - p) / p) * 100 : null;
    const projectedRevenueAtTarget = targetSellingPrice !== null ? targetSellingPrice * q : null;
    const projectedProfitAtTarget =
      projectedRevenueAtTarget !== null ? projectedRevenueAtTarget - (f + c * q) : null;

    const scenarioRows = [
      ...PRESET_SCENARIO_VOLUMES,
      ...(customQ !== null && !PRESET_SCENARIO_VOLUMES.includes(customQ as any) ? [customQ] : []),
    ]
      .sort((a, b) => a - b)
      .map((vol) => calculateVolumePointMetrics(p, c, f, vol));

    return {
      contributionPerUnit,
      breakEven,
      expectedMetrics,
      sensitivity,
      activeScenarioMetrics,
      targetSellingPrice,
      priceDeltaNPR,
      priceDeltaPct,
      projectedRevenueAtTarget,
      projectedProfitAtTarget,
      scenarioRows,
    };
  }, [validation, selectedScenarioQ]);

  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const selectedSavedName =
    selectedLineId !== '__CUSTOM__'
      ? allocation?.lines.find((l) => l.id === selectedLineId)?.name || 'Saved Line'
      : 'Custom Planning Scenario';

  if (loading && !hasLoaded) {
    return <BreakEvenStudioSkeleton />;
  }

  if (loadError && !hasLoaded) {
    return (
      <Card className="min-w-0 w-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <CardContent className="py-12 px-4 text-center space-y-2.5">
          <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{loadError}</p>
          <Button type="button" size="sm" variant="outline" onClick={fetchAllocation} className="rounded-xl text-xs font-bold cursor-pointer">
            Retry Loading
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 min-w-0" aria-busy={loading}>
      {/* Header & Parameters Card */}
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Target className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Break-Even, Volume Sensitivity &amp; Target Pricing Studio</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Analyze break-even volume, simulate revenue vs total cost across sales volumes, and evaluate target net margin pricing without altering live transaction prices.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="month"
                value={reportingMonth}
                onChange={(e) => e.target.value && onReportingMonthChange(e.target.value)}
                className="h-9 w-40 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchAllocation}
                className="h-9 rounded-xl text-xs font-bold px-3 gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </Button>
            </div>
          </div>

          {/* Parameter Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 pt-4">
            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Product / Service Baseline
              </Label>
              <Select value={selectedLineId} onValueChange={handleLineSelection}>
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="__CUSTOM__" className="text-xs font-bold">
                    Custom Planning Parameters
                  </SelectItem>
                  {(allocation?.lines || []).map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs font-semibold">
                      {l.name} ({l.volumeClassification})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Selling Price (P in NPR)
              </Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Direct Cost / Unit (C in NPR)
              </Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={directCost}
                onChange={(e) => setDirectCost(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Allocated Overhead (F_i in NPR)
              </Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={allocatedOverhead}
                onChange={(e) => setAllocatedOverhead(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Expected Volume (Q Units)
              </Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={expectedVolume}
                onChange={(e) => setExpectedVolume(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 space-y-6">
          {!validation.valid || !analysis ? (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Invalid Forecasting Inputs</span>
              </div>
              <ul className="list-disc pl-5 text-xs text-rose-700 dark:text-rose-300 space-y-0.5">
                {validation.errors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              {/* 7. Break-Even Analysis Summary */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Break-Even Analysis — {selectedSavedName}
                  </h3>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Formula: Break-Even Units = CEILING(F_i / (P - C))
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Allocated Overhead (F_i)
                    </span>
                    <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                      {formatNPR(validation.f)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Contribution / Unit
                    </span>
                    <span
                      className={`text-sm font-black font-mono tabular-nums ${
                        analysis.contributionPerUnit > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatNPR(analysis.contributionPerUnit)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Break-Even Units
                    </span>
                    <span className="text-sm font-black font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {analysis.breakEven.reachable && analysis.breakEven.units !== null
                        ? `${analysis.breakEven.units.toLocaleString()} units`
                        : 'Unreachable'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Expected Volume (Q)
                    </span>
                    <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                      {validation.q.toLocaleString()} units
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Profit/Loss at Expected Q
                    </span>
                    <span
                      className={`text-sm font-black font-mono tabular-nums ${
                        analysis.expectedMetrics.profit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatNPR(analysis.expectedMetrics.profit)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Margin of Safety (Units)
                    </span>
                    <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                      {analysis.expectedMetrics.unitsFromBreakEven !== null
                        ? `${analysis.expectedMetrics.unitsFromBreakEven >= 0 ? '+' : ''}${
                            analysis.expectedMetrics.unitsFromBreakEven
                          } units`
                        : 'N/A'}
                    </span>
                  </div>
                </div>

                {/* Clear Edge-Case Explanations */}
                {(!analysis.breakEven.reachable || validation.f === 0 || validation.q === 0) && (
                  <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                    {!analysis.breakEven.reachable && (
                      <div className="flex items-start gap-2 font-bold">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{analysis.breakEven.note}</span>
                      </div>
                    )}
                    {validation.f === 0 && analysis.breakEven.reachable && (
                      <div className="flex items-start gap-2">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Allocated fixed overhead is NPR 0.00, so break-even occurs at 0 units whenever selling price exceeds direct cost.
                        </span>
                      </div>
                    )}
                    {validation.q === 0 && (
                      <div className="flex items-start gap-2">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Expected volume is 0 units, so Target Selling Price (which divides overhead by Q) cannot be computed until expected volume is at least 1 unit.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 8. Sales Volume Sensitivity Analysis */}
              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>Sales Volume Sensitivity Analysis</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Compare Revenue(Q) = P × Q, Total Cost(Q) = F_i + C × Q, and Profit(Q) across unit sales scenarios.
                    </p>
                  </div>

                  {/* Interactive Scenario Volume Buttons + Custom */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PRESET_SCENARIO_VOLUMES.map((vol) => (
                      <Button
                        key={vol}
                        type="button"
                        size="sm"
                        variant={selectedScenarioQ === vol ? 'default' : 'outline'}
                        onClick={() => setSelectedScenarioQ(vol)}
                        className={`h-8 px-2.5 text-xs font-mono font-bold rounded-lg cursor-pointer ${
                          selectedScenarioQ === vol
                            ? 'bg-slate-950 dark:bg-indigo-600 text-white'
                            : 'bg-white dark:bg-slate-900'
                        }`}
                      >
                        {vol}u
                      </Button>
                    ))}
                    <div className="flex items-center gap-1 ml-1">
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        aria-label="Custom scenario volume"
                        value={customScenarioInput}
                        onChange={(e) => {
                          setCustomScenarioInput(e.target.value);
                          const parsed = Number(e.target.value);
                          if (Number.isFinite(parsed) && parsed >= 0 && Number.isInteger(parsed)) {
                            setSelectedScenarioQ(parsed);
                          }
                        }}
                        className="h-8 w-20 font-mono text-xs font-bold rounded-lg bg-white dark:bg-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                      />
                      <span className="text-[11px] font-bold text-slate-500">Custom</span>
                    </div>
                  </div>
                </div>

                {/* Selected Scenario Callout */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Scenario Volume
                    </span>
                    <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                      {analysis.activeScenarioMetrics.volume.toLocaleString()} units
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Revenue(Q)
                    </span>
                    <span className="font-mono font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {formatNPR(analysis.activeScenarioMetrics.revenue)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Total Cost(Q)
                    </span>
                    <span className="font-mono font-black text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatNPR(analysis.activeScenarioMetrics.totalCost)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Profit(Q)
                    </span>
                    <span
                      className={`font-mono font-black tabular-nums inline-flex items-center gap-1 ${
                        analysis.activeScenarioMetrics.profit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {analysis.activeScenarioMetrics.profit >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                      {formatNPR(analysis.activeScenarioMetrics.profit)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 col-span-2 sm:col-span-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Break-Even Gap
                    </span>
                    <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                      {analysis.activeScenarioMetrics.unitsFromBreakEven !== null
                        ? analysis.activeScenarioMetrics.unitsFromBreakEven >= 0
                          ? `+${analysis.activeScenarioMetrics.unitsFromBreakEven} above BE`
                          : `${Math.abs(analysis.activeScenarioMetrics.unitsFromBreakEven)} below BE`
                        : 'Unreachable'}
                    </span>
                  </div>
                </div>

                {/* Interactive Sensitivity Chart */}
                <div className="h-[290px] w-full min-w-0 overflow-hidden bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={analysis.sensitivity.points}
                      margin={{ top: 12, right: 20, left: 10, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      <XAxis
                        dataKey="volume"
                        type="number"
                        domain={[0, analysis.sensitivity.maxChartVolume]}
                        tick={{ fontSize: 11, fill: tickColor }}
                        tickFormatter={(v) => `${v}u`}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: tickColor }}
                        tickFormatter={(v) => `NPR ${Number(v).toLocaleString()}`}
                      />
                      <Tooltip
                        labelFormatter={(v) => `Sales Volume: ${v} units`}
                        formatter={(val: any, name: any) => [formatNPR(Number(val)), String(name)]}
                        contentStyle={{
                          backgroundColor: '#020617',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: '12px' }}
                        formatter={(value) => (
                          <span className="text-slate-700 dark:text-slate-200 font-semibold">{value}</span>
                        )}
                      />
                      <ReferenceLine y={0} stroke={isDark ? '#64748b' : '#94a3b8'} strokeDasharray="4 4" />
                      {analysis.breakEven.reachable && analysis.breakEven.units !== null && (
                        <ReferenceLine
                          x={analysis.breakEven.units}
                          stroke="#6366f1"
                          strokeWidth={2}
                          strokeDasharray="4 4"
                          label={{
                            value: `BE: ${analysis.breakEven.units}u`,
                            position: 'top',
                            fill: isDark ? '#a5b4fc' : '#4f46e5',
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        />
                      )}
                      <Line
                        type="monotone"
                        dataKey="revenue"
                        name="Revenue(Q)"
                        stroke="#3b82f6"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="totalCost"
                        name="Total Cost(Q)"
                        stroke="#f59e0b"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="profit"
                        name="Profit(Q)"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {/* Mobile Scenario Quick Comparison Cards (< xl) */}
                <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {analysis.scenarioRows.map((row) => (
                    <button
                      key={row.volume}
                      type="button"
                      onClick={() => setSelectedScenarioQ(row.volume)}
                      className={`text-left rounded-xl border p-3 space-y-2 text-xs transition-colors cursor-pointer ${
                        selectedScenarioQ === row.volume
                          ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-black text-slate-900 dark:text-white">
                          {row.volume} units
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {row.unitsFromBreakEven === null
                            ? 'Unreachable'
                            : row.unitsFromBreakEven >= 0
                            ? `+${row.unitsFromBreakEven} above BE`
                            : `${row.unitsFromBreakEven} below BE`}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1.5 border-t border-slate-100 dark:border-slate-800">
                        <div>
                          <span className="font-sans text-[10px] text-slate-500 block">Rev(Q)</span>
                          <span className="font-bold tabular-nums">{formatNPR(row.revenue)}</span>
                        </div>
                        <div>
                          <span className="font-sans text-[10px] text-slate-500 block">Cost(Q)</span>
                          <span className="font-bold tabular-nums">{formatNPR(row.totalCost)}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-sans text-[10px] text-slate-500 block">Profit(Q)</span>
                          <span
                            className={`font-black tabular-nums ${
                              row.profit >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatNPR(row.profit)}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                {/* Desktop Scenario Quick Comparison Table (>= xl) */}
                <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                    <colgroup>
                      <col className="w-[16%]" />
                      <col className="w-[21%]" />
                      <col className="w-[21%]" />
                      <col className="w-[21%]" />
                      <col className="w-[21%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                        <th className="px-3 py-2">Scenario Volume</th>
                        <th className="px-3 py-2 text-right">Revenue(Q)</th>
                        <th className="px-3 py-2 text-right">Total Cost(Q)</th>
                        <th className="px-3 py-2 text-right">Profit / Loss(Q)</th>
                        <th className="px-3 py-2 text-right">Status vs Break-Even</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analysis.scenarioRows.map((row) => (
                        <tr
                          key={row.volume}
                          onClick={() => setSelectedScenarioQ(row.volume)}
                          className={`cursor-pointer transition-colors ${
                            selectedScenarioQ === row.volume
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="px-3 py-2 font-mono font-bold">
                            {row.volume} units
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatNPR(row.revenue)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatNPR(row.totalCost)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-black tabular-nums ${
                              row.profit >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatNPR(row.profit)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">
                            {row.unitsFromBreakEven === null
                              ? 'Unreachable'
                              : row.unitsFromBreakEven >= 0
                              ? `+${row.unitsFromBreakEven} above BE`
                              : `${row.unitsFromBreakEven} below BE`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 9. Target Selling Price Calculator */}
              <div className="p-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>Target Selling Price Calculator</span>
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Formula: Target Price = (Direct Cost + Allocated Overhead / Q) / (1 - Target Net Margin %). Planning reference only — never overwrites actual prices.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Label className="text-xs font-bold whitespace-nowrap">
                      Target Net Margin (%):
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      max="99.9"
                      step="0.5"
                      value={targetMarginPct}
                      onChange={(e) => setTargetMarginPct(e.target.value)}
                      className="h-9 w-24 font-mono text-xs font-bold rounded-xl bg-white dark:bg-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Target Selling Price ({validation.marginPct}% Margin)
                    </span>
                    <span className="text-base font-black font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {analysis.targetSellingPrice !== null
                        ? formatNPR(analysis.targetSellingPrice)
                        : 'N/A (Volume = 0)'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Current Selling Price vs Target
                    </span>
                    <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                      {analysis.priceDeltaNPR !== null
                        ? `${analysis.priceDeltaNPR >= 0 ? '+' : ''}${formatNPR(analysis.priceDeltaNPR)}`
                        : 'N/A'}
                    </span>
                    {analysis.priceDeltaPct !== null && (
                      <span className="block text-[10px] font-mono text-slate-500">
                        {analysis.priceDeltaPct >= 0 ? '+' : ''}
                        {analysis.priceDeltaPct.toFixed(1)}% vs current price
                      </span>
                    )}
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Projected Revenue at Target Price
                    </span>
                    <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                      {analysis.projectedRevenueAtTarget !== null
                        ? formatNPR(analysis.projectedRevenueAtTarget)
                        : 'N/A'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Projected Net Profit at Target Price
                    </span>
                    <span className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {analysis.projectedProfitAtTarget !== null
                        ? formatNPR(analysis.projectedProfitAtTarget)
                        : 'N/A'}
                    </span>
                    {analysis.projectedProfitAtTarget !== null && (
                      <span className="block text-[10px] font-mono text-slate-500">
                        Impact:{' '}
                        {formatNPR(analysis.projectedProfitAtTarget - analysis.expectedMetrics.profit)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default BreakEvenForecastingStudio;
