import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  Download,
  FileText,
  FileSpreadsheet,
  Layers,
  Receipt,
  PieChart,
  AlertTriangle,
  Award,
  Package,
  Building2,
  Scale,
  Target,
  FileBarChart2,
  TrendingUp,
  RefreshCw
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { api } from '@/services/api';
import { formatNPR } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { generateFinancialPLReport, exportToCSV } from '@/services/reportService';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { toast } from 'sonner';

// Child components (heavy Recharts & secondary tabs loaded on demand)
import RevenueSummaryCards from '@/components/revenue/RevenueSummaryCards';
import RepairProfitabilityTable from '@/components/revenue/RepairProfitabilityTable';
const RevenueCharts = lazy(() => import('@/components/revenue/RevenueCharts'));
const FinancialTransactionsJournal = lazy(() => import('@/components/revenue/FinancialTransactionsJournal'));
const UnitEconomicsManager = lazy(() => import('@/components/revenue/UnitEconomicsManager'));
const FixedOverheadManager = lazy(() => import('@/components/revenue/FixedOverheadManager'));
const OverheadAllocationStudio = lazy(() => import('@/components/revenue/OverheadAllocationStudio'));
const ProductProfitabilityTable = lazy(() => import('@/components/revenue/ProductProfitabilityTable'));
const BreakEvenForecastingStudio = lazy(() => import('@/components/revenue/BreakEvenForecastingStudio'));
const FinancialReportsHub = lazy(() => import('@/components/revenue/FinancialReportsHub'));
import { hasAnyRole } from '@/lib/roles';
import { REVENUE_ROLES, REVENUE_SUB_ROUTES, RevenueSectionId } from '@/lib/dashboardRoutes';
import { useDashboardCache } from '@/store/dashboardCache';
import {
  RevenueOverviewSkeleton,
  LossMarginIntelligenceSkeleton,
  ChartSkeleton,
  TableSkeleton,
} from '@/components/common/SkeletonLoaders';

const SECTION_ICON_MAP: Record<RevenueSectionId, React.ComponentType<{ className?: string }>> = {
  repairs: Layers,
  journal: Receipt,
  intelligence: PieChart,
  profitability: TrendingUp,
  'unit-economics': Package,
  overhead: Building2,
  breakeven: Target,
  allocation: Scale,
  reports: FileBarChart2,
};

