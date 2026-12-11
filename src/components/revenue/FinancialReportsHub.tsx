import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  DollarSign,
  Layers,
  Building2,
  Scale,
  TrendingUp,
  History,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { formatNPR, formatPercent } from '@/lib/format';
import { formatNepalDateTime } from '@/lib/nepalDate';
import { exportToCSV, generatePhase2PortfolioReportPDF } from '@/services/reportService';
import { FinancialReportsSkeleton } from '@/components/common/SkeletonLoaders';
import { useTheme } from '@/context/ThemeContext';
import { toast } from 'sonner';

interface FinancialReportsHubProps {
  reportingMonth: string;
  onReportingMonthChange: (month: string) => void;
  refreshSignal?: number;
}

type ReportSection = 'revenue' | 'direct-costs' | 'overhead' | 'allocation' | 'profitability';

const CHART_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#8b5cf6', '#14b8a6'];

export const FinancialReportsHub: React.FC<FinancialReportsHubProps> = ({
  reportingMonth,
  onReportingMonthChange,
  refreshSignal = 0,
}) => {
  const { effectiveTheme } = useTheme();
  const isDark = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  const [activeReport, setActiveReport] = useState<ReportSection>('revenue');
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<any>(null);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);
  const fetchSeqRef = useRef(0);

  const fetchReports = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const [repRes, snapRes]: any[] = await Promise.all([
        api.get('/revenue/reports', { params: { reportingMonth } }),
        api.get('/revenue/snapshots', { params: { reportingMonth } }).catch(() => null),
      ]);
      if (seq !== fetchSeqRef.current) return;
      if (repRes?.success) {
        setReportData(repRes);
        setHasLoaded(true);
      }
      if (snapRes?.success) {
        setSnapshots(snapRes.snapshots || []);
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err?.response?.data?.error || 'Failed to load financial reports';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchReports();
  }, [reportingMonth, refreshSignal]);

  const handleCaptureSnapshot = async () => {
    try {
      setCreatingSnapshot(true);
      await api.post('/revenue/snapshots', {
        reportingMonth,
        label: snapshotLabel.trim() || undefined,
      });
      setSnapshotLabel('');
      toast.success('Historical financial snapshot preserved');
      await fetchReports();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to capture snapshot');
    } finally {
      setCreatingSnapshot(false);
    }
  };

  const handleExportActiveCSV = () => {
    if (!reportData) return;

    if (activeReport === 'revenue') {
      const rows = (reportData.revenueReport?.byProduct || []).map((p: any) => [
        p.name,
        p.sku || '',
        p.category,
        p.volumeClassification,
        p.units,
        p.sellingPricePerUnit,
        p.revenue,
      ]);
      exportToCSV(
        `MTS_LAB_REVENUE_REPORT_${reportingMonth}`,
        ['Product/Service', 'SKU', 'Category', 'Volume Type', 'Units', 'Selling Price (NPR)', 'Revenue (NPR)'],
        rows
      );
      toast.success('Revenue Report CSV downloaded');
      return;
    }

    if (activeReport === 'direct-costs') {
      const rows = (reportData.directCostReport?.lines || []).map((l: any) => [
        l.name,
        l.sku || '',
        l.volumeClassification,
        l.directCostMode,
        l.directCostPerUnit,
        l.monthlyVolume,
        l.totalDirectCost,
        l.previousPeriodTotalDirectCost ?? 'N/A',
      ]);
      exportToCSV(
        `MTS_LAB_DIRECT_COST_REPORT_${reportingMonth}`,
        ['Product/Service', 'SKU', 'Volume Type', 'Mode', 'Direct Cost/Unit (NPR)', 'Units', 'Total Direct Cost (NPR)', 'Prior Month Direct Cost'],
        rows
      );
      toast.success('Direct Cost Report CSV downloaded');
      return;
    }

    if (activeReport === 'overhead') {
      const rows = (reportData.fixedOverheadReport?.items || []).map((i: any) => [
        i.name,
        i.category,
        i.expenseType,
        i.frequency,
        i.amount,
        i.monthlyEquivalent,
        i.conversionFormula,
        i.effectiveDate,
      ]);
      exportToCSV(
        `MTS_LAB_FIXED_OVERHEAD_REPORT_${reportingMonth}`,
        ['Expense Name', 'Category', 'Classification', 'Frequency', 'Recorded Amount (NPR)', 'Monthly Equivalent (NPR)', 'Conversion Formula', 'Effective Date'],
        rows
      );
      toast.success('Fixed Overhead Report CSV downloaded');
      return;
    }

    if (activeReport === 'allocation') {
      const rows = (reportData.allocationReport?.lines || []).map((l: any) => [
        l.name,
        l.sku || '',
        l.volumeClassification,
        reportData.allocationReport?.method,
        l.allocationPercentage,
        l.allocatedOverhead,
        l.allocatedOverheadPerUnit ?? 'N/A',
      ]);
      exportToCSV(
        `MTS_LAB_ALLOCATION_REPORT_${reportingMonth}`,
        ['Product/Service', 'SKU', 'Volume Type', 'Method', 'Share %', 'Allocated Overhead (NPR)', 'Overhead/Unit (NPR)'],
        rows
      );
      toast.success('Overhead Allocation Report CSV downloaded');
      return;
    }

    const profRows = (reportData.profitabilityReport?.lines || []).map((l: any) => [
      l.name,
      l.sku || '',
      l.volumeClassification,
      l.monthlyVolume,
      l.monthlyRevenue,
      l.monthlyDirectCosts,
      l.monthlyContribution,
      l.allocatedOverhead,
      l.allocatedNetProfit,
      l.netProfitMarginPct !== null ? `${l.netProfitMarginPct.toFixed(2)}%` : 'N/A',
    ]);
    exportToCSV(
      `MTS_LAB_PROFITABILITY_REPORT_${reportingMonth}`,
      ['Product/Service', 'SKU', 'Volume Type', 'Units', 'Revenue (NPR)', 'Direct Costs (NPR)', 'Contribution (NPR)', 'Allocated Overhead (NPR)', 'Net Profit (NPR)', 'Net Margin'],
      profRows
    );
    toast.success('Profitability Report CSV downloaded');
  };

  const handleExportPDF = async () => {
    if (!reportData) return;
    try {
      await generatePhase2PortfolioReportPDF(reportData);
      toast.success('Management Financial Reports PDF downloaded');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate management reports PDF');
    }
  };

  const revRep = reportData?.revenueReport;
  const dcRep = reportData?.directCostReport;
  const ohRep = reportData?.fixedOverheadReport;
  const allocRep = reportData?.allocationReport;
  const profRep = reportData?.profitabilityReport;

  const revenueChartData = useMemo(() => {
    if (Array.isArray(revRep?.byPeriod) && revRep.byPeriod.length > 0) {
      return revRep.byPeriod.slice(0, 8).map((m: any) => ({
        label: m.reportingMonth,
        Actual: Number(m.actualRevenue || 0),
        Projected: Number(m.projectedRevenue || 0),
      }));
    }
    return (revRep?.byProduct || []).slice(0, 8).map((p: any) => ({
      label: String(p.name || '').slice(0, 18),
      Actual: p.volumeClassification === 'ACTUAL' ? Number(p.revenue || 0) : 0,
      Projected: p.volumeClassification === 'PROJECTED' ? Number(p.revenue || 0) : 0,
    }));
  }, [revRep]);

  const directCostChartData = useMemo(() => {
    return (dcRep?.lines || []).slice(0, 8).map((l: any) => ({
      label: String(l.name || '').slice(0, 18),
      Current: Number(l.totalDirectCost || 0),
      Prior: Number(l.previousPeriodTotalDirectCost || 0),
    }));
  }, [dcRep]);

  const overheadCategoryChartData = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const item of ohRep?.items || []) {
      const cat = String(item.category || 'Other');
      byCat.set(cat, (byCat.get(cat) || 0) + Number(item.monthlyEquivalent || 0));
    }
    return Array.from(byCat.entries()).map(([name, value]) => ({ name, value }));
  }, [ohRep]);

  const allocationChartData = useMemo(() => {
    return (allocRep?.lines || []).slice(0, 8).map((l: any) => ({
      label: String(l.name || '').slice(0, 18),
      Allocated: Number(l.allocatedOverhead || 0),
      SharePct: Number(l.allocationPercentage || 0),
    }));
  }, [allocRep]);

  const profitabilityChartData = useMemo(() => {
    return (profRep?.lines || []).slice(0, 8).map((l: any) => ({
      label: String(l.name || '').slice(0, 18),
      Revenue: Number(l.monthlyRevenue || 0),
      Contribution: Number(l.monthlyContribution || 0),
      NetProfit: Number(l.allocatedNetProfit || 0),
    }));
  }, [profRep]);

  if (loading && !hasLoaded) {
    return <FinancialReportsSkeleton />;
  }

  return (
    <div className="space-y-6 min-w-0" aria-busy={loading}>
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <FileBarChart2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Structured Financial Reports ({reportingMonth})</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Consistent NPR financial statements derived from the Phase 1 engine with zero double-counting of fixed overhead and strict Actual vs Projected separation.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">Period:</Label>
                <Input
                  type="month"
                  value={reportingMonth}
                  onChange={(e) => e.target.value && onReportingMonthChange(e.target.value)}
                  className="h-9 w-36 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchReports}
                className="h-9 rounded-xl text-xs font-bold px-3 gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!reportData}
                onClick={handleExportActiveCSV}
                className="h-9 rounded-xl text-xs font-bold px-3 gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Export CSV</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!reportData}
                onClick={handleExportPDF}
                className="h-9 rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold px-3.5 gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </Button>
            </div>
          </div>

          {/* 5 Report Switcher Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-4">
            {[
              { id: 'revenue' as const, label: '1. Revenue Report', icon: DollarSign },
              { id: 'direct-costs' as const, label: '2. Direct Cost Report', icon: Layers },
              { id: 'overhead' as const, label: '3. Fixed Overhead Report', icon: Building2 },
              { id: 'allocation' as const, label: '4. Allocation Report', icon: Scale },
              { id: 'profitability' as const, label: '5. Profitability Report', icon: TrendingUp },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeReport === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveReport(tab.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
                    isActive
                      ? 'bg-slate-950 dark:bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-950/60 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 space-y-5">
          {loadError && !hasLoaded ? (
            <div className="py-10 text-center space-y-2">
              <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{loadError}</p>
              <Button type="button" size="sm" variant="outline" onClick={fetchReports} className="rounded-xl text-xs font-bold cursor-pointer">
                Retry Loading
              </Button>
            </div>
          ) : !reportData ? null : (
            <>
              {/* REPORT 1: REVENUE REPORT */}
              {activeReport === 'revenue' && revRep && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Repair Ledger Actuals ({revRep.repairTicketsCount} jobs)
                      </span>
                      <span className="text-base font-black font-mono text-slate-900 dark:text-white tabular-nums">
                        {formatNPR(revRep.repairActualRevenue || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Portfolio Actual Lines Revenue
                      </span>
                      <span className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatNPR(revRep.actualPortfolioRevenue || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Portfolio Projected Revenue
                      </span>
                      <span className="text-base font-black font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                        {formatNPR(revRep.projectedPortfolioRevenue || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Total Combined Portfolio
                      </span>
                      <span className="text-base font-black font-mono text-slate-900 dark:text-white tabular-nums">
                        {formatNPR(revRep.totalPortfolioRevenue || 0)}
                      </span>
                    </div>
                  </div>

                  {revenueChartData.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                      <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 mb-2">
                        Actual vs Projected Revenue Breakdown
                      </p>
                      <div className="h-[220px] w-full min-w-0 overflow-hidden">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={revenueChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} />
                            <YAxis tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                            <Tooltip
                              formatter={(val: any, name: any) => [formatNPR(Number(val)), String(name)]}
                              contentStyle={{ backgroundColor: '#020617', borderColor: '#1e293b', borderRadius: '10px', color: '#fff', fontSize: '12px' }}
                            />
                            <Legend
                              wrapperStyle={{ fontSize: '12px' }}
                              formatter={(v) => <span className="text-slate-700 dark:text-slate-200 font-semibold">{v}</span>}
                            />
                            <Bar dataKey="Actual" fill="#10b981" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="Projected" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Mobile Revenue Product Cards (< xl) */}
                  <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                    {(revRep.byProduct || []).length === 0 ? (
                      <div className="col-span-full py-6 text-center text-xs text-slate-400">
                        No unit economics lines configured for {reportingMonth}.
                      </div>
                    ) : (
                      revRep.byProduct.map((p: any) => (
                        <div key={p.id} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white break-words">{p.name}</div>
                              <div className="text-[10px] text-slate-500">{p.category} {p.sku ? `· ${p.sku}` : ''}</div>
                            </div>
                            <Badge variant="outline" className="text-[10px] font-bold shrink-0">{p.volumeClassification}</Badge>
                          </div>
                          <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1.5 border-t border-slate-100 dark:border-slate-800">
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Units</span>
                              <span className="font-bold tabular-nums">{p.units}</span>
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Price</span>
                              <span className="font-bold tabular-nums">{formatNPR(p.sellingPricePerUnit)}</span>
                            </div>
                            <div className="text-right">
                              <span className="font-sans text-[10px] text-slate-500 block">Revenue</span>
                              <span className="font-black tabular-nums">{formatNPR(p.revenue)}</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop Revenue Product Table (>= xl) */}
                  <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800">
                    <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[34%]" />
                        <col className="w-[15%]" />
                        <col className="w-[12%]" />
                        <col className="w-[19%]" />
                        <col className="w-[20%]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-2.5">Product / Service</th>
                          <th className="px-3 py-2.5">Classification</th>
                          <th className="px-3 py-2.5 text-right">Units</th>
                          <th className="px-3 py-2.5 text-right">Selling Price</th>
                          <th className="px-4 py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(revRep.byProduct || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              No unit economics lines configured for {reportingMonth}.
                            </td>
                          </tr>
                        ) : (
                          revRep.byProduct.map((p: any) => (
                            <tr key={p.id}>
                              <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                                {p.name}
                                <span className="block text-[10px] font-normal text-slate-500">
                                  {p.category} {p.sku ? `· ${p.sku}` : ''}
                                </span>
                              </td>
                              <td className="px-3 py-2.5">
                                <Badge variant="outline" className="text-[10px] font-bold">
                                  {p.volumeClassification}
                                </Badge>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.units}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatNPR(p.sellingPricePerUnit)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-black tabular-nums">
                                {formatNPR(p.revenue)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {Array.isArray(revRep.byPeriod) && revRep.byPeriod.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Revenue by Accounting Period (Actual vs Projected Separated)
                      </h4>
                      <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                        {revRep.byPeriod.map((m: any) => (
                          <div key={m.reportingMonth} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between font-mono font-bold">
                              <span>{m.reportingMonth}</span>
                              <span>{m.totalUnits} units</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                              <div>
                                <span className="font-sans text-[10px] text-slate-500 block">Actual</span>
                                <span className="text-emerald-700 dark:text-emerald-400 font-bold">{formatNPR(m.actualRevenue)}</span>
                              </div>
                              <div>
                                <span className="font-sans text-[10px] text-slate-500 block">Projected</span>
                                <span className="text-amber-600 dark:text-amber-400 font-bold">{formatNPR(m.projectedRevenue)}</span>
                              </div>
                              <div className="text-right">
                                <span className="font-sans text-[10px] text-slate-500 block">Total</span>
                                <span className="font-black">{formatNPR(m.totalRevenue)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800">
                        <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                          <colgroup>
                            <col className="w-[18%]" />
                            <col className="w-[14%]" />
                            <col className="w-[22%]" />
                            <col className="w-[23%]" />
                            <col className="w-[23%]" />
                          </colgroup>
                          <thead>
                            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                              <th className="px-4 py-2">Month</th>
                              <th className="px-3 py-2 text-right">Units</th>
                              <th className="px-3 py-2 text-right">Actual Revenue</th>
                              <th className="px-3 py-2 text-right">Projected Revenue</th>
                              <th className="px-4 py-2 text-right">Combined Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {revRep.byPeriod.map((m: any) => (
                              <tr key={m.reportingMonth}>
                                <td className="px-4 py-2 font-mono font-bold">{m.reportingMonth}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">{m.totalUnits}</td>
                                <td className="px-3 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  {formatNPR(m.actualRevenue)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                                  {formatNPR(m.projectedRevenue)}
                                </td>
                                <td className="px-4 py-2 text-right font-mono font-bold tabular-nums">
                                  {formatNPR(m.totalRevenue)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* REPORT 2: DIRECT COST REPORT */}
              {activeReport === 'direct-costs' && dcRep && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Repair Consumed Parts Cost (Actuals)
                      </span>
                      <span className="text-base font-black font-mono tabular-nums">
                        {formatNPR(dcRep.repairPartsCost || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Portfolio Direct Costs ({reportingMonth})
                      </span>
                      <span className="text-base font-black font-mono tabular-nums">
                        {formatNPR(dcRep.totalPortfolioDirectCosts || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Prior Month ({reportData.previousMonth}) Direct Costs
                      </span>
                      <span className="text-base font-black font-mono tabular-nums">
                        {dcRep.previousPeriodDirectCosts !== null
                          ? formatNPR(dcRep.previousPeriodDirectCosts)
                          : 'No prior baseline'}
                      </span>
                    </div>
                  </div>

                  {directCostChartData.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                      <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 mb-2">
                        Direct Cost Comparison ({reportingMonth} vs {reportData.previousMonth})
                      </p>
                      <div className="h-[220px] w-full min-w-0 overflow-hidden">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={directCostChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} />
                            <YAxis tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                            <Tooltip
                              formatter={(val: any, name: any) => [formatNPR(Number(val)), String(name)]}
                              contentStyle={{ backgroundColor: '#020617', borderColor: '#1e293b', borderRadius: '10px', color: '#fff', fontSize: '12px' }}
                            />
                            <Legend
                              wrapperStyle={{ fontSize: '12px' }}
                              formatter={(v) => <span className="text-slate-700 dark:text-slate-200 font-semibold">{v}</span>}
                            />
                            <Bar dataKey="Current" name={`${reportingMonth}`} fill="#6366f1" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="Prior" name={`${reportData.previousMonth}`} fill="#94a3b8" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Mobile Direct Cost Cards (< xl) */}
                  <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                    {(dcRep.lines || []).length === 0 ? (
                      <div className="col-span-full py-6 text-center text-xs text-slate-400">
                        No direct cost lines recorded for {reportingMonth}.
                      </div>
                    ) : (
                      dcRep.lines.map((l: any) => (
                        <div key={l.id} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white break-words">{l.name}</div>
                              <div className="text-[10px] text-slate-500">{l.volumeClassification} {l.sku ? `· ${l.sku}` : ''}</div>
                            </div>
                            <Badge variant="outline" className="text-[10px] font-bold shrink-0">{l.directCostMode}</Badge>
                          </div>
                          <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1.5 border-t border-slate-100 dark:border-slate-800">
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Cost/Unit</span>
                              <span className="font-bold tabular-nums">{formatNPR(l.directCostPerUnit)}</span>
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Units</span>
                              <span className="font-bold tabular-nums">{l.monthlyVolume}</span>
                            </div>
                            <div className="text-right">
                              <span className="font-sans text-[10px] text-slate-500 block">Total Cost</span>
                              <span className="font-black tabular-nums">{formatNPR(l.totalDirectCost)}</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop Direct Cost Table (>= xl) */}
                  <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800">
                    <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[28%]" />
                        <col className="w-[13%]" />
                        <col className="w-[15%]" />
                        <col className="w-[10%]" />
                        <col className="w-[17%]" />
                        <col className="w-[17%]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-2.5">Product / Service</th>
                          <th className="px-3 py-2.5">Cost Mode</th>
                          <th className="px-3 py-2.5 text-right">Direct Cost / Unit</th>
                          <th className="px-3 py-2.5 text-right">Units</th>
                          <th className="px-3 py-2.5 text-right">Total Direct Cost</th>
                          <th className="px-4 py-2.5 text-right">Prior Month / Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(dcRep.lines || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                              No direct cost lines recorded for {reportingMonth}.
                            </td>
                          </tr>
                        ) : (
                          dcRep.lines.map((l: any) => (
                            <tr key={l.id}>
                              <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                                {l.name}
                                <span className="block text-[10px] font-normal text-slate-500">
                                  {l.volumeClassification} {l.sku ? `· ${l.sku}` : ''}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-[11px] font-semibold">{l.directCostMode}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatNPR(l.directCostPerUnit)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">{l.monthlyVolume}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-black tabular-nums">
                                {formatNPR(l.totalDirectCost)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                                {l.previousPeriodDirectCostPerUnit !== null
                                  ? formatNPR(l.previousPeriodDirectCostPerUnit)
                                  : 'N/A'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* REPORT 3: FIXED OVERHEAD REPORT */}
              {activeReport === 'overhead' && ohRep && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Total Monthly Fixed Overhead
                      </span>
                      <span className="text-base font-black font-mono tabular-nums">
                        {formatNPR(ohRep.summary?.totalMonthlyOverhead || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Actual Recorded Overhead
                      </span>
                      <span className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatNPR(ohRep.summary?.actualMonthlyOverhead || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Budgeted / Estimated Overhead
                      </span>
                      <span className="text-base font-black font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                        {formatNPR(ohRep.summary?.budgetedMonthlyOverhead || 0)}
                      </span>
                    </div>
                  </div>

                  {overheadCategoryChartData.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                      <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 mb-2">
                        Monthly Overhead Distribution by Category
                      </p>
                      <div className="h-[220px] w-full min-w-0 overflow-hidden">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={overheadCategoryChartData}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={48}
                              outerRadius={78}
                              paddingAngle={2}
                            >
                              {overheadCategoryChartData.map((_, idx) => (
                                <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(val: any, name: any) => [formatNPR(Number(val)), String(name)]}
                              contentStyle={{ backgroundColor: '#020617', borderColor: '#1e293b', borderRadius: '10px', color: '#fff', fontSize: '12px' }}
                            />
                            <Legend
                              wrapperStyle={{ fontSize: '11px' }}
                              formatter={(v) => <span className="text-slate-700 dark:text-slate-200 font-semibold">{v}</span>}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Mobile Fixed Overhead Cards (< xl) */}
                  <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                    {(ohRep.items || []).length === 0 ? (
                      <div className="col-span-full py-6 text-center text-xs text-slate-400">
                        No active overhead expenses recorded for {reportingMonth}.
                      </div>
                    ) : (
                      ohRep.items.map((item: any) => (
                        <div key={item.id} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white break-words">{item.name}</div>
                              <div className="text-[10px] text-slate-500">{item.category} · {item.effectiveDate}</div>
                            </div>
                            <Badge variant="outline" className="text-[10px] font-bold shrink-0">
                              {item.expenseType} · {item.frequency}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1.5 border-t border-slate-100 dark:border-slate-800">
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Recorded ({item.conversionFormula})</span>
                              <span className="font-bold tabular-nums">{formatNPR(item.amount)}</span>
                            </div>
                            <div className="text-right">
                              <span className="font-sans text-[10px] text-slate-500 block">Monthly Eq.</span>
                              <span className="font-black tabular-nums">{formatNPR(item.monthlyEquivalent)}</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop Fixed Overhead Table (>= xl) */}
                  <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800">
                    <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[28%]" />
                        <col className="w-[18%]" />
                        <col className="w-[18%]" />
                        <col className="w-[18%]" />
                        <col className="w-[18%]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-2.5">Expense Name &amp; Category</th>
                          <th className="px-3 py-2.5">Type &amp; Frequency</th>
                          <th className="px-3 py-2.5">Monthly Conversion</th>
                          <th className="px-3 py-2.5 text-right">Recorded Amount</th>
                          <th className="px-4 py-2.5 text-right">Monthly Equivalent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(ohRep.items || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              No active overhead expenses recorded for {reportingMonth}.
                            </td>
                          </tr>
                        ) : (
                          ohRep.items.map((item: any) => (
                            <tr key={item.id}>
                              <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                                {item.name}
                                <span className="block text-[10px] font-normal text-slate-500">
                                  {item.category} · Effective {item.effectiveDate}
                                </span>
                              </td>
                              <td className="px-3 py-2.5">
                                {item.expenseType} · {item.frequency}
                              </td>
                              <td className="px-3 py-2.5 text-slate-500">{item.conversionFormula}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatNPR(item.amount)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-black tabular-nums">
                                {formatNPR(item.monthlyEquivalent)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {Array.isArray(ohRep.history) && ohRep.history.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Monthly Overhead History
                      </h4>
                      <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                        {ohRep.history.map((h: any) => (
                          <div key={h.accountingPeriod} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between font-mono font-bold">
                              <span>{h.accountingPeriod}</span>
                              <span>{h.activeItems} active items</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                              <div>
                                <span className="font-sans text-[10px] text-slate-500 block">Actual</span>
                                <span className="text-emerald-700 dark:text-emerald-400 font-bold">{formatNPR(h.actualMonthly)}</span>
                              </div>
                              <div>
                                <span className="font-sans text-[10px] text-slate-500 block">Budgeted</span>
                                <span className="text-amber-600 dark:text-amber-400 font-bold">{formatNPR(h.budgetedMonthly)}</span>
                              </div>
                              <div className="text-right">
                                <span className="font-sans text-[10px] text-slate-500 block">Total</span>
                                <span className="font-black">{formatNPR(h.totalMonthly)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800">
                        <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                          <colgroup>
                            <col className="w-[18%]" />
                            <col className="w-[14%]" />
                            <col className="w-[22%]" />
                            <col className="w-[22%]" />
                            <col className="w-[24%]" />
                          </colgroup>
                          <thead>
                            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                              <th className="px-4 py-2">Period</th>
                              <th className="px-3 py-2 text-right">Active Items</th>
                              <th className="px-3 py-2 text-right">Actual Monthly</th>
                              <th className="px-3 py-2 text-right">Budgeted Monthly</th>
                              <th className="px-4 py-2 text-right">Total Monthly Overhead</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {ohRep.history.map((h: any) => (
                              <tr key={h.accountingPeriod}>
                                <td className="px-4 py-2 font-mono font-bold">{h.accountingPeriod}</td>
                                <td className="px-3 py-2 text-right font-mono">{h.activeItems}</td>
                                <td className="px-3 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">
                                  {formatNPR(h.actualMonthly)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono text-amber-600 dark:text-amber-400">
                                  {formatNPR(h.budgetedMonthly)}
                                </td>
                                <td className="px-4 py-2 text-right font-mono font-black">
                                  {formatNPR(h.totalMonthly)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* REPORT 4: ALLOCATION REPORT */}
              {activeReport === 'allocation' && allocRep && (
                <div className="space-y-4">
                  <div
                    className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                      allocRep.isReconciled
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Method: {String(allocRep.method || '').replace(/_/g, ' ')} · Reconciliation:{' '}
                        {allocRep.isReconciled ? 'Balanced (Zero Double-Counting)' : 'Check Totals'}
                      </span>
                    </div>
                    <div className="font-mono font-bold tabular-nums">
                      Total {formatNPR(allocRep.totalOverhead)} = Allocated{' '}
                      {formatNPR(allocRep.allocatedOverhead)} + Unallocated{' '}
                      {formatNPR(allocRep.unallocatedOverhead)}
                    </div>
                  </div>

                  {allocationChartData.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                      <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 mb-2">
                        Allocated Overhead Pool Share by Line
                      </p>
                      <div className="h-[220px] w-full min-w-0 overflow-hidden">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={allocationChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} />
                            <YAxis tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                            <Tooltip
                              formatter={(val: any, name: any) => [formatNPR(Number(val)), String(name)]}
                              contentStyle={{ backgroundColor: '#020617', borderColor: '#1e293b', borderRadius: '10px', color: '#fff', fontSize: '12px' }}
                            />
                            <Bar dataKey="Allocated" name="Allocated Overhead (NPR)" fill="#6366f1" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Mobile Allocation Cards (< xl) */}
                  <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                    {(allocRep.lines || []).length === 0 ? (
                      <div className="col-span-full py-6 text-center text-xs text-slate-400">
                        No allocated product/service lines for {reportingMonth}.
                      </div>
                    ) : (
                      allocRep.lines.map((l: any) => (
                        <div key={l.id} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white break-words">{l.name}</div>
                              <div className="text-[10px] text-slate-500">{l.volumeClassification} {l.sku ? `· ${l.sku}` : ''}</div>
                            </div>
                            <Badge variant="outline" className="font-mono text-[10px] font-bold shrink-0">
                              {Number(l.allocationPercentage || 0).toFixed(2)}%
                            </Badge>
                          </div>
                          <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1.5 border-t border-slate-100 dark:border-slate-800">
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Allocated Overhead</span>
                              <span className="font-black tabular-nums">{formatNPR(l.allocatedOverhead)}</span>
                            </div>
                            <div className="text-right">
                              <span className="font-sans text-[10px] text-slate-500 block">Overhead / Unit</span>
                              <span className="font-bold tabular-nums">
                                {l.allocatedOverheadPerUnit !== null ? formatNPR(l.allocatedOverheadPerUnit) : 'N/A'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop Allocation Table (>= xl) */}
                  <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800">
                    <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[32%]" />
                        <col className="w-[16%]" />
                        <col className="w-[14%]" />
                        <col className="w-[19%]" />
                        <col className="w-[19%]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-2.5">Product / Service</th>
                          <th className="px-3 py-2.5">Classification</th>
                          <th className="px-3 py-2.5 text-right">Share %</th>
                          <th className="px-3 py-2.5 text-right">Allocated Overhead</th>
                          <th className="px-4 py-2.5 text-right">Overhead / Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(allocRep.lines || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              No allocated product/service lines for {reportingMonth}.
                            </td>
                          </tr>
                        ) : (
                          allocRep.lines.map((l: any) => (
                            <tr key={l.id}>
                              <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                                {l.name} {l.sku ? <span className="text-[10px] text-slate-500">({l.sku})</span> : null}
                              </td>
                              <td className="px-3 py-2.5">{l.volumeClassification}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold">
                                {Number(l.allocationPercentage || 0).toFixed(2)}%
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold">
                                {formatNPR(l.allocatedOverhead)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono">
                                {l.allocatedOverheadPerUnit !== null
                                  ? formatNPR(l.allocatedOverheadPerUnit)
                                  : 'N/A'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* REPORT 5: PROFITABILITY REPORT */}
              {activeReport === 'profitability' && profRep && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 xl:grid-cols-5 gap-3 text-xs">
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Portfolio Revenue
                      </span>
                      <span className="text-sm sm:text-base font-black font-mono tabular-nums">
                        {formatNPR(profRep.companySummary?.totalRevenue || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Contribution Margin
                      </span>
                      <span className="text-sm sm:text-base font-black font-mono tabular-nums">
                        {formatNPR(profRep.companySummary?.totalContribution || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Fixed Overhead (Once)
                      </span>
                      <span className="text-sm sm:text-base font-black font-mono tabular-nums">
                        {formatNPR(profRep.companySummary?.totalFixedOverhead || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Company Operating Profit
                      </span>
                      <span
                        className={`text-sm sm:text-base font-black font-mono tabular-nums ${
                          (profRep.companySummary?.companyOperatingProfit || 0) >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatNPR(profRep.companySummary?.companyOperatingProfit || 0)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 col-span-2 xl:col-span-1">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Operating Margin
                      </span>
                      <span className="text-sm sm:text-base font-black font-mono tabular-nums">
                        {formatPercent(profRep.companySummary?.companyOperatingMarginPct)}
                      </span>
                    </div>
                  </div>

                  {profitabilityChartData.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                      <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 mb-2">
                        Revenue vs Contribution vs Allocated Net Profit
                      </p>
                      <div className="h-[230px] w-full min-w-0 overflow-hidden">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={profitabilityChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} />
                            <YAxis tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                            <Tooltip
                              formatter={(val: any, name: any) => [formatNPR(Number(val)), String(name)]}
                              contentStyle={{ backgroundColor: '#020617', borderColor: '#1e293b', borderRadius: '10px', color: '#fff', fontSize: '12px' }}
                            />
                            <Legend
                              wrapperStyle={{ fontSize: '12px' }}
                              formatter={(v) => <span className="text-slate-700 dark:text-slate-200 font-semibold">{v}</span>}
                            />
                            <Bar dataKey="Revenue" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="Contribution" fill="#6366f1" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="NetProfit" name="Allocated Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Mobile Profitability Cards (< xl) */}
                  <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                    {(profRep.lines || []).length === 0 ? (
                      <div className="col-span-full py-6 text-center text-xs text-slate-400">
                        No profitability lines available for {reportingMonth}.
                      </div>
                    ) : (
                      profRep.lines.map((l: any) => (
                        <div key={l.id} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white break-words">{l.name}</div>
                              <div className="text-[10px] text-slate-500">{l.volumeClassification} · {l.monthlyVolume} units</div>
                            </div>
                            <Badge variant="outline" className="font-mono text-[10px] font-bold shrink-0">
                              {formatPercent(l.netProfitMarginPct)}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1.5 border-t border-slate-100 dark:border-slate-800">
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Revenue</span>
                              <span className="font-bold tabular-nums">{formatNPR(l.monthlyRevenue)}</span>
                            </div>
                            <div className="text-right">
                              <span className="font-sans text-[10px] text-slate-500 block">Contribution</span>
                              <span className="font-bold tabular-nums">{formatNPR(l.monthlyContribution)}</span>
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Alloc. Overhead</span>
                              <span className="font-bold tabular-nums">{formatNPR(l.allocatedOverhead)}</span>
                            </div>
                            <div className="text-right">
                              <span className="font-sans text-[10px] text-slate-500 block">Net Profit</span>
                              <span
                                className={`font-black tabular-nums ${
                                  l.allocatedNetProfit >= 0
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {formatNPR(l.allocatedNetProfit)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop Profitability Table (>= xl) */}
                  <div className="hidden xl:block mts-table-scroll min-w-0 w-full rounded-xl border border-slate-200/80 dark:border-slate-800">
                    <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[25%]" />
                        <col className="w-[13%]" />
                        <col className="w-[13%]" />
                        <col className="w-[11%]" />
                        <col className="w-[13%]" />
                        <col className="w-[14%]" />
                        <col className="w-[11%]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-2.5">Product / Service</th>
                          <th className="px-3 py-2.5 text-right">Revenue</th>
                          <th className="px-3 py-2.5 text-right">Contribution</th>
                          <th className="px-3 py-2.5 text-right">Gross Margin</th>
                          <th className="px-3 py-2.5 text-right">Alloc. Overhead</th>
                          <th className="px-3 py-2.5 text-right">Allocated Net Profit</th>
                          <th className="px-4 py-2.5 text-right">Net Margin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(profRep.lines || []).length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                              No profitability lines available for {reportingMonth}.
                            </td>
                          </tr>
                        ) : (
                          profRep.lines.map((l: any) => (
                            <tr key={l.id}>
                              <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                                {l.name}
                                <span className="block text-[10px] font-normal text-slate-500">
                                  {l.volumeClassification} · {l.monthlyVolume} units
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatNPR(l.monthlyRevenue)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatNPR(l.monthlyContribution)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatPercent(l.grossMarginPct)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatNPR(l.allocatedOverhead)}
                              </td>
                              <td
                                className={`px-3 py-2.5 text-right font-mono font-black tabular-nums ${
                                  l.allocatedNetProfit >= 0
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {formatNPR(l.allocatedNetProfit)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">
                                {formatPercent(l.netProfitMarginPct)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Historical Snapshot Preservation Section */}
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Preserved Financial Snapshots ({reportingMonth})</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                Archive immutable monthly P&amp;L and allocation snapshots for historical comparison.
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
                disabled={creatingSnapshot}
                onClick={handleCaptureSnapshot}
                className="h-9 rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold px-3.5 cursor-pointer"
              >
                {creatingSnapshot ? 'Saving...' : 'Capture Snapshot'}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {snapshots.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              No snapshots archived for {reportingMonth} yet.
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
                      Method: {String(snap.allocationMethod).replace(/_/g, ' ')} · Captured{' '}
                      {formatNepalDateTime(snap.createdAt)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] tabular-nums">
                    <span>
                      Rev: <strong>{formatNPR(snap.totalRevenue)}</strong>
                    </span>
                    <span>
                      Overhead: <strong>{formatNPR(snap.totalFixedOverhead)}</strong>
                    </span>
                    <span
                      className={
                        snap.companyOperatingProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400 font-black'
                          : 'text-rose-600 dark:text-rose-400 font-black'
                      }
                    >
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

export default FinancialReportsHub;
