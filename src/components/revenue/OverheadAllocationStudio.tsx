import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Scale,
  Save,
  History,
  CheckCircle2,
  AlertCircle,
  Target,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/services/api';
import { formatNPR, formatPercent } from '@/lib/format';
import { formatNepalDateTime } from '@/lib/nepalDate';
import {
  AllocationMethod,
  AllocationReconciliationResult,
  ExpenseType,
  VolumeClassification,
  allocateOverheadAndCalculate,
  calculateTargetSellingPrice,
} from '@/lib/financialEngine';
import { OverheadAllocationSkeleton } from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { toast } from 'sonner';

interface OverheadAllocationStudioProps {
  reportingMonth: string;
  onReportingMonthChange: (month: string) => void;
  refreshSignal?: number;
}

export const OverheadAllocationStudio: React.FC<OverheadAllocationStudioProps> = ({
  reportingMonth,
  onReportingMonthChange,
  refreshSignal = 0,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);
  const [saving, setSaving] = useState(false);
  const [snapshotting, setSnapshotting] = useState(false);

  const [lines, setLines] = useState<any[]>([]);
  const [overheadSummary, setOverheadSummary] = useState<any>({
    totalMonthlyOverhead: 0,
    actualMonthlyOverhead: 0,
    budgetedMonthlyOverhead: 0,
  });
  const [method, setMethod] = useState<AllocationMethod>('REVENUE_WEIGHTED');
  const [targetLineId, setTargetLineId] = useState<string>('');
  const [customPercentages, setCustomPercentages] = useState<Record<string, string>>({});
  const [expenseTypeScope, setExpenseTypeScope] = useState<'ALL' | ExpenseType>('ALL');
  const [volumeScope, setVolumeScope] = useState<'ALL' | VolumeClassification>('ALL');

  // Target Selling Price Interactive Simulator
  const [targetMarginPct, setTargetMarginPct] = useState<string>('20');
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState<string>('');

  const fetchWorkspace = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const [allocRes, snapRes]: any[] = await Promise.all([
        api.get('/revenue/allocation', {
          params: {
            reportingMonth,
            expenseTypeScope,
            volumeScope,
          },
        }),
        api.get('/revenue/snapshots', {
          params: { reportingMonth },
        }),
      ]);

      if (seq !== fetchSeqRef.current) return;

      if (allocRes?.success) {
        const fetchedLines = allocRes.unitEconomicsLines || [];
        setLines(fetchedLines);
        setOverheadSummary(allocRes.overheadSummary || { totalMonthlyOverhead: 0 });
        const saved = allocRes.savedConfig;
        if (saved) {
          setMethod(saved.method || 'REVENUE_WEIGHTED');
          setTargetLineId(saved.targetUnitEconomicsId || (fetchedLines[0]?.id ?? ''));
          const pctState: Record<string, string> = {};
          for (const it of saved.items || []) {
            pctState[it.unitEconomicsId] = String(it.allocationPercentage ?? 0);
          }
          setCustomPercentages(pctState);
        } else {
          setMethod(allocRes.calculation?.method || 'REVENUE_WEIGHTED');
          setTargetLineId(fetchedLines[0]?.id ?? '');
          setCustomPercentages({});
        }
        setHasLoaded(true);
      }
      if (snapRes?.success) {
        setSnapshots(snapRes.snapshots || []);
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err?.response?.data?.error || 'Failed to load overhead allocation workspace';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchWorkspace();
  }, [reportingMonth, expenseTypeScope, volumeScope, refreshSignal]);

  const numericCustomMap = useMemo(() => {
    const out: Record<string, number> = {};
    for (const l of lines) {
      const parsed = parseFloat(customPercentages[l.id] ?? '0');
      out[l.id] = Number.isFinite(parsed) ? parsed : 0;
    }
    return out;
  }, [lines, customPercentages]);

  const liveCalculation: { result: AllocationReconciliationResult | null; error: string | null } = useMemo(() => {
    try {
      const result = allocateOverheadAndCalculate(
        lines,
        Number(overheadSummary?.totalMonthlyOverhead || 0),
        {
          method,
          targetUnitEconomicsId: targetLineId || lines[0]?.id || null,
          customPercentages: numericCustomMap,
        }
      );
      return { result, error: null };
    } catch (err: any) {
      return { result: null, error: err?.message || 'Invalid allocation settings' };
    }
  }, [lines, overheadSummary, method, targetLineId, numericCustomMap]);

  const handleSaveAllocation = async () => {
    if (liveCalculation.error) {
      return toast.error(liveCalculation.error);
    }
    try {
      setSaving(true);
      await api.put('/revenue/allocation', {
        reportingMonth,
        method,
        targetUnitEconomicsId: method === 'SINGLE_PRODUCT' ? (targetLineId || lines[0]?.id || null) : null,
        customPercentages: numericCustomMap,
        expenseTypeScope,
        volumeScope,
      });
      toast.success('Overhead allocation configuration saved');
      await fetchWorkspace();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save allocation configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSnapshot = async () => {
    try {
      setSnapshotting(true);
      await api.post('/revenue/snapshots', {
        reportingMonth,
        label: snapshotLabel.trim() || undefined,
        expenseTypeScope,
        volumeScope,
      });
      setSnapshotLabel('');
      toast.success('Historical financial snapshot preserved');
      await fetchWorkspace();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to create historical snapshot');
    } finally {
      setSnapshotting(false);
    }
  };

  const parsedTargetMargin = Number(targetMarginPct);
  const validTargetMargin =
    Number.isFinite(parsedTargetMargin) && parsedTargetMargin >= 0 && parsedTargetMargin < 100
      ? parsedTargetMargin / 100
      : null;

  const calc = liveCalculation.result;

  if (loading && !hasLoaded) {
    return <OverheadAllocationSkeleton isCollapsed={isCollapsed} />;
  }

  if (loadError && !hasLoaded) {
    return (
      <Card className="min-w-0 w-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <CardContent className="py-12 px-4 text-center space-y-2.5">
          <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{loadError}</p>
          <Button type="button" size="sm" variant="outline" onClick={fetchWorkspace} className="rounded-xl text-xs font-bold cursor-pointer">
            Retry Loading
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 min-w-0" aria-busy={loading}>
      {/* Control & Reconciliation Card */}
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <Scale className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Multi-Product Overhead Allocation &amp; P&amp;L Engine</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                Allocate monthly fixed overhead across repair services and products without duplicating or double-counting fixed expenses.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchWorkspace}
                className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving || Boolean(liveCalculation.error)}
                onClick={handleSaveAllocation}
                className="rounded-xl bg-slate-950 dark:bg-indigo-600 hover:bg-slate-900 dark:hover:bg-indigo-500 text-white text-xs font-bold h-9 px-3.5 gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Allocation'}</span>
              </Button>
            </div>
          </div>

          {/* Method & Scope Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-4">
            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Reporting Month</Label>
              <Input
                type="month"
                value={reportingMonth}
                onChange={(e) => e.target.value && onReportingMonthChange(e.target.value)}
                className="h-9 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Allocation Method</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as AllocationMethod)}>
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="SINGLE_PRODUCT" className="text-xs font-bold">A. Single-Product Allocation (100%)</SelectItem>
                  <SelectItem value="CUSTOM_PERCENTAGE" className="text-xs font-bold">B. Custom Percentage Allocation</SelectItem>
                  <SelectItem value="REVENUE_WEIGHTED" className="text-xs font-bold">C. Revenue-Weighted Allocation</SelectItem>
                  <SelectItem value="VOLUME_WEIGHTED" className="text-xs font-bold">D. Volume-Weighted Allocation</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Overhead Pool Scope</Label>
              <Select value={expenseTypeScope} onValueChange={(v) => setExpenseTypeScope(v as 'ALL' | ExpenseType)}>
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL" className="text-xs font-bold">All Active Overhead</SelectItem>
                  <SelectItem value="ACTUAL" className="text-xs font-bold">Actual Recorded Only</SelectItem>
                  <SelectItem value="BUDGETED" className="text-xs font-bold">Budgeted / Estimated Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Volume Scope</Label>
              <Select value={volumeScope} onValueChange={(v) => setVolumeScope(v as 'ALL' | VolumeClassification)}>
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL" className="text-xs font-bold">Actual &amp; Projected Lines</SelectItem>
                  <SelectItem value="ACTUAL" className="text-xs font-bold">Actual Volume Lines Only</SelectItem>
                  <SelectItem value="PROJECTED" className="text-xs font-bold">Projected Lines Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Method-Specific Controls */}
          {method === 'SINGLE_PRODUCT' && lines.length > 0 && (
            <div className="pt-3 flex flex-col sm:flex-row sm:items-center gap-2">
              <Label className="text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                Assign 100% of Selected Overhead To:
              </Label>
              <Select value={targetLineId || lines[0]?.id} onValueChange={setTargetLineId}>
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 sm:max-w-md">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {lines.map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs font-bold">
                      {l.name} ({l.category})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {method === 'CUSTOM_PERCENTAGE' && lines.length > 0 && (
            <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {lines.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800"
                >
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{l.name}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={customPercentages[l.id] ?? '0'}
                      onChange={(e) =>
                        setCustomPercentages((prev) => ({ ...prev, [l.id]: e.target.value }))
                      }
                      className="h-8 w-20 text-right font-mono text-xs font-bold rounded-lg border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
                    />
                    <span className="text-xs font-bold text-slate-400">%</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Validation Warning or Reconciliation Banner */}
          {liveCalculation.error ? (
            <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{liveCalculation.error}</span>
            </div>
          ) : calc ? (
            <div className="mt-4 grid grid-cols-2 xl:grid-cols-5 gap-3">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Total Overhead (F)</span>
                <span className="text-sm sm:text-base font-black font-mono text-slate-900 dark:text-white tabular-nums">
                  {formatNPR(calc.totalOverhead)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Allocated ({calc.totalPercentageAssigned.toFixed(1)}%)</span>
                <span className="text-sm sm:text-base font-black font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {formatNPR(calc.allocatedOverhead)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Unallocated Pool</span>
                <span className="text-sm sm:text-base font-black font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                  {formatNPR(calc.unallocatedOverhead)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Company Contribution</span>
                <span className="text-sm sm:text-base font-black font-mono text-slate-900 dark:text-white tabular-nums">
                  {formatNPR(calc.companySummary.totalContribution)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 col-span-2 xl:col-span-1">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 flex items-center justify-between">
                  <span>Company Operating Profit</span>
                  {calc.isReconciled && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                </span>
                <span className={`text-sm sm:text-base font-black font-mono tabular-nums ${calc.companySummary.companyOperatingProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {formatNPR(calc.companySummary.companyOperatingProfit)}
                </span>
              </div>
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="p-0 min-w-0">
          {!calc || calc.lines.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              Add active Unit Economics lines for {reportingMonth} to compute allocated overhead, all-in cost, break-even volume, and target pricing.
            </div>
          ) : (
            <>
              {/* Interactive Target Selling Price Input */}
              <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-800/20 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-semibold">
                  <Target className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Target Selling Price Simulator — All-In Cost / (1 - Target Net Margin %)</span>
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-xs font-bold whitespace-nowrap">Target Net Margin (%):</Label>
                  <Input
                    type="number"
                    min="0"
                    max="99.9"
                    step="0.5"
                    value={targetMarginPct}
                    onChange={(e) => setTargetMarginPct(e.target.value)}
                    className="h-8 w-24 font-mono text-xs font-bold rounded-lg border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Mobile / Tablet Cards (< xl) */}
              <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
                {calc.lines.map((line) => {
                  const targetPrice =
                    validTargetMargin !== null
                      ? calculateTargetSellingPrice(
                          line.directCostPerUnit,
                          line.allocatedOverhead,
                          line.monthlyVolume,
                          validTargetMargin
                        )
                      : null;

                  return (
                    <div
                      key={line.id}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-900 dark:text-white">{line.name}</div>
                          <div className="text-[11px] text-slate-500">
                            Share: {line.allocationPercentage.toFixed(2)}% ({formatNPR(line.allocatedOverhead)})
                          </div>
                        </div>
                        <Badge variant="outline" className="font-mono text-[10px] font-bold">
                          {line.breakEvenReachable ? `BE: ${line.breakEvenUnits} u` : 'BE: N/A'}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 font-mono text-[11px]">
                        <div>
                          <span className="font-sans text-[10px] text-slate-500 block">Overhead / Unit</span>
                          <span className="font-bold tabular-nums">{line.allocatedOverheadPerUnit !== null ? formatNPR(line.allocatedOverheadPerUnit) : 'N/A'}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-sans text-[10px] text-slate-500 block">All-In Cost / Unit</span>
                          <span className="font-bold tabular-nums">{line.allInCostPerUnit !== null ? formatNPR(line.allInCostPerUnit) : 'N/A'}</span>
                        </div>
                        <div>
                          <span className="font-sans text-[10px] text-slate-500 block">Allocated Net Profit</span>
                          <span className={`font-black tabular-nums ${line.allocatedNetProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {formatNPR(line.allocatedNetProfit)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-sans text-[10px] text-slate-500 block">Target Price ({targetMarginPct}%)</span>
                          <span className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                            {targetPrice !== null ? formatNPR(targetPrice) : 'N/A'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= xl) */}
              <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
                <table className={`w-full min-w-0 xl:min-w-0 xl:table-fixed text-left border-collapse ${isCollapsed ? 'text-xs' : 'text-[11px] 2xl:text-xs'}`}>
                  <colgroup>
                    <col className="w-[15%]" />
                    <col className="w-[7%]" />
                    <col className="w-[10.5%]" />
                    <col className="w-[9%]" />
                    <col className="w-[10%]" />
                    <col className="w-[9%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10.5%]" />
                    <col className="w-[8%]" />
                    <col className="w-[11%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[9.5px] 2xl:text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="px-2.5 2xl:px-4 py-3">Line Item</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Share %</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Alloc. Overhead (F_i)</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">OH / Unit</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">All-In Cost / Unit</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Break-Even</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Monthly Contrib.</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Alloc. Net Profit</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Net Margin</th>
                      <th className="px-2.5 2xl:px-4 py-3 text-right">Target Price ({validTargetMargin !== null ? `${parsedTargetMargin}%` : '—'})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                    {calc.lines.map((line) => {
                      const targetPrice =
                        validTargetMargin !== null
                          ? calculateTargetSellingPrice(
                              line.directCostPerUnit,
                              line.allocatedOverhead,
                              line.monthlyVolume,
                              validTargetMargin
                            )
                          : null;

                      return (
                        <tr key={line.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-2.5 2xl:px-4 py-3 min-w-0">
                            <div title={line.name} className="font-extrabold text-slate-900 dark:text-white truncate">{line.name}</div>
                            <div title={`Q=${line.monthlyVolume} · P=${formatNPR(line.sellingPricePerUnit)} · C=${formatNPR(line.directCostPerUnit)}`} className="text-[10px] text-slate-500 truncate">
                              Q={line.monthlyVolume} · P={formatNPR(line.sellingPricePerUnit)} · C={formatNPR(line.directCostPerUnit)}
                            </div>
                          </td>
                          <td className="px-2 2xl:px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                            {line.allocationPercentage.toFixed(2)}%
                          </td>
                          <td className="px-2 2xl:px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                            {formatNPR(line.allocatedOverhead)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {line.allocatedOverheadPerUnit !== null ? formatNPR(line.allocatedOverheadPerUnit) : 'N/A'}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                            {line.allInCostPerUnit !== null ? formatNPR(line.allInCostPerUnit) : 'N/A'}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                            {line.breakEvenReachable ? `${line.breakEvenUnits} units` : 'Unreachable'}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatNPR(line.monthlyContribution)}
                          </td>
                          <td className={`px-3 py-3 text-right font-mono font-black tabular-nums whitespace-nowrap ${line.allocatedNetProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {formatNPR(line.allocatedNetProfit)}
                          </td>
                          <td className={`px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${(line.netProfitMarginPct ?? 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {formatPercent(line.netProfitMarginPct)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums whitespace-nowrap">
                            {targetPrice !== null ? formatNPR(targetPrice) : 'N/A'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Historical Period Snapshots Preservation Card */}
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Historical Reporting Snapshots ({reportingMonth})
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                Preserve point-in-time allocation assumptions and P&amp;L results without altering source transactions.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder="Snapshot label (optional)"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                className="h-9 w-full sm:w-48 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
              <Button
                type="button"
                size="sm"
                disabled={snapshotting}
                onClick={handleCreateSnapshot}
                className="h-9 rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold px-3.5 cursor-pointer"
              >
                {snapshotting ? 'Saving...' : 'Capture Snapshot'}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {snapshots.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              No snapshots saved for {reportingMonth} yet.
            </p>
          ) : (
            <div className="space-y-2">
              {snapshots.slice(0, 6).map((snap) => (
                <div
                  key={snap.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-slate-900 dark:text-white">{snap.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Method: {String(snap.allocationMethod).replace(/_/g, ' ')} · Captured {formatNepalDateTime(snap.createdAt)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] tabular-nums">
                    <span>Rev: <strong>{formatNPR(snap.totalRevenue)}</strong></span>
                    <span>Overhead: <strong>{formatNPR(snap.totalFixedOverhead)}</strong></span>
                    <span className={snap.companyOperatingProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-black' : 'text-rose-600 dark:text-rose-400 font-black'}>
                      Op. Profit: {formatNPR(snap.companyOperatingProfit)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default OverheadAllocationStudio;