export default function Revenue() {
  const user = useAuthStore((state) => state.user);
  const { section } = useParams<{ section?: string }>();
  const isAuthorized = hasAnyRole(user?.role, REVENUE_ROLES);
  const matchedSubRoute = REVENUE_SUB_ROUTES.find((item) => item.id === section);
  const activeSection: RevenueSectionId = matchedSubRoute?.id || 'repairs';

  const cachedRevenue = useDashboardCache.getState().revenue;
  const hasCachedRevenue = Boolean(isAuthorized && cachedRevenue?.summary && cachedRevenue.userId === user?.id);

  const [timeframe, setTimeframe] = useState<string>('THIS_MONTH');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [reportingMonth, setReportingMonth] = useState<string>(() => {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kathmandu',
      year: 'numeric',
      month: '2-digit',
    });
    const parts = formatter.formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    return `${y}-${m}`;
  });
  const [foundationRefreshSignal, setFoundationRefreshSignal] = useState(0);

  // Filter States
  const [technicianFilter] = useState<string>('ALL');
  const [brandFilter] = useState<string>('ALL');

  // Overview Data - prehydrated from cache if present
  const [overviewData, setOverviewData] = useState<any>(() => hasCachedRevenue ? cachedRevenue.summary : null);
  const [loading, setLoading] = useState<boolean>(!hasCachedRevenue);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);

  const currentNepalYear = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
  }).format(new Date());

  // Fetch Authoritative Financial Overview
  const fetchOverview = async () => {
    if (!isAuthorized) return;
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const params: any = {
        timeframe,
        technicianId: technicianFilter,
        deviceBrand: brandFilter,
        reportingMonth,
      };

      if (timeframe === 'CUSTOM') {
        if (customStartDate) params.startDate = customStartDate;
        if (customEndDate) params.endDate = customEndDate;
      }

      const res: any = await api.get('/revenue/overview', { params });
      if (seq !== fetchSeqRef.current) return;
      if (res?.success) {
        setOverviewData(res);
        if (timeframe === 'THIS_MONTH' && technicianFilter === 'ALL' && brandFilter === 'ALL') {
          useDashboardCache.getState().setRevenue({ summary: res }, user?.id);
        }
      } else {
        throw new Error(res?.error || 'Failed to load financial overview');
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      console.error('[FETCH REVENUE OVERVIEW ERROR]', err);
      const msg = err?.response?.data?.error || err?.message || 'Failed to load financial overview';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (isAuthorized) {
      fetchOverview();
    }
  }, [isAuthorized, timeframe, customStartDate, customEndDate, reportingMonth, technicianFilter, brandFilter, foundationRefreshSignal]);

  // Real-Time Synchronization across workshop bench and reception devices
  useRealtimeSync(['repair', 'payment', 'revenue', 'damage'], () => {
    if (isAuthorized) {
      fetchOverview();
    }
  });

  const getTimeframeLabel = (tf: string) => {
    switch (tf) {
      case 'TODAY': return 'Today';
      case 'YESTERDAY': return 'Yesterday';
      case 'THIS_WEEK': return 'This Week';
      case 'THIS_MONTH': return 'This Month';
      case 'LAST_MONTH': return 'Previous Month';
      case 'SELECTED_MONTH': return `Month: ${reportingMonth}`;
      case 'THIS_YEAR': return `This Year (${currentNepalYear})`;
      case 'CUSTOM': return `${customStartDate || 'Start'} to ${customEndDate || 'End'}`;
      case 'ALL': return 'All Time';
      default: return 'This Month';
    }
  };

  // Export Executive PDF P&L Statement
  const handleExportPDF = async () => {
    if (!overviewData?.summary) {
      return toast.error('No financial data available to export');
    }

    try {
      await generateFinancialPLReport(
        overviewData.summary,
        overviewData.categoryBreakdown || [],
        overviewData.brandBreakdown || [],
        overviewData.technicianPerformance || [],
        getTimeframeLabel(timeframe)
      );
      toast.success('Official Financial Statement PDF downloaded');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate Financial Statement PDF');
    }
  };

  // Export Financial Summary CSV
  const handleExportSummaryCSV = () => {
    if (!overviewData?.summary) {
      return toast.error('No financial data available');
    }

    const s = overviewData.summary;
    const headers = ['Financial Metric', 'Authoritative Value (NPR / Count)', 'Notes'];
    const rows = [
      ['Gross Revenue (Actual Collections)', s.grossRevenue, 'Cash and digital money collected'],
      ['Total Estimated Billing', s.estimatedBilled, 'Total quoted ticket value'],
      ['Outstanding Receivables', s.outstandingReceivables, 'Pending balances from customers'],
      ['Total Advances Collected', s.totalAdvanceCollected, 'Intake advance collections'],
      ['Total Settlements Collected', s.totalSettlementCollected, 'Post-repair delivery settlements'],
      ['Parts & Inventory Cost (COGS)', s.totalPartsCost, 'Consumed components'],
      ['Workshop Damage Deductions', s.totalDamageLoss, 'Repair incident write-offs'],
      ['Gross Operating Profit', s.grossProfit, 'Gross Revenue minus parts & damage'],
      ['Monthly Fixed Overhead', s.operatingExpenses || 0, 'Active recurring operating overhead'],
      ['Net Operating Profit', s.netProfit, 'Net bottom-line profit after overhead'],
      ['Profit Margin (%)', `${s.profitMargin}%`, 'Overall workshop efficiency'],
      ['Average Ticket Value', s.averageTicket, 'Average collected per repair'],
      ['Total Repairs Count', s.totalRepairsCount, 'All jobs recorded'],
      ['Completed Repairs Count', s.completedRepairsCount, 'Delivered or ready for pickup'],
      ['Fully Paid Repairs Count', s.paidRepairsCount, 'Fully settled tickets'],
      ['Partially Paid Repairs Count', s.partialRepairsCount, 'Partial intake advances'],
      ['Unpaid Repairs Count', s.unpaidRepairsCount, 'No payment recorded yet'],
    ];

    exportToCSV(`MTS_LAB_FINANCIAL_SUMMARY_${timeframe}`, headers, rows);
    toast.success('Financial Summary CSV downloaded');
  };

  const summary = overviewData?.summary || {
    grossRevenue: 0,
    estimatedBilled: 0,
    outstandingReceivables: 0,
    totalAdvanceCollected: 0,
    totalSettlementCollected: 0,
    totalPartsCost: 0,
    totalDamageLoss: 0,
    operatingExpenses: 0,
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
  };

  if (!isAuthorized) {
    return null;
  }

  if (!section || !matchedSubRoute) {
    return <Navigate to="/dashboard/revenue/repairs" replace />;
  }

  const ActiveSectionIcon = SECTION_ICON_MAP[activeSection];

  return (
    <div className="flex-1 min-w-0 w-full max-w-full space-y-6 sm:space-y-8 pb-20 font-sans">
      {/* Top Header & Operational Control Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white break-words">
              Revenue &amp; Financial Hub
            </h1>
            <Badge className="h-auto min-h-5 bg-slate-900 dark:bg-indigo-600 text-white text-[10px] font-black uppercase px-2 py-0.5 shadow-xs shrink-0 whitespace-nowrap">
              NPT Authoritative
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">
            Real-time smartphone repair financial intelligence, parts COGS accounting, and profit ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0 max-w-full">
          <DashboardRefreshButton
            onRefresh={fetchOverview}
            size="default"
            label="Sync Data"
          />

          {/* Timeframe Dropdown */}
          <Select value={timeframe} onValueChange={(val) => setTimeframe(val)}>
            <SelectTrigger className="mts-input-surface h-10 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 w-full min-[420px]:w-auto min-w-[165px] max-w-full shadow-xs">
              <CalendarIcon className="w-3.5 h-3.5 mr-1.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <SelectValue placeholder="Period" />
            </SelectTrigger>
            <SelectContent className="mts-modal-surface rounded-xl shadow-2xl">
              <SelectItem value="TODAY" className="text-xs font-bold">Today</SelectItem>
              <SelectItem value="YESTERDAY" className="text-xs font-bold">Yesterday</SelectItem>
              <SelectItem value="THIS_WEEK" className="text-xs font-bold">This Week</SelectItem>
              <SelectItem value="THIS_MONTH" className="text-xs font-bold">This Month</SelectItem>
              <SelectItem value="LAST_MONTH" className="text-xs font-bold">Previous Month</SelectItem>
              <SelectItem value="SELECTED_MONTH" className="text-xs font-bold">Selected Accounting Month</SelectItem>
              <SelectItem value="THIS_YEAR" className="text-xs font-bold">This Year ({currentNepalYear})</SelectItem>
              <SelectItem value="CUSTOM" className="text-xs font-bold">Custom Date Range</SelectItem>
              <SelectItem value="ALL" className="text-xs font-bold">All Time</SelectItem>
            </SelectContent>
          </Select>

          {timeframe === 'SELECTED_MONTH' && (
            <Input
              type="month"
              aria-label="Selected Accounting Month"
              value={reportingMonth}
              onChange={(e) => e.target.value && setReportingMonth(e.target.value)}
              className="mts-input-surface h-10 w-full min-[420px]:w-40 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 dark:[color-scheme:dark]"
            />
          )}

          {/* Export Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" className="mts-btn-secondary rounded-xl border-slate-200 dark:border-slate-700 text-xs font-bold h-10 px-3.5 gap-2 shadow-xs cursor-pointer bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 dark:hover:bg-slate-800" />}>
              <Download className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
              <span>Export Statements</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="mts-modal-surface rounded-2xl w-64 max-w-[calc(100vw-1.5rem)] p-2 shadow-2xl border-slate-200 dark:border-slate-800 dark:bg-slate-900">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  Official Documents
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleExportPDF}
                className="h-11 rounded-xl gap-2.5 font-bold px-3.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Executive P&amp;L Statement (PDF)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleExportSummaryCSV}
                className="h-11 rounded-xl gap-2.5 font-bold px-3.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Financial Metrics (CSV)</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Custom Date Pickers when CUSTOM is active */}
      {timeframe === 'CUSTOM' && (
        <Card className="mts-surface-card py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 p-4">
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
            <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <CalendarIcon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" /> Custom Date Range:
            </span>
            <div className="flex items-center gap-2">
              <Label className="text-slate-500 dark:text-slate-400 text-xs">Start:</Label>
              <Input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="mts-input-surface h-9 w-40 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </div>
            <div className="flex items-center gap-2">
              <Label className="text-slate-500 dark:text-slate-400 text-xs">End:</Label>
              <Input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="mts-input-surface h-9 w-40 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </div>
            <Button
              size="sm"
              onClick={fetchOverview}
              className="mts-btn-primary h-9 rounded-xl bg-slate-950 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-xs px-4 cursor-pointer"
            >
              Apply Filter
            </Button>
          </div>
        </Card>
      )}

      {/* 1 & 2. Authoritative Summary KPI Cards & Visual Charts */}
      {loading && !overviewData ? (
        <RevenueOverviewSkeleton />
      ) : loadError && !overviewData ? (
        <Card className="mts-surface-card p-6 rounded-2xl border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-rose-900 dark:text-rose-200">
                Unable to load Revenue Overview
              </p>
              <p className="text-xs text-rose-700 dark:text-rose-300">{loadError}</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={fetchOverview}
            className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </Card>
      ) : (
        <div aria-busy={loading} className="space-y-6 sm:space-y-8 min-w-0">
          {loadError && (
            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
              <span>Background refresh failed: {loadError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchOverview}
                className="h-7 rounded-lg text-xs font-bold px-2.5 border-amber-300 dark:border-amber-700 cursor-pointer"
              >
                Retry
              </Button>
            </div>
          )}
          <RevenueSummaryCards
            summary={summary}
            comparison={overviewData?.comparison}
            timeframeLabel={getTimeframeLabel(timeframe)}
          />

          <Suspense fallback={<div className="grid grid-cols-1 lg:grid-cols-2 gap-4"><ChartSkeleton /><ChartSkeleton /></div>}>
            <RevenueCharts
              trend={overviewData?.trend || []}
              categoryBreakdown={overviewData?.categoryBreakdown || []}
              brandBreakdown={overviewData?.brandBreakdown || []}
              technicianPerformance={overviewData?.technicianPerformance || []}
              grossRevenue={summary.grossRevenue}
            />
          </Suspense>
        </div>
      )}

      {/* 3. Active Sub-Route Workspace Section (driven via Sidebar nested navigation) */}
      <div className="space-y-4 min-w-0">
        <div
          data-testid="revenue-active-section-header"
          className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200/80 dark:border-slate-800 pb-3 min-w-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-indigo-400 shrink-0">
              <ActiveSectionIcon className="w-4 h-4 shrink-0" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug break-words">
                {matchedSubRoute.label}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium break-words">
                Active Revenue Hub module · Switch modules anytime from the sidebar Revenue Hub menu.
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className="h-auto min-h-5 text-[10px] font-bold px-2.5 py-0.5 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 shrink-0 whitespace-nowrap"
          >
            {['repairs', 'journal', 'intelligence'].includes(activeSection)
              ? `Window: ${getTimeframeLabel(timeframe)}`
              : `Period: ${reportingMonth}`}
          </Badge>
        </div>

        {/* Sub-Route 1: Repair Profitability Table */}
        {activeSection === 'repairs' && (
          <RepairProfitabilityTable
            timeframe={timeframe}
            startDate={customStartDate}
            endDate={customEndDate}
            reportingMonth={reportingMonth}
            onDataChanged={fetchOverview}
            userRole={user?.role}
          />
        )}

        {/* Sub-Route 2: Financial Transactions Journal */}
        {activeSection === 'journal' && (
          <Suspense fallback={<TableSkeleton rows={6} columns={5} />}>
            <FinancialTransactionsJournal />
          </Suspense>
        )}

        {/* Sub-Route 3: Financial & Loss Intelligence */}
        {activeSection === 'intelligence' && (
          loading && !overviewData ? (
            <LossMarginIntelligenceSkeleton />
          ) : (
            <div className="grid gap-4 sm:gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 min-w-0">
              {/* Top Profit Service */}
              <Card className="mts-surface-card py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 p-5 space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-snug break-words min-w-0">
                    Top Service Earner
                  </span>
                  <span className="p-1.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-lg shrink-0">
                    <Award className="w-4 h-4 shrink-0" />
                  </span>
                </div>
                <div className="min-w-0">
                  <h4 className="text-lg font-black text-slate-900 dark:text-white break-words">
                    {overviewData?.insights?.mostProfitableCategory?.category || 'Display & Glass Restoration'}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                    Generated {formatNPR(overviewData?.insights?.mostProfitableCategory?.revenue || 0)} with {overviewData?.insights?.mostProfitableCategory?.margin || 0}% margin.
                  </p>
                </div>
              </Card>

              {/* Damage Loss Deductions */}
              <Card className="mts-surface-card py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 p-5 space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-snug break-words min-w-0">
                    Workshop Incident Impact
                  </span>
                  <span className="p-1.5 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 rounded-lg shrink-0">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  </span>
                </div>
                <div className="min-w-0">
                  <h4 className="text-lg font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums break-words">
                    {formatNPR(overviewData?.insights?.damageLossImpact || 0)}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                    Total workshop repair damages deducted from gross revenue in {getTimeframeLabel(timeframe)}.
                  </p>
                </div>
              </Card>

              {/* Parts Cost Efficiency Ratio */}
              <Card className="mts-surface-card py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 p-5 space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-snug break-words min-w-0">
                    COGS Parts Ratio
                  </span>
                  <span className="p-1.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-lg shrink-0">
                    <Layers className="w-4 h-4 shrink-0" />
                  </span>
                </div>
                <div className="min-w-0">
                  <h4 className="text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums break-words">
                    {overviewData?.insights?.partsCostRatio || 0}% of Inflow
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                    Healthy target is below 45% for smartphone hardware restoration operations.
                  </p>
                </div>
              </Card>
            </div>
          )
        )}

        {/* Sub-Route 4: Product / Service Profitability Table & Breakdown */}
        {activeSection === 'profitability' && (
          <Suspense fallback={<TableSkeleton rows={6} columns={6} />}>
            <ProductProfitabilityTable
              reportingMonth={reportingMonth}
              onReportingMonthChange={setReportingMonth}
              canEdit={isAuthorized}
              refreshSignal={foundationRefreshSignal}
              onDataChanged={() => setFoundationRefreshSignal((s) => s + 1)}
            />
          </Suspense>
        )}

        {/* Sub-Route 5: Product / Service Unit Economics & Calculator */}
        {activeSection === 'unit-economics' && (
          <Suspense fallback={<TableSkeleton rows={5} columns={5} />}>
            <UnitEconomicsManager
              reportingMonth={reportingMonth}
              onReportingMonthChange={setReportingMonth}
              canEdit={isAuthorized}
              onDataChanged={() => setFoundationRefreshSignal((s) => s + 1)}
            />
          </Suspense>
        )}

        {/* Sub-Route 6: Monthly Fixed Overhead Management */}
        {activeSection === 'overhead' && (
          <Suspense fallback={<TableSkeleton rows={5} columns={4} />}>
            <FixedOverheadManager
              accountingPeriod={reportingMonth}
              onAccountingPeriodChange={setReportingMonth}
              canEdit={isAuthorized}
              onDataChanged={() => setFoundationRefreshSignal((s) => s + 1)}
            />
          </Suspense>
        )}

        {/* Sub-Route 7: Break-Even, Sensitivity & Target Pricing Studio */}
        {activeSection === 'breakeven' && (
          <Suspense fallback={<ChartSkeleton height="h-80" />}>
            <BreakEvenForecastingStudio
              reportingMonth={reportingMonth}
              onReportingMonthChange={setReportingMonth}
              refreshSignal={foundationRefreshSignal}
            />
          </Suspense>
        )}

        {/* Sub-Route 8: Multi-Product Overhead Allocation & P&L */}
        {activeSection === 'allocation' && (
          <Suspense fallback={<TableSkeleton rows={6} columns={5} />}>
            <OverheadAllocationStudio
              reportingMonth={reportingMonth}
              onReportingMonthChange={setReportingMonth}
              refreshSignal={foundationRefreshSignal}
            />
          </Suspense>
        )}

        {/* Sub-Route 9: Structured Financial Reports Hub */}
        {activeSection === 'reports' && (
          <Suspense fallback={<div className="space-y-4"><ChartSkeleton /><TableSkeleton rows={5} columns={5} /></div>}>
            <FinancialReportsHub
              reportingMonth={reportingMonth}
              onReportingMonthChange={setReportingMonth}
              refreshSignal={foundationRefreshSignal}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
